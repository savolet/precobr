import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response>) => void;
  env: { get: (key: string) => string | undefined };
};

// ─── Store-direct price fetching (inlined so the function bundles from index.ts alone) ───

interface CatalogProductRef {
  id: string;
  name: string;
  ean: string | null;
  brand?: string | null;
}

interface StorePrice {
  productId: string;
  chainId: string;
  price: number;
  inStock: boolean;
  url: string;
  matchedName: string;
  // Barcode returned by the STORE itself for the matched item (validated GS1), else null
  storeEan: string | null;
  // The store's own product id (VTEX productId, Magento sku, ...), else null
  storeProductId: string | null;
}

interface ChainFetchResult {
  chainId: string;
  prices: StorePrice[];
  requests: number;
  failures: number;
  retries: number;
  blocked: boolean;
  error?: string;
  failureKind?: 'blocked' | 'timeout' | 'network' | 'no_match' | 'not_configured' | 'budget' | 'unknown';
  // Candidates rejected by the strict matching rules, per chain
  rejections: MatchRejections;
}

// chain id (supermarket_chains.id) -> store catalog host
const STORE_CATALOGS: Record<string, string> = {
  // South
  'chain-zaffari': 'www.zaffari.com.br',
  'chain-giassi': 'www.giassi.com.br',
  'chain-bistek': 'www.bistek.com.br',
  'chain-muffato': 'www.supermuffato.com.br',
  'chain-super-muffato-mt': 'www.supermuffato.com.br',
  'chain-super-muffato-pe': 'www.supermuffato.com.br',
  'chain-savegnago': 'www.savegnago.com.br',
  // Southeast
  'chain-supernosso-df': 'www.supernosso.com',
  'chain-super-nosso-es': 'www.supernosso.com',
  'chain-prezunic': 'www.prezunic.com.br',
  'chain-oba': 'www.hortifruti.com.br',
  'chain-hortifruti': 'www.hortifruti.com.br',
  // Center-West / Northeast
  'chain-bretas-go': 'www.bretas.com.br',
  'chain-gbarbosa-ba': 'www.gbarbosa.com.br',
  'chain-cencosud': 'www.gbarbosa.com.br',
  // Others with VTEX storefronts
  'chain-mambo': 'www.mambo.com.br',
  'chain-superprix': 'www.superprix.com.br',
  // Large groups (stricter bot protection – tried with browser-like headers)
  'chain-carrefour': 'mercado.carrefour.com.br',
  'chain-assai': 'www.assai.com.br',
  'chain-atacadao': 'www.atacadao.com.br',
  'chain-gpa': 'www.paodeacucar.com',
  'chain-pao-de-acucar-pr': 'www.paodeacucar.com',
  'chain-comper-go': 'www.comper.com.br',
  'chain-comper-ms': 'www.comper.com.br',
  'chain-fort-atacadista': 'www.fortatacadista.com.br',
  'chain-fort-atacadista-ms': 'www.fortatacadista.com.br',
  'chain-tenda': 'www.tendaatacado.com.br',
};

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Per-request timeout (was 10 s / 12 s). A slow store must never eat the whole batch budget.
const REQUEST_TIMEOUT_MS = 6000;

// A chain is abandoned after this many consecutive failures (was 5)
const MAX_CONSECUTIVE_FAILURES = 3;
// 1 attempt + at most 1 retry, only for transient network errors
const MAX_ATTEMPTS_PER_REQUEST = 2;

// Never sleeps past the deadline
function sleepUntil(ms: number, deadlineAt: number): Promise<void> {
  const remaining = deadlineAt - Date.now();
  if (remaining <= 0) return Promise.resolve();
  return sleep(Math.min(ms, remaining));
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(s: string): string[] {
  return normalize(s)
    .split(' ')
    .filter((t) => t.length > 1);
}

// Share of the product's tokens that also appear in the candidate name
function nameSimilarity(wanted: string, candidate: string): number {
  const a = tokens(wanted);
  const b = new Set(tokens(candidate));
  if (a.length === 0) return 0;
  const hit = a.filter((t) => b.has(t)).length;
  return hit / a.length;
}

// ─── Strict candidate rules (brand + pack size + name similarity) ───

// True when `brand` (normalized: accents/case/punctuation ignored) appears as whole words inside `haystack`
function containsBrand(brand: string, haystack: string): boolean {
  const b = normalize(brand);
  const h = normalize(haystack);
  if (!b || !h) return false;
  return ` ${h} `.includes(` ${b} `);
}

// Brand rule: when the product has a brand the candidate must contain it, in its brand field when the store
// returned one, otherwise in its name. No product brand -> rule does not apply.
function brandAccepted(productBrand: string | null | undefined, candName: string, candBrand?: string | null): boolean {
  const wanted = (productBrand ?? '').trim();
  if (!normalize(wanted)) return true;
  if (candBrand && normalize(candBrand)) return containsBrand(wanted, candBrand);
  return containsBrand(wanted, candName);
}

// Pack size normalized to a base unit: grams (g/kg), millilitres (ml/l/cl) or units (un/und/unid/pç).
// "2 x 200g" / "2x200g" is the total (400 g). Returns null when the text has no recognizable size.
function extractPackSize(text: string): { unit: 'g' | 'ml' | 'un'; amount: number } | null {
  const t = (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2');
  const re = /(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(kg|g|gr|mg|ml|cl|l|lt|lts|litro|litros|un|und|unid|unids|unidade|unidades|pc|pcs|pct)\b/g;
  const found: Array<{ unit: 'g' | 'ml' | 'un'; amount: number }> = [];
  for (const m of t.matchAll(re)) {
    const mult = m[1] ? Number(m[1]) : 1;
    const n = Number(m[2]);
    if (!(n > 0) || !(mult > 0)) continue;
    const u = m[3];
    let unit: 'g' | 'ml' | 'un' = 'un';
    let amount = n;
    if (u === 'kg') {
      unit = 'g';
      amount = n * 1000;
    } else if (u === 'g' || u === 'gr') {
      unit = 'g';
      amount = n;
    } else if (u === 'mg') {
      unit = 'g';
      amount = n / 1000;
    } else if (u === 'ml') {
      unit = 'ml';
      amount = n;
    } else if (u === 'cl') {
      unit = 'ml';
      amount = n * 10;
    } else if (u === 'l' || u === 'lt' || u === 'lts' || u === 'litro' || u === 'litros') {
      unit = 'ml';
      amount = n * 1000;
    } else {
      unit = 'un';
      amount = n;
    }
    found.push({ unit, amount: Math.round(amount * mult * 1000) / 1000 });
  }
  if (found.length === 0) return null;
  // Prefer a weight/volume measure over a bare unit count when both appear
  return found.find((f) => f.unit !== 'un') ?? found[0];
}

// Pack rule: if the product name has a size, the candidate must have the SAME size (after unit normalization).
function packAccepted(productName: string, candName: string): boolean {
  const want = extractPackSize(productName);
  if (!want) return true;
  const got = extractPackSize(candName);
  if (!got) return false;
  return want.unit === got.unit && Math.abs(want.amount - got.amount) < 0.001;
}

type CandidateVerdict = 'ok' | 'brand' | 'pack' | 'similarity';

// Full candidate check, in the order: brand -> pack -> name similarity (>= 0.8)
function judgeCandidate(
  product: { name: string; brand?: string | null },
  cand: { name: string; brand?: string | null }
): { verdict: CandidateVerdict; score: number; brandMatch: boolean } {
  const score = nameSimilarity(product.name, cand.name);
  const hasBrand = !!normalize(product.brand ?? '');
  if (!brandAccepted(product.brand, cand.name, cand.brand)) return { verdict: 'brand', score, brandMatch: false };
  if (!packAccepted(product.name, cand.name)) return { verdict: 'pack', score, brandMatch: hasBrand };
  if (score < 0.8) return { verdict: 'similarity', score, brandMatch: hasBrand };
  return { verdict: 'ok', score, brandMatch: hasBrand };
}

function emptyRejections(): MatchRejections {
  return { brand: 0, pack: 0, oneItem: 0, eanConflict: 0 };
}

// "rejeitado_marca=2, rejeitado_embalagem=1, rejeitado_item_loja=3, rejeitado_ean_conflito=0"
function formatRejections(r: MatchRejections): string {
  return `rejeitado_marca=${r.brand}, rejeitado_embalagem=${r.pack}, rejeitado_item_loja=${r.oneItem}, rejeitado_ean_conflito=${r.eanConflict}`;
}

// Identity of a store item inside one chain: store product id when known, else normalized url
function storeItemIdentity(s: { storeProductId: string | null; url: string }): string | null {
  if (s.storeProductId) return `id:${s.storeProductId}`;
  const u = normalizeStoreUrl(s.url);
  return u ? `url:${u}` : null;
}

// One store item = one catalog product per chain. If several catalog products picked the SAME store item,
// keep the best (brand match first, then highest similarity) and drop the others (they get no price).
function enforceOneStoreItem(
  prices: Array<StorePrice & { _score: number; _brandMatch: boolean }>,
  rejections: MatchRejections
): StorePrice[] {
  const winner = new Map<string, StorePrice & { _score: number; _brandMatch: boolean }>();
  const keyless: Array<StorePrice & { _score: number; _brandMatch: boolean }> = [];
  for (const p of prices) {
    const id = storeItemIdentity(p);
    if (!id) {
      keyless.push(p);
      continue;
    }
    const cur = winner.get(id);
    if (!cur) {
      winner.set(id, p);
      continue;
    }
    const better =
      (p._brandMatch ? 1 : 0) > (cur._brandMatch ? 1 : 0) ||
      ((p._brandMatch ? 1 : 0) === (cur._brandMatch ? 1 : 0) && p._score > cur._score);
    rejections.oneItem++;
    if (better) winner.set(id, p);
  }
  const keepers = new Set<StorePrice>([...winner.values(), ...keyless]);
  // preserve original order, strip the helper fields
  return prices
    .filter((p) => keepers.has(p))
    .map(({ _score: _s, _brandMatch: _b, ...rest }) => rest as StorePrice);
}

interface VtexOffer {
  Price?: number;
  AvailableQuantity?: number;
}
interface VtexItem {
  ean?: string;
  sellers?: Array<{ commertialOffer?: VtexOffer }>;
}
interface VtexProduct {
  productId?: string;
  productName?: string;
  brand?: string;
  link?: string;
  linkText?: string;
  items?: VtexItem[];
}

async function vtexSearch(host: string, query: string): Promise<VtexProduct[] | null> {
  const url = `https://${host}/api/catalog_system/pub/products/search?${query}&_from=0&_to=9`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (res.status === 403 || res.status === 401 || res.status === 429) {
    throw new Error(`BLOCKED:${res.status}`);
  }
  if (res.status >= 500) throw new Error(`HTTP${res.status}`);
  if (res.status === 404) throw new Error('NOT_FOUND:404');
  if (!res.ok && res.status !== 206) return null;
  const data = await res.json().catch(() => null);
  return Array.isArray(data) ? (data as VtexProduct[]) : null;
}

function pickOffer(p: VtexProduct): { price: number; inStock: boolean; ean: string } | null {
  for (const item of p.items ?? []) {
    for (const seller of item.sellers ?? []) {
      const offer = seller.commertialOffer;
      const price = Number(offer?.Price ?? 0);
      if (price > 0) {
        return {
          price,
          inStock: Number(offer?.AvailableQuantity ?? 0) > 0,
          ean: String(item.ean ?? ''),
        };
      }
    }
  }
  return null;
}

// ─── Store item identity (EAN validation + stable store_item_key) ───

// Valid barcode = 8, 12, 13 or 14 digits with a correct GS1 check digit. Anything else -> null.
function validGs1(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const digits = String(raw).trim();
  if (!/^\d+$/.test(digits)) return null;
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  let sum = 0;
  // from the digit left of the check digit, weights alternate 3,1,3,1...
  for (let i = digits.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += Number(digits[i]) * w;
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[digits.length - 1]) ? digits : null;
}

// Normalized URL used only as the last-resort identity: host + path, no query/hash/trailing slash, lowercase
function normalizeStoreUrl(url: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, '');
    if (!path) return null; // a bare homepage identifies nothing
    return `${u.hostname.replace(/^www\./, '')}${path}`.toLowerCase();
  } catch {
    return null;
  }
}

function cleanStoreId(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let s = String(raw).trim();
  return s ? s : null;
}

// Same item -> same key on every scan.
//   'ean:<digits>' when the store returned a valid EAN; else 'id:<store product id>'; else 'url:<normalized url>'.
// If the EAN is missing on this scan, the previous 'ean:' key is kept ONLY when it is provably the same store
// product: the store product id is the same (previous key 'id:<same id>' is trivially the same item) or, for a
// previous 'ean:' key, the store page (normalized URL, which embeds the store's product slug/id) is unchanged.
// Otherwise the id key is used.
function buildStoreItemKey(
  s: { storeEan: string | null; storeProductId: string | null; url: string },
  prev?: { key: string | null; url: string | null }
): string | null {
  if (s.storeEan) return `ean:${s.storeEan}`;
  const curUrl = normalizeStoreUrl(s.url);
  if (s.storeProductId) {
    const sameItem = !!prev?.key && prev.key.startsWith('ean:') && !!curUrl && normalizeStoreUrl(prev.url ?? '') === curUrl;
    if (sameItem && prev?.key) return prev.key;
    return `id:${s.storeProductId}`;
  }
  return curUrl ? `url:${curUrl}` : null;
}

// ─── Non-VTEX parsers (Magento, custom HTML regex, chain-specific) ───

type ScraperKind = 'vtex' | 'magento' | 'html_regex' | 'carrefour' | 'assai' | 'pao_de_acucar' | 'custom';

interface ScraperOptions {
  search_path?: string; // e.g. "/busca?q={q}" – {q} is replaced by the URL-encoded term
  item_regex?: string; // optional: splits HTML into product blocks (global)
  name_regex?: string; // capture group 1 = product name
  price_regex?: string; // capture group 1 = price (e.g. 12,90 or 12.90)
  link_regex?: string; // capture group 1 = product link/href
}

interface Candidate {
  name: string;
  price: number;
  url: string;
  inStock: boolean;
  ean?: string;
  storeProductId?: string;
  brand?: string;
}

// Chain-specific parsers used when a chain has no saved chain_store_configs row
const DEFAULT_SCRAPERS: Record<string, ScraperKind> = {
  'chain-carrefour': 'carrefour',
  'chain-assai': 'assai',
  'chain-gpa': 'pao_de_acucar',
  'chain-pao-de-acucar-pr': 'pao_de_acucar',
};

const HTML_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

async function httpGet(url: string, headers: Record<string, string> = HTML_HEADERS): Promise<string | null> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), redirect: 'follow' });
  if (res.status === 403 || res.status === 401 || res.status === 429) {
    throw new Error(`BLOCKED:${res.status}`);
  }
  if (res.status >= 500) throw new Error(`HTTP${res.status}`);
  if (res.status === 404) throw new Error('NOT_FOUND:404');
  if (!res.ok) return null;
  return await res.text();
}

function parseBrPrice(raw: string): number {
  let s = raw.replace(/[^\d.,]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : 0;
}

function stripTags(s: string): string {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function absUrl(host: string, href: string): string {
  if (!href) return `https://${host}`;
  if (/^https?:\/\//i.test(href)) return href;
  return `https://${host}${href.startsWith('/') ? '' : '/'}${href}`;
}

function safeRegex(pattern: string | undefined, flags: string): RegExp | null {
  if (!pattern || pattern.length > 500) return null;
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}

// Magento 2: GraphQL first, then the catalogsearch result page
async function magentoSearch(host: string, term: string, opts: ScraperOptions): Promise<Candidate[]> {
  const out: Candidate[] = [];
  try {
    const gql = `{ products(search: ${JSON.stringify(term)}, pageSize: 10) { items { name sku url_key url_suffix stock_status price_range { minimum_price { final_price { value } } } } } }`;
    const res = await fetch(`https://${host}/graphql`, {
      method: 'POST',
      headers: { ...HTML_HEADERS, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 403 || res.status === 401 || res.status === 429) throw new Error(`BLOCKED:${res.status}`);
    if (res.ok) {
      let json = (await res.json().catch(() => null)) as {
        data?: {
          products?: {
            items?: Array<{
              name?: string;
              sku?: string;
              url_key?: string;
              url_suffix?: string;
              stock_status?: string;
              price_range?: { minimum_price?: { final_price?: { value?: number } } };
            }>;
          };
        };
      } | null;
      for (const it of json?.data?.products?.items ?? []) {
        const price = Number(it.price_range?.minimum_price?.final_price?.value ?? 0);
        if (it.name && price > 0) {
          out.push({
            name: it.name,
            price,
            url: absUrl(host, `/${it.url_key ?? ''}${it.url_suffix ?? '.html'}`),
            inStock: (it.stock_status ?? 'IN_STOCK') !== 'OUT_OF_STOCK',
            storeProductId: cleanStoreId(it.sku) ?? undefined,
          });
        }
      }
      if (out.length > 0) return out;
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('BLOCKED')) throw e;
  }

  const path = (opts.search_path ?? '/catalogsearch/result/?q={q}').replace('{q}', encodeURIComponent(term));
  const html = await httpGet(absUrl(host, path));
  if (!html) return out;
  const blocks = html.split(/<li[^>]+class="[^"]*product-item[^"]*"|<div[^>]+class="[^"]*product-item-info[^"]*"/i).slice(1);
  for (const block of blocks) {
    const nameM =
      block.match(/class="[^"]*product-item-link[^"]*"[^>]*>([\s\S]*?)<\/a>/i) ??
      block.match(/class="[^"]*product-name[^"]*"[^>]*>([\s\S]*?)<\/(?:a|h\d|div)>/i);
    const hrefM = block.match(/<a[^>]+href="([^"]+)"[^>]*class="[^"]*product-item-link/i) ?? block.match(/href="([^"]+)"/i);
    const priceM =
      block.match(/data-price-amount="([\d.]+)"/i) ??
      block.match(/class="[^"]*price[^"]*"[^>]*>\s*(?:R\$)?\s*([\d.,]+)/i);
    if (!nameM || !priceM) continue;
    const price = priceM[1].includes(',') ? parseBrPrice(priceM[1]) : Number(priceM[1]);
    if (!(price > 0)) continue;
    out.push({
      name: stripTags(nameM[1]),
      price,
      url: absUrl(host, hrefM?.[1] ?? ''),
      inStock: !/esgotado|indispon[ií]vel|out-of-stock/i.test(block),
    });
  }
  return out;
}

// Custom HTML + regex configured per chain in the admin screen
async function regexSearch(host: string, term: string, opts: ScraperOptions): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const nameRe = safeRegex(opts.name_regex, 'i');
  const priceRe = safeRegex(opts.price_regex, 'i');
  if (!opts.search_path || !nameRe || !priceRe) return out;
  const html = await httpGet(absUrl(host, opts.search_path.replace('{q}', encodeURIComponent(term))));
  if (!html) return out;
  const itemRe = safeRegex(opts.item_regex, 'gi');
  const linkRe = safeRegex(opts.link_regex, 'i');
  const blocks = itemRe ? (html.match(itemRe) ?? []).slice(0, 30) : [html];
  for (const block of blocks) {
    if (!itemRe) {
      // no block splitter: pair names and prices by position
      const names = [...block.matchAll(new RegExp(nameRe.source, 'gi'))].map((m) => stripTags(m[1] ?? ''));
      let prices = [...block.matchAll(new RegExp(priceRe.source, 'gi'))].map((m) => parseBrPrice(m[1] ?? ''));
      const links = linkRe ? [...block.matchAll(new RegExp(linkRe.source, 'gi'))].map((m) => m[1] ?? '') : [];
      for (let i = 0; i < Math.min(names.length, prices.length, 30); i++) {
        if (names[i] && prices[i] > 0) {
          out.push({ name: names[i], price: prices[i], url: absUrl(host, links[i] ?? ''), inStock: true });
        }
      }
      break;
    }
    const n = block.match(nameRe);
    const p = block.match(priceRe);
    if (!n || !p) continue;
    const price = parseBrPrice(p[1] ?? '');
    if (price > 0) {
      out.push({
        name: stripTags(n[1] ?? ''),
        price,
        url: absUrl(host, linkRe ? (block.match(linkRe)?.[1] ?? '') : ''),
        inStock: !/esgotado|indispon[ií]vel/i.test(block),
      });
    }
  }
  return out;
}

// VTEX IO "intelligent search" (used by Carrefour and Assaí storefronts)
async function intelligentSearch(host: string, term: string, extraHosts: string[] = []): Promise<Candidate[]> {
  const hosts = [host, ...extraHosts];
  for (const h of hosts) {
    const url = `https://${h}/api/io/_v/api/intelligent-search/product_search/?query=${encodeURIComponent(term)}&count=10&page=1&locale=pt-BR`;
    const body = await httpGet(url, { ...HTML_HEADERS, Accept: 'application/json' }).catch((e) => {
      if (e instanceof Error && e.message.startsWith('BLOCKED')) throw e;
      return null;
    });
    if (!body) continue;
    let json: { products?: VtexProduct[] } | null = null;
    try {
      json = JSON.parse(body);
    } catch {
      json = null;
    }
    const out: Candidate[] = [];
    for (const p of json?.products ?? []) {
      const offer = pickOffer(p);
      if (offer && p.productName) {
        out.push({
          name: p.productName,
          price: offer.price,
          inStock: offer.inStock,
          url: p.link ? absUrl(h, p.link) : `https://${h}/${p.linkText ?? ''}/p`,
          ean: offer.ean,
          storeProductId: cleanStoreId(p.productId) ?? undefined,
          brand: typeof p.brand === 'string' && p.brand.trim() ? p.brand : undefined,
        });
      }
    }
    if (out.length > 0) return out;
  }
  // legacy catalog API as a last resort
  const legacy = await vtexSearch(host, `ft=${encodeURIComponent(term)}`).catch((e) => {
    if (e instanceof Error && e.message.startsWith('BLOCKED')) throw e;
    return null;
  });
  const out: Candidate[] = [];
  for (const p of legacy ?? []) {
    const offer = pickOffer(p);
    if (offer && p.productName) {
      out.push({
        name: p.productName,
        price: offer.price,
        inStock: offer.inStock,
        url: p.link ?? `https://${host}/${p.linkText ?? ''}/p`,
        ean: offer.ean,
        storeProductId: cleanStoreId(p.productId) ?? undefined,
        brand: typeof p.brand === 'string' && p.brand.trim() ? p.brand : undefined,
      });
    }
  }
  return out;
}

// Pão de Açúcar / GPA: Next.js page – read __NEXT_DATA__ or JSON-LD from the search page
async function gpaSearch(host: string, term: string, opts: ScraperOptions): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const path = (opts.search_path ?? '/busca?terms={q}').replace('{q}', encodeURIComponent(term));
  const html = await httpGet(absUrl(host, path));
  if (!html) return out;

  const nextM = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (nextM) {
    try {
      const data = JSON.parse(nextM[1]);
      const walk = (node: unknown, depth: number): void => {
        if (!node || depth > 12 || out.length >= 30) return;
        if (Array.isArray(node)) {
          node.forEach((n) => walk(n, depth + 1));
          return;
        }
        if (typeof node === 'object') {
          const o = node as Record<string, unknown>;
          const name = typeof o.name === 'string' ? o.name : typeof o.title === 'string' ? o.title : '';
          const priceRaw = o.currentPrice ?? o.price ?? o.sellingPrice ?? o.salePrice;
          const price = typeof priceRaw === 'number' ? priceRaw : Number(priceRaw ?? 0);
          if (name && Number.isFinite(price) && price > 0) {
            const slug = typeof o.slug === 'string' ? o.slug : typeof o.url === 'string' ? o.url : '';
            out.push({
              name,
              price,
              url: absUrl(host, slug),
              inStock: o.stock !== false && o.available !== false && o.isAvailable !== false,
              ean: [o.ean, o.gtin, o.gtin13, o.barcode].find((v) => typeof v === 'string' || typeof v === 'number') as
                | string
                | undefined,
              storeProductId: cleanStoreId(o.id ?? o.sku ?? o.productId) ?? undefined,
              brand:
                typeof o.brand === 'string' && o.brand.trim()
                  ? o.brand
                  : typeof (o.brand as Record<string, unknown> | undefined)?.name === 'string'
                    ? ((o.brand as Record<string, unknown>).name as string)
                    : undefined,
            });
          }
          Object.values(o).forEach((v) => walk(v, depth + 1));
        }
      };
      walk(data, 0);
    } catch {
      /* fall through to JSON-LD */
    }
  }
  if (out.length > 0) return out;

  for (const m of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      let json = JSON.parse(m[1]);
      const items: unknown[] = Array.isArray(json) ? json : [json];
      for (const it of items) {
        const o = it as Record<string, unknown>;
        const list = (o.itemListElement as Array<Record<string, unknown>> | undefined) ?? [];
        const products = o['@type'] === 'Product' ? [o] : list.map((l) => (l.item as Record<string, unknown>) ?? l);
        for (const pr of products) {
          const offers = pr.offers as Record<string, unknown> | undefined;
          const price = Number(offers?.price ?? offers?.lowPrice ?? 0);
          if (typeof pr.name === 'string' && price > 0) {
            out.push({
              name: pr.name,
              price,
              url: absUrl(host, String(pr.url ?? '')),
              inStock: !/OutOfStock/i.test(String(offers?.availability ?? '')),
              ean: [pr.gtin13, pr.gtin, pr.gtin14, pr.gtin12, pr.gtin8, pr.ean, pr.barcode].find(
                (v) => typeof v === 'string' || typeof v === 'number'
              ) as string | undefined,
              storeProductId: cleanStoreId(pr.sku ?? pr.productID) ?? undefined,
              brand:
                typeof pr.brand === 'string' && pr.brand.trim()
                  ? pr.brand
                  : typeof (pr.brand as Record<string, unknown> | undefined)?.name === 'string'
                    ? ((pr.brand as Record<string, unknown>).name as string)
                    : undefined,
            });
          }
        }
      }
    } catch {
      /* ignore malformed block */
    }
  }
  return out;
}

async function searchByKind(
  kind: ScraperKind,
  host: string,
  term: string,
  opts: ScraperOptions
): Promise<Candidate[]> {
  switch (kind) {
    case 'magento':
      return magentoSearch(host, term, opts);
    case 'html_regex': case'custom':
      return regexSearch(host, term, opts);
    case 'carrefour':
      return intelligentSearch(host, term, ['www.carrefour.com.br', 'mercado.carrefour.com.br'].filter((h) => h !== host));
    case 'assai':
      return intelligentSearch(host, term, ['www.assai.com.br', 'mercado.assai.com.br'].filter((h) => h !== host));
    case 'pao_de_acucar':
      return gpaSearch(host, term, opts);
    default:
      return [];
  }
}

/**
 * Fetches the current price of every given product from ONE chain's own store.
 * Matching: exact EAN first, then a name search accepted only when the name is
 * a close match (so a price is never attached to the wrong product).
 */
async function fetchChainPrices(
  chainId: string,
  products: CatalogProductRef[],
  options: {
    delayMs?: number;
    maxRequests?: number;
    hostOverride?: string;
    scraper?: ScraperKind;
    scraperOptions?: ScraperOptions;
    deadlineAt?: number;
  } = {}
): Promise<ChainFetchResult> {
  const host = options.hostOverride ?? STORE_CATALOGS[chainId];
  const kind: ScraperKind = options.scraper ?? 'vtex';
  const scraperOptions = options.scraperOptions ?? {};
  const deadlineAt = options.deadlineAt ?? Number.POSITIVE_INFINITY;
  const result: ChainFetchResult = {
    chainId,
    prices: [],
    requests: 0,
    failures: 0,
    retries: 0,
    blocked: false,
    rejections: emptyRejections(),
  };
  // Matches before the "one store item = one catalog product" pass
  const matchedScored: Array<StorePrice & { _score: number; _brandMatch: boolean }> = [];
  if (!host) {
    result.error = 'Sem catálogo online público configurado para esta rede';
    result.failureKind = 'not_configured';
    return result;
  }

  const delayMs = options.delayMs ?? 250;
  const maxRequests = options.maxRequests ?? 400;
  let consecutiveFailures = 0;

  // Marks the chain as partially processed because the batch deadline was reached
  const hitDeadline = (): boolean => {
    if (Date.now() < deadlineAt) return false;
    result.failureKind = 'budget';
    result.error = 'Rede parcialmente processada: tempo limite do lote esgotado';
    return true;
  };

  // Persistent failures: 404 on the catalogue = not configured; 5xx/network = stop early (3 in a row)
  const tooManyFailures = (): boolean => {
    if (consecutiveFailures < MAX_CONSECUTIVE_FAILURES) return false;
    result.error = result.error ?? 'Muitas falhas consecutivas – varredura da rede interrompida';
    result.failureKind = result.failureKind ?? 'network';
    return true;
  };

  // Non-VTEX parsers: name search, accepted only on a close name / exact EAN match
  if (kind !== 'vtex') {
    for (const product of products) {
      if (result.requests >= maxRequests) break;
      if (hitDeadline()) break;
      if (tooManyFailures()) break;
      try {
        result.requests++;
        const term = [product.brand, product.name].filter(Boolean).join(' ').slice(0, 80);
        const candidates = await withRetry(() => searchByKind(kind, host, term, scraperOptions), result, deadlineAt);
        await sleepUntil(delayMs, deadlineAt);
        consecutiveFailures = 0;
        let best: { c: Candidate; score: number; brandMatch: boolean } | null = null;
        for (const c of candidates) {
          const j = judgeCandidate(product, c);
          // A catalog EAN is only trusted when it is a valid GS1 code AND the store returned the same one
          const eanHit = !!validGs1(product.ean) && !!c.ean && c.ean === product.ean;
          if (j.verdict === 'brand') {
            result.rejections.brand++;
            if (eanHit) result.rejections.eanConflict++;
            continue;
          }
          if (j.verdict === 'pack') {
            result.rejections.pack++;
            if (eanHit) result.rejections.eanConflict++;
            continue;
          }
          if (j.verdict === 'similarity') {
            if (eanHit) result.rejections.eanConflict++;
            continue;
          }
          const better =
            !best ||
            (j.brandMatch ? 1 : 0) > (best.brandMatch ? 1 : 0) ||
            ((j.brandMatch ? 1 : 0) === (best.brandMatch ? 1 : 0) && j.score > best.score);
          if (better) best = { c, score: j.score, brandMatch: j.brandMatch };
        }
        if (best) {
          matchedScored.push({
            productId: product.id,
            chainId,
            price: Math.round(best.c.price * 100) / 100,
            inStock: best.c.inStock,
            url: best.c.url,
            matchedName: best.c.name,
            storeEan: validGs1(best.c.ean),
            storeProductId: cleanStoreId(best.c.storeProductId),
            _score: best.score,
            _brandMatch: best.brandMatch,
          });
        }
      } catch (err) {
        result.failures++;
        consecutiveFailures++;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.startsWith('BLOCKED')) {
          result.blocked = true;
          result.failureKind = 'blocked';
          result.error = `Loja bloqueou o acesso automatizado (${msg.replace('BLOCKED:', 'HTTP ')})`;
          break;
        }
        if (msg === 'NOT_FOUND:404') {
          result.failureKind = 'not_configured';
          result.error = 'Catálogo online não encontrado (HTTP 404): rede sem catálogo público configurado';
          break;
        }
        result.failureKind = result.failureKind ?? classifyFailure(msg);
        result.error = result.error ?? (/HTTP5\d\d/.test(msg) ? `Loja indisponível (${msg.replace('HTTP', 'HTTP ')})` : msg);
      }
    }
    result.prices = enforceOneStoreItem(matchedScored, result.rejections);
    return result;
  }

  consecutiveFailures = 0;

  for (const product of products) {
    if (result.requests >= maxRequests) break;
    if (hitDeadline()) break;
    if (tooManyFailures()) break;

    try {
      let matched: {
        p: VtexProduct;
        offer: { price: number; inStock: boolean; ean: string };
        score: number;
        brandMatch: boolean;
      } | null = null;

      // 1) exact EAN lookup: only for a catalog EAN that passes the GS1 check digit, and the hit is accepted
      // only if it ALSO passes brand + pack size + name similarity. Never a price on the EAN alone.
      const catalogEan = validGs1(product.ean);
      if (catalogEan) {
        if (hitDeadline()) break;
        result.requests++;
        const byEan = await withRetry(
          () => vtexSearch(host, `fq=alternateIds_Ean:${encodeURIComponent(catalogEan)}`),
          result,
          deadlineAt
        );
        for (const p of byEan ?? []) {
          const offer = pickOffer(p);
          if (!offer || !(offer.ean === catalogEan || (p.items ?? []).some((i) => i.ean === catalogEan))) continue;
          const j = judgeCandidate(product, { name: p.productName ?? '', brand: p.brand });
          if (j.verdict !== 'ok') {
            result.rejections.eanConflict++;
            if (j.verdict === 'brand') result.rejections.brand++;
            else if (j.verdict === 'pack') result.rejections.pack++;
            continue;
          }
          matched = { p, offer, score: j.score, brandMatch: j.brandMatch };
          break;
        }
        await sleepUntil(delayMs, deadlineAt);
      }

      // 2) free-text name search: brand + pack size + name similarity >= 0.8
      if (!matched) {
        if (hitDeadline()) break;
        result.requests++;
        const term = [product.brand, product.name].filter(Boolean).join(' ').slice(0, 80);
        const byName = await withRetry(() => vtexSearch(host, `ft=${encodeURIComponent(term)}`), result, deadlineAt);
        for (const p of byName ?? []) {
          const offer = pickOffer(p);
          if (!offer) continue;
          const j = judgeCandidate(product, { name: p.productName ?? '', brand: p.brand });
          if (j.verdict === 'brand') {
            result.rejections.brand++;
            continue;
          }
          if (j.verdict === 'pack') {
            result.rejections.pack++;
            continue;
          }
          if (j.verdict === 'similarity') continue;
          const better =
            !matched ||
            (j.brandMatch ? 1 : 0) > (matched.brandMatch ? 1 : 0) ||
            ((j.brandMatch ? 1 : 0) === (matched.brandMatch ? 1 : 0) && j.score > matched.score);
          if (better) matched = { p, offer, score: j.score, brandMatch: j.brandMatch };
        }
        await sleepUntil(delayMs, deadlineAt);
      }

      consecutiveFailures = 0;
      if (matched) {
        matchedScored.push({
          productId: product.id,
          chainId,
          price: Math.round(matched.offer.price * 100) / 100,
          inStock: matched.offer.inStock,
          url: matched.p.link ?? `https://${host}/${matched.p.linkText ?? ''}/p`,
          matchedName: matched.p.productName ?? product.name,
          storeEan: validGs1(matched.offer.ean),
          storeProductId: cleanStoreId(matched.p.productId),
          _score: matched.score,
          _brandMatch: matched.brandMatch,
        });
      }
    } catch (err) {
      result.failures++;
      consecutiveFailures++;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('BLOCKED')) {
        result.blocked = true;
        result.failureKind = 'blocked';
        result.error = `Loja bloqueou o acesso automatizado (${msg.replace('BLOCKED:', 'HTTP ')})`;
        break;
      }
      if (msg === 'NOT_FOUND:404') {
        result.failureKind = 'not_configured';
        result.error = 'Catálogo online não encontrado (HTTP 404): rede sem catálogo público configurado';
        break;
      }
      result.failureKind = result.failureKind ?? classifyFailure(msg);
      result.error = result.error ?? (/HTTP5\d\d/.test(msg) ? `Loja indisponível (${msg.replace('HTTP', 'HTTP ')})` : msg);
    }
  }

  result.prices = enforceOneStoreItem(matchedScored, result.rejections);
  return result;
}

// Transient failures (timeouts, dropped connections) are retried ONCE, never past the deadline.
// BLOCKED (401/403/429), HTTP 5xx and 404 are never retried: hammering a store that is blocking or
// down only burns the batch budget.
function classifyFailure(msg: string): 'blocked' | 'timeout' | 'network' | 'not_configured' | 'unknown' {
  if (msg.startsWith('BLOCKED')) return 'blocked';
  if (msg.startsWith('NOT_FOUND')) return 'not_configured';
  if (/timeout|timed out|aborted|TimeoutError|AbortError/i.test(msg)) return 'timeout';
  if (/HTTP5\d\d|network|connection|dns|reset|refused|fetch failed|ECONN|EAI_AGAIN/i.test(msg)) return 'network';
  return 'unknown';
}

async function withRetry<T>(
  fn: () => Promise<T>,
  result: { retries: number },
  deadlineAt: number,
  attempts = MAX_ATTEMPTS_PER_REQUEST,
  backoffMs = 300
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const kind = classifyFailure(msg);
      // Only transient NETWORK errors (dropped connection / timeout) are retried; 5xx are not
      const transient = (kind === 'timeout' || kind === 'network') && !/HTTP5\d\d/.test(msg);
      if (!transient || i === attempts - 1 || Date.now() + backoffMs * (i + 1) >= deadlineAt) throw err;
      result.retries++;
      await sleepUntil(backoffMs * (i + 1), deadlineAt);
    }
  }
  throw lastErr;
}

// ─── Scan handler ───

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

// 20 chunks x 25 products per chain per batch = full catalogue coverage (chunkSize = ceil(total / 20))
const TOTAL_CHUNKS = 20;
// Max products (and therefore ~requests) per chain per batch: fits inside SCAN_DEADLINE_MS
const PRODUCTS_PER_CHAIN_LIMIT = 25;
// Absolute deadline for scraping, counted from the function start. The platform kills the function
// at ~150 s, so ~50 s remain to save, write results and close the run.
const SCAN_DEADLINE_MS = 90_000;
// A 'running' row older than this is a dead run: it must not block re-running the same chunk
const STALE_RUN_MS = 10 * 60 * 1000;

interface Chain {
  id: string;
  name: string;
  enabled: boolean;
}

interface ProductRow {
  id: string;
  name: string;
  brand: string | null;
  ean: string | null;
  avg_price: number | null;
}

// Constant-time string comparison (no early exit on the first differing byte)
function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  // Absolute deadline reference: the very start of the invocation
  const functionStartedAtMs = Date.now();
  let callerUser: { id: string; email?: string | null } | null = null;
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-scan-secret',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // chunk: 0–9 (each covers 10% of all products). Defaults to 0.
  let chunkIndex = 0;
  let cronRequested = false;
  let manualChunkRun = false;
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = Number(body?.chunk ?? body?.chunkIndex ?? 0);
    chunkIndex = Number.isFinite(parsed) && parsed >= 0 && parsed < TOTAL_CHUNKS ? Math.floor(parsed) : 0;
    cronRequested = body?.source === 'cron';
    // Manual chunked scan driven by the browser (globalScan.ts): the client recomputes once at the end
    manualChunkRun = body?.manual === true && (body?.chunk !== undefined || body?.chunkIndex !== undefined);
  } catch {
    /* use default */
  }

  let json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status,
    });

  const callerAuth = req.headers.get('Authorization') ?? '';
  // No service-role key: all reads/writes run as an admin session (caller JWT) through RLS
  let supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: callerAuth } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Unattended (cron) path: X-Scan-Secret + dedicated scanner user (a real auth user with role admin)
  const providedSecret = req.headers.get('x-scan-secret') ?? '';
  const cronSecret = Deno.env.get('SCAN_CRON_SECRET') ?? '';
  const scanEmail = Deno.env.get('SCAN_USER_EMAIL') ?? '';
  const scanPassword = Deno.env.get('SCAN_USER_PASSWORD') ?? '';
  const hasCronHeader = providedSecret.length > 0;
  const cronStyleRequest = hasCronHeader || cronRequested;

  // SECURITY: the secret is verified BEFORE any side effect (no sign-in, no database access).
  // isCronCall is derived ONLY from a valid secret, never from body.source.
  if (cronStyleRequest) {
    const secretOk = cronSecret.length > 0 && timingSafeEqual(providedSecret, cronSecret);
    if (!secretOk) {
      console.error(
        cronSecret.length === 0
          ? 'daily-price-scan: cron rejeitado (SCAN_CRON_SECRET não configurado)'
          : 'daily-price-scan: cron rejeitado (X-Scan-Secret ausente ou inválido)'
      );
      return json({ success: false, error: 'Não autorizado' }, 401);
    }
  }
  const isCronCall = cronStyleRequest;

  // Opens a scan_runs audit row (skipped/error) using the scanner session when one is available
  const logRun = async (
    client: ReturnType<typeof createClient>,
    status: 'skipped' | 'error',
    reason: string
  ) => {
    const nowIso = new Date().toISOString();
    try {
      await client.from('scan_runs').insert({
        id: `daily-${nowIso.slice(0, 10)}-chunk${chunkIndex}-${status}-${Date.now()}`,
        run_date: nowIso.slice(0, 10),
        run_time: nowIso.slice(11, 19),
        chains_scanned: 0,
        products_found: 0,
        new_products: 0,
        price_changes: 0,
        avg_inflation: null,
        run_status: status,
        started_at: nowIso,
        finished_at: nowIso,
        duration_ms: 0,
        error_summary: reason.slice(0, 500),
        triggered_by: isCronCall ? 'cron' : 'manual',
      });
    } catch (e) {
      console.error('scan_runs audit insert failed:', (e as Error).message);
    }
  };

  // Signs in the scanner user. Returns a client bound to its JWT or an error reason.
  const signInScanner = async (): Promise<
    { client: ReturnType<typeof createClient>; user: { id: string; email?: string | null } } | { error: string }
  > => {
    if (!scanEmail || !scanPassword) {
      return { error: 'Usuário de serviço não configurado (SCAN_USER_EMAIL / SCAN_USER_PASSWORD ausentes)' };
    }
    const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await anon.auth.signInWithPassword({ email: scanEmail, password: scanPassword });
    if (error || !data.session || !data.user) {
      return { error: `Falha ao autenticar o usuário de serviço: ${error?.message ?? 'sem sessão'}` };
    }
    const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    return { client, user: { id: data.user.id, email: data.user.email } };
  };

  if (isCronCall) {
    // Secret already verified above: only now sign in the scanner user
    const scanner = await signInScanner();
    if ('error' in scanner) {
      // Valid secret but the scanner cannot sign in: a real operational failure. Nothing can be
      // written without a session (RLS), so report it loudly in the response and logs.
      console.error('daily-price-scan:', scanner.error);
      return json({ success: false, error: scanner.error }, 500);
    }
    supabase = scanner.client;
    callerUser = scanner.user;
  } else {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    callerUser = user;
    if (!callerUser) {
      // No session and no cron secret: refuse loudly (never a silent 200)
      return json({ success: false, error: 'Não autenticado: faça login como Admin/Master Admin' }, 401);
    }
  }

  {
    // Manual start = Master Admin only. The cron path (valid secret) runs as the scanner service user (role admin).
    const { data: roleOk } = await supabase.rpc('has_min_role', { min_role: isCronCall ? 'admin' : 'master_admin' });
    if (roleOk !== true) {
      const reason = isCronCall
        ? 'Forbidden: usuário de serviço sem role admin'
        : 'Forbidden: apenas o Master Admin pode iniciar varreduras manuais';
      if (isCronCall) await logRun(supabase, 'error', `${reason} (usuário de serviço sem role admin)`);
      return json({ success: false, error: reason }, 403);
    }
  }
  const startedAtMs = functionStartedAtMs;
  const deadlineAt = startedAtMs + SCAN_DEADLINE_MS;
  const runDate = new Date().toISOString().slice(0, 10);
  const runTime = new Date().toTimeString().slice(0, 8);
  const runId = `daily-${runDate}-chunk${chunkIndex}-${Date.now()}`;

  // Dead runs ('running' for more than 10 min) are closed first, so they never block this chunk
  try {
    const { error: staleErr } = await supabase.rpc('close_stale_scan_runs');
    if (staleErr) console.error('close_stale_scan_runs error:', staleErr.message);
  } catch (e) {
    console.error('close_stale_scan_runs failed:', (e as Error).message);
  }

  // State shared with the `finally` block: the run is closed on EVERY path (completed/partial/failed)
  let runRegistered = false;
  let runClosed = false;
  let fatalError: string | null = null;
  const closeState = {
    savedRows: 0,
    priceChanges: 0,
    attemptedRows: 0,
    saveErrors: [] as string[],
    chainsTotal: 0,
    chainsWithData: 0,
    chainsFailed: 0,
    totalRetries: 0,
    avgInflation: null as number | null,
    metricsError: null as string | null,
    summaryParts: [] as string[],
    // Strict-matching rejection counts per chain: always recorded in error_summary, even on a completed run
    rejectionSummary: null as string | null,
    productsInSlice: 0,
    coverageDenominator: 0,
  };

  // Closes the scan_runs row. Idempotent and safe to call from `try` and from `finally`.
  //   completed = every chain returned prices, nothing cut off, all saved
  //   partial   = some prices saved (deadline reached, chains without prices, or save errors)
  //   failed    = zero prices saved and/or fatal error
  const closeRun = async (): Promise<{ runStatus: 'completed' | 'partial' | 'failed' }> => {
    const hadSaveErrors = closeState.saveErrors.length > 0 || closeState.savedRows < closeState.attemptedRows;
    const allChainsOk =
      closeState.chainsTotal > 0 &&
      closeState.chainsWithData === closeState.chainsTotal &&
      !closeState.summaryParts.some((p) => p.includes('tempo limite'));
    const runStatus: 'completed' | 'partial' | 'failed' =
      fatalError !== null || closeState.savedRows === 0
        ? 'failed'
        : allChainsOk && !hadSaveErrors
          ? 'completed'
          : 'partial';
    const reasons: string[] = [...closeState.summaryParts];
    if (fatalError !== null) reasons.unshift(`erro: ${fatalError}`);
    if (closeState.savedRows === 0 && fatalError === null) reasons.unshift('Nenhum preço foi gravado');
    if (hadSaveErrors) {
      reasons.push(
        `falha ao gravar ${closeState.attemptedRows - closeState.savedRows} preço(s): ${closeState.saveErrors[0] ?? 'erro desconhecido'}`
      );
    }
    if (closeState.metricsError) reasons.push(`falha ao atualizar métricas de inflação: ${closeState.metricsError}`);
    if (closeState.rejectionSummary) reasons.push(closeState.rejectionSummary);
    const finishedAtMs = Date.now();
    const { error: closeErr } = await supabase
      .from('scan_runs')
      .update({
        run_status: runStatus,
        products_found: closeState.savedRows,
        new_products: 0,
        price_changes: closeState.priceChanges,
        avg_inflation: closeState.avgInflation === null ? null : Math.round(closeState.avgInflation * 100) / 100,
        finished_at: new Date(finishedAtMs).toISOString(),
        duration_ms: finishedAtMs - startedAtMs,
        chains_with_data: closeState.chainsWithData,
        chains_failed: closeState.chainsFailed,
        prices_saved: closeState.savedRows,
        retry_count: closeState.totalRetries,
        coverage_rate:
          closeState.productsInSlice > 0 && closeState.chainsTotal > 0
            ? Math.min(
                100,
                Math.round((closeState.savedRows / (closeState.productsInSlice * closeState.chainsTotal)) * 10000) / 100
              )
            : 0,
        error_summary:
          runStatus === 'completed' && !closeState.metricsError && !closeState.rejectionSummary
            ? null
            : reasons.join('; ').slice(0, 1000),
      })
      .eq('id', runId);
    if (closeErr) console.error('scan_runs close error:', closeErr.message);
    runClosed = true;
    return { runStatus };
  };

  try {
    // 1. Enabled chains
    const { data: chains } = await supabase
      .from('supermarket_chains')
      .select('id, name, enabled')
      .eq('enabled', true);

    if (!chains || chains.length === 0) {
      const reason = 'Nenhuma rede habilitada para varredura';
      await logRun(supabase, 'error', reason);
      return json({ success: false, error: reason, message: reason }, 200);
    }

    // 2. This chunk's slice of the product catalogue (stable ordering).
    // PostgREST caps a single response at 1000 rows, so page through the whole catalogue;
    // otherwise later chunks would receive an empty slice and never scan anything.
    const allProducts: ProductRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error: pageError } = await supabase
        .from('products')
        .select('id, name, brand, ean, avg_price')
        .neq('product_status', 'archived')
        .order('id')
        .range(from, from + 999);
      if (pageError) throw new Error(`Falha ao carregar produtos: ${pageError.message}`);
      allProducts.push(...((page ?? []) as ProductRow[]));
      if (!page || page.length < 1000) break;
    }

    const totalProducts = allProducts.length;
    const chunkSize = Math.ceil(totalProducts / TOTAL_CHUNKS) || 1;
    const sliceStart = chunkIndex * chunkSize;
    const productSlice = allProducts
      .slice(sliceStart, Math.min(sliceStart + chunkSize, totalProducts))
      .slice(0, PRODUCTS_PER_CHAIN_LIMIT);

    // 3. Register the run
    // Duplicate guard: the same chunk already running AND younger than 10 min => do not start another.
    // A dead run (older than 10 min) never blocks: close_stale_scan_runs already turned it into 'failed'.
    // Re-running a finished chunk is safe: chain_prices is upserted by (product_id, chain_id).
    const { data: activeRun } = await supabase
      .from('scan_runs')
      .select('id')
      .eq('run_status', 'running')
      .like('id', `daily-${runDate}-chunk${chunkIndex}-%`)
      .gte('started_at', new Date(Date.now() - STALE_RUN_MS).toISOString())
      .limit(1)
      .maybeSingle();
    if (activeRun) {
      const reason = `O lote ${chunkIndex} já está em execução (${activeRun.id}). Nova execução ignorada para evitar duplicidade.`;
      await logRun(supabase, 'skipped', reason);
      return new Response(
        JSON.stringify({
          success: true,
          skipped: true,
          message: reason,
          existingRunId: activeRun.id,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    const { error: runInsertErr } = await supabase.from('scan_runs').insert({
      id: runId,
      run_date: runDate,
      run_time: runTime,
      chains_scanned: chains.length,
      products_found: 0,
      new_products: 0,
      price_changes: 0,
      avg_inflation: null,
      run_status: 'running',
      started_at: new Date(startedAtMs).toISOString(),
      products_attempted: productSlice.length,
      triggered_by: callerUser.email ?? callerUser.id,
    });
    if (runInsertErr) throw new Error(`Falha ao registrar a execução: ${runInsertErr.message}`);
    runRegistered = true;
    closeState.chainsTotal = chains.length;
    closeState.productsInSlice = productSlice.length;

    // 4. Existing prices for this slice (to count real price changes)
    const sliceIds = productSlice.map((p) => p.id);
    const { data: existingPrices } = await supabase
      .from('chain_prices')
      .select('product_id, chain_id, price, store_item_key, url')
      .in('product_id', sliceIds.length > 0 ? sliceIds : ['__none__']);

    const existingPriceMap = new Map<string, number>();
    // Previous identity of each current row (to keep the same store_item_key when the EAN goes missing)
    const existingIdentityMap = new Map<string, { key: string | null; url: string | null }>();
    for (const ep of existingPrices ?? []) {
      existingPriceMap.set(`${ep.product_id}:${ep.chain_id}`, Number(ep.price));
      existingIdentityMap.set(`${ep.product_id}:${ep.chain_id}`, {
        key: (ep.store_item_key as string | null) ?? null,
        url: (ep.url as string | null) ?? null,
      });
    }

    // 5. Fetch prices directly from each chain's own store, in small parallel groups
    // Store URLs / scraper settings managed in the app (chain_store_configs) override the built-in map
    const storeConfigs = new Map<
      string,
      {
        host: string | null;
        active: boolean;
        delayMs: number;
        maxRequests: number;
        scraper: ScraperKind;
        options: ScraperOptions;
      }
    >();
    {
      const { data: cfgRows } = await supabase
        .from('chain_store_configs')
        .select('chain_id, store_url, scraper_type, scraper_options, is_active, request_delay_ms, max_requests');
      for (const row of (cfgRows ?? []) as Array<Record<string, unknown>>) {
        const raw = String(row.store_url ?? '').trim();
        const host = raw ? raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '') : '';
        storeConfigs.set(String(row.chain_id), {
          host: row.scraper_type === 'none' || !host ? null : host,
          active: row.is_active !== false,
          delayMs: Number(row.request_delay_ms ?? 150),
          maxRequests: Number(row.max_requests ?? 80),
          scraper: (String(row.scraper_type ?? 'vtex') === 'none' ? 'vtex' : String(row.scraper_type ?? 'vtex')) as ScraperKind,
          options: (row.scraper_options && typeof row.scraper_options === 'object' ? row.scraper_options : {}) as ScraperOptions,
        });
      }
    }
    const hostFor = (chainId: string): string | null => {
      const cfg = storeConfigs.get(chainId);
      if (cfg) return cfg.active ? cfg.host : null;
      return STORE_CATALOGS[chainId] ?? null;
    };
    const scannable = (chains as Chain[]).filter((c) => hostFor(c.id));
    const chainFetches = new Map<string, Awaited<ReturnType<typeof fetchChainPrices>>>();
    const chainDurations = new Map<string, number>();
    const PARALLEL = 6;
    const now = new Date().toISOString();

    // 5b. INCREMENTAL SAVE: each chain's already-scraped prices are upserted (batches of 100) as soon as
    // that chain finishes, instead of after all groups. If the function is cut off, at most one group
    // is lost, never everything. Only real scraped prices are ever written.
    const upsertBatch: Array<{
      product_id: string;
      chain_id: string;
      price: number;
      in_stock: boolean;
      price_change: number;
      url: string | null;
      scanned_at: string;
      store_item_key: string | null;
      matched_name: string | null;
      ean: string | null;
    }> = [];
    const savedByChain = new Map<string, number>();
    const daySaveErrors: string[] = closeState.saveErrors;
    let daySavedRows = 0;
    let priceChanges = 0;
    const allScraped: StorePrice[] = [];

    // EAN map: catalog product <-> barcode returned by the STORE. Insert if new, otherwise only touch
    // last_seen_at. Never deletes or overwrites a mapping; a second product for the same EAN is recorded
    // as a conflict and the first mapping is kept. products.ean is never read for writing nor modified.
    const eanMapCache = new Map<string, string>(); // ean -> mapped product_id (this invocation)
    const saveEanMap = async (prices: StorePrice[]) => {
      const withEan = prices.filter((s) => !!s.storeEan);
      if (withEan.length === 0) return;
      const eans = [...new Set(withEan.map((s) => s.storeEan as string))];
      const unknown = eans.filter((e) => !eanMapCache.has(e));
      if (unknown.length > 0) {
        const { data: found, error: readErr } = await supabase
          .from('product_ean_map')
          .select('ean, product_id')
          .in('ean', unknown);
        if (readErr) {
          console.error('product_ean_map read error:', readErr.message);
          return;
        }
        for (const r of found ?? []) eanMapCache.set(String(r.ean), String(r.product_id));
      }
      const seenAt = new Date().toISOString();
      const newRows = new Map<string, Record<string, unknown>>();
      const touchEans: string[] = [];
      const conflicts = new Map<string, Record<string, unknown>>();
      for (let s of withEan) {
        const ean = s.storeEan as string;
        const mapped = eanMapCache.get(ean) ?? (newRows.get(ean)?.product_id as string | undefined);
        if (!mapped) {
          newRows.set(ean, {
            ean,
            product_id: s.productId,
            first_seen_at: seenAt,
            last_seen_at: seenAt,
            chain_id: s.chainId,
            matched_name: s.matchedName,
          });
        } else if (mapped === s.productId) {
          touchEans.push(ean);
        } else {
          conflicts.set(`${ean}:${s.productId}`, {
            ean,
            mapped_product_id: mapped,
            conflicting_product_id: s.productId,
            chain_id: s.chainId,
            matched_name: s.matchedName,
            first_seen_at: seenAt,
            last_seen_at: seenAt,
          });
        }
      }
      if (newRows.size > 0) {
        // ignoreDuplicates: a concurrent insert of the same EAN never overwrites the existing mapping
        const { error } = await supabase
          .from('product_ean_map')
          .upsert([...newRows.values()], { onConflict: 'ean', ignoreDuplicates: true });
        if (error) console.error('product_ean_map insert error:', error.message);
        else for (const [ean, row] of newRows) eanMapCache.set(ean, row.product_id as string);
      }
      if (touchEans.length > 0) {
        const { error } = await supabase
          .from('product_ean_map')
          .update({ last_seen_at: seenAt })
          .in('ean', [...new Set(touchEans)]);
        if (error) console.error('product_ean_map touch error:', error.message);
      }
      if (conflicts.size > 0) {
        const { error } = await supabase
          .from('product_ean_conflicts')
          .upsert([...conflicts.values()], { onConflict: 'ean,conflicting_product_id', ignoreDuplicates: true });
        if (error) console.error('product_ean_conflicts insert error:', error.message);
      }
    };

    const saveChainPrices = async (chainId: string, pricesIn: StorePrice[], rejections: MatchRejections) => {
      if (pricesIn.length === 0) return;
      // Cross-chunk guard: a store item already held by ANOTHER catalog product in this chain (written by an
      // earlier chunk or run) is not written again for a second product. The row owner keeps it.
      let prices = pricesIn;
      {
        const keyOf = (s: StorePrice) => buildStoreItemKey(s, existingIdentityMap.get(`${s.productId}:${s.chainId}`));
        const keys = [...new Set(pricesIn.map(keyOf).filter((k): k is string => !!k))];
        const owners = new Map<string, string>(); // store_item_key -> product_id already holding it
        for (let i = 0; i < keys.length; i += 200) {
          const { data: held, error: heldErr } = await supabase
            .from('chain_prices')
            .select('product_id, store_item_key')
            .eq('chain_id', chainId)
            .in('store_item_key', keys.slice(i, i + 200));
          if (heldErr) {
            console.error('chain_prices owner lookup error:', heldErr.message);
            break;
          }
          for (const h of held ?? []) owners.set(String(h.store_item_key), String(h.product_id));
        }
        prices = pricesIn.filter((s) => {
          const k = keyOf(s);
          const owner = k ? owners.get(k) : undefined;
          if (owner && owner !== s.productId) {
            rejections.oneItem++;
            return false;
          }
          return true;
        });
      }
      if (prices.length === 0) return;
      const rows = prices.map((s) => {
        const old = existingPriceMap.get(`${s.productId}:${s.chainId}`);
        let pct = 0;
        if (old !== undefined && old > 0) {
          pct = Math.round(((s.price - old) / old) * 10000) / 100;
          if (Math.abs(s.price - old) > 0.01) priceChanges++;
        }
        return {
          product_id: s.productId,
          chain_id: s.chainId,
          price: s.price,
          in_stock: s.inStock,
          price_change: pct,
          url: s.url || null,
          scanned_at: now,
          store_item_key: buildStoreItemKey(s, existingIdentityMap.get(`${s.productId}:${s.chainId}`)),
          matched_name: s.matchedName || null,
          ean: s.storeEan,
        };
      });
      allScraped.push(...prices);
      upsertBatch.push(...rows);
      closeState.attemptedRows += rows.length;
      for (let i = 0; i < rows.length; i += 100) {
        const slice = rows.slice(i, i + 100);
        const { error } = await supabase
          .from('chain_prices')
          .upsert(slice, { onConflict: 'product_id,chain_id', ignoreDuplicates: false });
        if (error) {
          console.error('chain_prices upsert error:', error.message);
          daySaveErrors.push(error.message);
        } else {
          daySavedRows += slice.length;
          closeState.savedRows = daySavedRows;
          savedByChain.set(chainId, (savedByChain.get(chainId) ?? 0) + slice.length);
        }
      }
      closeState.priceChanges = priceChanges;
      // A failure here never blocks the price save: it is only logged
      await saveEanMap(prices).catch((e) =>
        console.error('product_ean_map error:', e instanceof Error ? e.message : String(e))
      );
    };

    // Fair order: least recently priced chain first (chains with no price first). Ties are broken by a
    // rotation of (chunk index + day of year) modulo the number of chains, so the order is never fixed.
    const lastPricedAt = new Map<string, number>();
    {
      const chainIds = scannable.map((c) => c.id);
      await Promise.all(
        chainIds.map(async (cid) => {
          const { data: latest } = await supabase
            .from('chain_prices')
            .select('scanned_at')
            .eq('chain_id', cid)
            .order('scanned_at', { ascending: false })
            .limit(1);
          const ts = latest?.[0]?.scanned_at ? new Date(latest[0].scanned_at as string).getTime() : 0;
          lastPricedAt.set(cid, Number.isFinite(ts) ? ts : 0);
        })
      );
    }
    const dayOfYear = Math.floor(
      (Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) -
        Date.UTC(new Date().getUTCFullYear(), 0, 0)) /
        86400000
    );
    const chainCount = Math.max(1, scannable.length);
    const rotation = (chunkIndex + dayOfYear) % chainCount;
    const baseIndex = new Map(scannable.map((c, idx) => [c.id, idx]));
    const orderedChains = [...scannable].sort((a, b) => {
      let diff = (lastPricedAt.get(a.id) ?? 0) - (lastPricedAt.get(b.id) ?? 0);
      if (diff !== 0) return diff;
      const ra = ((baseIndex.get(a.id) ?? 0) - rotation + chainCount) % chainCount;
      const rb = ((baseIndex.get(b.id) ?? 0) - rotation + chainCount) % chainCount;
      return ra - rb;
    });

    // Time slices: each chain gets (remaining budget / chains not yet finished), minimum 3 s. Time a chain
    // does not use goes back to the pool automatically because the slice is computed when it starts.
    const MIN_SLICE_MS = 3_000;
    let nextChainIdx = 0;
    let finishedChains = 0;
    const runChainWorker = async (): Promise<void> => {
      while (nextChainIdx < orderedChains.length) {
        if (Date.now() >= deadlineAt) break;
        const chain = orderedChains[nextChainIdx++];
        const remainingChains = Math.max(1, orderedChains.length - finishedChains);
        const remainingMs = deadlineAt - Date.now();
        // Parallel workers share the same pool, so one worker's slice is scaled by the worker count
        const workers = Math.min(PARALLEL, remainingChains);
        const sliceMs = Math.max(MIN_SLICE_MS, Math.floor((remainingMs * workers) / remainingChains));
        const chainDeadline = Math.min(deadlineAt, Date.now() + sliceMs);
        const t0 = Date.now();
        const cfg = storeConfigs.get(chain.id);
        const r = await fetchChainPrices(chain.id, productSlice, {
          delayMs: cfg?.delayMs ?? 150,
          maxRequests: Math.min(cfg?.maxRequests ?? PRODUCTS_PER_CHAIN_LIMIT, PRODUCTS_PER_CHAIN_LIMIT * 2),
          hostOverride: hostFor(chain.id) ?? undefined,
          scraper: cfg?.scraper ?? DEFAULT_SCRAPERS[chain.id] ?? 'vtex',
          scraperOptions: cfg?.options ?? {},
          deadlineAt: chainDeadline,
        });
        finishedChains++;
        chainFetches.set(chain.id, r);
        chainDurations.set(chain.id, Date.now() - t0);
        await saveChainPrices(chain.id, r.prices, r.rejections);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, orderedChains.length) }, () => runChainWorker()));
    const deadlineReached = Date.now() >= deadlineAt;

    // 7. Recompute product aggregates only for products that received real prices
    // (skipped when the deadline is already reached: the run must still close with time to spare)
    const updatedProductIds = new Set(allScraped.map((s) => s.productId));
    const chainNameById = new Map((chains as Chain[]).map((c) => [c.id, c.name]));
    const aggregateDeadline = startedAtMs + SCAN_DEADLINE_MS + 30_000;
    for (const product of productSlice) {
      if (!updatedProductIds.has(product.id)) continue;
      if (Date.now() >= aggregateDeadline) {
        closeState.summaryParts.push('agregados de produtos parcialmente atualizados (tempo limite)');
        break;
      }
      const { data: prices } = await supabase
        .from('chain_prices')
        .select('price, chain_id')
        .eq('product_id', product.id)
        .eq('in_stock', true);
      if (!prices || prices.length === 0) continue;

      const values = prices.map((p) => Number(p.price));
      const avg = values.reduce((s, v) => s + v, 0) / values.length;
      const min = Math.min(...values);
      const max = Math.max(...values);
      const cheapest = prices.find((p) => Number(p.price) === min);
      const priciest = prices.find((p) => Number(p.price) === max);
      const oldAvg = product.avg_price ?? avg;
      const weeklyChange = oldAvg > 0 ? ((avg - oldAvg) / oldAvg) * 100 : 0;

      await supabase
        .from('products')
        .update({
          avg_price: Math.round(avg * 100) / 100,
          min_price: Math.round(min * 100) / 100,
          max_price: Math.round(max * 100) / 100,
          price_spread: Math.round((max - min) * 100) / 100,
          cheapest_chain: cheapest ? (chainNameById.get(cheapest.chain_id) ?? null) : null,
          most_expensive_chain: priciest ? (chainNameById.get(priciest.chain_id) ?? null) : null,
          weekly_change: Math.round(weeklyChange * 100) / 100,
          last_updated: now,
        })
        .eq('id', product.id);
    }

    // 8. Inflation is NOT recalculated by this function. The nightly database job
    // ('inflation-refresh-nightly', public.cron_refresh_inflation()) refreshes the weekly series and the
    // KPI cache. avg_inflation stays NULL in scan_runs.
    const avgInflation: number | null = null;
    const metricsError: string | null = null;
    closeState.avgInflation = avgInflation;
    closeState.metricsError = metricsError;

    // 9. Per-chain results (honest status: no data => warning/error, never fake)
    const chainStats = new Map<string, { count: number; sum: number; changes: number }>();
    for (const row of upsertBatch) {
      const savedForChain = savedByChain.get(row.chain_id) ?? 0;
      if (savedForChain === 0) continue; // not persisted => not counted as saved
      let s = chainStats.get(row.chain_id) ?? { count: 0, sum: 0, changes: 0 };
      s.count += 1;
      s.sum += row.price;
      const old = existingPriceMap.get(`${row.product_id}:${row.chain_id}`);
      if (old !== undefined && Math.abs(old - row.price) > 0.01) s.changes += 1;
      chainStats.set(row.chain_id, s);
    }

    const finishedIso = new Date().toISOString();
    const chainResultRows = (chains as Chain[]).map((chain) => {
      let s = chainStats.get(chain.id);
      const fetched = chainFetches.get(chain.id);
      const found = s?.count ?? 0;
      const coverage =
        productSlice.length > 0 ? Math.min(100, Math.round((found / productSlice.length) * 10000) / 100) : 0;
      const attempted = fetched ? productSlice.length : 0;
      const matchedCount = fetched?.prices.length ?? 0;
      // No chain is "ok" with zero prices: only found > 0 is success
      const status: 'success' | 'warning' | 'error' =
        found > 0 ? 'success' : fetched && (fetched.blocked || fetched.failures > 0) ? 'error' : 'warning';
      const hasScraped = (fetched?.prices.length ?? 0) > 0;
      const failureKind: string | null =
        found > 0 && fetched?.failureKind !== 'budget'
          ? null
          : !fetched
            ? deadlineReached
              ? 'budget' :'not_configured'
            : hasScraped && found === 0
              ? 'save_error'
              : (fetched.failureKind ?? (fetched.failures > 0 ? 'unknown' : 'no_match'));
      const errorMessage: string | null =
        found > 0 && failureKind === null
          ? null
          : !fetched && failureKind === 'budget' ?'Rede não processada: tempo limite do lote esgotado antes de chegar nela'
            : failureKind === 'budget' ?'Rede parcialmente processada: tempo limite do lote esgotado'
              : failureKind === 'save_error'
                ? `Preços raspados mas não gravados: ${daySaveErrors[0] ?? 'erro desconhecido'}`
                : (fetched?.error ??
                  (STORE_CATALOGS[chain.id]
                    ? 'Nenhum produto encontrado no catálogo da loja neste lote'
                    : 'Sem catálogo online público configurado para esta rede'));
      // Per-chain strict-matching rejections (stored in the existing error_message column, no new column)
      const rej = fetched?.rejections;
      const rejTotal = rej ? rej.brand + rej.pack + rej.oneItem + rej.eanConflict : 0;
      const rejText = rej && rejTotal > 0 ? formatRejections(rej) : null;
      const errorMessageWithRej: string | null = rejText
        ? [errorMessage, rejText].filter(Boolean).join(' | ').slice(0, 1000)
        : errorMessage;
      return {
        run_id: runId,
        chain_id: chain.id,
        chain_name: chain.name,
        result_status: status,
        data_source: 'live',
        products_found: found,
        products_attempted: attempted,
        products_matched: matchedCount,
        prices_saved: found,
        products_skipped: Math.max(0, attempted - matchedCount),
        price_changes: s?.changes ?? 0,
        avg_price: s && s.count > 0 ? Math.round((s.sum / s.count) * 100) / 100 : null,
        coverage_rate: coverage,
        duration_ms: chainDurations.get(chain.id) ?? 0,
        retry_count: fetched?.retries ?? 0,
        failed_requests: fetched?.failures ?? 0,
        failure_kind: failureKind,
        error_message: errorMessageWithRej,
        started_at: new Date(startedAtMs).toISOString(),
        finished_at: finishedIso,
      };
    });

    const { error: chainResultsError } = await supabase
      .from('scan_chain_results')
      .upsert(chainResultRows, { onConflict: 'run_id,chain_id' });
    if (chainResultsError) console.error('scan_chain_results upsert error:', chainResultsError.message);

    // 10. Honest summary of the chains (complete / partial / blocked / 5xx / no price) -> error_summary
    const successfulChains = chainResultRows.filter((r) => r.result_status === 'success').length;
    const failedChains = chainResultRows.filter((r) => r.result_status === 'error').length;
    const totalRetries = chainResultRows.reduce((s, r) => s + (r.retry_count ?? 0), 0);
    const kindOf = (r: (typeof chainResultRows)[number]) => r.failure_kind as string | null;
    const nPartial = chainResultRows.filter((r) => r.products_found > 0 && kindOf(r) === 'budget').length;
    const nComplete = chainResultRows.filter((r) => r.products_found > 0 && kindOf(r) !== 'budget').length;
    const nBlocked = chainResultRows.filter((r) => kindOf(r) === 'blocked').length;
    const n5xx = chainResultRows.filter(
      (r) => kindOf(r) === 'network' && /HTTP\s?5\d\d|indispon/i.test(String(r.error_message ?? ''))
    ).length;
    const nNoPrice = chainResultRows.filter((r) => r.products_found === 0).length;
    closeState.chainsWithData = successfulChains;
    closeState.chainsFailed = failedChains;
    closeState.totalRetries = totalRetries;
    closeState.summaryParts.unshift(
      `redes: ${nComplete} completas, ${nPartial} parciais, ${nBlocked} bloqueadas (403/429), ${n5xx} com erro 5xx, ${nNoPrice} sem preço`
    );
    if (deadlineReached) closeState.summaryParts.push('tempo limite do lote atingido (SCAN_DEADLINE_MS)');

    // Strict-matching rejections per chain (brand / pack size / one store item / EAN conflict)
    {
      const perChain: string[] = [];
      const tot = emptyRejections();
      for (const chain of chains as Chain[]) {
        const rj = chainFetches.get(chain.id)?.rejections;
        if (!rj || rj.brand + rj.pack + rj.oneItem + rj.eanConflict === 0) continue;
        tot.brand += rj.brand;
        tot.pack += rj.pack;
        tot.oneItem += rj.oneItem;
        tot.eanConflict += rj.eanConflict;
        perChain.push(`${chain.name}: ${formatRejections(rj)}`);
      }
      if (perChain.length > 0) {
        closeState.rejectionSummary = `candidatos rejeitados (total ${formatRejections(tot)}); por rede - ${perChain.join('; ')}`;
      }
    }

    // 11. Chain status (only chains that actually returned data get a fresh last_scan)
    for (const row of chainResultRows) {
      if (Date.now() >= startedAtMs + SCAN_DEADLINE_MS + 40_000) break; // keep time to close the run
      const update: Record<string, unknown> = {
        scan_status: row.result_status,
        coverage_rate: row.coverage_rate,
        updated_at: now,
      };
      if (row.products_found > 0) update.last_scan = now;
      await supabase.from('supermarket_chains').update(update).eq('id', row.chain_id);
    }

    // 12. Close the run (also guaranteed by `finally` below)
    const closed = await closeRun();
    runClosed = true;

    return new Response(
      JSON.stringify({
        success: true,
        runId,
        runStatus: closed.runStatus,
        chunkIndex,
        totalChunks: TOTAL_CHUNKS,
        productsInChunk: productSlice.length,
        totalProducts,
        chainsScanned: chains.length,
        chainsWithData: successfulChains,
        pricesUpdated: daySavedRows,
        priceChanges,
        deadlineReached,
        avgInflation: avgInflation === null ? null : Math.round(avgInflation * 100) / 100,
        source: 'store-catalogs',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );
  } catch (err) {
    fatalError = String(err instanceof Error ? err.message : err);
    console.error('daily-price-scan fatal error:', fatalError);
    return new Response(JSON.stringify({ success: false, error: fatalError }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  } finally {
    // Always close the run: whatever happened (exception, nothing saved, deadline), it is never left 'running'
    if (runRegistered && !runClosed) {
      try {
        await closeRun();
      } catch (e) {
        console.error('scan_runs close in finally failed:', (e as Error).message);
      }
    }
  }
});

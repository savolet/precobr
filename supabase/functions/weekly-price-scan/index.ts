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

// Per-chain counters of candidates rejected by the strict matching rules
interface MatchRejections {
  brand: number; // candidate does not contain the product's brand
  pack: number; // pack size / unit missing or different
  oneItem: number; // same store item already won by another catalog product in this chain
  eanConflict: number; // exact-EAN hit that failed brand / pack / similarity ("rejeitado_ean_conflito")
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
  failureKind?: string;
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

// Per-request timeout (was 10 s / 12 s). A slow store must never eat the whole scan budget.
const REQUEST_TIMEOUT_MS = 6000;
// Absolute scraping deadline counted from the function start; the platform kills the function at ~150 s
const SCAN_DEADLINE_MS = 90_000;
// A chain is abandoned after this many consecutive failures (was 5)
const MAX_CONSECUTIVE_FAILURES = 3;
// 1 attempt + at most 1 retry, only for transient network errors
const MAX_ATTEMPTS_PER_REQUEST = 2;
// A 'running' row older than this is a dead run: it must not block a new one
const STALE_RUN_MS = 10 * 60 * 1000;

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
    let unit: 'g' | 'ml' | 'un';
    let amount: number;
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
  // Brand returned by the store for this item, when it returns one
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

  // Marks the chain as partially processed because the deadline was reached
  const hitDeadline = (): boolean => {
    if (Date.now() < deadlineAt) return false;
    result.failureKind = 'budget';
    result.error = 'Rede parcialmente processada: tempo limite do lote esgotado';
    return true;
  };
  const tooManyFailures = (): boolean => {
    if (consecutiveFailures < MAX_CONSECUTIVE_FAILURES) return false;
    result.error = result.error ?? 'Muitas falhas consecutivas – varredura da rede interrompida';
    result.failureKind = result.failureKind ?? 'network';
    return true;
  };
  // Returns true when the chain must stop (blocked / 404)
  const handleFailure = (err: unknown): boolean => {
    result.failures++;
    consecutiveFailures++;
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith('BLOCKED')) {
      result.blocked = true;
      result.failureKind = 'blocked';
      result.error = `Loja bloqueou o acesso automatizado (${msg.replace('BLOCKED:', 'HTTP ')})`;
      return true;
    }
    if (msg === 'NOT_FOUND:404') {
      result.failureKind = 'not_configured';
      result.error = 'Catálogo online não encontrado (HTTP 404): rede sem catálogo público configurado';
      return true;
    }
    result.failureKind = result.failureKind ?? classifyFailure(msg);
    result.error = result.error ?? (/HTTP5\d\d/.test(msg) ? `Loja indisponível (${msg.replace('HTTP', 'HTTP ')})` : msg);
    return false;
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
        if (handleFailure(err)) break;
      }
    }
    result.prices = enforceOneStoreItem(matchedScored, result.rejections);
    return result;
  }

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
      if (handleFailure(err)) break;
    }
  }

  result.prices = enforceOneStoreItem(matchedScored, result.rejections);
  return result;
}

// Transient failures (timeouts, dropped connections) are retried ONCE, never past the deadline.
// BLOCKED (401/403/429), HTTP 5xx and 404 are never retried.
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
      const transient = (kind === 'timeout' || kind === 'network') && !/HTTP5\d\d/.test(msg);
      if (!transient || i === attempts - 1 || Date.now() + backoffMs * (i + 1) >= deadlineAt) throw err;
      result.retries++;
      await sleepUntil(backoffMs * (i + 1), deadlineAt);
    }
  }
  throw lastErr;
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface ProductRow {
  id: string;
  name: string;
  brand: string | null;
  ean: string | null;
  category: string | null;
  avg_price: number | null;
}

interface ChainRow {
  id: string;
  name: string;
}

// Products scanned per chain in one weekly run (keeps run inside time limit)
const MAX_PRODUCTS_PER_CHAIN = 25;
const PARALLEL_CHAINS = 6;

// ─── Cesta Básica item → keyword mapping ──────────────────────────────────────

interface CestaItemMapping {
  itemId: string;
  keywords: string[];
  minPrice: number;
  maxPrice: number;
}

const CESTA_ITEM_MAPPINGS: CestaItemMapping[] = [
  { itemId: 'cb-arroz', keywords: ['arroz'], minPrice: 5, maxPrice: 60 },
  { itemId: 'cb-feijao', keywords: ['feijão', 'feijao'], minPrice: 4, maxPrice: 40 },
  { itemId: 'cb-farinha', keywords: ['farinha', 'trigo'], minPrice: 3, maxPrice: 25 },
  { itemId: 'cb-acucar', keywords: ['açúcar', 'acucar'], minPrice: 3, maxPrice: 25 },
  { itemId: 'cb-oleo', keywords: ['óleo', 'oleo', 'soja'], minPrice: 3, maxPrice: 20 },
  { itemId: 'cb-manteiga', keywords: ['manteiga'], minPrice: 5, maxPrice: 40 },
  { itemId: 'cb-leite', keywords: ['leite'], minPrice: 4, maxPrice: 50 },
  { itemId: 'cb-cafe', keywords: ['café', 'cafe'], minPrice: 8, maxPrice: 60 },
  { itemId: 'cb-banana', keywords: ['banana'], minPrice: 3, maxPrice: 30 },
  { itemId: 'cb-batata', keywords: ['batata'], minPrice: 4, maxPrice: 40 },
  { itemId: 'cb-tomate', keywords: ['tomate'], minPrice: 4, maxPrice: 50 },
  { itemId: 'cb-pao', keywords: ['pão', 'pao', 'francês'], minPrice: 5, maxPrice: 50 },
  { itemId: 'cb-carne', keywords: ['carne', 'contrafilé', 'bovina'], minPrice: 20, maxPrice: 200 },
];

function matchProductToCestaItem(productName: string, price: number): CestaItemMapping | null {
  const nameLower = productName.toLowerCase();
  for (const mapping of CESTA_ITEM_MAPPINGS) {
    if (mapping.keywords.some((kw) => nameLower.includes(kw)) && price >= mapping.minPrice && price <= mapping.maxPrice) {
      return mapping;
    }
  }
  return null;
}

// cesta_basica_chain_prices uses short chain ids
const SCAN_TO_CESTA_CHAIN_MAP: Record<string, string> = {
  'chain-carrefour': 'carrefour',
  'chain-assai': 'assai',
  'chain-gpa': 'gpa',
  'chain-mateus': 'mateus',
  'chain-atacadao': 'atacadao',
};

async function updateCestaBasicaChainPrices(
  supabase: ReturnType<typeof createClient>,
  prices: StorePrice[],
  productNames: Map<string, string>
): Promise<void> {
  const now = new Date().toISOString();
  const byChainItem: Record<string, Record<string, number[]>> = {};

  for (const p of prices) {
    const cestaChain = SCAN_TO_CESTA_CHAIN_MAP[p.chainId];
    if (!cestaChain || !p.inStock) continue;
    const mapping = matchProductToCestaItem(productNames.get(p.productId) ?? p.matchedName, p.price);
    if (!mapping) continue;
    byChainItem[cestaChain] ??= {};
    byChainItem[cestaChain][mapping.itemId] ??= [];
    byChainItem[cestaChain][mapping.itemId].push(p.price);
  }

  for (const [cestaChain, items] of Object.entries(byChainItem)) {
    for (const [itemId, list] of Object.entries(items)) {
      const sorted = [...list].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const { data: existing } = await supabase
        .from('cesta_basica_chain_prices')
        .select('price, price_prev_month, price_prev_year')
        .eq('item_id', itemId)
        .eq('chain_id', cestaChain)
        .maybeSingle();

      await supabase.from('cesta_basica_chain_prices').upsert(
        {
          item_id: itemId,
          chain_id: cestaChain,
          price: median,
          price_prev_month: existing?.price ?? existing?.price_prev_month ?? null,
          price_prev_year: existing?.price_prev_year ?? existing?.price ?? null,
          in_stock: true,
          scanned_at: now,
        },
        { onConflict: 'item_id,chain_id' }
      );
    }
  }
}

// ─── Price thresholds ─────────────────────────────────────────────────────────

async function checkPriceThresholds(
  supabase: ReturnType<typeof createClient>,
  scraped: StorePrice[],
  previous: Map<string, number>,
  products: Map<string, ProductRow>,
  chainNames: Map<string, string>
): Promise<void> {
  try {
    const { data: thresholds } = await supabase.from('price_thresholds').select('*').eq('active', true);
    if (!thresholds || thresholds.length === 0) return;

    const alerts: Array<Record<string, unknown>> = [];
    // General inflation: mean % change across every item with a previous price in this scan
    // (decreases included, so it is a real average and not only the increases).
    let pctSum = 0;
    let pctCount = 0;
    for (const sp of scraped) {
      const product = products.get(sp.productId);
      const oldPrice = previous.get(`${sp.productId}::${sp.chainId}`);
      if (!product || !oldPrice || oldPrice <= 0) continue;

      const changePct = ((sp.price - oldPrice) / oldPrice) * 100;
      const changeBrl = sp.price - oldPrice;
      pctSum += changePct;
      pctCount += 1;
      if (changePct <= 0) continue;

      for (const t of thresholds) {
        const matches =
          (t.target_type === 'product' && t.product_id === product.id) ||
          (t.target_type === 'category' &&
            t.category &&
            product.category &&
            product.category.toLowerCase() === String(t.category).toLowerCase());
        if (!matches) continue;

        const breached =
          t.threshold_type === 'pct' ? changePct >= Number(t.threshold_value) : changeBrl >= Number(t.threshold_value);
        if (!breached) continue;

        alerts.push({
          threshold_id: t.id,
          product_id: product.id,
          product_name: product.name,
          chain_id: sp.chainId,
          chain_name: chainNames.get(sp.chainId) ?? null,
          old_price: oldPrice,
          new_price: sp.price,
          change_pct: Math.round(changePct * 100) / 100,
          change_brl: Math.round(changeBrl * 100) / 100,
          threshold_type: t.threshold_type,
          threshold_value: Number(t.threshold_value),
          dismissed: false,
        });
      }
    }

    if (pctCount >= 30) {
      const avgPct = pctSum / pctCount;
      for (const t of thresholds) {
        if (t.target_type !== 'inflation' || t.threshold_type !== 'pct') continue;
        if (avgPct < Number(t.threshold_value)) continue;
        alerts.push({
          threshold_id: t.id,
          product_id: null,
          product_name: 'Inflação geral',
          chain_id: null,
          chain_name: null,
          old_price: null,
          new_price: 0,
          change_pct: Math.round(avgPct * 100) / 100,
          change_brl: null,
          threshold_type: 'pct',
          threshold_value: Number(t.threshold_value),
          dismissed: false,
        });
      }
    }

    if (alerts.length > 0) {
      const seen = new Set<string>();
      const deduped = alerts.filter((a) => {
        const key = `${a.threshold_id}::${a.product_id}::${a.chain_id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      await supabase.from('threshold_alerts').insert(deduped);
    }
  } catch (e) {
    console.error('checkPriceThresholds error:', e);
  }
}

// ─── Edge Function Handler ────────────────────────────────────────────────────

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-scan-secret',
};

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
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Tracks the run once it is registered, so a crash still closes it as "failed" with a reason
  let crashTracker: { close: (reason: string) => Promise<void> } | null = null;

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    // No service-role key: all reads/writes run as an admin session (caller JWT or scanner user) through RLS
    const callerAuth = req.headers.get('Authorization') ?? '';
    let supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: callerAuth } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const isManual = body?.manual === true;
    const providedSecret = req.headers.get('x-scan-secret') ?? '';
    const cronSecret = Deno.env.get('SCAN_CRON_SECRET') ?? '';
    const cronStyleRequest = body?.source === 'cron' || providedSecret.length > 0;

    // SECURITY: verify the secret BEFORE any side effect (no sign-in, no database access).
    // isCronCall is derived ONLY from a valid secret, never from body.source.
    if (cronStyleRequest) {
      const secretOk = cronSecret.length > 0 && timingSafeEqual(providedSecret, cronSecret);
      if (!secretOk) {
        console.error(
          cronSecret.length === 0
            ? 'weekly-price-scan: cron rejeitado (SCAN_CRON_SECRET não configurado)'
            : 'weekly-price-scan: cron rejeitado (X-Scan-Secret ausente ou inválido)'
        );
        return new Response(JSON.stringify({ error: 'Não autorizado' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }
    const isCronCall = cronStyleRequest;

    const jsonRes = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    // Audit row for skipped/error attempts (never a silent success)
    const logRun = async (
      client: ReturnType<typeof createClient>,
      status: 'skipped' | 'error',
      reason: string
    ) => {
      const nowIso = new Date().toISOString();
      try {
        await client.from('scan_runs').insert({
          id: `scan-auto-${status}-${nowIso.replace(/[:.]/g, '-').slice(0, 23)}-${Math.floor(Math.random() * 1000)}`,
          run_date: nowIso.slice(0, 10),
          run_time: nowIso.slice(11, 16),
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

    let callerUser: { id: string; email?: string | null } | null = null;

    if (isCronCall) {
      // Secret already verified above: only now sign in the dedicated scanner user (role admin)
      const scanEmail = Deno.env.get('SCAN_USER_EMAIL') ?? '';
      const scanPassword = Deno.env.get('SCAN_USER_PASSWORD') ?? '';

      let scannerClient: ReturnType<typeof createClient> | null = null;
      let scannerError: string | null = null;
      if (!scanEmail || !scanPassword) {
        scannerError = 'Usuário de serviço não configurado (SCAN_USER_EMAIL / SCAN_USER_PASSWORD ausentes)';
      } else {
        const anon = createClient(supabaseUrl, supabaseAnonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { data, error } = await anon.auth.signInWithPassword({ email: scanEmail, password: scanPassword });
        if (error || !data.session || !data.user) {
          scannerError = `Falha ao autenticar o usuário de serviço: ${error?.message ?? 'sem sessão'}`;
        } else {
          scannerClient = createClient(supabaseUrl, supabaseAnonKey, {
            global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
            auth: { autoRefreshToken: false, persistSession: false },
          });
          callerUser = { id: data.user.id, email: data.user.email };
        }
      }

      if (!scannerClient || !callerUser) {
        const reason = scannerError ?? 'Falha ao autenticar o usuário de serviço';
        console.error('weekly-price-scan:', reason);
        return jsonRes({ error: reason }, 500);
      }
      supabase = scannerClient;
    } else {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      callerUser = user;
      if (!callerUser) {
        return jsonRes({ error: 'Não autenticado: faça login como Admin/Master Admin' }, 401);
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
        return jsonRes({ error: reason }, 403);
      }
    }

    // Dead runs ('running' for more than 10 min) are closed first, so they never block this run
    try {
      const { error: staleErr } = await supabase.rpc('close_stale_scan_runs');
      if (staleErr) console.error('close_stale_scan_runs error:', staleErr.message);
    } catch (e) {
      console.error('close_stale_scan_runs failed:', (e as Error).message);
    }

    const {
      data: config,
      error: configError,
    } = await supabase
      .from('scan_config')
      .select('scan_day, scan_hour, max_concurrent, retry_on_error, notify_on_complete')
      .eq('id', 1)
      .maybeSingle();

    if (configError || !config) {
      return jsonRes({ error: 'Failed to load scan config', details: configError?.message }, 500);
    }

    // ── Cron guard ────────────────────────────────────────────────────────────
    if (!isManual) {
      const nowUtc = new Date();
      if (nowUtc.getUTCDay() !== config.scan_day || nowUtc.getUTCHours() !== config.scan_hour) {
        return jsonRes({
          skipped: true,
          reason: `Not the scheduled time. Configured: day=${config.scan_day} hour=${config.scan_hour}, Current: day=${nowUtc.getUTCDay()} hour=${nowUtc.getUTCHours()}`,
        }, 200);
      }
    }

    // ── Duplicate-run guard ───────────────────────────────────────────────────
    // Blocks a second automatic run on the same day when one is already running or has finished
    // with usable data (completed/partial). A failed run does NOT block: it may be retried.
    // Re-running is data-safe anyway: chain_prices is upserted by (product_id, chain_id).
    const today = new Date().toISOString().split('T')[0];
    const { data: existingRuns } = await supabase
      .from('scan_runs')
      .select('id, run_status, created_at')
      .eq('run_date', today)
      .like('id', 'scan-auto-%')
      .in('run_status', ['running', 'completed', 'partial'])
      .order('created_at', { ascending: false })
      .limit(5);
    const staleCutoff = Date.now() - STALE_RUN_MS;
    const existingRun = (existingRuns ?? []).find(
      (r) => r.run_status !== 'running' || new Date(String(r.created_at)).getTime() > staleCutoff
    );

    if (existingRun && !isManual) {
      const reason = `Varredura semanal já executada hoje (${existingRun.id}); nova execução ignorada`;
      await logRun(supabase, 'skipped', reason);
      return jsonRes({ skipped: true, reason, existing_run_id: existingRun.id }, 200);
    }

    // ── Chains and products ───────────────────────────────────────────────────
    const { data: chainsData, error: chainsError } = await supabase
      .from('supermarket_chains')
      .select('id, name')
      .eq('enabled', true);

    if (chainsError) {
      return jsonRes({ error: 'Failed to load chains', details: chainsError.message }, 500);
    }
    const enabledChains = (chainsData ?? []) as ChainRow[];
    const chainNames = new Map(enabledChains.map((c) => [c.id, c.name]));

    // Products with an EAN are matched exactly; rotate through the catalogue weekly.
    // PostgREST caps one response at 1000 rows: page through the whole catalogue.
    const allProducts: ProductRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page } = await supabase
        .from('products')
        .select('id, name, brand, ean, category, avg_price')
        .neq('product_status', 'archived')
        .order('id')
        .range(from, from + 999);
      allProducts.push(...((page ?? []) as ProductRow[]));
      if (!page || page.length < 1000) break;
    }
    const weekIndex = Math.floor(Date.now() / (7 * 86400000));
    const offset = allProducts.length > 0 ? (weekIndex * MAX_PRODUCTS_PER_CHAIN) % allProducts.length : 0;
    const rotated = [...allProducts.slice(offset), ...allProducts.slice(0, offset)];
    const productBatch = rotated.slice(0, MAX_PRODUCTS_PER_CHAIN);
    const productById = new Map(allProducts.map((p) => [p.id, p]));

    const now = new Date();
    const runId = `scan-auto-${now.toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
    const runDate = now.toISOString().split('T')[0];
    const runTime = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
    const scanStartedAtMs = now.getTime();

    const { error: insertError } = await supabase.from('scan_runs').insert({
      id: runId,
      run_date: runDate,
      run_time: runTime,
      chains_scanned: enabledChains.length,
      products_found: 0,
      new_products: 0,
      price_changes: 0,
      avg_inflation: null,
      run_status: 'running',
      started_at: now.toISOString(),
      products_attempted: productBatch.length,
      triggered_by: isManual ? 'manual' : 'cron',
    });
    if (insertError) {
      return jsonRes({ error: 'Failed to create scan run', details: insertError.message }, 500);
    }
    crashTracker = {
      close: async (reason: string) => {
        const endMs = Date.now();
        await supabase
          .from('scan_runs')
          .update({
            run_status: 'failed',
            finished_at: new Date(endMs).toISOString(),
            duration_ms: endMs - scanStartedAtMs,
            error_summary: reason.slice(0, 500),
          })
          .eq('id', runId)
          .eq('run_status', 'running');
      },
    };

    // ── Fetch prices straight from each chain's own store ─────────────────────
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
          maxRequests: Number(row.max_requests ?? 120),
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
    const scannable = enabledChains.filter((c) => hostFor(c.id));
    const fetches = new Map<string, Awaited<ReturnType<typeof fetchChainPrices>>>();
    const durations = new Map<string, number>();
    const scannedAt = new Date().toISOString();
    // Absolute deadline counted from the function start (platform kills the function at ~150 s)
    const deadlineAt = functionStartedAtMs + SCAN_DEADLINE_MS;

    // Previous prices for the batch's products (change detection), loaded BEFORE scraping so each
    // chain can be saved as soon as it finishes
    const previous = new Map<string, number>();
    // Previous identity of each current row (to keep the same store_item_key when the EAN goes missing)
    const previousIdentity = new Map<string, { key: string | null; url: string | null }>();
    {
      const ids = productBatch.map((p) => p.id);
      if (ids.length > 0) {
        const { data: prevRows } = await supabase
          .from('chain_prices')
          .select('product_id, chain_id, price, store_item_key, url')
          .in('product_id', ids);
        for (const row of prevRows ?? []) {
          previous.set(`${row.product_id}::${row.chain_id}`, Number(row.price));
          previousIdentity.set(`${row.product_id}::${row.chain_id}`, {
            key: (row.store_item_key as string | null) ?? null,
            url: (row.url as string | null) ?? null,
          });
        }
      }
    }

    // INCREMENTAL SAVE: each chain's already-scraped prices are upserted (batches of 100) as soon as that
    // chain finishes. If the function is cut off, at most one group is lost, never everything.
    // Only real scraped prices are ever written.
    let priceChangesCount = 0;
    let savedRows = 0;
    const saveErrors: string[] = [];
    const scraped: StorePrice[] = [];
    const rows: Array<{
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
      // Cross-batch guard: a store item already held by ANOTHER catalog product in this chain (written by an
      // earlier batch or run) is not written again for a second product. The row owner keeps it.
      let prices = pricesIn;
      {
        const keyOf = (s: StorePrice) => buildStoreItemKey(s, previousIdentity.get(`${s.productId}::${s.chainId}`));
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
      const chainRows = prices.map((s) => {
        const old = previous.get(`${s.productId}::${s.chainId}`);
        let pct = 0;
        if (old && old > 0) {
          pct = Math.round(((s.price - old) / old) * 10000) / 100;
          if (Math.abs(s.price - old) / old > 0.005) priceChangesCount++;
        }
        return {
          product_id: s.productId,
          chain_id: s.chainId,
          price: s.price,
          in_stock: s.inStock,
          price_change: pct,
          url: s.url || null,
          scanned_at: scannedAt,
          store_item_key: buildStoreItemKey(s, previousIdentity.get(`${s.productId}::${s.chainId}`)),
          matched_name: s.matchedName || null,
          ean: s.storeEan,
        };
      });
      scraped.push(...prices);
      rows.push(...chainRows);
      for (let i = 0; i < chainRows.length; i += 100) {
        const slice = chainRows.slice(i, i + 100);
        const { error } = await supabase
          .from('chain_prices')
          .upsert(slice, { onConflict: 'product_id,chain_id', ignoreDuplicates: false });
        if (error) {
          console.error(`chain_prices upsert error (${chainId}):`, error.message);
          saveErrors.push(error.message);
        } else {
          savedRows += slice.length;
          savedByChain.set(chainId, (savedByChain.get(chainId) ?? 0) + slice.length);
        }
      }
      // A failure here never blocks the price save: it is only logged
      await saveEanMap(prices).catch((e) =>
        console.error('product_ean_map error:', e instanceof Error ? e.message : String(e))
      );
    };

    // Fair order: least recently priced chain first (chains with no price first). Ties are broken by a
    // rotation of (chunk index + day of year) modulo the number of chains; the weekly run has no chunk
    // index (0), so the rotation is the day of year. The order is never fixed.
    const lastPricedAt = new Map<string, number>();
    await Promise.all(
      scannable.map(async (c) => {
        const { data: latest } = await supabase
          .from('chain_prices')
          .select('scanned_at')
          .eq('chain_id', c.id)
          .order('scanned_at', { ascending: false })
          .limit(1);
        const ts = latest?.[0]?.scanned_at ? new Date(latest[0].scanned_at as string).getTime() : 0;
        lastPricedAt.set(c.id, Number.isFinite(ts) ? ts : 0);
      })
    );
    const todayUtc = new Date();
    const dayOfYear = Math.floor(
      (Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate()) -
        Date.UTC(todayUtc.getUTCFullYear(), 0, 0)) /
        86400000
    );
    const chainCount = Math.max(1, scannable.length);
    const rotation = (0 + dayOfYear) % chainCount;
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
        const workers = Math.min(PARALLEL_CHAINS, remainingChains);
        const sliceMs = Math.max(MIN_SLICE_MS, Math.floor((remainingMs * workers) / remainingChains));
        const chainDeadline = Math.min(deadlineAt, Date.now() + sliceMs);
        const t0 = Date.now();
        const cfg = storeConfigs.get(chain.id);
        const r = await fetchChainPrices(chain.id, productBatch, {
          delayMs: cfg?.delayMs ?? 150,
          maxRequests: Math.min(cfg?.maxRequests ?? MAX_PRODUCTS_PER_CHAIN, MAX_PRODUCTS_PER_CHAIN * 2),
          hostOverride: hostFor(chain.id) ?? undefined,
          scraper: cfg?.scraper ?? DEFAULT_SCRAPERS[chain.id] ?? 'vtex',
          scraperOptions: cfg?.options ?? {},
          deadlineAt: chainDeadline,
        });
        finishedChains++;
        fetches.set(chain.id, r);
        durations.set(chain.id, Date.now() - t0);
        await saveChainPrices(chain.id, r.prices, r.rejections);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL_CHAINS, orderedChains.length) }, () => runChainWorker())
    );
    const deadlineReached = Date.now() >= deadlineAt;

    // ── Refresh product aggregates for products that got real prices ──────────
    const touched = [...new Set(scraped.map((s) => s.productId))];
    const changeValues: number[] = [];
    for (const pid of touched) {
      // keep time to write results and close the run (deadline + 30 s at most)
      if (Date.now() >= functionStartedAtMs + SCAN_DEADLINE_MS + 30_000) break;
      const product = productById.get(pid);
      const { data: pr } = await supabase
        .from('chain_prices')
        .select('price, chain_id')
        .eq('product_id', pid)
        .eq('in_stock', true);
      if (!pr || pr.length === 0) continue;

      const values = pr.map((p) => Number(p.price));
      const avg = values.reduce((a, b) => a + b, 0) / values.length;
      const min = Math.min(...values);
      const max = Math.max(...values);
      const cheapest = pr.find((p) => Number(p.price) === min);
      const priciest = pr.find((p) => Number(p.price) === max);
      const oldAvg = product?.avg_price && product.avg_price > 0 ? product.avg_price : avg;
      const weekly = ((avg - oldAvg) / oldAvg) * 100;
      changeValues.push(weekly);

      await supabase
        .from('products')
        .update({
          avg_price: Math.round(avg * 100) / 100,
          min_price: Math.round(min * 100) / 100,
          max_price: Math.round(max * 100) / 100,
          price_spread: Math.round((max - min) * 100) / 100,
          cheapest_chain: cheapest ? (chainNames.get(cheapest.chain_id) ?? null) : null,
          most_expensive_chain: priciest ? (chainNames.get(priciest.chain_id) ?? null) : null,
          weekly_change: Math.round(weekly * 100) / 100,
          last_updated: scannedAt,
        })
        .eq('id', pid);
    }

    // ── Inflation is NOT recalculated by this function ──
    // The nightly database job ('inflation-refresh-nightly', public.cron_refresh_inflation()) refreshes
    // the weekly series and the KPI cache. avg_inflation stays NULL in scan_runs.
    const avgInflation: number | null = null;
    const metricsError: string | null = null;

    // ── Cesta básica + alerts ─────────────────────────────────────────────────
    const productNames = new Map(allProducts.map((p) => [p.id, p.name]));
    await updateCestaBasicaChainPrices(supabase, scraped, productNames);
    await checkPriceThresholds(supabase, scraped, previous, productById, chainNames);

    // ── Per-chain results (honest: no data => warning/error) ──────────────────
    const finishedIso = new Date().toISOString();
    const chainResultRows: Array<Record<string, unknown>> = [];
    let chainsWithData = 0;

    for (const chain of enabledChains) {
      const fetched = fetches.get(chain.id);
      const found = fetched?.prices ?? [];
      const hasData = found.length > 0;
      // Only prices that were actually PERSISTED count: no chain is "ok" with zero saved prices
      const hasSaved = (savedByChain.get(chain.id) ?? 0) > 0;
      if (hasSaved) chainsWithData++;

      const status: 'success' | 'warning' | 'error' = hasSaved ?'success'
        : fetched && (fetched.blocked || fetched.failures > 0)
          ? 'error' :'warning';
      const avgChain = hasData
        ? Math.round((found.reduce((s, p) => s + p.price, 0) / found.length) * 100) / 100
        : null;
      let changes = 0;
      for (const p of found) {
        const old = previous.get(`${p.productId}::${p.chainId}`);
        if (old && old > 0 && Math.abs(p.price - old) / old > 0.005) changes++;
      }
      const coverage =
        productBatch.length > 0 ? Math.min(100, Math.round((found.length / productBatch.length) * 10000) / 100) : 0;
      const attemptedCount = fetched ? productBatch.length : 0;
      const savedForChain = savedByChain.get(chain.id) ?? 0;
      const failureKind: string | null =
        savedForChain > 0 && fetched?.failureKind !== 'budget'
          ? null
          : !fetched
            ? deadlineReached
              ? 'budget' :'not_configured'
            : hasData && savedForChain === 0
              ? 'save_error'
              : (fetched.failureKind ?? (fetched.failures > 0 ? 'unknown' : 'no_match'));
      const errorMessage: string | null =
        savedForChain > 0 && failureKind === null
          ? null
          : !fetched && failureKind === 'budget' ?'Rede não processada: tempo limite do lote esgotado antes de chegar nela'
            : failureKind === 'budget' ?'Rede parcialmente processada: tempo limite do lote esgotado'
              : failureKind === 'save_error'
                ? `Preços raspados mas não gravados: ${saveErrors[0] ?? 'erro desconhecido'}`
                : (fetched?.error ??
                  (STORE_CATALOGS[chain.id]
                    ? 'Nenhum produto encontrado no catálogo da loja'
                    : 'Sem catálogo online público configurado para esta rede'));
      // Per-chain strict-matching rejections (stored in the existing error_message column, no new column)
      const rej = fetched?.rejections;
      const rejTotal = rej ? rej.brand + rej.pack + rej.oneItem + rej.eanConflict : 0;
      const rejText = rej && rejTotal > 0 ? formatRejections(rej) : null;
      const errorMessageWithRej: string | null = rejText
        ? [errorMessage, rejText].filter(Boolean).join(' | ').slice(0, 1000)
        : errorMessage;

      chainResultRows.push({
        run_id: runId,
        chain_id: chain.id,
        chain_name: chain.name,
        result_status: status,
        data_source: 'live',
        products_found: savedForChain,
        products_attempted: attemptedCount,
        products_matched: found.length,
        prices_saved: savedForChain,
        products_skipped: Math.max(0, attemptedCount - found.length),
        price_changes: changes,
        avg_price: avgChain,
        coverage_rate: coverage,
        duration_ms: durations.get(chain.id) ?? 0,
        retry_count: fetched?.retries ?? 0,
        failed_requests: fetched?.failures ?? 0,
        failure_kind: failureKind,
        error_message: errorMessageWithRej,
        started_at: now.toISOString(),
        finished_at: finishedIso,
      });

      const update: Record<string, unknown> = {
        scan_status: status,
        coverage_rate: coverage,
        updated_at: scannedAt,
      };
      if (hasSaved) update.last_scan = scannedAt;
      await supabase.from('supermarket_chains').update(update).eq('id', chain.id);
    }

    if (chainResultRows.length > 0) {
      const { error: resultsError } = await supabase
        .from('scan_chain_results')
        .upsert(chainResultRows, { onConflict: 'run_id,chain_id' });
      if (resultsError) console.error('scan_chain_results upsert error:', resultsError.message);
    }

    // ── Close the run ─────────────────────────────────────────────────────────
    if (savedRows > 0) {
      const { error: derivedError } = await supabase.rpc('refresh_scan_derived_data');
      if (derivedError) console.error('refresh_scan_derived_data error:', derivedError.message);
    }
    // Honest classification: "completed" only when EVERY enabled chain returned prices AND all were saved.
    const hadSaveErrors = saveErrors.length > 0 || savedRows < rows.length;
    const failedChainCount = chainResultRows.filter((r) => r.result_status === 'error').length;
    const totalRetries = chainResultRows.reduce((s, r) => s + Number(r.retry_count ?? 0), 0);
    const runStatus: 'completed' | 'partial' | 'failed' =
      rows.length === 0 || savedRows === 0
        ? 'failed'
        : chainsWithData < enabledChains.length || hadSaveErrors || deadlineReached
          ? 'partial' :'completed';
    const reasons: string[] = [];
    {
      const kindOf = (r: Record<string, unknown>) => (r.failure_kind as string | null) ?? null;
      const saved = (r: Record<string, unknown>) => Number(r.prices_saved ?? 0);
      const nPartial = chainResultRows.filter((r) => saved(r) > 0 && kindOf(r) === 'budget').length;
      const nComplete = chainResultRows.filter((r) => saved(r) > 0 && kindOf(r) !== 'budget').length;
      const nBlocked = chainResultRows.filter((r) => kindOf(r) === 'blocked').length;
      const n5xx = chainResultRows.filter(
        (r) => kindOf(r) === 'network' && /HTTP\s?5\d\d|indispon/i.test(String(r.error_message ?? ''))
      ).length;
      const nNoPrice = chainResultRows.filter((r) => saved(r) === 0).length;
      reasons.push(
        `redes: ${nComplete} completas, ${nPartial} parciais, ${nBlocked} bloqueadas (403/429), ${n5xx} com erro 5xx, ${nNoPrice} sem preço`
      );
    }
    if (deadlineReached) reasons.push('tempo limite do lote atingido (SCAN_DEADLINE_MS)');
    if (rows.length === 0 || savedRows === 0) reasons.unshift('Nenhum preço foi gravado');
    if (chainsWithData < enabledChains.length) {
      reasons.push(`${enabledChains.length - chainsWithData} de ${enabledChains.length} redes sem preços`);
    }
    if (failedChainCount > 0) reasons.push(`${failedChainCount} rede(s) com erro`);
    if (hadSaveErrors) reasons.push(`falha ao gravar ${rows.length - savedRows} preço(s): ${saveErrors[0] ?? 'erro desconhecido'}`);
    if (metricsError) reasons.push(`falha ao atualizar métricas de inflação: ${metricsError}`);
    // Strict-matching rejections per chain (brand / pack size / one store item / EAN conflict)
    let rejectionSummary: string | null = null;
    {
      const perChain: string[] = [];
      const tot = emptyRejections();
      for (const chain of enabledChains) {
        const rj = fetches.get(chain.id)?.rejections;
        if (!rj || rj.brand + rj.pack + rj.oneItem + rj.eanConflict === 0) continue;
        tot.brand += rj.brand;
        tot.pack += rj.pack;
        tot.oneItem += rj.oneItem;
        tot.eanConflict += rj.eanConflict;
        perChain.push(`${chain.name}: ${formatRejections(rj)}`);
      }
      if (perChain.length > 0) {
        rejectionSummary = `candidatos rejeitados (total ${formatRejections(tot)}); por rede - ${perChain.join('; ')}`;
        reasons.push(rejectionSummary);
      }
    }
    const finishedAtMs = Date.now();
    await supabase
      .from('scan_runs')
      .update({
        products_found: savedRows,
        new_products: 0,
        price_changes: priceChangesCount,
        avg_inflation: avgInflation,
        run_status: runStatus,
        finished_at: new Date(finishedAtMs).toISOString(),
        duration_ms: finishedAtMs - scanStartedAtMs,
        chains_with_data: chainsWithData,
        chains_failed: failedChainCount,
        prices_saved: savedRows,
        retry_count: totalRetries,
        coverage_rate:
          productBatch.length > 0 && enabledChains.length > 0
            ? Math.min(100, Math.round((savedRows / (productBatch.length * enabledChains.length)) * 10000) / 100)
            : 0,
        error_summary:
          runStatus === 'completed' && !metricsError && !rejectionSummary ? null : reasons.join('; ').slice(0, 1000),
      })
      .eq('id', runId);

    return jsonRes({
      success: true,
      run_id: runId,
      run_date: runDate,
      run_time: runTime,
      run_status: runStatus,
      chains_scanned: enabledChains.length,
      chains_with_data: chainsWithData,
      products_found: savedRows,
      prices_scraped: rows.length,
      save_errors: saveErrors.slice(0, 3),
      price_changes: priceChangesCount,
      avg_inflation: avgInflation,
      triggered_by: isManual ? 'manual' : 'cron',
      data_source: 'store-catalogs',
      sources: enabledChains.map((c) => ({
        source: c.name,
        products: fetches.get(c.id)?.prices.length ?? 0,
        success: (fetches.get(c.id)?.prices.length ?? 0) > 0,
        error: fetches.get(c.id)?.error ?? null,
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    try {
      await (crashTracker as { close: (reason: string) => Promise<void> } | null)?.close(message);
    } catch {
      /* best effort */
    }
    return new Response(JSON.stringify({ error: 'Unexpected error', details: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

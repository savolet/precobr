import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response>) => void; env: { get: (key: string) => string | undefined } };

// ─── Constants copied from daily-price-scan ───

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

// Per-request timeout (was 10 s / 12 s). A slow store must never eat the whole batch budget.
const REQUEST_TIMEOUT_MS = 6000;

// Absolute deadline for scraping, counted from the function start. The platform kills the function
// at ~150 s, so ~50 s remain to save, write results and close the run.
const SCAN_DEADLINE_MS = 90_000;

// ─── Discovery constants ───

const MIN_GAP_MS = 800;
const MAX_PAGES_PER_PATH = 5;
const PAGE_SIZE = 50;
const SORTS = ['OrderByNameASC', 'OrderByNameDESC', 'OrderByPriceASC'];
const DONE_WINDOW_DAYS = 7;
const TOTAL_CHUNKS = 16;
const MAX_CONSECUTIVE_NETWORK_FAILURES = 3;

const DISCOVERY_CHAINS = [
  'chain-zaffari',
  'chain-giassi',
  'chain-bistek',
  'chain-muffato',
  'chain-savegnago',
  'chain-supernosso-df',
  'chain-prezunic',
  'chain-oba',
  'chain-hortifruti',
  'chain-bretas-go',
  'chain-cencosud',
  'chain-gbarbosa-ba',
  'chain-atacadao',
];

const STORE_HOSTS: Record<string, string> = {
  'chain-zaffari': 'www.zaffari.com.br',
  'chain-giassi': 'www.giassi.com.br',
  'chain-bistek': 'www.bistek.com.br',
  'chain-muffato': 'www.supermuffato.com.br',
  'chain-savegnago': 'www.savegnago.com.br',
  'chain-supernosso-df': 'www.supernosso.com',
  'chain-prezunic': 'www.prezunic.com.br',
  'chain-oba': 'www.hortifruti.com.br',
  'chain-hortifruti': 'www.hortifruti.com.br',
  'chain-bretas-go': 'www.bretas.com.br',
  'chain-gbarbosa-ba': 'www.gbarbosa.com.br',
  'chain-cencosud': 'www.gbarbosa.com.br',
  'chain-atacadao': 'www.atacadao.com.br',
};

// ─── Helpers copied from daily-price-scan ───

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

// ─── Types ───

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

type CategoryGroup = 'mercearia' | 'laticinios_frios' | 'bebidas' | 'limpeza';
type RunStatus = 'ok' | 'http500' | 'budget' | 'blocked' | 'network';

interface DiscoveryChain {
  id: string;
  name: string;
  host: string;
}

interface CategoryNode {
  id: number | string;
  name: string;
  children?: CategoryNode[];
}

interface CategoryPath {
  categoryId: string;
  idPath: string;
  group: CategoryGroup;
}

interface VtexItem {
  itemId?: string;
  ean?: string;
}
interface VtexProduct {
  productId?: string;
  productName?: string;
  brand?: string;
  items?: VtexItem[];
}

interface ItemRow {
  ean: string;
  brand: string | null;
  name: string;
  size_value: number | null;
  size_unit: string | null;
  category_group: CategoryGroup;
  store_product_id: string;
  store_sku_id: string | null;
}

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

// ─── STEP 7: top category classification ───

const EXCLUDED_WORDS = [
  'higiene',
  'beleza',
  'perfum',
  'pet',
  'eletro',
  'bazar',
  'vestuario',
  'brinquedo',
  'hortifruti',
  'carne',
  'peixe',
  'padaria',
  'cerveja',
  'vinho',
  'destilado',
  'whisky',
  'vodka',
  'alcool',
];

function hasExcludedWord(normalized: string): boolean {
  return EXCLUDED_WORDS.some((w) => normalized.includes(w));
}

function classifyTopCategory(name: string): CategoryGroup | null {
  const n = normalize(name ?? '');
  if (!n) return null;
  if (hasExcludedWord(n)) return null;
  if (n.includes('mercearia')) return 'mercearia';
  if (n.includes('laticinio') || n.includes('frio') || n.includes('queijo') || n.includes('iogurte')) return 'laticinios_frios';
  if (n.includes('bebida') || n.includes('suco') || n.includes('refrigerante') || n.includes('agua')) return 'bebidas';
  if (n.includes('limpeza') || n.includes('lavanderia')) return 'limpeza';
  return null;
}

// ─── STEP 6: category tree ───

async function fetchCategoryTree(host: string): Promise<CategoryNode[]> {
  const url = `https://${host}/api/catalog_system/pub/category/tree/3`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (res.status === 401 || res.status === 403 || res.status === 429) throw new Error(`BLOCKED:${res.status}`);
  if (res.status >= 500) throw new Error(`HTTP${res.status}`);
  if (res.status === 404) throw new Error('NOT_FOUND:404');
  if (!res.ok) throw new Error(`HTTP${res.status}`);
  const data = await res.json().catch(() => null);
  return Array.isArray(data) ? (data as CategoryNode[]) : [];
}

// ─── STEP 8: paths ───

function buildPaths(tree: CategoryNode[]): CategoryPath[] {
  const out: CategoryPath[] = [];
  const walk = (node: CategoryNode, parentIds: string[], group: CategoryGroup): void => {
    const ids = [...parentIds, String(node.id)];
    out.push({ categoryId: String(node.id), idPath: ids.join('/'), group });
    for (const child of node.children ?? []) {
      // Skip descendants whose own name carries an excluded word (e.g. "Cerveja" under "Bebidas")
      if (hasExcludedWord(normalize(child.name ?? ''))) continue;
      walk(child, ids, group);
    }
  };
  for (const top of tree ?? []) {
    const group = classifyTopCategory(top.name);
    if (!group) continue;
    walk(top, [], group);
  }
  return out;
}

// ─── STEP 9: page fetch ───

async function fetchPage(host: string, idPath: string, sort: string, from: number): Promise<VtexProduct[]> {
  const url = `https://${host}/api/catalog_system/pub/products/search?fq=C:/${idPath}/&O=${sort}&_from=${from}&_to=${from + PAGE_SIZE - 1}`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (res.status === 401 || res.status === 403 || res.status === 429) throw new Error(`BLOCKED:${res.status}`);
  if (res.status >= 500) throw new Error(`HTTP${res.status}`);
  if (res.status === 404) throw new Error('NOT_FOUND:404');
  if (res.ok || res.status === 206) {
    const data = await res.json().catch(() => null);
    return Array.isArray(data) ? (data as VtexProduct[]) : [];
  }
  return [];
}

// ─── STEP 10: extract items ───

function extractItems(products: VtexProduct[], group: CategoryGroup): ItemRow[] {
  const byEan = new Map<string, ItemRow>();
  for (const p of products ?? []) {
    const name = (p.productName ?? '').trim();
    if (!name) continue;
    const brand = typeof p.brand === 'string' && p.brand.trim() ? p.brand.trim() : null;
    for (let i of p.items ?? []) {
      const ean = validGs1(i.ean);
      if (!ean || !/^(789|790)\d{10}$/.test(ean)) continue;
      if (byEan.has(ean)) continue;
      const size = extractPackSize(name);
      const skuRaw = String(i.itemId ?? '').trim();
      byEan.set(ean, {
        ean,
        brand,
        name,
        size_value: size?.amount ?? null,
        size_unit: size?.unit ?? null,
        category_group: group,
        store_product_id: String(p.productId ?? ''),
        store_sku_id: skuRaw ? skuRaw : null,
      });
    }
  }
  return [...byEan.values()];
}

// ─── STEP 11: save ───

async function saveItems(
  supabase: SupabaseClient,
  chainId: string,
  rows: ItemRow[]
): Promise<{ items: number; listings: number; errors: string[] }> {
  let items = 0;
  let listings = 0;
  const errors: string[] = [];
  for (let start = 0; start < rows.length; start += 100) {
    const batch = rows.slice(start, start + 100);
    const nowIso = new Date().toISOString();
    try {
      // Only these columns are sent: active, first_seen_at, source_chain_count, ibge_item_code and
      // legacy_product_id are never touched, so existing values stay.
      const itemPayload = batch.map((r) => ({
        ean: r.ean,
        brand: r.brand,
        name: r.name,
        size_value: r.size_value,
        size_unit: r.size_unit,
        category_group: r.category_group,
        last_seen_at: nowIso,
      }));
      const { error: itemErr } = await supabase.from('catalog_items').upsert(itemPayload, { onConflict: 'ean' });
      if (itemErr) {
        errors.push(`catalog_items: ${itemErr.message}`);
        continue;
      }
      items += batch.length;

      const { data: idRows, error: idErr } = await supabase
        .from('catalog_items')
        .select('id, ean')
        .in(
          'ean',
          batch.map((r) => r.ean)
        );
      if (idErr) {
        errors.push(`catalog_items select: ${idErr.message}`);
        continue;
      }
      const idByEan = new Map<string, number>();
      for (const r of (idRows ?? []) as Array<{ id: number; ean: string }>) idByEan.set(r.ean, r.id);

      const listingPayload = batch
        .filter((r) => idByEan.has(r.ean))
        .map((r) => ({
          catalog_item_id: idByEan.get(r.ean) as number,
          chain_id: chainId,
          store_product_id: r.store_product_id || null,
          store_sku_id: r.store_sku_id,
          last_seen_at: nowIso,
        }));
      if (listingPayload.length === 0) continue;
      const { error: listErr } = await supabase
        .from('catalog_item_listings')
        .upsert(listingPayload, { onConflict: 'catalog_item_id,chain_id' });
      if (listErr) {
        errors.push(`catalog_item_listings: ${listErr.message}`);
        continue;
      }
      listings += listingPayload.length;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { items, listings, errors };
}

// ─── STEP 12: already-done check ───

async function isPathDone(supabase: SupabaseClient, chainId: string, key: string): Promise<boolean> {
  const since = new Date(Date.now() - DONE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('catalog_discovery_runs')
    .select('id')
    .eq('chain_id', chainId)
    .eq('category', key)
    .in('status', ['ok', 'http500'])
    .gte('finished_at', since)
    .limit(1);
  if (error) {
    console.error('catalog-discovery: isPathDone error:', error.message);
    return false;
  }
  return (data ?? []).length > 0;
}

async function insertRun(
  supabase: SupabaseClient,
  row: {
    chain_id: string;
    category: string;
    started_at: string;
    pages_fetched: number;
    items_seen: number;
    items_with_valid_ean: number;
    status: RunStatus;
    error_summary: string | null;
  }
): Promise<void> {
  try {
    const { error } = await supabase
      .from('catalog_discovery_runs')
      .insert({ ...row, finished_at: new Date().toISOString() });
    if (error) console.error('catalog-discovery: run insert error:', error.message);
  } catch (e) {
    console.error('catalog-discovery: run insert failed:', (e as Error).message);
  }
}

// ─── STEP 13: run one path ───

interface PathResult {
  status: RunStatus;
  itemsWritten: number;
  listingsWritten: number;
}

async function runPath(
  supabase: SupabaseClient,
  chain: DiscoveryChain,
  path: CategoryPath,
  sort: string,
  deadlineAt: number
): Promise<PathResult> {
  const key = `${path.categoryId}|${sort}`;
  const startedAt = new Date().toISOString();
  let pagesFetched = 0;
  let itemsSeen = 0;
  let itemsValid = 0;
  let itemsWritten = 0;
  let listingsWritten = 0;
  let status: RunStatus = 'ok';
  const notes: string[] = [];

  for (let page = 0; page < MAX_PAGES_PER_PATH; page++) {
    if (Date.now() >= deadlineAt) {
      status = 'budget';
      break;
    }
    const from = page * PAGE_SIZE;
    let products: VtexProduct[];
    try {
      products = await fetchPage(chain.host, path.idPath, sort, from);
      pagesFetched++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('BLOCKED')) {
        status = 'blocked';
        notes.push(msg);
      } else if (/^HTTP5\d\d$/.test(msg)) {
        status = 'http500';
        notes.push(msg);
      } else {
        status = 'network';
        notes.push(msg);
      }
      break;
    }
    await sleepUntil(MIN_GAP_MS, deadlineAt);

    itemsSeen += products.length;
    const rows = extractItems(products, path.group);
    itemsValid += rows.length;
    if (rows.length > 0) {
      const saved = await saveItems(supabase, chain.id, rows);
      itemsWritten += saved.items;
      listingsWritten += saved.listings;
      if (saved.errors.length > 0) notes.push(...saved.errors.slice(0, 2));
    }

    if (products.length < PAGE_SIZE) break; // short or empty page = last page
  }

  await insertRun(supabase, {
    chain_id: chain.id,
    category: key,
    started_at: startedAt,
    pages_fetched: pagesFetched,
    items_seen: itemsSeen,
    items_with_valid_ean: itemsValid,
    status,
    error_summary: notes.length > 0 ? notes.join(' | ').slice(0, 500) : null,
  });

  return { status, itemsWritten, listingsWritten };
}

// ─── STEP 4: resolve chains ───

async function resolveChains(
  supabase: SupabaseClient,
  onlyChainId: string | null
): Promise<{ chains: DiscoveryChain[] } | { error: string }> {
  const { data: chainRows, error: chainErr } = await supabase
    .from('supermarket_chains')
    .select('id, name')
    .eq('enabled', true)
    .in('id', DISCOVERY_CHAINS);
  if (chainErr) return { error: `Falha ao ler redes: ${chainErr.message}` };
  const enabled = new Map<string, string>();
  for (const r of (chainRows ?? []) as Array<{ id: string; name: string }>) enabled.set(r.id, r.name);

  const { data: cfgRows } = await supabase
    .from('chain_store_configs')
    .select('chain_id, store_url, scraper_type, is_active');
  const cfgByChain = new Map<string, Record<string, unknown>>();
  for (const row of (cfgRows ?? []) as Array<Record<string, unknown>>) cfgByChain.set(String(row.chain_id), row);

  const seenHosts = new Set<string>();
  const chains: DiscoveryChain[] = [];
  for (const id of DISCOVERY_CHAINS) {
    if (!enabled.has(id)) continue;
    let host: string | null = null;
    const cfg = cfgByChain.get(id);
    if (cfg) {
      if (cfg.scraper_type === 'none' || cfg.is_active === false) continue;
      const raw = String(cfg.store_url ?? '').trim();
      host = raw ? raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '') : STORE_HOSTS[id] ?? null;
    } else {
      host = STORE_HOSTS[id] ?? null;
    }
    if (!host) continue;
    if (seenHosts.has(host)) continue;
    seenHosts.add(host);
    chains.push({ id, name: enabled.get(id) ?? id, host });
  }

  if (onlyChainId) {
    const one = chains.find((c) => c.id === onlyChainId);
    if (!one) return { error: 'Rede não participa da descoberta' };
    return { chains: [one] };
  }
  return { chains };
}

// ─── STEP 5: fair order ───

function dayOfYear(d: Date): number {
  let start = Date.UTC(d.getUTCFullYear(), 0, 0);
  return Math.floor((d.getTime() - start) / 86_400_000);
}

async function pickChainOrder(
  supabase: SupabaseClient,
  chains: DiscoveryChain[],
  chunkIndex: number,
  skipSorting: boolean
): Promise<DiscoveryChain[]> {
  if (skipSorting || chains.length <= 1) return chains;
  const lastRun = new Map<string, number>(); // chain id -> last finished_at (ms); absent = never run
  for (const c of chains) {
    const { data } = await supabase
      .from('catalog_discovery_runs')
      .select('finished_at')
      .eq('chain_id', c.id)
      .in('status', ['ok', 'http500'])
      .not('finished_at', 'is', null)
      .order('finished_at', { ascending: false })
      .limit(1);
    const fin = (data ?? [])[0]?.finished_at as string | undefined;
    if (fin) lastRun.set(c.id, new Date(fin).getTime());
  }
  const n = chains.length;
  const shift = chunkIndex + dayOfYear(new Date());
  const rotation = (idx: number): number => (((idx - shift) % n) + n) % n;
  return chains
    .map((c, idx) => ({ c, idx, last: lastRun.get(c.id) ?? Number.NEGATIVE_INFINITY }))
    .sort((a, b) => {
      if (a.last !== b.last) return a.last < b.last ? -1 : 1;
      return rotation(a.idx) - rotation(b.idx);
    })
    .map((x) => x.c);
}

// ─── Handler ───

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

  // chunk: 0–15. Defaults to 0.
  let chunkIndex = 0;
  let cronRequested = false;
  let bodyChainId: string | null = null;
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = Number(body?.chunk ?? 0);
    chunkIndex = Number.isFinite(parsed) && parsed >= 0 && parsed < TOTAL_CHUNKS ? Math.floor(parsed) : 0;
    cronRequested = body?.source === 'cron';
    bodyChainId = typeof body?.chain_id === 'string' && body.chain_id.trim() ? body.chain_id.trim() : null;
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
          ? 'catalog-discovery: cron rejeitado (SCAN_CRON_SECRET não configurado)'
          : 'catalog-discovery: cron rejeitado (X-Scan-Secret ausente ou inválido)'
      );
      return json({ success: false, error: 'Não autorizado' }, 401);
    }
  }
  const isCronCall = cronStyleRequest;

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
      console.error('catalog-discovery:', scanner.error);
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
      return json({ success: false, error: reason }, 403);
    }
  }

  // ─── Main flow (STEP 14) ───
  const startedAtMs = functionStartedAtMs;
  const deadlineAt = startedAtMs + SCAN_DEADLINE_MS;

  try {
    const resolved = await resolveChains(supabase, bodyChainId);
    if ('error' in resolved) return json({ success: false, error: resolved.error });
    const order = await pickChainOrder(supabase, resolved.chains, chunkIndex, bodyChainId !== null);

    const chainsWorked: string[] = [];
    let pathsDone = 0;
    let itemsWritten = 0;
    let listingsWritten = 0;
    let stoppedReason: 'deadline' | 'all_done' | 'blocked' | 'network' = 'all_done';
    let abortAll = false;

    for (const chain of order) {
      if (abortAll) break;
      if (Date.now() >= deadlineAt) {
        stoppedReason = 'deadline';
        break;
      }

      // Category tree (one request at a time)
      let tree: CategoryNode[];
      const treeStartedAt = new Date().toISOString();
      try {
        tree = await fetchCategoryTree(chain.host);
        await sleepUntil(MIN_GAP_MS, deadlineAt);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        let status: RunStatus = msg.startsWith('BLOCKED') ? 'blocked' : /^HTTP5\d\d$/.test(msg) ? 'http500' : 'network';
        await insertRun(supabase, {
          chain_id: chain.id,
          category: 'tree',
          started_at: treeStartedAt,
          pages_fetched: 0,
          items_seen: 0,
          items_with_valid_ean: 0,
          status,
          error_summary: msg.slice(0, 500),
        });
        if (status === 'blocked') stoppedReason = 'blocked';
        else if (status === 'network') stoppedReason = 'network';
        continue;
      }

      const paths = buildPaths(tree);
      let consecutiveNetworkFailures = 0;
      let touched = false;
      let chainStopped = false;

      for (const path of paths) {
        if (abortAll) break;
        for (const sort of SORTS) {
          if (Date.now() >= deadlineAt) {
            stoppedReason = 'deadline';
            if (touched) chainsWorked.push(chain.id);
            abortAll = true;
            break;
          }
          const key = `${path.categoryId}|${sort}`;
          if (await isPathDone(supabase, chain.id, key)) continue;

          touched = true;
          const result = await runPath(supabase, chain, path, sort, deadlineAt);
          itemsWritten += result.itemsWritten;
          listingsWritten += result.listingsWritten;

          if (result.status === 'ok' || result.status === 'http500') {
            pathsDone++;
            consecutiveNetworkFailures = 0;
          } else if (result.status === 'blocked') {
            stoppedReason = 'blocked';
            chainStopped = true;
            break;
          } else if (result.status === 'network') {
            consecutiveNetworkFailures++;
            if (consecutiveNetworkFailures >= MAX_CONSECUTIVE_NETWORK_FAILURES) {
              stoppedReason = 'network';
              chainStopped = true;
              break;
            }
          } else if (result.status === 'budget') {
            stoppedReason = 'deadline';
            if (touched) chainsWorked.push(chain.id);
            abortAll = true;
            break;
          }
        }
        if (chainStopped) break;
      }

      if (abortAll) break;
      if (touched) chainsWorked.push(chain.id);
    }

    // stopped_reason reflects why the run ended: 'all_done' only when nothing cut it short
    if (Date.now() >= deadlineAt && stoppedReason === 'all_done') stoppedReason = 'deadline';

    return json({
      success: true,
      chains_worked: chainsWorked,
      paths_done: pathsDone,
      items_written: itemsWritten,
      listings_written: listingsWritten,
      stopped_reason: stoppedReason,
    });
  } catch (e) {
    console.error('catalog-discovery: erro inesperado:', (e as Error).message);
    return json({ success: false, error: (e as Error).message }, 500);
  }
});

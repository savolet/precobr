import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response>) => void; env: { get: (key: string) => string | undefined } };

// ─── Constants copied from catalog-discovery ───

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

const MIN_GAP_MS = 800;
const PAGE_SIZE = 50;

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

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

// ─── Price scan constants ───

// Only MAX_PAGES_PER_PATH * PAGE_SIZE items per category are read, so a fixed sort would never reach the tail of
// large categories. The order rotates daily (A-Z, Z-A, best sellers) to cover both ends and the popular items.
const PRICE_SORTS = ['OrderByNameASC', 'OrderByNameDESC', 'OrderByTopSaleDESC'] as const;
function priceSortForToday(): string {
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), 0, 0);
  const doy = Math.floor((now.getTime() - start) / 86_400_000);
  return PRICE_SORTS[doy % PRICE_SORTS.length];
}
const MAX_PAGES_PER_PATH = 5;
const DONE_WINDOW_HOURS = 20;
const TOTAL_CHUNKS = 20;
const MAX_CONSECUTIVE_FAILURES = 3;
const RUN_PREFIX = 'price:';

// ─── Types ───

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

interface LeafPath {
  categoryId: string;
  idPath: string;
  group: CategoryGroup;
}

interface VtexSeller {
  commertialOffer?: { Price?: number; AvailableQuantity?: number };
}
interface VtexItem {
  itemId?: string;
  ean?: string;
  sellers?: VtexSeller[];
}
interface VtexProduct {
  productId?: string;
  productName?: string;
  link?: string;
  linkText?: string;
  items?: VtexItem[];
}

type PriceRow = { catalog_item_id: number; ean: string; price: number; in_stock: boolean; url: string | null };

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

// ─── Helpers copied from catalog-discovery ───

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

function dayOfYear(d: Date): number {
  let start = Date.UTC(d.getUTCFullYear(), 0, 0);
  return Math.floor((d.getTime() - start) / 86_400_000);
}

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

// ─── STEP 4: active items ───

async function loadActiveItems(supabase: SupabaseClient): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('catalog_items')
      .select('id, ean')
      .eq('active', true)
      .order('id')
      .range(from, from + 999);
    if (error) throw new Error(`catalog_items: ${error.message}`);
    const rows = (data ?? []) as Array<{ id: number; ean: string }>;
    for (const r of rows) map.set(r.ean, r.id);
    if (rows.length < 1000) break;
  }
  return map;
}

// ─── STEP 5: leaf paths ───

function buildLeafPaths(tree: CategoryNode[]): LeafPath[] {
  const out: LeafPath[] = [];
  const walk = (node: CategoryNode, parentIds: string[], group: CategoryGroup): void => {
    const ids = [...parentIds, String(node.id)];
    const allowedChildren = (node.children ?? []).filter((child) => !hasExcludedWord(normalize(child.name ?? '')));
    if (allowedChildren.length === 0) {
      out.push({ categoryId: String(node.id), idPath: ids.join('/'), group });
      return;
    }
    for (const child of allowedChildren) walk(child, ids, group);
  };
  for (const top of tree ?? []) {
    const group = classifyTopCategory(top.name);
    if (!group) continue;
    walk(top, [], group);
  }
  return out;
}

// ─── STEP 6: page fetch ───

async function fetchPage(host: string, idPath: string, from: number): Promise<VtexProduct[]> {
  const url = `https://${host}/api/catalog_system/pub/products/search?fq=C:/${idPath}/&O=${priceSortForToday()}&_from=${from}&_to=${from + PAGE_SIZE - 1}`;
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

// ─── STEP 7: extract prices (match by exact EAN only) ───

function extractPrices(products: VtexProduct[], host: string, eanToId: Map<string, number>): PriceRow[] {
  const byEan = new Map<string, PriceRow>();
  for (const p of products ?? []) {
    for (let i of p.items ?? []) {
      const ean = validGs1(i.ean);
      if (!ean || !/^(789|790)\d{10}$/.test(ean)) continue;
      const id = eanToId.get(ean);
      if (id === undefined) continue;
      if (byEan.has(ean)) continue;
      const seller = (i.sellers ?? []).find((s) => Number(s.commertialOffer?.Price) > 0);
      if (!seller) continue;
      const price = Math.round(Number(seller.commertialOffer?.Price) * 100) / 100;
      if (!(price > 0)) continue;
      const inStock = Number(seller.commertialOffer?.AvailableQuantity ?? 0) > 0;
      const url =
        typeof p.link === 'string' && p.link.trim() ? p.link : 'https://' + host + '/' + (p.linkText ?? '') + '/p';
      byEan.set(ean, { catalog_item_id: id, ean, price, in_stock: inStock, url });
    }
  }
  return [...byEan.values()];
}

// ─── STEP 8: save prices ───

async function savePrices(
  supabase: SupabaseClient,
  chain: DiscoveryChain,
  rows: PriceRow[]
): Promise<{ saved: number; errors: string[] }> {
  const scannedAt = new Date().toISOString();
  let saved = 0;
  const errors: string[] = [];
  for (let start = 0; start < rows.length; start += 100) {
    const batch = rows.slice(start, start + 100);
    try {
      const { data: existing, error: readErr } = await supabase
        .from('catalog_prices')
        .select('catalog_item_id, price')
        .eq('chain_id', chain.id)
        .in(
          'catalog_item_id',
          batch.map((r) => r.catalog_item_id)
        );
      if (readErr) {
        errors.push(`catalog_prices select: ${readErr.message}`);
        continue;
      }
      const oldById = new Map<number, number>();
      for (const e of (existing ?? []) as Array<{ catalog_item_id: number; price: number }>) {
        oldById.set(e.catalog_item_id, Number(e.price));
      }

      const payload = batch.map((r) => {
        const old = oldById.get(r.catalog_item_id);
        const priceChange = old !== undefined && old > 0 ? Math.round(((r.price - old) / old) * 10000) / 100 : 0;
        return {
          catalog_item_id: r.catalog_item_id,
          chain_id: chain.id,
          price: r.price,
          in_stock: r.in_stock,
          price_change: priceChange,
          url: r.url,
          store_item_key: 'ean:' + r.ean,
          sales_host: chain.host,
          scanned_at: scannedAt,
        };
      });

      const { error: upErr } = await supabase
        .from('catalog_prices')
        .upsert(payload, { onConflict: 'catalog_item_id,chain_id' });
      if (upErr) {
        errors.push(`catalog_prices: ${upErr.message}`);
        continue;
      }
      saved += payload.length;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { saved, errors };
}

// ─── STEP 9: already-done check and run log ───

async function isPathDone(supabase: SupabaseClient, chainId: string, key: string): Promise<boolean> {
  const since = new Date(Date.now() - DONE_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('catalog_discovery_runs')
    .select('id')
    .eq('chain_id', chainId)
    .eq('category', key)
    .in('status', ['ok', 'http500'])
    .gte('finished_at', since)
    .limit(1);
  if (error) {
    console.error('price-scan-by-category: isPathDone error:', error.message);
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
    if (error) console.error('price-scan-by-category: run insert error:', error.message);
  } catch (e) {
    console.error('price-scan-by-category: run insert failed:', (e as Error).message);
  }
}

// ─── STEP 10: fair order ───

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
      .like('category', 'price:%')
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

// ─── STEP 11: run one path ───

interface PathResult {
  status: RunStatus;
  saved: number;
}

async function runPath(
  supabase: SupabaseClient,
  chain: DiscoveryChain,
  path: LeafPath,
  eanToId: Map<string, number>,
  deadlineAt: number
): Promise<PathResult> {
  const key = `${RUN_PREFIX}${path.categoryId}`;
  const startedAt = new Date().toISOString();
  let pagesFetched = 0;
  let itemsSeen = 0;
  let totalSaved = 0;
  let status: RunStatus = 'ok';
  const notes: string[] = [];

  for (let page = 0; page < MAX_PAGES_PER_PATH; page++) {
    if (Date.now() >= deadlineAt) {
      status = 'budget';
      break;
    }
    let from = page * PAGE_SIZE;
    let products: VtexProduct[];
    try {
      products = await fetchPage(chain.host, path.idPath, from);
      pagesFetched++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('BLOCKED')) status = 'blocked';
      else if (/^HTTP5\d\d$/.test(msg)) status = 'http500';
      else status = 'network';
      notes.push(msg);
      break;
    }
    await sleepUntil(MIN_GAP_MS, deadlineAt);

    itemsSeen += products.length;
    const rows = extractPrices(products, chain.host, eanToId);
    if (rows.length > 0) {
      const result = await savePrices(supabase, chain, rows);
      totalSaved += result.saved;
      if (result.errors.length > 0) notes.push(...result.errors.slice(0, 2));
    }

    if (products.length < PAGE_SIZE) break; // short or empty page = last page
  }

  await insertRun(supabase, {
    chain_id: chain.id,
    category: key,
    started_at: startedAt,
    pages_fetched: pagesFetched,
    items_seen: itemsSeen,
    items_with_valid_ean: totalSaved,
    status,
    error_summary: notes.length > 0 ? notes.join(' | ').slice(0, 500) : null,
  });

  return { status, saved: totalSaved };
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

  // chunk: 0–19. Defaults to 0.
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
          ? 'price-scan-by-category: cron rejeitado (SCAN_CRON_SECRET não configurado)'
          : 'price-scan-by-category: cron rejeitado (X-Scan-Secret ausente ou inválido)'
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
      console.error('price-scan-by-category:', scanner.error);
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

  // ─── Main flow ───
  const deadlineAt = functionStartedAtMs + SCAN_DEADLINE_MS;

  try {
    const resolved = await resolveChains(supabase, bodyChainId);
    if ('error' in resolved) return json({ success: false, error: resolved.error });

    const eanToId = await loadActiveItems(supabase);
    if (eanToId.size === 0) {
      return json({ success: true, message: 'Nenhum item ativo no catálogo', items_priced: 0 });
    }

    const order = await pickChainOrder(supabase, resolved.chains, chunkIndex, bodyChainId !== null);

    const chainsWorked: string[] = [];
    let pathsDone = 0;
    let itemsPriced = 0;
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
          category: `${RUN_PREFIX}tree`,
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

      const paths = buildLeafPaths(tree);
      let consecutiveFailures = 0;
      let touched = false;
      let chainStopped = false;

      for (const path of paths) {
        if (Date.now() >= deadlineAt) {
          stoppedReason = 'deadline';
          abortAll = true;
          break;
        }
        const key = `${RUN_PREFIX}${path.categoryId}`;
        if (await isPathDone(supabase, chain.id, key)) continue;

        touched = true;
        const result = await runPath(supabase, chain, path, eanToId, deadlineAt);
        itemsPriced += result.saved;

        if (result.status === 'ok' || result.status === 'http500') {
          pathsDone++;
          consecutiveFailures = 0;
        } else if (result.status === 'blocked') {
          stoppedReason = 'blocked';
          chainStopped = true;
          break;
        } else if (result.status === 'network') {
          consecutiveFailures++;
          if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
            stoppedReason = 'network';
            chainStopped = true;
            break;
          }
        } else if (result.status === 'budget') {
          stoppedReason = 'deadline';
          abortAll = true;
          break;
        }
      }

      if (touched) chainsWorked.push(chain.id);
      if (abortAll) break;
      if (chainStopped) continue;
    }

    // stopped_reason reflects why the run ended: 'all_done' only when nothing cut it short
    if (Date.now() >= deadlineAt && stoppedReason === 'all_done') stoppedReason = 'deadline';

    return json({
      success: true,
      chains_worked: chainsWorked,
      paths_done: pathsDone,
      items_priced: itemsPriced,
      stopped_reason: stoppedReason,
    });
  } catch (e) {
    console.error('price-scan-by-category: erro inesperado:', (e as Error).message);
    return json({ success: false, error: (e as Error).message }, 500);
  }
});

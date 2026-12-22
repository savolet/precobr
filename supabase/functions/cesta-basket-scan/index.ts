// cesta-basket-scan: coleta diária dos 13 itens da cesta básica DIEESE em cada rede (busca por texto no catálogo VTEX; Comper MS e Fort SC pela API do osuper).
// Lógica de regras/normalização em ../_shared/cestaCollect.ts (testada em tests/cestaCollect.test.ts).
// Grava o MENOR preço normalizado de cada item/rede em cesta_basica_coletas via RPC ingest_cesta_coletas;
// o refresh_cesta_basica_prices() (cron 19:10 UTC) transforma isso em cesta_basica_chain_prices.
// Auth = mesmo padrão de price-scan-by-category: cron com X-Scan-Secret + usuário de serviço (admin); início manual só Master Admin.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { DISCOVERY_CHAINS, STORE_CATALOGS } from '../_shared/storeHosts.ts';
import { assignChunks } from '../_shared/cestaChunks.ts';
import {
  OSUPER_MAX_PAGES,
  OSUPER_PAGE_SIZE,
  OSUPER_STORES,
  osuperHits,
  osuperSearchUrl,
  osuperToVtex,
} from '../_shared/osuperCatalog.ts';
import {
  CESTA_RULES,
  aggregateChain,
  extractReadings,
  searchUrl,
  type Reading,
  type VtexProduct,
} from '../_shared/cestaCollect.ts';

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response>) => void;
  env: { get: (key: string) => string | undefined };
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const TOTAL_CHUNKS = 6; // 6 crons (18:00 a 18:50 UTC), antes do refresh das 19:10 UTC
const WEIGHT_VTEX = 1; // ~15 s por rede
const WEIGHT_OSUPER = 3; // ~40 s por rede (paginada)
const REQUEST_TIMEOUT_MS = 8000;
const MIN_GAP_MS = 600;
const DEADLINE_MS = 100_000; // a plataforma mata a função em ~150 s
const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req: Request) => {
  const startedAt = Date.now();
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-scan-secret',
  };
  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status,
    });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  let chunk = 0;
  let cronRequested = false;
  let bodyChainId: string | null = null;
  try {
    const body = await req.json().catch(() => ({}));
    const n = Number(body?.chunk ?? 0);
    chunk = Number.isFinite(n) && n >= 0 && n < TOTAL_CHUNKS ? Math.floor(n) : 0;
    cronRequested = body?.source === 'cron';
    bodyChainId =
      typeof body?.chain_id === 'string' && body.chain_id.trim() ? body.chain_id.trim() : null;
  } catch {
    /* defaults */
  }

  const callerAuth = req.headers.get('Authorization') ?? '';
  let supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: callerAuth } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const providedSecret = req.headers.get('x-scan-secret') ?? '';
  const cronSecret = Deno.env.get('SCAN_CRON_SECRET') ?? '';
  const cronStyle = providedSecret.length > 0 || cronRequested;
  // O segredo é verificado ANTES de qualquer efeito; isCronCall nasce só de segredo válido, nunca de body.source.
  if (cronStyle && !(cronSecret.length > 0 && timingSafeEqual(providedSecret, cronSecret))) {
    console.error('cesta-basket-scan: cron rejeitado (segredo ausente ou inválido)');
    return json({ success: false, error: 'Não autorizado' }, 401);
  }
  const isCronCall = cronStyle;

  if (isCronCall) {
    const email = Deno.env.get('SCAN_USER_EMAIL') ?? '';
    const password = Deno.env.get('SCAN_USER_PASSWORD') ?? '';
    if (!email || !password)
      return json({ success: false, error: 'Usuário de serviço não configurado' }, 500);
    const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error || !data.session)
      return json(
        {
          success: false,
          error: `Falha ao autenticar o usuário de serviço: ${error?.message ?? 'sem sessão'}`,
        },
        500
      );
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } else {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user)
      return json({ success: false, error: 'Não autenticado: faça login como Master Admin' }, 401);
  }

  const { data: roleOk } = await supabase.rpc('has_min_role', {
    min_role: isCronCall ? 'admin' : 'master_admin',
  });
  if (roleOk !== true) {
    return json(
      {
        success: false,
        error: isCronCall
          ? 'Forbidden: usuário de serviço sem role admin'
          : 'Forbidden: apenas o Master Admin pode iniciar varreduras manuais',
      },
      403
    );
  }

  // Redes habilitadas com catálogo VTEX conhecido; uma por endereço (redes irmãs compartilham catálogo)
  const { data: enabled, error: chainErr } = await supabase
    .from('supermarket_chains')
    .select('id')
    .eq('enabled', true);
  if (chainErr)
    return json({ success: false, error: `Erro ao listar redes: ${chainErr.message}` }, 500);
  const enabledIds = new Set((enabled ?? []).map((c: { id: string }) => c.id));
  const seenHosts = new Set<string>();
  // kind 'vtex': catálogo VTEX (host); kind 'osuper': plataforma osuper (Comper/Fort), loja fixa por estado
  const all: { id: string; host: string; kind: 'vtex' | 'osuper'; weight: number }[] = [];
  for (const id of DISCOVERY_CHAINS) {
    const host = STORE_CATALOGS[id];
    if (!host || !enabledIds.has(id) || seenHosts.has(host)) continue;
    seenHosts.add(host);
    all.push({ id, host, kind: 'vtex', weight: WEIGHT_VTEX });
  }
  for (const id of Object.keys(OSUPER_STORES)) {
    if (enabledIds.has(id))
      all.push({ id, host: OSUPER_STORES[id].origin, kind: 'osuper', weight: WEIGHT_OSUPER });
  }
  const mine = bodyChainId
    ? all.filter((c) => c.id === bodyChainId)
    : (assignChunks(all, TOTAL_CHUNKS)[chunk] ?? []);

  const report: Record<string, unknown>[] = [];
  let written = 0;
  for (const chain of mine) {
    if (Date.now() - startedAt > DEADLINE_MS) {
      report.push({ chain: chain.id, skipped: 'tempo esgotado' });
      continue;
    }
    const readings: Reading[] = [];
    let blocked: string | null = null;
    let failures = 0;
    outer: for (const rule of CESTA_RULES) {
      for (const term of rule.terms) {
        if (Date.now() - startedAt > DEADLINE_MS) break outer;
        try {
          const osu = chain.kind === 'osuper' ? OSUPER_STORES[chain.id] : null;
          // osuper pagina (12 por página, até OSUPER_MAX_PAGES); VTEX traz tudo numa chamada
          for (let page = 0; page < (osu ? OSUPER_MAX_PAGES : 1); page++) {
            if (page > 0) await sleep(MIN_GAP_MS);
            const res = await fetch(
              osu
                ? osuperSearchUrl(osu.company, osu.store, term, page * OSUPER_PAGE_SIZE)
                : searchUrl(chain.host, term),
              {
                headers: osu ? { ...BROWSER_HEADERS, Origin: osu.origin } : BROWSER_HEADERS,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
              }
            );
            if (res.status === 401 || res.status === 403 || res.status === 429) {
              blocked = `HTTP ${res.status}`;
              break outer;
            }
            if (!(res.ok || res.status === 206)) {
              failures++;
              break;
            }
            const data = await res.json().catch(() => null);
            let hasNext = false;
            let products: VtexProduct[] = [];
            if (osu) {
              const parsed = osuperHits(data);
              products = osuperToVtex(parsed.hits);
              hasNext = parsed.hasNext;
            } else if (Array.isArray(data)) {
              products = data;
            }
            readings.push(...extractReadings(rule, products));
            if (!hasNext) break;
          }
        } catch {
          failures++;
        }
        await sleep(MIN_GAP_MS);
      }
    }
    const rows = aggregateChain(chain.id, readings);
    if (rows.length > 0) {
      const { data: ing, error } = await supabase.rpc('ingest_cesta_coletas', { p_rows: rows });
      if (error) report.push({ chain: chain.id, error: error.message });
      else {
        written += Number((ing as { written?: number })?.written ?? 0);
        report.push({ chain: chain.id, items: rows.length, failures, blocked });
      }
    } else {
      report.push({ chain: chain.id, items: 0, failures, blocked });
    }
  }
  return json({
    success: true,
    chunk,
    chains: mine.length,
    rows_written: written,
    report,
    elapsed_ms: Date.now() - startedAt,
  });
});

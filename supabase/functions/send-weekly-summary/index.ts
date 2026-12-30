import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  hasEnoughData,
  listUnsubscribeHeaders,
  unsubscribeFooterHtml,
} from '../_shared/emailConsent.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatBRL = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
const formatPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

function pctColor(v: number): string {
  if (v > 3) return '#dc2626';
  if (v > 0) return '#d97706';
  if (v < -3) return '#16a34a';
  return '#2563eb';
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface TopMover {
  product_name: string;
  chain_name: string;
  old_price: number;
  new_price: number;
  change_pct: number;
}

interface InflationMetric {
  category: string;
  current_index: number;
  previous_index: number;
  change_pct: number;
  period: string;
}

interface WatchlistChange {
  product_name: string;
  chain_name: string;
  old_price: number;
  new_price: number;
  change_pct: number;
  user_email: string;
}

interface Anomaly {
  product_name: string;
  chain_name: string;
  price: number;
  avg_price: number;
  deviation_pct: number;
  detected_at: string;
}

interface UserProfile {
  email: string;
  full_name: string | null;
}

// ─── Data Fetchers ────────────────────────────────────────────────────────────

async function fetchTopMovers(supabase: ReturnType<typeof createClient>): Promise<TopMover[]> {
  // Get the two most recent scan_runs to compare prices
  const { data: scans } = await supabase
    .from('scan_runs')
    .select('id, started_at')
    .eq('status', 'completed')
    .order('started_at', { ascending: false })
    .limit(2);

  if (!scans || scans.length < 2) {
    // Fallback: compute movers from chain_prices directly using min/max in last 14 days
    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const { data: prices } = await supabase
      .from('chain_prices')
      .select('price, scanned_at, products(name), supermarket_chains(name)')
      .gte('scanned_at', since)
      .order('scanned_at', { ascending: false })
      .limit(500);

    if (!prices || prices.length === 0) return [];

    // Group by product+chain, find first and last price
    const map = new Map<string, { product_name: string; chain_name: string; prices: number[] }>();
    for (const row of prices) {
      const pName = (row.products as { name: string } | null)?.name ?? 'Produto';
      const cName = (row.supermarket_chains as { name: string } | null)?.name ?? 'Rede';
      const key = `${pName}||${cName}`;
      if (!map.has(key)) map.set(key, { product_name: pName, chain_name: cName, prices: [] });
      map.get(key)!.prices.push(row.price);
    }

    const movers: TopMover[] = [];
    for (const [, v] of map) {
      if (v.prices.length < 2) continue;
      const newest = v.prices[0];
      const oldest = v.prices[v.prices.length - 1];
      if (oldest === 0) continue;
      const change_pct = ((newest - oldest) / oldest) * 100;
      if (Math.abs(change_pct) < 1) continue;
      movers.push({
        product_name: v.product_name,
        chain_name: v.chain_name,
        old_price: oldest,
        new_price: newest,
        change_pct,
      });
    }
    return movers.sort((a, b) => Math.abs(b.change_pct) - Math.abs(a.change_pct)).slice(0, 8);
  }

  // Compare prices between the two most recent scans
  const [latestScan, prevScan] = scans;
  const { data: latestPrices } = await supabase
    .from('chain_prices')
    .select('product_id, chain_id, price, products(name), supermarket_chains(name)')
    .eq('scan_run_id', latestScan.id);

  const { data: prevPrices } = await supabase
    .from('chain_prices')
    .select('product_id, chain_id, price')
    .eq('scan_run_id', prevScan.id);

  if (!latestPrices || !prevPrices) return [];

  const prevMap = new Map<string, number>();
  for (const p of prevPrices) {
    prevMap.set(`${p.product_id}||${p.chain_id}`, p.price);
  }

  const movers: TopMover[] = [];
  for (const row of latestPrices) {
    const key = `${row.product_id}||${row.chain_id}`;
    const oldPrice = prevMap.get(key);
    if (!oldPrice || oldPrice === 0) continue;
    const change_pct = ((row.price - oldPrice) / oldPrice) * 100;
    if (Math.abs(change_pct) < 1) continue;
    movers.push({
      product_name: (row.products as { name: string } | null)?.name ?? 'Produto',
      chain_name: (row.supermarket_chains as { name: string } | null)?.name ?? 'Rede',
      old_price: oldPrice,
      new_price: row.price,
      change_pct,
    });
  }
  return movers.sort((a, b) => Math.abs(b.change_pct) - Math.abs(a.change_pct)).slice(0, 8);
}

async function fetchInflationMetrics(
  supabase: ReturnType<typeof createClient>
): Promise<InflationMetric[]> {
  // inflation_metrics has one row per WEEK (week_date, week_label, inflacao, ipca, produtos). The old query asked for
  // category/current_index/previous_index/change_pct/period, columns that do not exist, so the error was swallowed and
  // this section of the e-mail was always empty.
  const { data, error } = await supabase
    .from('inflation_metrics')
    .select('week_date, week_label, inflacao, ipca')
    .order('week_date', { ascending: false })
    .limit(6);

  if (error) {
    console.error('fetchInflationMetrics failed:', error.message);
    return [];
  }
  if (!data || data.length === 0) return [];
  return data.map(
    (r: {
      week_date: string;
      week_label: string | null;
      inflacao: number | null;
      ipca: number | null;
    }) => ({
      category: `Semana ${r.week_label ?? r.week_date}`,
      period: String(r.week_date),
      current_index:
        r.ipca === null || r.ipca === undefined ? (null as unknown as number) : Number(r.ipca),
      previous_index: 0,
      change_pct: Number(r.inflacao ?? 0),
    })
  ) as InflationMetric[];
}

async function fetchWatchlistChanges(
  supabase: ReturnType<typeof createClient>
): Promise<WatchlistChange[]> {
  // Get watchlist items with recent price changes
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: watchlistItems, error: watchlistError } = await supabase
    .from('watchlist')
    .select(
      'user_id, product_id, product_name, user_profiles!watchlist_user_id_fkey(email, full_name)'
    )
    .limit(100);

  if (watchlistError) {
    console.error('fetchWatchlistChanges failed:', watchlistError.message);
    return [];
  }
  if (!watchlistItems || watchlistItems.length === 0) return [];

  const chainNames = new Map<string, string>();
  {
    const { data: chains } = await supabase
      .from('supermarket_chains')
      .select('id, name, short_name');
    for (const c of chains ?? [])
      chainNames.set(c.id as string, ((c.short_name as string) || (c.name as string)) ?? 'Rede');
  }

  const changes: WatchlistChange[] = [];

  for (const item of watchlistItems) {
    const { data: rows } = await supabase
      .from('chain_price_history')
      .select('chain_id, price, scanned_at')
      .eq('product_id', item.product_id)
      .gte('scanned_at', since)
      .order('scanned_at', { ascending: true })
      .limit(500);

    // newest vs oldest price within the week, per chain; report the chain with the largest move
    const perChain = new Map<string, { first: number; last: number }>();
    for (const r of rows ?? []) {
      const price = Number(r.price);
      const cur = perChain.get(r.chain_id as string);
      if (!cur) perChain.set(r.chain_id as string, { first: price, last: price });
      else cur.last = price;
    }
    let best: { chain_id: string; first: number; last: number; pct: number } | null = null;
    for (const [chain_id, v] of perChain) {
      if (!v.first) continue;
      const pct = ((v.last - v.first) / v.first) * 100;
      if (!best || Math.abs(pct) > Math.abs(best.pct))
        best = { chain_id, first: v.first, last: v.last, pct };
    }
    if (!best) continue;
    const oldest = best.first;
    const newest = best.last;
    const change_pct = best.pct;
    if (Math.abs(change_pct) < 0.5) continue;

    const profile = item.user_profiles as { email: string; full_name: string | null } | null;
    if (!profile?.email) continue;

    changes.push({
      product_name: (item.product_name as string | null) ?? 'Produto',
      chain_name: chainNames.get(best.chain_id) ?? 'Rede',
      old_price: oldest,
      new_price: newest,
      change_pct,
      user_email: profile.email,
    });
  }

  return changes.sort((a, b) => Math.abs(b.change_pct) - Math.abs(a.change_pct)).slice(0, 6);
}

async function fetchAnomalies(supabase: ReturnType<typeof createClient>): Promise<Anomaly[]> {
  // Detect anomalies: prices that deviate > 15% from the product's average across chains
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: prices } = await supabase
    .from('chain_prices')
    .select('product_id, chain_id, price, scanned_at, products(name), supermarket_chains(name)')
    .gte('scanned_at', since)
    .order('scanned_at', { ascending: false })
    .limit(1000);

  if (!prices || prices.length === 0) return [];

  // Compute average price per product
  const productPrices = new Map<string, number[]>();
  for (const row of prices) {
    if (!productPrices.has(row.product_id)) productPrices.set(row.product_id, []);
    productPrices.get(row.product_id)!.push(row.price);
  }

  const productAvg = new Map<string, number>();
  for (const [pid, priceList] of productPrices) {
    const avg = priceList.reduce((a, b) => a + b, 0) / priceList.length;
    productAvg.set(pid, avg);
  }

  // Find anomalies (latest price per product+chain that deviates > 15%)
  const seen = new Set<string>();
  const anomalies: Anomaly[] = [];

  for (const row of prices) {
    const key = `${row.product_id}||${row.chain_id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const avg = productAvg.get(row.product_id);
    if (!avg || avg === 0) continue;
    const deviation_pct = ((row.price - avg) / avg) * 100;
    if (Math.abs(deviation_pct) < 15) continue;

    anomalies.push({
      product_name: (row.products as { name: string } | null)?.name ?? 'Produto',
      chain_name: (row.supermarket_chains as { name: string } | null)?.name ?? 'Rede',
      price: row.price,
      avg_price: avg,
      deviation_pct,
      detected_at: row.scanned_at,
    });
  }

  return anomalies
    .sort((a, b) => Math.abs(b.deviation_pct) - Math.abs(a.deviation_pct))
    .slice(0, 5);
}

// ─── Email Builder ────────────────────────────────────────────────────────────

function buildEmailHtml(params: {
  recipientName: string | null;
  weekLabel: string;
  topMovers: TopMover[];
  inflationMetrics: InflationMetric[];
  watchlistChanges: WatchlistChange[];
  anomalies: Anomaly[];
  /** rodapé com o motivo do envio e o link de cancelamento (obrigatório para envio real) */
  footerHtml: string;
}): string {
  const {
    recipientName,
    weekLabel,
    topMovers,
    inflationMetrics,
    watchlistChanges,
    anomalies,
    footerHtml,
  } = params;

  const moversRows =
    topMovers.length > 0
      ? topMovers
          .map(
            (m) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;font-weight:500;">${m.product_name}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;">${m.chain_name}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;text-align:right;">${formatBRL(m.old_price)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${pctColor(m.change_pct)};text-align:right;">${formatBRL(m.new_price)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${pctColor(m.change_pct)};text-align:right;">${formatPct(m.change_pct)}</td>
      </tr>`
          )
          .join('')
      : `<tr><td colspan="5" style="padding:16px;text-align:center;color:#94a3b8;font-size:13px;">Nenhuma variação significativa esta semana.</td></tr>`;

  const inflationRows =
    inflationMetrics.length > 0
      ? inflationMetrics
          .map(
            (m) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;font-weight:500;">${m.category}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;text-align:center;">${m.period ?? '—'}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;text-align:right;">${m.current_index?.toFixed(2) ?? '—'}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${pctColor(m.change_pct)};text-align:right;">${formatPct(m.change_pct)}</td>
      </tr>`
          )
          .join('')
      : `<tr><td colspan="4" style="padding:16px;text-align:center;color:#94a3b8;font-size:13px;">Sem métricas de inflação disponíveis.</td></tr>`;

  const watchlistSection =
    watchlistChanges.length > 0
      ? watchlistChanges
          .map(
            (w) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;font-weight:500;">${w.product_name}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;">${w.chain_name}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;text-align:right;">${formatBRL(w.old_price)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${pctColor(w.change_pct)};text-align:right;">${formatBRL(w.new_price)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${pctColor(w.change_pct)};text-align:right;">${formatPct(w.change_pct)}</td>
      </tr>`
          )
          .join('')
      : `<tr><td colspan="5" style="padding:16px;text-align:center;color:#94a3b8;font-size:13px;">Nenhuma alteração na watchlist esta semana.</td></tr>`;

  const anomalySection =
    anomalies.length > 0
      ? anomalies
          .map(
            (a) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;font-weight:500;">${a.product_name}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;">${a.chain_name}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;text-align:right;">${formatBRL(a.avg_price)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${pctColor(a.deviation_pct)};text-align:right;">${formatBRL(a.price)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${pctColor(a.deviation_pct)};text-align:right;">${formatPct(a.deviation_pct)}</td>
      </tr>`
          )
          .join('')
      : `<tr><td colspan="5" style="padding:16px;text-align:center;color:#94a3b8;font-size:13px;">Nenhuma anomalia detectada esta semana.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Resumo Semanal PrecoBR</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 0;">
    <tr><td align="center">
      <table width="640" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08);">

        <!-- ── Header ── -->
        <tr>
          <td style="background:linear-gradient(135deg,#0f4c81 0%,#1e6bb8 100%);padding:32px 40px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td>
                  <p style="margin:0 0 4px;font-size:12px;color:#93c5fd;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;">Resumo Semanal</p>
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:800;line-height:1.2;">PrecoBR Monitor</h1>
                  <p style="margin:6px 0 0;color:#bfdbfe;font-size:14px;">${weekLabel}</p>
                </td>
                <td style="text-align:right;vertical-align:top;">
                  <div style="display:inline-block;background:rgba(255,255,255,0.15);border-radius:10px;padding:10px 16px;">
                    <p style="margin:0;font-size:11px;color:#bfdbfe;text-transform:uppercase;letter-spacing:0.06em;">Enviado toda</p>
                    <p style="margin:2px 0 0;font-size:16px;font-weight:700;color:#ffffff;">Segunda-feira</p>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- ── Greeting ── -->
        <tr>
          <td style="padding:28px 40px 0;">
            <p style="margin:0;color:#0f172a;font-size:15px;line-height:1.6;">
              Olá${recipientName ? `, <strong>${recipientName}</strong>` : ''},
            </p>
            <p style="margin:8px 0 0;color:#475569;font-size:14px;line-height:1.7;">
              Aqui está o seu resumo semanal de monitoramento de preços. Confira os principais movimentos, métricas de inflação, alterações na sua watchlist e anomalias detectadas.
            </p>
          </td>
        </tr>

        <!-- ── KPI Strip ── -->
        <tr>
          <td style="padding:24px 40px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="width:25%;padding:0 6px 0 0;">
                  <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px 16px;text-align:center;">
                    <p style="margin:0;font-size:22px;font-weight:800;color:#1d4ed8;">${topMovers.length}</p>
                    <p style="margin:4px 0 0;font-size:11px;color:#3b82f6;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Top Movers</p>
                  </div>
                </td>
                <td style="width:25%;padding:0 6px;">
                  <div style="background:#fefce8;border:1px solid #fde68a;border-radius:10px;padding:14px 16px;text-align:center;">
                    <p style="margin:0;font-size:22px;font-weight:800;color:#d97706;">${inflationMetrics.length}</p>
                    <p style="margin:4px 0 0;font-size:11px;color:#f59e0b;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Métricas IPCA</p>
                  </div>
                </td>
                <td style="width:25%;padding:0 6px;">
                  <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px 16px;text-align:center;">
                    <p style="margin:0;font-size:22px;font-weight:800;color:#16a34a;">${watchlistChanges.length}</p>
                    <p style="margin:4px 0 0;font-size:11px;color:#22c55e;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Watchlist</p>
                  </div>
                </td>
                <td style="width:25%;padding:0 0 0 6px;">
                  <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:14px 16px;text-align:center;">
                    <p style="margin:0;font-size:22px;font-weight:800;color:#dc2626;">${anomalies.length}</p>
                    <p style="margin:4px 0 0;font-size:11px;color:#ef4444;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Anomalias</p>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- ── Section: Top Movers ── -->
        <tr>
          <td style="padding:0 40px 28px;">
            <div style="border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
              <div style="background:#f8fafc;padding:14px 20px;border-bottom:1px solid #e2e8f0;">
                <p style="margin:0;font-size:14px;font-weight:700;color:#0f172a;">📈 Top Movers da Semana</p>
                <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Produtos com maior variação de preço nos últimos 7 dias</p>
              </div>
              <table width="100%" cellpadding="0" cellspacing="0">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th style="padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Produto</th>
                    <th style="padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Rede</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Anterior</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Atual</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Var %</th>
                  </tr>
                </thead>
                <tbody>${moversRows}</tbody>
              </table>
            </div>
          </td>
        </tr>

        <!-- ── Section: Inflation Metrics ── -->
        <tr>
          <td style="padding:0 40px 28px;">
            <div style="border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
              <div style="background:#f8fafc;padding:14px 20px;border-bottom:1px solid #e2e8f0;">
                <p style="margin:0;font-size:14px;font-weight:700;color:#0f172a;">📊 Métricas de Inflação</p>
                <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Inflação semanal do PreçoBR e IPCA de referência</p>
              </div>
              <table width="100%" cellpadding="0" cellspacing="0">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th style="padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Semana</th>
                    <th style="padding:8px 12px;text-align:center;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Data</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">IPCA</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">PreçoBR</th>
                  </tr>
                </thead>
                <tbody>${inflationRows}</tbody>
              </table>
            </div>
          </td>
        </tr>

        <!-- ── Section: Watchlist Changes ── -->
        <tr>
          <td style="padding:0 40px 28px;">
            <div style="border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
              <div style="background:#f8fafc;padding:14px 20px;border-bottom:1px solid #e2e8f0;">
                <p style="margin:0;font-size:14px;font-weight:700;color:#0f172a;">👁️ Alterações na Watchlist</p>
                <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Produtos monitorados com variação de preço</p>
              </div>
              <table width="100%" cellpadding="0" cellspacing="0">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th style="padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Produto</th>
                    <th style="padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Rede</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Anterior</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Atual</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Var %</th>
                  </tr>
                </thead>
                <tbody>${watchlistSection}</tbody>
              </table>
            </div>
          </td>
        </tr>

        <!-- ── Section: Anomalies ── -->
        <tr>
          <td style="padding:0 40px 28px;">
            <div style="border:1px solid #fecaca;border-radius:12px;overflow:hidden;">
              <div style="background:#fef2f2;padding:14px 20px;border-bottom:1px solid #fecaca;">
                <p style="margin:0;font-size:14px;font-weight:700;color:#991b1b;">🚨 Anomalias Detectadas</p>
                <p style="margin:2px 0 0;font-size:12px;color:#b91c1c;">Preços com desvio superior a 15% da média da categoria</p>
              </div>
              <table width="100%" cellpadding="0" cellspacing="0">
                <thead>
                  <tr style="background:#fef2f2;">
                    <th style="padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Produto</th>
                    <th style="padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Rede</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Média</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Preço</th>
                    <th style="padding:8px 12px;text-align:right;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Desvio</th>
                  </tr>
                </thead>
                <tbody>${anomalySection}</tbody>
              </table>
            </div>
          </td>
        </tr>

        <!-- ── CTA ── -->
        <tr>
          <td style="padding:0 40px 32px;text-align:center;">
            <a href="https://precobr1178.builtwithrocket.new"
               style="display:inline-block;background:#0f4c81;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:0.02em;">
              Abrir Dashboard PrecoBR →
            </a>
          </td>
        </tr>

        <!-- ── Footer ── -->
        <tr>
          <td style="padding:20px 40px;background:#f8fafc;border-top:1px solid #e2e8f0;">
            <p style="margin:0;font-size:12px;color:#94a3b8;text-align:center;line-height:1.6;">
              PrecoBR · Monitoramento de Preços em Tempo Real<br>
              ${footerHtml}
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Main Handler ─────────────────────────────────────────────────────────────

// ── Authorization (added after the 2026-12 audit) ──────────────────────────────
// Only the cron job (valid x-scan-secret) or a logged-in admin / master_admin may send e-mails.
// The public anon key alone is NOT enough.
function __safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function authorizeCaller(req: Request): Promise<Response | null> {
  const secret = Deno.env.get('SCAN_CRON_SECRET') ?? '';
  const provided = req.headers.get('x-scan-secret') ?? '';
  if (secret && provided && __safeEqual(provided, secret)) return null;

  const authHeader = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (url && anon && authHeader.startsWith('Bearer ')) {
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (user) {
      const { data: ok } = await userClient.rpc('has_min_role', { min_role: 'admin' });
      if (ok === true) return null;
    }
  }
  return new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
  });
}

serve(async (req) => {
  if (req.method !== 'OPTIONS') {
    const __deny = await authorizeCaller(req);
    if (__deny) return __deny;
  }
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      },
    });
  }

  try {
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!RESEND_API_KEY) throw new Error('RESEND_API_KEY not configured');
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('Supabase env vars missing');

    // Corpo opcional: { sendNow: true } = o usuário logado pede o resumo agora, só para ele mesmo.
    let body: { sendNow?: boolean } = {};
    try {
      body = await req.json();
    } catch {
      /* no body */
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const json = (o: unknown, status = 200) =>
      new Response(JSON.stringify(o), {
        status,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });

    // ── Quem chama: o agendador (segredo) ou um usuário logado ──
    const cronSecret = Deno.env.get('SCAN_CRON_SECRET') ?? '';
    const providedSecret = req.headers.get('x-scan-secret') ?? '';
    const isCron = !!cronSecret && providedSecret === cronSecret;
    let callerId: string | null = null;
    if (!isCron) {
      const auth = req.headers.get('Authorization') ?? '';
      const anon = Deno.env.get('SUPABASE_ANON_KEY');
      if (!body.sendNow || !auth.startsWith('Bearer ') || !anon)
        return json({ error: 'Unauthorized' }, 401);
      const {
        data: { user: caller },
      } = await createClient(SUPABASE_URL, anon, {
        global: { headers: { Authorization: auth } },
      }).auth.getUser();
      if (!caller) return json({ error: 'Unauthorized' }, 401);
      callerId = caller.id;
    }

    // ── Fetch all data in parallel ──
    const [topMovers, inflationMetrics, watchlistChanges, anomalies] = await Promise.all([
      fetchTopMovers(supabase),
      fetchInflationMetrics(supabase),
      fetchWatchlistChanges(supabase),
      fetchAnomalies(supabase),
    ]);

    // ── Build week label ──
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay() + 1); // Monday
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    const fmt = (d: Date) =>
      d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
    const weekLabel = `Semana de ${fmt(weekStart)} a ${fmt(weekEnd)}`;

    // ── Só envia se houver conteúdo de verdade (nada de e-mail vazio) ──
    if (!hasEnoughData([topMovers.length, inflationMetrics.length, anomalies.length])) {
      return json({
        success: true,
        sent: 0,
        reason: 'insufficient_data',
        message: 'Ainda não há dados suficientes para o resumo semanal.',
      });
    }

    // ── Destinatários: SÓ quem se inscreveu (e tem perfil para isso). Nunca "todos os usuários". ──
    interface Recipient extends UserProfile {
      token: string;
      user_id: string;
    }
    const recipients: Recipient[] = [];
    {
      // Agendado: só inscritos. "Enviar agora": o próprio pedido do usuário vale como solicitação (só para ele mesmo).
      let q = supabase
        .from('weekly_email_subscriptions')
        .select('user_id, unsubscribe_token, last_sent_at');
      q = callerId ? q.eq('user_id', callerId) : q.eq('subscribed', true);
      const { data: subs, error: subsError } = await q;
      if (subsError) throw new Error(`Failed to fetch subscribers: ${subsError.message}`);
      let list = (subs ?? []) as Array<{
        user_id: string;
        unsubscribe_token: string;
        last_sent_at: string | null;
      }>;
      if (callerId && list.length === 0) {
        // sem registro ainda: cria um DESLIGADO só para ter o link de cancelamento neste e-mail
        const { data: created, error: createError } = await supabase
          .from('weekly_email_subscriptions')
          .insert({ user_id: callerId, subscribed: false })
          .select('user_id, unsubscribe_token, last_sent_at')
          .single();
        if (createError)
          throw new Error(`Failed to create subscription row: ${createError.message}`);
        list = [
          created as { user_id: string; unsubscribe_token: string; last_sent_at: string | null },
        ];
      }
      const { data: profs, error: profError } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, role, is_active')
        .in(
          'id',
          list.map((r) => r.user_id)
        );
      if (profError) throw new Error(`Failed to fetch profiles: ${profError.message}`);
      const byId = new Map(
        (
          (profs ?? []) as Array<{
            id: string;
            email: string;
            full_name: string | null;
            role: string;
            is_active: boolean;
          }>
        ).map((u) => [u.id, u])
      );
      for (const r of list) {
        const u = byId.get(r.user_id);
        if (!u?.is_active || !u.email) continue;
        // perfil mínimo vem de report_entitlements (mesma regra dos outros relatórios)
        const { data: allowed } = await supabase.rpc('can_receive_report', {
          p_user: r.user_id,
          p_kind: 'weekly',
        });
        if (allowed !== true) continue;
        // "Enviar agora" tem intervalo mínimo de 10 minutos, para não virar rajada de e-mails.
        if (
          callerId &&
          r.last_sent_at &&
          Date.now() - new Date(r.last_sent_at).getTime() < 10 * 60 * 1000
        )
          return json(
            {
              success: false,
              sent: 0,
              reason: 'too_soon',
              message: 'Aguarde 10 minutos entre envios.',
            },
            429
          );
        recipients.push({
          email: u.email,
          full_name: u.full_name,
          token: r.unsubscribe_token,
          user_id: r.user_id,
        });
      }
    }

    if (recipients.length === 0) {
      return json({
        success: true,
        sent: 0,
        reason: callerId ? 'not_entitled' : 'no_subscribers',
        message: callerId ? 'Seu perfil não inclui este resumo.' : 'Nenhum inscrito.',
      });
    }

    // ── Send emails ──
    // LGPD: a resposta NÃO leva e-mails. Chamada pelo cron via pg_net, ela fica gravada em
    // net._http_response; só contagens e motivos de falha (sem destinatário).
    let sent = 0;
    const failures: string[] = [];

    for (const user of recipients) {
      const html = buildEmailHtml({
        recipientName: user.full_name,
        weekLabel,
        topMovers,
        inflationMetrics,
        watchlistChanges: watchlistChanges.filter((w) => w.user_email === user.email),
        anomalies,
        footerHtml: unsubscribeFooterHtml('weekly', user.token),
      });

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'PrecoBR <relatorios@mail.precobr.com.br>',
          to: [user.email],
          subject: `📊 Resumo Semanal PrecoBR — ${weekLabel}`,
          html,
          headers: listUnsubscribeHeaders(user.token),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        sent += 1;
        await supabase
          .from('weekly_email_subscriptions')
          .update({ last_sent_at: new Date().toISOString() })
          .eq('user_id', user.user_id);
      } else {
        failures.push(String(data?.message ?? 'Resend error').slice(0, 200));
      }

      // Small delay to respect Resend rate limits
      await new Promise((r) => setTimeout(r, 100));
    }

    return new Response(
      JSON.stringify({
        success: true,
        sent,
        failed: failures.length,
        total: recipients.length,
        failure_reasons: [...new Set(failures)],
      }),
      {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      }
    );
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
});

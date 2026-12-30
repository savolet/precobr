import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { PDFDocument, StandardFonts, rgb } from 'https://esm.sh/pdf-lib@1.17.1';
import { listUnsubscribeHeaders, unsubscribeFooterHtml } from '../_shared/emailConsent.ts';
import {
  summarizeBasketByChain,
  type BasketChainPrice,
  type BasketItemRef,
} from '../_shared/basketSummary.ts';

declare const Deno: { env: { get(k: string): string | undefined } };

type Row = Record<string, string | number | null>;
interface Schedule {
  id: string;
  user_id: string;
  name: string;
  report_type: string;
  format: string;
  recipients: string[] | null;
  /** cancela (pausa) este agendamento sem login, pelo link do e-mail */
  unsubscribe_token?: string;
}
interface Report {
  title: string;
  headers: string[];
  rows: Row[];
}

const FROM = 'PrecoBR <relatorios@mail.precobr.com.br>';
const JSON_HEADERS = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  );

// CSV seguro: aspas escapadas e prefixo ' contra injeção de fórmula (=, +, -, @) ao abrir no Excel.
function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
function toCsv(r: Report): string {
  const lines = [r.headers.map(csvCell).join(';')];
  for (const row of r.rows) lines.push(r.headers.map((h) => csvCell(row[h])).join(';'));
  return '\uFEFF' + lines.join('\r\n');
}
function toBase64(s: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
}
function bytesToBase64(b: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000)
    bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(bin);
}

// PDF simples: tabela A4 paisagem, cabeçalho repetido por página, texto truncado para caber.
async function toPdf(r: Report, subtitle: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 842,
    H = 595,
    M = 36,
    ROW = 16,
    SZ = 9;
  const colW = (W - 2 * M) / Math.max(r.headers.length, 1);
  const clean = (v: unknown) => String(v ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  const fit = (t: unknown, f: typeof font, max: number) => {
    let s = clean(t);
    if (f.widthOfTextAtSize(s, SZ) <= max) return s;
    while (s.length > 1 && f.widthOfTextAtSize(s + '...', SZ) > max) s = s.slice(0, -1);
    return s + '...';
  };
  let page = doc.addPage([W, H]);
  let y = H - M;
  page.drawText(clean(r.title), { x: M, y: y - 14, size: 14, font: bold });
  y -= 22;
  page.drawText(clean(subtitle), { x: M, y: y - 9, size: 9, font, color: rgb(0.4, 0.4, 0.4) });
  y -= 24;
  const drawHeader = () => {
    r.headers.forEach((h, i) =>
      page.drawText(fit(h, bold, colW - 6), { x: M + i * colW, y: y - SZ, size: SZ, font: bold })
    );
    y -= ROW;
    page.drawLine({
      start: { x: M, y: y + 4 },
      end: { x: W - M, y: y + 4 },
      thickness: 0.8,
      color: rgb(0.6, 0.6, 0.6),
    });
  };
  drawHeader();
  for (const row of r.rows.slice(0, 1000)) {
    if (y < M + ROW) {
      page = doc.addPage([W, H]);
      y = H - M;
      drawHeader();
    }
    r.headers.forEach((h, i) =>
      page.drawText(fit(row[h], font, colW - 6), { x: M + i * colW, y: y - SZ, size: SZ, font })
    );
    y -= ROW;
  }
  if (r.rows.length > 1000)
    page.drawText(`Mostrando 1000 de ${r.rows.length} linhas.`, {
      x: M,
      y: Math.max(y - SZ, 14),
      size: 8,
      font,
    });
  return await doc.save();
}

const num = (v: unknown, d = 2) =>
  v === null || v === undefined || v === '' ? null : Number(Number(v).toFixed(d));

// ── Relatórios (só colunas já usadas pelo sistema) ───────────────────────────
async function buildReport(
  sb: ReturnType<typeof createClient>,
  type: string,
  userId: string
): Promise<Report | null> {
  if (type === 'watchlist_alerts') {
    // Dados do próprio dono do agendamento: filtro explícito por user_id (o cliente do cron ignora a RLS).
    const { data, error } = await sb
      .from('watchlist')
      .select(
        'product_name, product_category, alert_min, alert_max, alert_triggered, alert_triggered_chain, alert_triggered_price, alert_triggered_at, added_at'
      )
      .eq('user_id', userId)
      .order('alert_triggered', { ascending: false })
      .order('added_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    const dt = (v: unknown) => (v ? String(v).slice(0, 10) : '');
    return {
      title: 'Alertas da Watchlist',
      headers: [
        'Produto',
        'Categoria',
        'Alerta mín. (R$)',
        'Alerta máx. (R$)',
        'Disparado',
        'Rede',
        'Preço (R$)',
        'Data',
      ],
      rows: (data ?? []).map((r) => ({
        Produto: r.product_name,
        Categoria: r.product_category ?? '',
        'Alerta mín. (R$)': num(r.alert_min),
        'Alerta máx. (R$)': num(r.alert_max),
        Disparado: r.alert_triggered ? 'Sim' : 'Não',
        Rede: r.alert_triggered_chain ?? '',
        'Preço (R$)': num(r.alert_triggered_price),
        Data: dt(r.alert_triggered_at),
      })),
    };
  }
  if (type === 'chain_competitiveness') {
    const { data, error } = await sb
      .from('chain_competitiveness_scores')
      .select('chain_name, state_code, category, score, avg_price, rank_position, computed_at')
      .eq('category', 'ALL')
      .order('score', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return {
      title: 'Competitividade por Rede',
      headers: ['Rede', 'UF', 'Score', 'Preço médio', 'Posição'],
      rows: (data ?? []).map((r) => ({
        Rede: r.chain_name,
        UF: r.state_code,
        Score: num(r.score),
        'Preço médio': num(r.avg_price),
        Posição: r.rank_position,
      })),
    };
  }
  if (type === 'inflation_weekly') {
    const { data, error } = await sb
      .from('inflation_metrics')
      .select('week_date, week_label, inflacao, ipca')
      .order('week_date', { ascending: false })
      .limit(12);
    if (error) throw new Error(error.message);
    return {
      title: 'Inflação Semanal',
      headers: ['Semana', 'Inflação (%)', 'IPCA (%)'],
      rows: (data ?? []).map((r) => ({
        Semana: r.week_label ?? r.week_date,
        'Inflação (%)': num(r.inflacao),
        'IPCA (%)': num(r.ipca),
      })),
    };
  }
  if (type === 'basket_summary') {
    const [items, prices, chains] = await Promise.all([
      sb.from('cesta_basica_items').select('id, name, quantity').order('sort_order'),
      sb.from('cesta_basica_chain_prices').select('item_id, chain_id, price').eq('in_stock', true),
      sb.from('supermarket_chains').select('id, name, short_name'),
    ]);
    if (items.error || prices.error || chains.error)
      throw new Error((items.error ?? prices.error ?? chains.error)!.message);
    const chainName = new Map(
      (chains.data ?? []).map((c) => [c.id as string, (c.short_name || c.name) as string])
    );
    const nItems = (items.data ?? []).length;
    // Soma igual à do site: preço da embalagem, sem multiplicar pela quantidade da cesta.
    const totals = summarizeBasketByChain(
      (items.data ?? []) as BasketItemRef[],
      (prices.data ?? []) as BasketChainPrice[]
    );
    return {
      title: 'Resumo da Cesta Básica',
      headers: ['Rede', 'Itens com preço', 'Itens da cesta', 'Custo dos itens com preço (R$)'],
      rows: totals.map((t) => ({
        Rede: chainName.get(t.chainId) ?? 'Rede',
        'Itens com preço': t.covered,
        'Itens da cesta': nItems,
        'Custo dos itens com preço (R$)': num(t.total),
      })),
    };
  }
  if (type === 'top_movers') {
    const { data, error } = await sb
      .from('products')
      .select('name, monthly_change')
      .not('monthly_change', 'is', null)
      .limit(3000);
    if (error) throw new Error(error.message);
    const sorted = (data ?? [])
      .sort((a, b) => Math.abs(Number(b.monthly_change)) - Math.abs(Number(a.monthly_change)))
      .slice(0, 30);
    return {
      title: 'Maiores Variações (30 dias)',
      headers: ['Produto', 'Variação 30d (%)'],
      rows: sorted.map((r) => ({ Produto: r.name, 'Variação 30d (%)': num(r.monthly_change) })),
    };
  }
  if (type === 'price_comparison') {
    const { data, error } = await sb
      .from('chain_prices')
      .select('price, products(name), supermarket_chains(name)')
      .eq('in_stock', true)
      .order('scanned_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return {
      title: 'Comparação de Preços (500 preços mais recentes)',
      headers: ['Produto', 'Rede', 'Preço (R$)'],
      rows: (data ?? []).map((r) => ({
        Produto: (r.products as { name: string } | null)?.name ?? 'Produto',
        Rede: (r.supermarket_chains as { name: string } | null)?.name ?? 'Rede',
        'Preço (R$)': num(r.price),
      })),
    };
  }
  return null; // tipo desconhecido
}

function buildHtml(name: string, r: Report, attached: boolean, token?: string): string {
  const shown = r.rows.slice(0, 20);
  const head = r.headers
    .map(
      (h) =>
        `<th style="text-align:left;padding:6px 10px;border-bottom:2px solid #ddd">${esc(h)}</th>`
    )
    .join('');
  const body = shown
    .map(
      (row) =>
        `<tr>${r.headers.map((h) => `<td style="padding:6px 10px;border-bottom:1px solid #eee">${esc(row[h])}</td>`).join('')}</tr>`
    )
    .join('');
  return `<div style="font-family:Arial,sans-serif;max-width:680px;margin:auto">
<h2>${esc(r.title)}</h2><p style="color:#666">Agendamento: ${esc(name)}</p>
<table style="border-collapse:collapse;width:100%;font-size:14px"><tr>${head}</tr>${body}</table>
<p style="color:#666;font-size:12px">${r.rows.length > shown.length ? `Mostrando ${shown.length} de ${r.rows.length} linhas. ` : ''}${attached ? 'A tabela completa está no arquivo anexo.' : ''}</p>
<p style="color:#999;font-size:11px">${token ? unsubscribeFooterHtml('export', token) : 'Envio sob demanda: você pediu este relatório agora.'}</p></div>`;
}

async function sendOne(
  key: string,
  to: string,
  subject: string,
  html: string,
  att: { file: string; b64: string },
  token?: string
) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      subject,
      html,
      attachments: [{ filename: att.file, content: att.b64 }],
      ...(token ? { headers: listUnsubscribeHeaders(token) } : {}),
    }),
  });
  if (!res.ok)
    throw new Error((await res.json().catch(() => ({})))?.message ?? `Resend ${res.status}`);
}

async function runSchedule(
  sb: ReturnType<typeof createClient>,
  key: string,
  s: Schedule,
  markSent: boolean
) {
  const recipients = (s.recipients ?? []).slice(0, 5);
  let status: 'success' | 'failed' = 'success';
  let error: string | null = null;
  let size: number | null = null;
  let okCount = 0;
  try {
    if (s.format !== 'csv' && s.format !== 'pdf')
      throw new Error(`Formato "${s.format}" não suportado.`);
    if (recipients.length === 0) throw new Error('Agendamento sem destinatários.');
    // só envia se o perfil do dono ainda inclui este relatório (perfil pode ter mudado depois de criar o agendamento)
    const { data: allowed } = await sb.rpc('can_receive_report', {
      p_user: s.user_id,
      p_kind: 'export',
    });
    if (allowed !== true)
      throw new Error('O perfil deste usuário não inclui relatórios agendados; nada foi enviado.');
    const report = await buildReport(sb, s.report_type, s.user_id);
    if (!report)
      throw new Error('Este tipo de relatório ainda não é suportado no envio automático.');
    if (report.rows.length === 0)
      throw new Error('Sem dados para este relatório no momento; nada foi enviado.');
    const isPdf = s.format === 'pdf';
    let b64: string;
    if (isPdf) {
      const pdf = await toPdf(report, `Agendamento: ${s.name}`);
      size = pdf.length;
      b64 = bytesToBase64(pdf);
    } else {
      const csv = toCsv(report);
      size = csv.length;
      b64 = toBase64(csv);
    }
    const html = buildHtml(s.name, report, true, s.unsubscribe_token);
    const file = `precobr-${s.report_type}-${new Date().toISOString().slice(0, 10)}.${isPdf ? 'pdf' : 'csv'}`;
    const errs: string[] = [];
    for (const to of recipients) {
      try {
        await sendOne(
          key,
          to,
          `PrecoBR — ${report.title}`,
          html,
          { file, b64 },
          s.unsubscribe_token
        );
        okCount++;
      } catch (e) {
        errs.push((e as Error).message);
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    if (okCount === 0) throw new Error(errs[0] ?? 'Falha no envio');
    if (errs.length)
      error = `${errs.length} de ${recipients.length} destinatário(s) falharam: ${errs[0]}`;
  } catch (e) {
    status = 'failed';
    error = (e as Error).message;
  }
  await sb.from('export_logs').insert({
    schedule_id: s.id,
    user_id: s.user_id,
    format: s.format,
    recipients_count: okCount,
    log_status: status,
    error_message: error,
    file_size_bytes: size,
  });
  if (status === 'success' && markSent)
    await sb
      .from('scheduled_exports')
      .update({ last_sent_at: new Date().toISOString() })
      .eq('id', s.id);
  return { id: s.id, status, error, sent: okCount };
}

serve(async (req) => {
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
    const url = Deno.env.get('SUPABASE_URL')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const resendKey = Deno.env.get('RESEND_API_KEY');
    if (!resendKey) throw new Error('RESEND_API_KEY not configured');
    const sb = createClient(url, service);

    const secret = Deno.env.get('SCAN_CRON_SECRET') ?? '';
    const provided = req.headers.get('x-scan-secret') ?? '';
    const isCron = !!secret && !!provided && safeEqual(provided, secret);

    let body: { scheduleId?: string } = {};
    try {
      body = await req.json();
    } catch {
      /* sem corpo */
    }

    // ── Cron: reivindica os vencidos (atômico) e envia ──
    if (isCron && !body.scheduleId) {
      const { data, error } = await sb.rpc('claim_due_scheduled_exports', { p_limit: 20 });
      if (error) throw new Error(error.message);
      const results = [];
      for (const s of (data ?? []) as Schedule[])
        results.push(await runSchedule(sb, resendKey, s, true));
      return reply({ success: true, processed: results.length, results });
    }

    // ── Usuário logado: "Enviar agora" só do PRÓPRIO agendamento (RLS garante a posse) ──
    const auth = req.headers.get('Authorization') ?? '';
    if (!body.scheduleId || !auth.startsWith('Bearer '))
      return reply({ error: 'Unauthorized' }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return reply({ error: 'Unauthorized' }, 401);
    const { data: mine } = await userClient
      .from('scheduled_exports')
      .select('id, user_id, name, report_type, format, recipients, last_sent_at, unsubscribe_token')
      .eq('id', body.scheduleId)
      .maybeSingle();
    if (!mine) return reply({ error: 'Agendamento não encontrado' }, 404);
    const last = mine.last_sent_at ? new Date(mine.last_sent_at as string).getTime() : 0;
    if (Date.now() - last < 10 * 60 * 1000)
      return reply({ error: 'Aguarde 10 minutos entre envios manuais.' }, 429);
    const result = await runSchedule(sb, resendKey, mine as Schedule, true);
    return reply({ success: result.status === 'success', ...result });
  } catch (e) {
    return reply({ error: (e as Error).message }, 500);
  }
});

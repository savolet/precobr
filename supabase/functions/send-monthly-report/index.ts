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

const formatBRL = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
const formatPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

function pctColor(v: number): string {
  if (v > 5) return '#dc2626';
  if (v > 0) return '#d97706';
  if (v < -5) return '#16a34a';
  if (v < 0) return '#2563eb';
  return '#6b7280';
}

interface TopMover {
  product_name: string;
  chain_name: string;
  old_price: number;
  new_price: number;
  change_pct: number;
}

interface CheapestChain {
  chain_name: string;
  index_pct: number; // % em relação à média do MESMO produto nas redes comparadas (negativo = mais barata)
  product_count: number;
  rank: number;
}

interface Subscriber {
  user_id: string;
  email: string;
  full_name: string | null;
  include_price_variations: boolean;
  include_top_movers: boolean;
  include_cheapest_chains: boolean;
  /** cancela sem login (link do e-mail); ausente em prévia/envio sob demanda sem inscrição */
  unsubscribe_token?: string;
}

const escapeHtml = (v: string) =>
  v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Dados calculados no banco (migração 20261217200000_monthly_report_data.sql) a partir de chain_price_history:
// altas/quedas = mesmo produto na mesma rede (média 30-60 dias atrás vs última leitura dos últimos 30 dias, 2% a 20%);
// redes = índice de preço vs média do mesmo produto nas redes (nunca média de produtos diferentes).
async function fetchReportData(
  supabase: ReturnType<typeof createClient>
): Promise<{ rises: TopMover[]; drops: TopMover[]; chains: CheapestChain[] }> {
  const { data, error } = await supabase.rpc('monthly_report_data');
  if (error) throw new Error(`monthly_report_data: ${error.message}`);
  const d = (data ?? {}) as { rises?: TopMover[]; drops?: TopMover[]; chains?: CheapestChain[] };
  return { rises: d.rises ?? [], drops: d.drops ?? [], chains: d.chains ?? [] };
}

function buildEmailHtml(
  subscriber: Subscriber,
  rises: TopMover[],
  drops: TopMover[],
  chains: CheapestChain[],
  reportMonth: string
): string {
  const monthLabel = new Date(reportMonth + '-15').toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  const moverRow = (m: TopMover, isRise: boolean) => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;">${escapeHtml(m.product_name)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:12px;color:#6b7280;">${escapeHtml(m.chain_name)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;text-align:right;">${formatBRL(m.old_price)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;text-align:right;">${formatBRL(m.new_price)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;font-weight:700;text-align:right;color:${pctColor(m.change_pct)};">${formatPct(m.change_pct)}</td>
    </tr>`;

  const chainRow = (c: CheapestChain) => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;font-weight:600;">#${c.rank}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;">${escapeHtml(c.chain_name)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;font-weight:700;text-align:right;color:${pctColor(c.index_pct)};">${formatPct(c.index_pct)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:12px;color:#6b7280;text-align:right;">${c.product_count} produtos</td>
    </tr>`;

  const risesSection =
    subscriber.include_top_movers && rises.length > 0
      ? `
    <tr><td style="padding:24px 32px 8px;">
      <h2 style="margin:0 0 4px;font-size:16px;font-weight:700;color:#dc2626;">📈 Maiores Altas do Mês</h2>
      <p style="margin:0 0 10px;font-size:12px;color:#6b7280;">Mesmo produto na mesma rede: média dos 30 dias anteriores vs. preço atual (variações de 2% a 20%).</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #fee2e2;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#fef2f2;">
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Produto</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Rede</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Antes</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Agora</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Variação</th>
          </tr>
        </thead>
        <tbody>${rises.map((m) => moverRow(m, true)).join('')}</tbody>
      </table>
    </td></tr>`
      : '';

  const dropsSection =
    subscriber.include_top_movers && drops.length > 0
      ? `
    <tr><td style="padding:8px 32px 8px;">
      <h2 style="margin:0 0 12px;font-size:16px;font-weight:700;color:#16a34a;">📉 Maiores Quedas do Mês</h2>
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #dcfce7;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f0fdf4;">
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Produto</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Rede</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Antes</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Agora</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Variação</th>
          </tr>
        </thead>
        <tbody>${drops.map((m) => moverRow(m, false)).join('')}</tbody>
      </table>
    </td></tr>`
      : '';

  const chainsSection =
    subscriber.include_cheapest_chains && chains.length > 0
      ? `
    <tr><td style="padding:8px 32px 24px;">
      <h2 style="margin:0 0 12px;font-size:16px;font-weight:700;color:#2563eb;">🏪 Redes Mais Baratas do Mês</h2>
      <p style="margin:0 0 10px;font-size:12px;color:#6b7280;line-height:1.5;">Compara o preço de cada produto com a média do mesmo produto nas redes monitoradas (negativo = abaixo da média). Só entram produtos vendidos em 3 ou mais redes; a cobertura mostra quantos produtos foram comparados.</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #dbeafe;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#eff6ff;">
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">#</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Rede</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Preço vs. média das redes</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Cobertura</th>
          </tr>
        </thead>
        <tbody>${chains.map((c) => chainRow(c)).join('')}</tbody>
      </table>
    </td></tr>`
      : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 0;">
    <tr><td align="center">
      <table width="640" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e40af 0%,#2563eb 100%);padding:28px 32px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td>
                  <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:800;letter-spacing:-0.5px;">📊 Relatório Mensal PrecoBR</h1>
                  <p style="margin:6px 0 0;color:#bfdbfe;font-size:14px;text-transform:capitalize;">${monthLabel}</p>
                </td>
                <td align="right">
                  <span style="display:inline-block;background:rgba(255,255,255,0.15);color:#ffffff;font-size:12px;font-weight:600;padding:6px 14px;border-radius:20px;">v1.2</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <!-- Greeting -->
        <tr>
          <td style="padding:28px 32px 8px;">
            <p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">
              Olá${subscriber.full_name ? `, <strong>${escapeHtml(subscriber.full_name)}</strong>` : ''},
            </p>
            <p style="margin:12px 0 0;color:#374151;font-size:15px;line-height:1.6;">
              Aqui está o resumo de variações de preços do mês de <strong style="text-transform:capitalize;">${monthLabel}</strong> monitoradas pelo PrecoBR.
            </p>
          </td>
        </tr>
        ${risesSection}
        ${dropsSection}
        ${chainsSection}
        ${risesSection || dropsSection || chainsSection ? '' : `<tr><td style="padding:8px 32px 16px;"><p style="margin:0;padding:14px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;color:#92400e;line-height:1.5;">Dados insuficientes neste mês: não há leituras de preço comparáveis o bastante (mesmo produto, mesma rede) para listar altas, quedas ou ranking de redes. Preferimos não mostrar números que não sejam confiáveis.</p></td></tr>`}
        <!-- CTA -->
        <tr>
          <td style="padding:8px 32px 28px;">
            <a href="https://precobr.com.br"
               style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:0.01em;">
              Ver Painel Completo →
            </a>
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;">
            <p style="margin:0;font-size:12px;color:#9ca3af;text-align:center;line-height:1.6;">
              PrecoBR · Monitoramento de Preços em Tempo Real<br>
              ${
                subscriber.unsubscribe_token
                  ? unsubscribeFooterHtml('monthly', subscriber.unsubscribe_token)
                  : 'Envio sob demanda: você pediu este relatório agora. Nada será enviado sem um novo pedido seu.'
              }<br>
              <a href="https://precobr.com.br/relatorio-mensal" style="color:#6b7280;">Gerenciar preferências</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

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

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
const reply = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: JSON_HEADERS });

// "Enviar agora": o PRÓPRIO usuário logado pede o relatório para o PRÓPRIO e-mail, se o perfil dele inclui este relatório
// e se há dado suficiente. Não exige ser admin e não aceita outro destinatário.
async function sendNow(req: Request): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!anon || !authHeader.startsWith('Bearer ')) return reply({ error: 'Unauthorized' }, 401);
  const {
    data: { user },
  } = await createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
  }).auth.getUser();
  if (!user) return reply({ error: 'Unauthorized' }, 401);
  if (!resendKey) return reply({ error: 'RESEND_API_KEY not configured' }, 500);

  const sb = createClient(url, service);
  const { data: allowed } = await sb.rpc('can_receive_report', {
    p_user: user.id,
    p_kind: 'monthly',
  });
  if (allowed !== true)
    return reply(
      { success: false, reason: 'not_entitled', message: 'Seu perfil não inclui este relatório.' },
      403
    );

  const { rises, drops, chains } = await fetchReportData(sb);
  if (!hasEnoughData([rises.length, drops.length, chains.length]))
    return reply({
      success: false,
      sent: 0,
      reason: 'insufficient_data',
      message: 'Ainda não há dados suficientes para o relatório mensal.',
    });

  const { data: prof } = await sb
    .from('user_profiles')
    .select('email, full_name')
    .eq('id', user.id)
    .maybeSingle();
  if (!prof?.email) return reply({ error: 'Perfil sem e-mail' }, 400);
  const { data: sub } = await sb
    .from('monthly_email_subscriptions')
    .select(
      'last_sent_at, unsubscribe_token, include_price_variations, include_top_movers, include_cheapest_chains'
    )
    .eq('user_id', user.id)
    .maybeSingle();
  if (
    sub?.last_sent_at &&
    Date.now() - new Date(sub.last_sent_at as string).getTime() < 10 * 60 * 1000
  )
    return reply(
      { success: false, reason: 'too_soon', message: 'Aguarde 10 minutos entre envios.' },
      429
    );

  const now = new Date();
  const reportMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const token = (sub?.unsubscribe_token as string | undefined) ?? undefined;
  const html = buildEmailHtml(
    {
      user_id: user.id,
      email: prof.email as string,
      full_name: (prof.full_name as string | null) ?? null,
      include_price_variations: sub?.include_price_variations ?? true,
      include_top_movers: sub?.include_top_movers ?? true,
      include_cheapest_chains: sub?.include_cheapest_chains ?? true,
      unsubscribe_token: token,
    },
    rises,
    drops,
    chains,
    reportMonth
  );
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'PrecoBR <relatorios@mail.precobr.com.br>',
      to: [prof.email],
      subject: `📊 Relatório Mensal PrecoBR — ${reportMonth}`,
      html,
      ...(token ? { headers: listUnsubscribeHeaders(token) } : {}),
    }),
  });
  if (res.ok && sub)
    await sb
      .from('monthly_email_subscriptions')
      .update({ last_sent_at: now.toISOString() })
      .eq('user_id', user.id);
  return reply({ success: res.ok, sent: res.ok ? 1 : 0 }, res.ok ? 200 : 502);
}

serve(async (req) => {
  if (req.method === 'POST') {
    const peek = (await req
      .clone()
      .json()
      .catch(() => ({}))) as { sendNow?: boolean };
    if (peek?.sendNow === true) return await sendNow(req);
  }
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
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

    if (!RESEND_API_KEY) throw new Error('RESEND_API_KEY not configured');

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const body = await req.json().catch(() => ({}));
    const isManual = body?.manual === true;
    const previewEmail = body?.preview_email as string | undefined;

    const now = new Date();
    const reportMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Fetch data once for all subscribers
    const { rises, drops, chains } = await fetchReportData(supabase);

    // If preview mode: send to a single email
    if (previewEmail) {
      const html = buildEmailHtml(
        {
          user_id: 'preview',
          email: previewEmail,
          full_name: 'Usuário',
          include_price_variations: true,
          include_top_movers: true,
          include_cheapest_chains: true,
        },
        rises,
        drops,
        chains,
        reportMonth
      );
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'PrecoBR <relatorios@mail.precobr.com.br>',
          to: [previewEmail],
          subject: `[Preview] Relatório Mensal PrecoBR — ${reportMonth}`,
          html,
        }),
      });
      const data = await res.json();
      return new Response(JSON.stringify({ success: res.ok, preview: true, id: data.id }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    // Fetch all active subscribers
    const { data: subscribers, error: subError } = await supabase
      .from('monthly_email_subscriptions')
      .select(
        'user_id, email, full_name, include_price_variations, include_top_movers, include_cheapest_chains, unsubscribe_token'
      )
      .eq('subscribed', true);

    if (subError) throw new Error(subError.message);
    if (!subscribers || subscribers.length === 0) {
      return new Response(
        JSON.stringify({ success: true, message: 'No active subscribers', recipients: 0 }),
        {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        }
      );
    }

    // Sem dado suficiente, não envia (nada de relatório vazio).
    if (!hasEnoughData([rises.length, drops.length, chains.length])) {
      return reply({ success: true, recipients: 0, sent: 0, reason: 'insufficient_data' });
    }

    // Create log entry
    const { data: logEntry } = await supabase
      .from('monthly_report_logs')
      .insert({
        report_month: reportMonth,
        recipients_count: subscribers.length,
        triggered_by: isManual ? 'manual' : 'cron',
      })
      .select('id')
      .single();

    let successCount = 0;
    let failureCount = 0;

    // Send emails in batches of 10
    const batchSize = 10;
    for (let i = 0; i < subscribers.length; i += batchSize) {
      const batch = subscribers.slice(i, i + batchSize) as Subscriber[];
      await Promise.allSettled(
        batch.map(async (sub) => {
          try {
            // só recebe quem tem perfil para este relatório
            const { data: allowed } = await supabase.rpc('can_receive_report', {
              p_user: sub.user_id,
              p_kind: 'monthly',
            });
            if (allowed !== true) return;
            const html = buildEmailHtml(sub, rises, drops, chains, reportMonth);
            const monthLabel = new Date(reportMonth + '-15').toLocaleDateString('pt-BR', {
              month: 'long',
              year: 'numeric',
            });
            const res = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${RESEND_API_KEY}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                from: 'PrecoBR <relatorios@mail.precobr.com.br>',
                to: [sub.email],
                subject: `📊 Relatório Mensal PrecoBR — ${monthLabel}`,
                html,
                ...(sub.unsubscribe_token
                  ? { headers: listUnsubscribeHeaders(sub.unsubscribe_token) }
                  : {}),
              }),
            });
            if (res.ok) {
              successCount++;
              await supabase
                .from('monthly_email_subscriptions')
                .update({ last_sent_at: new Date().toISOString() })
                .eq('user_id', sub.user_id);
            } else {
              failureCount++;
            }
          } catch {
            failureCount++;
          }
        })
      );
    }

    // Update log
    if (logEntry?.id) {
      await supabase
        .from('monthly_report_logs')
        .update({
          success_count: successCount,
          failure_count: failureCount,
          completed_at: new Date().toISOString(),
        })
        .eq('id', logEntry.id);
    }

    return new Response(
      JSON.stringify({
        success: true,
        report_month: reportMonth,
        recipients: subscribers.length,
        success_count: successCount,
        failure_count: failureCount,
      }),
      { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    );
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
});

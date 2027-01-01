import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { listUnsubscribeHeaders, unsubscribeFooterHtml } from '../_shared/emailConsent.ts';

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
};

// ── Authorization (added after the 2026-12 audit) ──────────────────────────────
// Only the cron job (valid x-scan-secret) or a logged-in admin / master_admin may send e-mails.
// The public anon key alone is NOT enough.
function __safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
type __Caller = {
  deny: Response | null;
  level: 'cron' | 'admin' | 'analyst' | 'none';
  email?: string;
};
async function authorizeCaller(req: Request): Promise<__Caller> {
  const secret = Deno.env.get('SCAN_CRON_SECRET') ?? '';
  const provided = req.headers.get('x-scan-secret') ?? '';
  if (secret && provided && __safeEqual(provided, secret)) return { deny: null, level: 'cron' };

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
      const { data: isAdmin } = await userClient.rpc('has_min_role', { min_role: 'admin' });
      if (isAdmin === true) return { deny: null, level: 'admin', email: user.email ?? undefined };
      // Analysts trigger threshold-breach e-mails from the alerts screen, but may only notify THEMSELVES
      // (they cannot read other users' e-mails through RLS either); this blocks use as a spam relay.
      const { data: isAnalyst } = await userClient.rpc('has_min_role', { min_role: 'analyst' });
      if (isAnalyst === true)
        return { deny: null, level: 'analyst', email: user.email ?? undefined };
    }
  }
  return {
    deny: new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
    }),
    level: 'none',
  };
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

serve(async (req) => {
  let __caller: __Caller = { deny: null, level: 'none' };
  if (req.method !== 'OPTIONS') {
    __caller = await authorizeCaller(req);
    if (__caller.deny) return __caller.deny;
  }
  // ✅ CORS preflight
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
    const body = await req.json();
    const {
      type, // "price_alert" | "threshold_breach"
      recipientEmail,
      recipientName,
      productName,
      chainName,
      oldPrice,
      newPrice,
      changePct,
      thresholdValue,
      thresholdType, // "pct" | "brl"
    } = body;

    if (
      __caller.level === 'analyst' &&
      String(recipientEmail ?? '').toLowerCase() !== String(__caller.email ?? '').toLowerCase()
    ) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: analistas só podem enviar para o próprio e-mail' }),
        {
          status: 403,
          headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
        }
      );
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY not configured');
    }

    // Preferência do destinatário: quem cancelou pelo link não recebe mais (o alerta segue visível no sistema).
    const sbSvc = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    const { data: gateRows } = await sbSvc.rpc('alert_email_gate', {
      p_email: String(recipientEmail ?? ''),
    });
    const gate = (Array.isArray(gateRows) ? gateRows[0] : gateRows) as
      | { allowed?: boolean; token?: string | null }
      | undefined;
    if (gate && gate.allowed === false) {
      return new Response(JSON.stringify({ success: true, skipped: 'unsubscribed' }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }
    const unsubToken = gate?.token ?? undefined;
    const footerNote = unsubToken
      ? unsubscribeFooterHtml('alert', unsubToken)
      : 'Você está recebendo este e-mail porque configurou alertas de preço.';

    let subject = '';
    let htmlBody = '';

    const formatBRL = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
    const formatPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

    if (type === 'threshold_breach') {
      const changeLabel =
        thresholdType === 'pct' ? formatPct(changePct) : formatBRL(Math.abs(newPrice - oldPrice));

      subject = `⚠️ Alerta de Preço Disparado: ${productName}`;
      htmlBody = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
        <!-- Header -->
        <tr>
          <td style="background:#dc2626;padding:24px 32px;">
            <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">⚠️ Alerta de Limiar Disparado</h1>
            <p style="margin:4px 0 0;color:#fecaca;font-size:13px;">PrecoBR · Monitoramento de Preços</p>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="padding:32px;">
            <p style="margin:0 0 16px;color:#374151;font-size:15px;">Olá${recipientName ? `, <strong>${esc(recipientName)}</strong>` : ''},</p>
            <p style="margin:0 0 24px;color:#374151;font-size:15px;">
              Um limiar de preço foi atingido para o produto monitorado:
            </p>
            <!-- Product card -->
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;margin-bottom:24px;">
              <tr>
                <td style="padding:20px 24px;">
                  <p style="margin:0 0 4px;font-size:18px;font-weight:700;color:#111827;">${esc(productName)}</p>
                  ${chainName ? `<p style="margin:0 0 16px;font-size:13px;color:#6b7280;">Rede: ${esc(chainName)}</p>` : ''}
                  <table width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="width:33%;text-align:center;padding:12px;background:#ffffff;border-radius:6px;margin-right:8px;">
                        <p style="margin:0;font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Preço Anterior</p>
                        <p style="margin:4px 0 0;font-size:20px;font-weight:700;color:#374151;">${formatBRL(oldPrice)}</p>
                      </td>
                      <td style="width:4%;text-align:center;font-size:20px;color:#9ca3af;">→</td>
                      <td style="width:33%;text-align:center;padding:12px;background:#ffffff;border-radius:6px;">
                        <p style="margin:0;font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Preço Atual</p>
                        <p style="margin:4px 0 0;font-size:20px;font-weight:700;color:#dc2626;">${formatBRL(newPrice)}</p>
                      </td>
                      <td style="width:4%;text-align:center;font-size:20px;color:#9ca3af;"></td>
                      <td style="width:26%;text-align:center;padding:12px;background:#dc2626;border-radius:6px;">
                        <p style="margin:0;font-size:11px;color:#fecaca;text-transform:uppercase;letter-spacing:0.05em;">Variação</p>
                        <p style="margin:4px 0 0;font-size:20px;font-weight:700;color:#ffffff;">${changeLabel}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 24px;color:#6b7280;font-size:13px;">
              Limiar configurado: variação de <strong>${thresholdType === 'pct' ? formatPct(thresholdValue) : formatBRL(thresholdValue)}</strong>
            </p>
            <a href="https://precobr.com.br/alertas-disparados"
               style="display:inline-block;background:#dc2626;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:600;">
              Ver Alertas Disparados →
            </a>
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;">
            <p style="margin:0;font-size:12px;color:#9ca3af;text-align:center;">
              PrecoBR · Monitoramento de Preços em Tempo Real<br>
              ${footerNote}
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
    } else {
      // price_alert type
      subject = `📊 Alerta de Preço: ${productName} atingiu seu limiar`;
      htmlBody = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#2563eb;padding:24px 32px;">
            <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">📊 Alerta de Preço Ativado</h1>
            <p style="margin:4px 0 0;color:#bfdbfe;font-size:13px;">PrecoBR · Monitoramento de Preços</p>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <p style="margin:0 0 16px;color:#374151;font-size:15px;">Olá${recipientName ? `, <strong>${esc(recipientName)}</strong>` : ''},</p>
            <p style="margin:0 0 24px;color:#374151;font-size:15px;">
              O produto <strong>${esc(productName)}</strong>${chainName ? ` na rede <strong>${esc(chainName)}</strong>` : ''} atingiu o limiar de variação configurado.
            </p>
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;margin-bottom:24px;">
              <tr>
                <td style="padding:20px 24px;">
                  <p style="margin:0 0 12px;font-size:16px;font-weight:700;color:#111827;">${esc(productName)}</p>
                  <p style="margin:0;font-size:14px;color:#374151;">
                    Variação detectada: <strong style="color:#2563eb;">${formatPct(changePct)}</strong>
                    (limiar: ${formatPct(thresholdValue)})
                  </p>
                  ${newPrice ? `<p style="margin:8px 0 0;font-size:14px;color:#374151;">Preço atual: <strong>${formatBRL(newPrice)}</strong></p>` : ''}
                </td>
              </tr>
            </table>
            <a href="https://precobr.com.br/alertas-preco"
               style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:600;">
              Gerenciar Alertas →
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;">
            <p style="margin:0;font-size:12px;color:#9ca3af;text-align:center;">
              PrecoBR · Monitoramento de Preços em Tempo Real<br>
              ${footerNote}
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'PrecoBR <relatorios@mail.precobr.com.br>',
        to: [recipientEmail],
        subject,
        html: htmlBody,
        ...(unsubToken ? { headers: listUnsubscribeHeaders(unsubToken) } : {}),
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data?.message ?? 'Resend API error');
    }

    return new Response(JSON.stringify({ success: true, id: data.id }), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
});

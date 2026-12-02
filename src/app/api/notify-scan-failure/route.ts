import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { escapeHtml } from '@/lib/escapeHtml';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();

    // Only logged-in admins / master admins may trigger failure e-mails (they go to all admins).
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { data: profileRows } = await supabase.rpc('get_my_profile');
    const callerRole = Array.isArray(profileRows) ? profileRows[0]?.role : undefined;
    if (callerRole !== 'admin' && callerRole !== 'master_admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { chainId, scanStatus, coverageRate, lastScanAt } = body;
    // Untrusted text that ends up inside the e-mail HTML: always escaped.
    const chainName = escapeHtml(body.chainName);
    const triggeredBy = body.triggeredBy ? escapeHtml(body.triggeredBy) : '';

    if (!chainId || !body.chainName) {
      return NextResponse.json({ error: 'chainId and chainName are required' }, { status: 400 });
    }

    // Fetch admin/analyst emails to notify
    const { data: recipients, error: recipientsError } = await supabase
      .from('user_profiles')
      .select('email, full_name')
      .in('role', ['admin', 'master_admin'])
      .eq('is_active', true);

    if (recipientsError) {
      console.error('Error fetching recipients:', recipientsError.message);
      return NextResponse.json({ error: 'Failed to fetch recipients' }, { status: 500 });
    }

    if (!recipients || recipients.length === 0) {
      return NextResponse.json({ error: 'No admin recipients found' }, { status: 404 });
    }

    // Send email via Resend
    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    if (!RESEND_API_KEY || RESEND_API_KEY === 'your-resend-api-key-here') {
      return NextResponse.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://precobr.com.br';
    const scanMonitorUrl = `${siteUrl}/admin/scan-monitor`;
    const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const lastScanFormatted = lastScanAt
      ? new Date(lastScanAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
      : 'Desconhecido';

    const statusLabel =
      scanStatus === 'error' || scanStatus === 'failed'
        ? 'Erro'
        : scanStatus === 'partial' || scanStatus === 'warning'
          ? 'Parcial'
          : escapeHtml(scanStatus ?? 'Falha');
    const coverageLabel =
      coverageRate != null && Number.isFinite(Number(coverageRate))
        ? `${Number(coverageRate)}%`
        : '—';

    const emailHtml = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
        <!-- Header -->
        <tr>
          <td style="background:#ef4444;padding:24px 32px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td>
                  <p style="margin:0;color:#ffffff;font-size:11px;font-weight:600;letter-spacing:1px;text-transform:uppercase;opacity:0.8;">PrecoBR · Alerta de Sistema</p>
                  <h1 style="margin:8px 0 0;color:#ffffff;font-size:22px;font-weight:700;">⚠️ Falha na Varredura Detectada</h1>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="padding:32px;">
            <p style="margin:0 0 20px;color:#374151;font-size:15px;line-height:1.6;">
              Uma falha foi detectada na varredura da rede <strong>${chainName}</strong> e os stakeholders foram notificados manualmente.
            </p>
            <!-- Details Card -->
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;margin-bottom:24px;">
              <tr><td style="padding:20px;">
                <table width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;">
                      <span style="color:#6b7280;font-size:13px;">Rede afetada</span>
                    </td>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;text-align:right;">
                      <strong style="color:#111827;font-size:13px;">${chainName}</strong>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;">
                      <span style="color:#6b7280;font-size:13px;">Status da varredura</span>
                    </td>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;text-align:right;">
                      <span style="background:#fee2e2;color:#dc2626;padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;">${statusLabel}</span>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;">
                      <span style="color:#6b7280;font-size:13px;">Cobertura atual</span>
                    </td>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;text-align:right;">
                      <strong style="color:#dc2626;font-size:13px;">${coverageLabel}</strong>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;">
                      <span style="color:#6b7280;font-size:13px;">Último scan</span>
                    </td>
                    <td style="padding:6px 0;border-bottom:1px solid #fecaca;text-align:right;">
                      <span style="color:#111827;font-size:13px;">${lastScanFormatted}</span>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;">
                      <span style="color:#6b7280;font-size:13px;">Notificado em</span>
                    </td>
                    <td style="padding:6px 0;text-align:right;">
                      <span style="color:#111827;font-size:13px;">${now}</span>
                    </td>
                  </tr>
                </table>
              </td></tr>
            </table>
            ${triggeredBy ? `<p style="margin:0 0 20px;color:#6b7280;font-size:13px;">Notificação disparada por: <strong style="color:#374151;">${triggeredBy}</strong></p>` : ''}
            <!-- CTA -->
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr><td align="center">
                <a href="${scanMonitorUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:14px;font-weight:600;">
                  Abrir Monitor de Varreduras →
                </a>
              </td></tr>
            </table>
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="background:#f9fafb;padding:16px 32px;border-top:1px solid #e5e7eb;">
            <p style="margin:0;color:#9ca3af;font-size:12px;text-align:center;">
              PrecoBR · Sistema de Monitoramento de Preços · <a href="${siteUrl}" style="color:#6b7280;">precobr.com.br</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    const emailResults = await Promise.allSettled(
      recipients.map(async (recipient) => {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'PrecoBR Alertas <alertas@precobr.com.br>',
            to: [recipient.email],
            subject: `⚠️ Falha na Varredura: ${chainName} — PrecoBR`,
            html: emailHtml,
          }),
        });
        if (!res.ok) {
          const errBody = await res.text();
          throw new Error(`Resend error for ${recipient.email}: ${errBody}`);
        }
        return recipient.email;
      })
    );

    const sent = emailResults.filter((r) => r.status === 'fulfilled').length;
    const failed = emailResults.filter((r) => r.status === 'rejected').length;

    return NextResponse.json({
      success: true,
      sent,
      failed,
      total: recipients.length,
    });
  } catch (err) {
    console.error('notify-scan-failure error:', err);
    return NextResponse.json({ error: 'Erro interno ao enviar a notificação' }, { status: 500 });
  }
}

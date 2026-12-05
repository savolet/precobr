import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

declare const Deno: {
  env: { get(key: string): string | undefined };
};

const formatBRL = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const formatPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

function pctColor(v: number): string {
  if (v > 5) return "#dc2626";
  if (v > 0) return "#d97706";
  if (v < -5) return "#16a34a";
  if (v < 0) return "#2563eb";
  return "#6b7280";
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
  avg_price: number;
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
}

async function fetchTopMovers(supabase: ReturnType<typeof createClient>): Promise<{ rises: TopMover[]; drops: TopMover[] }> {
  // Compare prices from last 30 days vs previous 30 days
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString();

  const { data: recentPrices } = await supabase
    .from("chain_prices")
    .select("product_id, chain_id, price, scanned_at, products(name), supermarket_chains(name)")
    .gte("scanned_at", thirtyDaysAgo)
    .order("scanned_at", { ascending: false })
    .limit(2000);

  const { data: prevPrices } = await supabase
    .from("chain_prices")
    .select("product_id, chain_id, price")
    .gte("scanned_at", sixtyDaysAgo)
    .lt("scanned_at", thirtyDaysAgo)
    .order("scanned_at", { ascending: false })
    .limit(2000);

  if (!recentPrices || !prevPrices) return { rises: [], drops: [] };

  // Get latest price per product+chain in recent period
  const recentMap = new Map<string, { price: number; product_name: string; chain_name: string }>();
  for (const row of recentPrices) {
    const key = `${row.product_id}||${row.chain_id}`;
    if (!recentMap.has(key)) {
      recentMap.set(key, {
        price: row.price,
        product_name: (row.products as { name: string } | null)?.name ?? "Produto",
        chain_name: (row.supermarket_chains as { name: string } | null)?.name ?? "Rede",
      });
    }
  }

  // Get avg price per product+chain in previous period
  const prevMap = new Map<string, { total: number; count: number }>();
  for (const row of prevPrices) {
    const key = `${row.product_id}||${row.chain_id}`;
    if (!prevMap.has(key)) prevMap.set(key, { total: 0, count: 0 });
    const entry = prevMap.get(key)!;
    entry.total += row.price;
    entry.count += 1;
  }

  const movers: TopMover[] = [];
  for (const [key, recent] of recentMap) {
    const prev = prevMap.get(key);
    if (!prev || prev.count === 0) continue;
    const oldPrice = prev.total / prev.count;
    if (oldPrice === 0) continue;
    const change_pct = ((recent.price - oldPrice) / oldPrice) * 100;
    if (Math.abs(change_pct) < 2) continue;
    movers.push({
      product_name: recent.product_name,
      chain_name: recent.chain_name,
      old_price: oldPrice,
      new_price: recent.price,
      change_pct,
    });
  }

  const sorted = movers.sort((a, b) => b.change_pct - a.change_pct);
  return {
    rises: sorted.filter((m) => m.change_pct > 0).slice(0, 5),
    drops: sorted.filter((m) => m.change_pct < 0).reverse().slice(0, 5),
  };
}

async function fetchCheapestChains(supabase: ReturnType<typeof createClient>): Promise<CheapestChain[]> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: prices } = await supabase
    .from("chain_prices")
    .select("chain_id, price, supermarket_chains(name)")
    .gte("scanned_at", since)
    .limit(5000);

  if (!prices || prices.length === 0) return [];

  const chainMap = new Map<string, { name: string; total: number; count: number }>();
  for (const row of prices) {
    const name = (row.supermarket_chains as { name: string } | null)?.name ?? "Rede";
    if (!chainMap.has(row.chain_id)) chainMap.set(row.chain_id, { name, total: 0, count: 0 });
    const entry = chainMap.get(row.chain_id)!;
    entry.total += row.price;
    entry.count += 1;
  }

  const chains: CheapestChain[] = [];
  for (const [, v] of chainMap) {
    if (v.count < 5) continue;
    chains.push({
      chain_name: v.name,
      avg_price: v.total / v.count,
      product_count: v.count,
      rank: 0,
    });
  }

  chains.sort((a, b) => a.avg_price - b.avg_price);
  chains.forEach((c, i) => (c.rank = i + 1));
  return chains.slice(0, 8);
}

function buildEmailHtml(subscriber: Subscriber, rises: TopMover[], drops: TopMover[], chains: CheapestChain[], reportMonth: string): string {
  const monthLabel = new Date(reportMonth + "-15").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  const moverRow = (m: TopMover, isRise: boolean) => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;">${m.product_name}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:12px;color:#6b7280;">${m.chain_name}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;text-align:right;">${formatBRL(m.old_price)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;text-align:right;">${formatBRL(m.new_price)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;font-weight:700;text-align:right;color:${pctColor(m.change_pct)};">${formatPct(m.change_pct)}</td>
    </tr>`;

  const chainRow = (c: CheapestChain) => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;font-weight:600;">#${c.rank}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;">${c.chain_name}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;text-align:right;">${formatBRL(c.avg_price)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #f3f4f6;font-size:12px;color:#6b7280;text-align:right;">${c.product_count} preços</td>
    </tr>`;

  const risesSection = subscriber.include_top_movers && rises.length > 0 ? `
    <tr><td style="padding:24px 32px 8px;">
      <h2 style="margin:0 0 12px;font-size:16px;font-weight:700;color:#dc2626;">📈 Maiores Altas do Mês</h2>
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
        <tbody>${rises.map((m) => moverRow(m, true)).join("")}</tbody>
      </table>
    </td></tr>` : "";

  const dropsSection = subscriber.include_top_movers && drops.length > 0 ? `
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
        <tbody>${drops.map((m) => moverRow(m, false)).join("")}</tbody>
      </table>
    </td></tr>` : "";

  const chainsSection = subscriber.include_cheapest_chains && chains.length > 0 ? `
    <tr><td style="padding:8px 32px 24px;">
      <h2 style="margin:0 0 12px;font-size:16px;font-weight:700;color:#2563eb;">🏪 Redes Mais Baratas do Mês</h2>
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #dbeafe;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#eff6ff;">
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">#</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Rede</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Preço Médio</th>
            <th style="padding:8px 12px;font-size:11px;color:#6b7280;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Cobertura</th>
          </tr>
        </thead>
        <tbody>${chains.map((c) => chainRow(c)).join("")}</tbody>
      </table>
    </td></tr>` : "";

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
              Olá${subscriber.full_name ? `, <strong>${subscriber.full_name}</strong>` : ""},
            </p>
            <p style="margin:12px 0 0;color:#374151;font-size:15px;line-height:1.6;">
              Aqui está o resumo de variações de preços do mês de <strong style="text-transform:capitalize;">${monthLabel}</strong> monitoradas pelo PrecoBR.
            </p>
          </td>
        </tr>
        ${risesSection}
        ${dropsSection}
        ${chainsSection}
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
              Você está recebendo este e-mail porque se inscreveu no Relatório Mensal.<br>
              <a href="https://precobr.com.br/relatorio-mensal" style="color:#6b7280;">Gerenciar preferências</a> · 
              <a href="https://precobr.com.br/relatorio-mensal?unsubscribe=1" style="color:#6b7280;">Cancelar inscrição</a>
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
  const secret = Deno.env.get("SCAN_CRON_SECRET") ?? "";
  const provided = req.headers.get("x-scan-secret") ?? "";
  if (secret && provided && __safeEqual(provided, secret)) return null;

  const authHeader = req.headers.get("Authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (url && anon && authHeader.startsWith("Bearer ")) {
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (user) {
      const { data: ok } = await userClient.rpc("has_min_role", { min_role: "admin" });
      if (ok === true) return null;
    }
  }
  return new Response(JSON.stringify({ error: "Unauthorized" }), {
    status: 401,
    headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method !== "OPTIONS") {
    const __deny = await authorizeCaller(req);
    if (__deny) return __deny;
  }
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "*",
      },
    });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

    if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY not configured");

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const body = await req.json().catch(() => ({}));
    const isManual = body?.manual === true;
    const previewEmail = body?.preview_email as string | undefined;

    const now = new Date();
    const reportMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    // Fetch data once for all subscribers
    const [{ rises, drops }, chains] = await Promise.all([
      fetchTopMovers(supabase),
      fetchCheapestChains(supabase),
    ]);

    // If preview mode: send to a single email
    if (previewEmail) {
      const html = buildEmailHtml(
        { user_id: "preview", email: previewEmail, full_name: "Usuário", include_price_variations: true, include_top_movers: true, include_cheapest_chains: true },
        rises, drops, chains, reportMonth
      );
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: "PrecoBR <relatorios@mail.precobr.com.br>", to: [previewEmail], subject: `[Preview] Relatório Mensal PrecoBR — ${reportMonth}`, html }),
      });
      const data = await res.json();
      return new Response(JSON.stringify({ success: res.ok, preview: true, id: data.id }), {
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    // Fetch all active subscribers
    const { data: subscribers, error: subError } = await supabase
      .from("monthly_email_subscriptions")
      .select("user_id, email, full_name, include_price_variations, include_top_movers, include_cheapest_chains")
      .eq("subscribed", true);

    if (subError) throw new Error(subError.message);
    if (!subscribers || subscribers.length === 0) {
      return new Response(JSON.stringify({ success: true, message: "No active subscribers", recipients: 0 }), {
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    // Create log entry
    const { data: logEntry } = await supabase
      .from("monthly_report_logs")
      .insert({ report_month: reportMonth, recipients_count: subscribers.length, triggered_by: isManual ? "manual" : "cron" })
      .select("id")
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
            const html = buildEmailHtml(sub, rises, drops, chains, reportMonth);
            const monthLabel = new Date(reportMonth + "-15").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
            const res = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                from: "PrecoBR <relatorios@mail.precobr.com.br>",
                to: [sub.email],
                subject: `📊 Relatório Mensal PrecoBR — ${monthLabel}`,
                html,
              }),
            });
            if (res.ok) {
              successCount++;
              await supabase
                .from("monthly_email_subscriptions")
                .update({ last_sent_at: new Date().toISOString() })
                .eq("user_id", sub.user_id);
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
        .from("monthly_report_logs")
        .update({ success_count: successCount, failure_count: failureCount, completed_at: new Date().toISOString() })
        .eq("id", logEntry.id);
    }

    return new Response(
      JSON.stringify({ success: true, report_month: reportMonth, recipients: subscribers.length, success_count: successCount, failure_count: failureCount }),
      { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } }
    );
  }
});

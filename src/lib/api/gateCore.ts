import { createHash } from 'node:crypto';

/**
 * Pure helpers of the /api/v1 rate-limit gate (no Next.js / Supabase imports so they can be unit-tested).
 * The counting itself lives in the database function public.api_gate (migration 20261204120000).
 */

type HeaderReader = { get(name: string): string | null };

/** API key from `x-api-key` or `Authorization: Bearer pbr_...`. Other bearer tokens are not API keys and are ignored. */
export function extractApiKey(headers: HeaderReader): string | null {
  const direct = headers.get('x-api-key')?.trim();
  if (direct) return direct.slice(0, 200);
  const auth = headers.get('authorization')?.trim();
  const match = auth?.match(/^Bearer\s+(pbr_\S+)$/i);
  return match ? match[1].slice(0, 200) : null;
}

/** Client IP as set by the platform proxy (first entry of x-forwarded-for, else x-real-ip). */
export function clientIp(headers: HeaderReader): string | null {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = headers.get('x-real-ip')?.trim();
  return real ? real.slice(0, 64) : null;
}

/** SHA-256 of the key, hex — the same value create_api_key stores in api_keys.key_hash. */
export function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** Salted SHA-256 of the IP. The raw IP is personal data and is never sent to the database. */
export function hashIp(ip: string, salt: string): string {
  return createHash('sha256').update(`${salt}|${ip}`).digest('hex');
}

export interface GateResult {
  allowed: boolean;
  status?: number;
  reason?: string;
  tier?: string;
  limit?: number;
  remaining?: number;
  reset?: number;
}

/** Validates what the database function returned; anything unexpected becomes null (the caller then fails open). */
export function parseGateResult(raw: unknown): GateResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.allowed !== 'boolean') return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  return {
    allowed: r.allowed,
    status: num(r.status),
    reason: typeof r.reason === 'string' ? r.reason : undefined,
    tier: typeof r.tier === 'string' ? r.tier : undefined,
    limit: num(r.limit),
    remaining: num(r.remaining),
    reset: num(r.reset),
  };
}

/**
 * Rate-limit response headers. For responses the CDN may cache (anonymous, allowed) Remaining/Reset are omitted: the
 * cached copy would freeze them and show every visitor the same stale number.
 */
export function gateHeaders(
  g: GateResult,
  opts: { cacheable?: boolean } = {}
): Record<string, string> {
  const h: Record<string, string> = {};
  if (g.limit !== undefined) h['X-RateLimit-Limit'] = String(g.limit);
  if (!opts.cacheable) {
    if (g.remaining !== undefined) h['X-RateLimit-Remaining'] = String(g.remaining);
    if (g.reset !== undefined) h['X-RateLimit-Reset'] = String(g.reset);
  }
  if (g.tier) h['X-RateLimit-Tier'] = g.tier;
  if (!g.allowed && g.reset !== undefined) h['Retry-After'] = String(g.reset);
  return h;
}

const MESSAGES: Record<string, string> = {
  invalid_key: 'Chave de API inválida, revogada ou expirada.',
  rate_limit: 'Limite de requisições por minuto do seu plano excedido.',
  monthly_quota: 'Cota mensal de requisições do seu plano esgotada.',
  feature_not_in_plan:
    'Este endpoint não está incluído no seu plano (ou exige chave de um plano pago). Veja os planos em /api-planos.',
  anonymous_rate_limit:
    'Limite de requisições sem chave excedido (60 por hora). Crie uma chave gratuita para aumentar o limite.',
};

export function blockedMessage(reason: string | undefined): string {
  return (reason && MESSAGES[reason]) || 'Requisição bloqueada.';
}

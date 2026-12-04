import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { CORS_HEADERS } from './v1';
import {
  blockedMessage,
  clientIp,
  extractApiKey,
  gateHeaders,
  hashApiKey,
  hashIp,
  parseGateResult,
  type GateResult,
} from './gateCore';

type Handler = (request: Request) => Promise<Response>;

// The salt only has to make the stored IP hash non-reversible by a lookup table; set API_RATE_SALT in production.
const IP_SALT = process.env.API_RATE_SALT || 'precobr-api-gate-v1';

/** Calls public.api_gate. Returns null when the limiter itself is unavailable (the API then fails OPEN). */
async function checkGate(request: Request, endpoint: string): Promise<GateResult | null> {
  try {
    const key = extractApiKey(request.headers);
    const ip = clientIp(request.headers);
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('api_gate', {
      p_key_hash: key ? hashApiKey(key) : null,
      p_ip_hash: key ? null : ip ? hashIp(ip, IP_SALT) : null,
      p_endpoint: endpoint,
    });
    if (error) {
      console.error('[api/v1] gate error (failing open):', error.message);
      return null;
    }
    return parseGateResult(data);
  } catch (e) {
    console.error('[api/v1] gate exception (failing open):', e);
    return null;
  }
}

/**
 * Wraps a /api/v1 handler with the key / rate-limit check.
 *  - invalid key -> 401, over the limit -> 429 (with Retry-After);
 *  - otherwise the handler runs and X-RateLimit-* headers are added;
 *  - responses to authenticated calls are never cached by the CDN (a cached response would skip the count).
 */
export function withApiGate(endpoint: string, handler: Handler): Handler {
  return async (request: Request) => {
    const gate = await checkGate(request, endpoint);

    if (gate && !gate.allowed) {
      return NextResponse.json(
        { error: blockedMessage(gate.reason), reason: gate.reason },
        { status: gate.status ?? 429, headers: { ...CORS_HEADERS, ...gateHeaders(gate) } }
      );
    }

    const response = await handler(request);
    // The CDN caches public responses; vary on the key headers so a cached anonymous answer is never served to a
    // request that carries a key (which would skip the count). Anonymous cache hits are not counted by design.
    response.headers.append('Vary', 'x-api-key, Authorization');
    if (gate) {
      const cacheable = gate.allowed && (!gate.tier || gate.tier === 'anonymous');
      for (const [name, value] of Object.entries(gateHeaders(gate, { cacheable })))
        response.headers.set(name, value);
      if (gate.tier && gate.tier !== 'anonymous') {
        response.headers.set('Cache-Control', 'private, no-store');
      }
    }
    return response;
  };
}

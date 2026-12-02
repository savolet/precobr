import { NextResponse } from 'next/server';

/** Shared plumbing for the public read-only /api/v1/* routes. */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

/** Integer query parameter clamped to [min, max]; NaN/missing falls back to `fallback`. */
export function intParam(raw: string | null, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

/** Only values from the allow-list reach `.order()`; anything else uses the default. */
export function sortParam<T extends string>(
  raw: string | null,
  allowed: readonly T[],
  fallback: T
): T {
  return (allowed as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback;
}

/** Escapes % and _ (and the escape char) so user text is matched literally by ilike. */
export function escapeLike(value: string): string {
  return value.replace(/[\%_]/g, (c) => `\${c}`);
}

export function jsonOk(body: unknown, sMaxAge = 300) {
  return NextResponse.json(body, {
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': `public, s-maxage=${sMaxAge}, stale-while-revalidate=${sMaxAge * 2}`,
    },
  });
}

/** Logs the real error on the server and returns a generic message (no table/column names leak to the public). */
export function jsonFail(
  scope: string,
  err: unknown,
  status = 500,
  message = 'Erro interno do servidor'
) {
  console.error(`[api/v1/${scope}]`, err);
  return NextResponse.json({ error: message }, { status, headers: CORS_HEADERS });
}

export function optionsResponse() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

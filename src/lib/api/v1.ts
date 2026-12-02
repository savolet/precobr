import { NextResponse } from 'next/server';

/** Shared plumbing for the public read-only /api/v1/* routes. */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export { escapeLike, intParam, sortParam } from './params';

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

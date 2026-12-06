// Unit tests for the /api/v1 gate helpers (fictitious keys and IPs only).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blockedMessage,
  clientIp,
  extractApiKey,
  gateHeaders,
  hashApiKey,
  hashIp,
  parseGateResult,
} from '../src/lib/api/gateCore.ts';

const headers = (o: Record<string, string>) => ({
  get: (name: string) => o[name.toLowerCase()] ?? null,
});

test('extractApiKey: x-api-key header', () => {
  assert.equal(extractApiKey(headers({ 'x-api-key': ' pbr_live_sk_abc ' })), 'pbr_live_sk_abc');
});

test('extractApiKey: Bearer token only when it is a PreçoBR key', () => {
  assert.equal(
    extractApiKey(headers({ authorization: 'Bearer pbr_live_sk_abc' })),
    'pbr_live_sk_abc'
  );
  assert.equal(
    extractApiKey(headers({ authorization: 'bearer pbr_live_sk_abc' })),
    'pbr_live_sk_abc'
  );
  // a JWT or any other bearer token is not an API key: the call is treated as anonymous, not rejected
  assert.equal(extractApiKey(headers({ authorization: 'Bearer eyJhbGciOi.fake.jwt' })), null);
  assert.equal(extractApiKey(headers({})), null);
});

test('extractApiKey: header wins and the value is length-capped', () => {
  assert.equal(
    extractApiKey(headers({ 'x-api-key': 'pbr_a', authorization: 'Bearer pbr_b' })),
    'pbr_a'
  );
  assert.equal(extractApiKey(headers({ 'x-api-key': 'x'.repeat(500) }))?.length, 200);
});

test('clientIp: first x-forwarded-for entry, then x-real-ip', () => {
  assert.equal(clientIp(headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })), '203.0.113.7');
  assert.equal(clientIp(headers({ 'x-real-ip': '198.51.100.9' })), '198.51.100.9');
  assert.equal(clientIp(headers({})), null);
});

test('hashApiKey matches the database digest(key, sha256) hex format', () => {
  const h = hashApiKey('pbr_live_sk_test');
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, hashApiKey('pbr_live_sk_test'));
  assert.notEqual(h, hashApiKey('pbr_live_sk_test2'));
});

test('hashIp: salted, stable and never contains the raw IP', () => {
  const a = hashIp('203.0.113.7', 'salt-1');
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, hashIp('203.0.113.7', 'salt-1'));
  assert.notEqual(a, hashIp('203.0.113.7', 'salt-2'));
  assert.ok(!a.includes('203'));
});

test('parseGateResult: accepts the database shape, rejects anything else', () => {
  assert.deepEqual(
    parseGateResult({ allowed: true, tier: 'free', limit: 10, remaining: 9, reset: 42 }),
    {
      allowed: true,
      status: undefined,
      reason: undefined,
      tier: 'free',
      limit: 10,
      remaining: 9,
      reset: 42,
    }
  );
  assert.equal(parseGateResult(null), null);
  assert.equal(parseGateResult('nope'), null);
  assert.equal(parseGateResult({ allowed: 'yes' }), null);
});

test('gateHeaders: rate-limit headers, Retry-After only when blocked', () => {
  const ok = gateHeaders({ allowed: true, tier: 'pro', limit: 100, remaining: 99, reset: 30 });
  assert.equal(ok['X-RateLimit-Limit'], '100');
  assert.equal(ok['X-RateLimit-Remaining'], '99');
  assert.equal(ok['X-RateLimit-Tier'], 'pro');
  assert.equal(ok['Retry-After'], undefined);

  const blocked = gateHeaders({
    allowed: false,
    status: 429,
    limit: 60,
    remaining: 0,
    reset: 1800,
  });
  assert.equal(blocked['Retry-After'], '1800');
});

test('gateHeaders: cacheable (anonymous) responses omit Remaining/Reset', () => {
  const h = gateHeaders(
    { allowed: true, tier: 'anonymous', limit: 60, remaining: 59, reset: 100 },
    { cacheable: true }
  );
  assert.equal(h['X-RateLimit-Limit'], '60');
  assert.equal(h['X-RateLimit-Tier'], 'anonymous');
  assert.equal(h['X-RateLimit-Remaining'], undefined);
  assert.equal(h['X-RateLimit-Reset'], undefined);
});

test('blockedMessage: known reasons and a safe default', () => {
  assert.match(blockedMessage('invalid_key'), /inválida/);
  assert.match(blockedMessage('feature_not_in_plan'), /plano/);
  assert.match(blockedMessage('anonymous_rate_limit'), /60 por hora/);
  assert.equal(blockedMessage('whatever'), 'Requisição bloqueada.');
  assert.equal(blockedMessage(undefined), 'Requisição bloqueada.');
});

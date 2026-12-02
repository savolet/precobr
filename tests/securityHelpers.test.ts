// Unit tests for the security helpers (fictitious input only).
// Run: node --test --experimental-strip-types "tests/**/*.test.ts"
import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeLike, intParam, sortParam } from '../src/lib/api/params.ts';
import { isBlockedHostName, isPrivateAddress } from '../src/lib/netGuard.ts';

test('intParam: clamps and rejects NaN', () => {
  assert.equal(intParam('abc', 50, 1, 200), 50);
  assert.equal(intParam(null, 50, 1, 200), 50);
  assert.equal(intParam('-5', 50, 1, 200), 1);
  assert.equal(intParam('99999', 50, 1, 200), 200);
  assert.equal(intParam('25', 50, 1, 200), 25);
});

test('sortParam: only allow-listed columns pass', () => {
  const allowed = ['name', 'avg_price'] as const;
  assert.equal(sortParam('avg_price', allowed, 'name'), 'avg_price');
  assert.equal(sortParam('password', allowed, 'name'), 'name');
  assert.equal(sortParam(null, allowed, 'name'), 'name');
});

test('escapeLike: wildcards and backslash become literals', () => {
  assert.equal(escapeLike('50%_off'), '50\\%\\_off');
  assert.equal(escapeLike('a\\b'), 'a\\\\b');
  assert.equal(escapeLike('arroz'), 'arroz');
});

test('isPrivateAddress: blocks internal ranges, allows public ones', () => {
  const internal = [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '224.0.0.1',
  ];
  for (const ip of internal) assert.equal(isPrivateAddress(ip), true, ip);

  const publicIps = [
    '8.8.8.8',
    '1.1.1.1',
    '172.15.0.1',
    '172.32.0.1',
    '200.150.10.5',
    '2606:4700:4700::1111',
  ];
  for (const ip of publicIps) assert.equal(isPrivateAddress(ip), false, ip);
});

test('isBlockedHostName: internal-looking names', () => {
  for (const h of [
    'localhost',
    'db.internal',
    'printer.local',
    'x.localhost',
    'a.lan',
    'ROUTER.HOME.ARPA',
  ]) {
    assert.equal(isBlockedHostName(h), true, h);
  }
  for (const h of ['www.carrefour.com.br', 'supernosso.com', 'internal-shop.com.br']) {
    assert.equal(isBlockedHostName(h), false, h);
  }
});

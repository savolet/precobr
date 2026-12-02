// Unit tests for the signed percentage formatter (fictitious input only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSignedPct } from '../src/lib/formatPct.ts';

test('formatSignedPct: sign follows the value', () => {
  assert.equal(formatSignedPct(5), '+5.0%');
  assert.equal(formatSignedPct(-2.14), '-2.1%');
  assert.equal(formatSignedPct(0), '0.0%');
  assert.equal(formatSignedPct(3.456, 2), '+3.46%');
});

test('formatSignedPct: missing values never print a fake number', () => {
  assert.equal(formatSignedPct(null), '—');
  assert.equal(formatSignedPct(undefined), '—');
  assert.equal(formatSignedPct(Number.NaN), '—');
});

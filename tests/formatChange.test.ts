// Unit tests for the nullable price-change helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compareDescNullsLast, csvChange, fmtChange } from '../src/lib/formatChange.ts';

test('fmtChange: NULL is a dash, never 0', () => {
  assert.equal(fmtChange(null), '—');
  assert.equal(fmtChange(undefined), '—');
  assert.equal(fmtChange(Number.NaN), '—');
  assert.equal(fmtChange(0), '0.0%');
  assert.equal(fmtChange(2.345), '+2.3%');
  assert.equal(fmtChange(-1.25, 2), '-1.25%');
});

test('csvChange: unknown is an empty cell', () => {
  assert.equal(csvChange(null), '');
  assert.equal(csvChange(0), '0.00');
  assert.equal(csvChange(3.14159), '3.14');
});

test('compareDescNullsLast: descending with NULLs at the end', () => {
  const sorted = [null, 1, 5, undefined, -2].sort(compareDescNullsLast);
  assert.deepEqual(sorted, [5, 1, -2, null, undefined]);
});

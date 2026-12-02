// Unit tests for the Brazilian number parser (fictitious input only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBrNumber } from '../src/lib/parseBrNumber.ts';

test('parseBrNumber: Brazilian format', () => {
  assert.equal(parseBrNumber('1.500,50'), 1500.5);
  assert.equal(parseBrNumber('1500,50'), 1500.5);
  assert.equal(parseBrNumber('1.234.567,89'), 1234567.89);
  assert.equal(parseBrNumber('R$ 3.000'), 3000);
});

test('parseBrNumber: plain format (the old bug turned 1500.50 into 150050)', () => {
  assert.equal(parseBrNumber('1500.50'), 1500.5);
  assert.equal(parseBrNumber('3000.5'), 3000.5);
  assert.equal(parseBrNumber('3000'), 3000);
  assert.equal(parseBrNumber('1,500.75'), 1500.75);
});

test('parseBrNumber: thousands separator without decimals', () => {
  assert.equal(parseBrNumber('1.500'), 1500);
  assert.equal(parseBrNumber('100.000'), 100000);
});

test('parseBrNumber: invalid input is NaN', () => {
  for (const bad of ['', 'abc', '1,2,3', '12a', '--5', '1..5', ',']) {
    assert.ok(Number.isNaN(parseBrNumber(bad)), bad);
  }
});

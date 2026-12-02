// Unit tests for the CSV cell helper (fictitious input only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, csvLine } from '../src/lib/csv.ts';

test('csvCell: quotes and doubles embedded quotes', () => {
  assert.equal(csvCell('Leite "Integral" 1L'), '"Leite ""Integral"" 1L"');
  assert.equal(csvCell('arroz'), '"arroz"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(undefined), '""');
});

test('csvCell: formula injection is neutralised for text', () => {
  assert.equal(csvCell('=HYPERLINK("http://x","y")'), '"\'=HYPERLINK(""http://x"",""y"")"');
  assert.equal(csvCell('+SUM(A1)'), '"\'+SUM(A1)"');
  assert.equal(csvCell('-cmd|calc'), '"\'-cmd|calc"');
  assert.equal(csvCell('@SUM(1)'), '"\'@SUM(1)"');
});

test('csvCell: numbers keep their sign', () => {
  assert.equal(csvCell(-5.2), '"-5.2"');
  assert.equal(csvCell('-5.20'), '"-5.20"');
  assert.equal(csvCell('+3,5'), '"+3,5"');
  assert.equal(csvCell('-2.5%'), '"-2.5%"');
  assert.equal(csvCell(0), '"0"');
});

test('csvLine: joins with the separator', () => {
  assert.equal(csvLine(['a', 'b"c', 1], ';'), '"a";"b""c";"1"');
});

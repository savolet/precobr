import test from 'node:test';
import assert from 'node:assert/strict';
import { assignChunks } from '../supabase/functions/_shared/cestaChunks.ts';

const mk = (n: number, w: number, p: string) =>
  Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, weight: w }));

test('toda rede cai em exatamente um bloco (nenhuma some, nenhuma repete)', () => {
  const items = [...mk(20, 1, 'v'), ...mk(7, 3, 'o')];
  const chunks = assignChunks(items, 6);
  const ids = chunks.flat().map((c) => c.id);
  assert.equal(chunks.length, 6);
  assert.equal(ids.length, items.length);
  assert.equal(new Set(ids).size, items.length);
});

test('equilibra a carga: bloco mais pesado não passa muito do mais leve', () => {
  const chunks = assignChunks([...mk(20, 1, 'v'), ...mk(7, 3, 'o')], 6);
  const loads = chunks.map((c) => c.reduce((s, x) => s + x.weight, 0));
  assert.ok(Math.max(...loads) - Math.min(...loads) <= 3, `cargas: ${loads}`);
});

test('determinístico: mesma entrada em outra ordem dá a mesma divisão', () => {
  const items = [...mk(10, 1, 'v'), ...mk(4, 3, 'o')];
  const a = assignChunks(items, 6).map((c) => c.map((x) => x.id).sort());
  const b = assignChunks([...items].reverse(), 6).map((c) => c.map((x) => x.id).sort());
  assert.deepEqual(a, b);
});

test('mais blocos que redes: sobram blocos vazios sem erro', () => {
  const chunks = assignChunks(mk(2, 1, 'v'), 6);
  assert.equal(chunks.flat().length, 2);
  assert.equal(chunks.length, 6);
});

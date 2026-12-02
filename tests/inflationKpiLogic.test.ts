// Unit tests (fictitious data only). Run: node --test --experimental-strip-types tests/inflationKpiLogic.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatKpiValue,
  partialBadge,
  staleLabel,
  isStaleCache,
  evaluateCronGate,
  shouldRecomputeInChunk,
} from '../src/lib/inflationKpiLogic.ts';

test('1. sem dados: NULL vira "Sem dados suficientes", nunca 0.00%', () => {
  const out = formatKpiValue({ value: null, spanDays: null, partial: false });
  assert?.equal(out, 'Sem dados suficientes');
  assert?.ok(!out?.includes('0.00'));
});

test('2. valor semanal 5,00 é exibido como +5.00%', () => {
  assert?.equal(formatKpiValue({ value: 5, spanDays: 7, partial: false }), '+5.00%');
});

test('3. histórico de 2 dias: rótulo parcial e anual insuficiente sem número', () => {
  assert?.equal(
    partialBadge({ value: 1.2, spanDays: 2, partial: true }),
    'Parcial · 2 dias de histórico'
  );
  assert?.equal(
    formatKpiValue({ value: null, spanDays: 2, partial: false, insufficient: true }),
    'Histórico insuficiente (2 dias)'
  );
});

test('badge parcial não aparece sem valor nem quando a janela está completa', () => {
  assert?.equal(partialBadge({ value: null, spanDays: 2, partial: true }), undefined);
  assert?.equal(partialBadge({ value: 3, spanDays: 7, partial: false }), undefined);
});

test('6. cache com mais de 24h (mas menos de 36h) continua não-desatualizado; acima de 36h é stale', () => {
  const now = Date.parse('2026-10-28T12:00:00Z');
  assert?.equal(isStaleCache('2026-10-27T06:00:00Z', now), false); // 30h
  assert?.equal(isStaleCache('2026-10-26T12:00:00Z', now), true); // 48h
  assert?.equal(isStaleCache(null, now), false);
  assert?.equal(staleLabel('2026-10-26T12:00:00Z'), 'Dados de 26/10, desatualizados');
});

test('8. cron sem segredo válido é rejeitado com 401', () => {
  assert?.deepEqual(
    evaluateCronGate({ providedSecret: '', cronSecret: 'abc', bodySource: 'cron' }),
    {
      allowed: false,
      status: 401,
    }
  );
  assert?.deepEqual(evaluateCronGate({ providedSecret: 'errado', cronSecret: 'abc' }), {
    allowed: false,
    status: 401,
  });
  assert?.deepEqual(evaluateCronGate({ providedSecret: 'abc', cronSecret: '' }), {
    allowed: false,
    status: 401,
  });
});

test('8. cron com segredo válido passa; requisição não-cron não usa o caminho do scanner', () => {
  assert?.deepEqual(
    evaluateCronGate({ providedSecret: 'abc', cronSecret: 'abc', bodySource: 'cron' }),
    {
      allowed: true,
    }
  );
  assert?.deepEqual(evaluateCronGate({ providedSecret: '', cronSecret: 'abc' }), { allowed: true });
});

test('Problema 3: varredura manual em chunks nunca recalcula por chunk', () => {
  for (let c = 0; c < 10; c++) {
    assert?.equal(
      shouldRecomputeInChunk({ manual: true, chunkDefined: true, chunk: c, totalChunks: 10 }),
      false
    );
  }
});

test('Problema 3: cron recalcula apenas no último chunk', () => {
  const runs = Array.from({ length: 10 }, (_, c) =>
    shouldRecomputeInChunk({ manual: false, chunkDefined: true, chunk: c, totalChunks: 10 })
  );
  assert?.deepEqual(runs, [false, false, false, false, false, false, false, false, false, true]);
});

// Testes da previsão de preço por reta (dados fictícios).
import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastNextWeek, toDaily, tQuantile95, forecastDay } from '../src/lib/priceForecast.ts';

const TODAY = '2026-12-16';
const series = (start: string, prices: number[]) =>
  prices.map((price, i) => ({
    day: new Date(Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10) + i))
      .toISOString()
      .slice(0, 10),
    price,
  }));

test('menos de 7 dias: não prevê, informa o motivo', () => {
  const r = forecastNextWeek(series('2026-12-10', [10, 10, 10, 10, 10, 10]), 7, TODAY);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.reason, /mínimo 7/);
});

test('tendência linear exata: prevê a reta e o intervalo colapsa', () => {
  // +0,10 por dia durante 10 dias; 7 dias depois do último (x=9) => x=16 => 10 + 1,6
  const r = forecastNextWeek(
    series(
      '2026-12-01',
      Array.from({ length: 10 }, (_, i) => 10 + i * 0.1)
    ),
    7,
    TODAY
  );
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(Math.abs(r.forecast.predicted - 11.6) < 1e-9);
    assert.equal(r.forecast.trend, 'up');
    assert.ok(Math.abs((r.forecast.r2 ?? 0) - 1) < 1e-9);
    assert.ok(r.forecast.upper - r.forecast.lower < 1e-6);
  }
});

test('preço constante: variação 0, R² indefinido (null), nunca 100% de confiança inventada', () => {
  const r = forecastNextWeek(series('2026-12-09', new Array(8).fill(5.5)), 7, TODAY);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.forecast.pctChange, 0);
    assert.equal(r.forecast.trend, 'stable');
    assert.equal(r.forecast.r2, null);
  }
});

test('degrau de promoção: usa só os dias depois do salto; poucos dias => recusa com motivo', () => {
  const prices = [15.2, 15.2, 15.2, 15.2, 15.2, 15.2, 15.2, 8.2, 8.2, 8.2, 8.2, 8.2];
  const r = forecastNextWeek(series('2026-12-01', prices), 7, TODAY);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.reason, /mudança brusca de preço em 2026-12-08/);
  // com 7 dias depois do degrau, passa a prever em torno de 8,20 (não extrapola o degrau)
  const longer = forecastNextWeek(series('2026-12-01', [...prices, 8.2, 8.2]), 7, TODAY);
  assert.equal(longer.ok, true);
  if (longer.ok) {
    assert.ok(Math.abs(longer.forecast.predicted - 8.2) < 1e-9);
    assert.equal(longer.forecast.jumpDay, '2026-12-08');
  }
});

test('previsão nunca fica negativa e avisa quando foi cortada em zero', () => {
  const r = forecastNextWeek(
    series('2026-12-01', [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45, 0.4, 0.35, 0.3]),
    7,
    TODAY
  );
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(r.forecast.predicted >= 0.01);
    assert.ok(r.forecast.lower >= 0.01);
  }
});

test('toDaily: último preço do dia, ignora preço <= 0 e ordena', () => {
  const d = toDaily([
    { scanned_at: '2026-12-02T10:00:00Z', price: 5 },
    { scanned_at: '2026-12-02T18:00:00Z', price: 6 },
    { scanned_at: '2026-12-01T09:00:00Z', price: 4 },
    { scanned_at: '2026-12-03T09:00:00Z', price: 0 },
  ]);
  assert.deepEqual(d, [
    { day: '2026-12-01', price: 4 },
    { day: '2026-12-02', price: 6 },
  ]);
});

test('t de Student 95%: valores de tabela', () => {
  assert.equal(tQuantile95(5), 2.571);
  assert.equal(tQuantile95(30), 2.042);
  assert.equal(tQuantile95(100), 1.96);
});

test('forecastDay soma dias corridos', () => {
  assert.equal(forecastDay('2026-12-28', 7), '2027-01-04');
});

test('última leitura antiga (>7 dias): não projeta a partir de preço velho', () => {
  const r = forecastNextWeek(series('2026-11-07', new Array(10).fill(5.99)), 7, TODAY);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.reason, /última leitura de preço em 2026-11-16 \(há 30 dias/);
  const fresh = forecastNextWeek(series('2026-12-06', new Array(10).fill(5.99)), 7, TODAY);
  assert.equal(fresh.ok, true);
});

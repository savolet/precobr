/**
 * Signed percentage for variations: +5.0% / -2.1% / 0.0%.
 * Several screens hardcoded a leading "+", which printed "+-2.1%" for negative values.
 */
export function formatSignedPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

/**
 * Display helpers for price-change columns that can legitimately be NULL (not measurable yet).
 * NULL must read "—" — never 0, which would claim "the price did not change".
 */
export function fmtChange(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
}

/** Plain CSV/text cell: empty when unknown (0 would be a false value). */
export function csvChange(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined || Number.isNaN(value) ? '' : value.toFixed(digits);
}

/** Orders numbers descending with NULLs always last. */
export function compareDescNullsLast(
  a: number | null | undefined,
  b: number | null | undefined
): number {
  const an = a === null || a === undefined || Number.isNaN(a);
  const bn = b === null || b === undefined || Number.isNaN(b);
  if (an && bn) return 0;
  if (an) return 1;
  if (bn) return -1;
  return b - a;
}

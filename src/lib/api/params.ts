/** Pure helpers for parsing public API query parameters (no framework imports, unit-tested). */

/** Integer query parameter clamped to [min, max]; NaN/missing falls back to `fallback`. */
export function intParam(raw: string | null, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

/** Only values from the allow-list reach `.order()`; anything else uses the default. */
export function sortParam<T extends string>(
  raw: string | null,
  allowed: readonly T[],
  fallback: T
): T {
  return (allowed as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback;
}

/** Escapes % and _ (and the escape char) so user text is matched literally by ilike. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => '\\' + c);
}

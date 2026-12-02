/**
 * Parses a number typed by a user in Brazilian or plain format.
 *
 *   "1.500,50" -> 1500.5   (dot = thousands, comma = decimal)
 *   "1500,50"  -> 1500.5
 *   "1500.50"  -> 1500.5   (a single dot followed by 1-2 digits is a decimal point, NOT thousands)
 *   "1.500"    -> 1500     (a dot followed by exactly 3 digits is a thousands separator)
 *   "3000"     -> 3000
 *
 * Returns NaN for anything that is not a plain number. Previously every dot was stripped, so "1500.50" became 150050.
 */
export function parseBrNumber(raw: string): number {
  const s = raw.trim().replace(/\s+/g, '').replace(/^R\$/i, '');
  if (!s || !/^[0-9.,]+$/.test(s)) return NaN;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  if (lastComma >= 0 && lastDot >= 0) {
    // Both present: the right-most one is the decimal separator.
    const decimalIsComma = lastComma > lastDot;
    const normalized = decimalIsComma
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '');
    return /^\d+(\.\d+)?$/.test(normalized) ? parseFloat(normalized) : NaN;
  }

  if (lastComma >= 0) {
    if (s.indexOf(',') !== lastComma) return NaN; // more than one comma
    const normalized = s.replace(',', '.');
    return /^\d+(\.\d+)?$/.test(normalized) ? parseFloat(normalized) : NaN;
  }

  if (lastDot >= 0) {
    const parts = s.split('.');
    const looksLikeThousands = parts.length > 1 && parts.slice(1).every((p) => p.length === 3);
    const normalized = looksLikeThousands ? parts.join('') : s;
    return /^\d+(\.\d+)?$/.test(normalized) ? parseFloat(normalized) : NaN;
  }

  return /^\d+$/.test(s) ? parseFloat(s) : NaN;
}

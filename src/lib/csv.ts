/**
 * CSV cell for spreadsheet export (Excel opens these files).
 *
 * - wraps the value in double quotes and doubles embedded quotes;
 * - neutralises formula injection: text that starts with = + - @ (or tab / carriage return) would be executed by
 *   Excel as a formula (scraped product names are untrusted), so it gets a leading apostrophe;
 * - real numbers and numeric strings ("-5.20", "1.234,56") are left untouched so negative values stay numeric.
 */
const NUMERIC = /^[-+]?\d+(?:[.,]\d+)*%?$/;
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let text = typeof value === 'number' && Number.isFinite(value) ? String(value) : String(value);
  if (typeof value !== 'number' && FORMULA_START.test(text) && !NUMERIC.test(text.trim())) {
    text = "'" + text;
  }
  return '"' + text.replace(/"/g, '""') + '"';
}

export function csvLine(values: unknown[], separator = ';'): string {
  return values.map(csvCell).join(separator);
}

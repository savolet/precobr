/** pt-BR currency, e.g. 12.5 -> "R$ 12,50" (toFixed(2) printed "12.50" with a dot). */
export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

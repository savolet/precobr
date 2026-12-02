/**
 * Escapa texto para uso seguro dentro de HTML gerado como string
 * (e-mails, janelas de impressão/exportação com document.write).
 * Valores vindos do banco ou de scrapers NUNCA devem ser interpolados sem passar por aqui.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Extracts the text of a PDF IN THE BROWSER (the file never leaves the user's machine) and returns it as lines.
 * The result is fed to parsePdfText(). Browser-only: it is imported dynamically by the page.
 */

import type { PdfToken } from './parsePdfConsulta.ts';

export const MAX_PDF_BYTES = 10_000_000;
const MAX_PAGES = 20;

interface TextItem {
  str: string;
  transform: number[];
}

export interface PdfContent {
  /** texto agrupado por linha visual (para cupom/DANFE) */
  lines: string[];
  /** trechos de texto com posição (para o leitor da tela de consulta da NFC-e) */
  tokens: PdfToken[];
}

export async function extractPdfLines(file: File): Promise<string[]> {
  return (await extractPdfContent(file)).lines;
}

export async function extractPdfContent(file: File): Promise<PdfContent> {
  if (file.size > MAX_PDF_BYTES) throw new Error('PDF grande demais para ser uma nota fiscal.');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const pdf = await task.promise;
  const lines: string[] = [];
  const tokens: PdfToken[] = [];
  const pages = Math.min(pdf.numPages, MAX_PAGES);
  for (let p = 1; p <= pages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const raw of content.items as unknown[]) {
      const it = raw as TextItem;
      if (typeof it.str !== 'string' || !Array.isArray(it.transform)) continue;
      // todos os trechos (inclusive os de espaço) entram nos tokens com posição
      tokens.push({ page: p, x: it.transform[4], y: it.transform[5], s: it.str });
      if (it.str.trim() === '') continue;
      const y = Math.round(it.transform[5] / 3); // items on the same visual line differ by a few units
      const row = rows.get(y) ?? [];
      row.push({ x: it.transform[4], s: it.str });
      rows.set(y, row);
    }
    // top of the page first (PDF y grows upwards)
    for (const y of Array.from(rows.keys()).sort((a, b) => b - a)) {
      lines.push(
        rows
          .get(y)!
          .sort((a, b) => a.x - b.x)
          .map((r) => r.s)
          .join(' ')
      );
    }
  }
  await task.destroy();
  return { lines, tokens };
}

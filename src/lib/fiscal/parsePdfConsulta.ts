/**
 * Tabela de itens da tela de CONSULTA da NFC-e (portal da SEFAZ, ex.: nfce.fazenda.sp.gov.br) impressa em PDF pelo navegador.
 *
 * Esse layout é um cupom ESTREITO em que o item ocupa de 1 a 3 linhas de descrição, seguidas da linha de quantidade:
 *
 *     NOME DO PRODUTO COM NOME LONGO         Vl. Total      <- 1ª linha do item (rótulo "Vl. Total" à direita)
 *     QUE QUEBRA (Código: 1234567 )                 15,90   <- o TOTAL fica uma linha abaixo do rótulo
 *     Qtde.: 1  UN: UN  Vl. Unit.: 15,9                      <- âncora do item
 *
 * Agrupar o texto por linha embaralha tudo (o total cai em linhas que não são as do item), então aqui o texto chega com
 * POSIÇÃO (x, y de cada trecho) e cada item é montado a partir da âncora "Qtde.:":
 *  - o bloco do item são as linhas coladas acima da âncora (espaçamento ~4 dentro do item contra ~6 entre itens);
 *  - nome e código vêm da parte esquerda do bloco; o total é o número da coluna da direita dentro do bloco.
 *
 * É heurístico como o resto da leitura de PDF: o chamador marca tudo como "conferir". Nunca lê CPF/nome do consumidor.
 */

export interface PdfToken {
  page: number;
  x: number;
  /** coordenada PDF: cresce para CIMA (a linha de cima tem y maior) */
  y: number;
  s: string;
}

export interface ConsultaRow {
  codigo: string;
  nome: string;
  unidade: string;
  qtd: number;
  unit: number;
  total: number;
}

const NUMTOK = /^\d+(?:\.\d{3})*,\d+$/;
const INTTOK = /^\d+$/;
const QTY_LABEL = /^Qtde\.?:?$/i;
const X_TOTAL_MIN = 440; // coluna do total (direita do cupom estreito)
const Y_SAME_ROW = 1.2; // tolerância para considerar a mesma linha
const Y_ITEM_GAP = 5; // linhas do mesmo item distam ~4; itens distintos distam ~6

const br = (s: string): number => Number(s.replace(/\./g, '').replace(',', '.'));

/** Une os trechos de uma linha (já ordenados por x); os trechos de espaço do pdf.js preservam a separação. */
const joinRow = (toks: PdfToken[]): string => toks.map((t) => t.s).join('');

export function consultaRows(tokens: PdfToken[]): ConsultaRow[] {
  const rows: ConsultaRow[] = [];
  const pages = Array.from(new Set(tokens.map((t) => t.page))).sort((a, b) => a - b);
  for (const page of pages) {
    const toks = tokens.filter((t) => t.page === page && t.s.trim() !== '');
    // espaços (trechos em branco) só servem para separar palavras na montagem do nome
    const withSpaces = tokens.filter((t) => t.page === page);
    const anchors = toks.filter((t) => QTY_LABEL.test(t.s.trim()));
    for (const a of anchors) {
      const rowQ = toks.filter((t) => Math.abs(t.y - a.y) <= Y_SAME_ROW).sort((p, q) => p.x - q.x);
      const after = rowQ.filter((t) => t.x > a.x);

      // quantidade: primeiro número depois do rótulo
      const qtdTok = after.find((t) => NUMTOK.test(t.s.trim()) || INTTOK.test(t.s.trim()));
      if (!qtdTok) continue;
      const qtd = br(qtdTok.s.trim());

      // unidade: trecho logo depois do rótulo "UN:"
      const iUn = after.findIndex((t) => /^UN:?$/i.test(t.s.trim()));
      const unidade = iUn >= 0 ? (after[iUn + 1]?.s.trim() ?? '') : '';

      // preço unitário: primeiro decimal com vírgula depois da quantidade e antes da coluna do total
      const unitTok = after.find(
        (t) => NUMTOK.test(t.s.trim()) && t.x > qtdTok.x && t.x < X_TOTAL_MIN
      );
      if (!unitTok) continue;
      const unit = br(unitTok.s.trim());

      // bloco do item: sobe a partir da âncora enquanto as linhas estiverem coladas (gap <= Y_ITEM_GAP)
      const above = toks
        .filter((t) => t.y > a.y + Y_SAME_ROW)
        .map((t) => t.y)
        .sort((p, q) => p - q);
      let topY = a.y;
      for (const y of above) {
        if (y - topY <= Y_SAME_ROW) continue; // mesma linha que a já incluída
        if (y - topY > Y_ITEM_GAP) break; // espaço grande: começa outro item (ou cabeçalho)
        topY = y;
      }
      const inBlock = (t: PdfToken) => t.y >= a.y - Y_SAME_ROW && t.y <= topY + Y_SAME_ROW;

      // total: número decimal da coluna da direita dentro do bloco (linha abaixo do rótulo "Vl. Total")
      const totalTok = toks
        .filter((t) => inBlock(t) && t.x >= X_TOTAL_MIN && NUMTOK.test(t.s.trim()))
        .sort((p, q) => p.y - q.y)[0];
      if (!totalTok) continue;
      const total = br(totalTok.s.trim());

      // nome e código: parte esquerda do bloco, sem a linha da quantidade, de cima para baixo
      const leftRows = Array.from(
        new Set(
          withSpaces
            .filter((t) => inBlock(t) && t.x < X_TOTAL_MIN && Math.abs(t.y - a.y) > Y_SAME_ROW)
            .map((t) => Math.round(t.y * 2) / 2)
        )
      ).sort((p, q) => q - p);
      const text = leftRows
        .map((y) =>
          joinRow(
            withSpaces
              .filter((t) => inBlock(t) && t.x < X_TOTAL_MIN && Math.abs(t.y - y) <= Y_SAME_ROW)
              .sort((p, q) => p.x - q.x)
          )
        )
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      const cut = text.search(/\(\s*C[óo]digo:/i);
      const nome = (cut >= 0 ? text.slice(0, cut) : text).replace(/[()\s]+$/g, '').trim();
      const cm = text.match(/C[óo]digo:\s*([0-9A-Za-z.-]*)/i);
      if (nome.length < 3) continue;
      rows.push({ codigo: cm?.[1] ?? '', nome, unidade, qtd, unit, total });
    }
  }
  return rows;
}

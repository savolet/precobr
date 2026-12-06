import {
  cnpjFromChave,
  modeloFromChave,
  normalizeChave,
  UF_BY_CODE,
  validateChave,
} from './chave.ts';
import { consultaRows, type PdfToken } from './parsePdfConsulta.ts';
import type { FiscalDoc, FiscalItem, ParseResult } from './types.ts';

/**
 * Reads a DANFE / DANFE-NFC-e / extrato do CF-e-SAT from the TEXT of its PDF (extracted in the browser, see pdfText.ts).
 *
 * This is HEURISTIC by nature: PDFs have no structure, every issuer's software lays the table out differently, and a PDF
 * carries no protocol and none of the tax-reform fields. Therefore:
 *  - the access key (44 digits, check digit validated) is the anchor; model, state and issuer CNPJ come FROM THE KEY;
 *  - items are recognised by two column patterns (cupom: "cod desc qtd un unit total" and A4 DANFE with NCM/CFOP columns);
 *  - everything read from a PDF is flagged "conferir" and the user must confirm the items before saving;
 *  - the consumer's CPF/name is never read.
 * When no item is recognised the caller should tell the user to send the XML instead.
 */

const NUM = String.raw`\d{1,3}(?:\.\d{3})*,\d{2,4}|\d+,\d{2,4}|\d+\.\d{2,4}`;
const QTY = String.raw`\d{1,3}(?:\.\d{3})*(?:,\d{1,4})?|\d+(?:\.\d{1,4})?`;

// cupom (NFC-e / SAT):   001 ARROZ TIPO 1 5KG 2,0000 UN 25,00 50,00
const CUPOM = new RegExp(
  String.raw`^(\S{1,20})\s+(.{3,80}?)\s+(${QTY})\s+([A-Za-z]{1,4})\s+(${NUM})\s+(${NUM})$`
);
// A4 DANFE: COD DESC NCM CST CFOP UN QTD V.UNIT V.TOTAL ...
const DANFE = new RegExp(
  String.raw`^(\S{1,20})\s+(.{3,80}?)\s+(\d{8})\s+\d{3,4}\s+(\d{4})\s+([A-Za-z]{1,4})\s+(${NUM})\s+(${NUM})\s+(${NUM})`
);

const br = (s: string): number => {
  const clean = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(clean);
  return Number.isFinite(n) ? n : NaN;
};

/** Finds the first valid 44-char access key in the text (printed in groups of 4 or in one block). */
export function findChave(text: string): string | null {
  // sliding window over whitespace-separated tokens: the key is printed in 11 groups of 4 (or as one 44-char block),
  // possibly preceded by words such as "Chave de acesso"; a fixed regex would latch onto the wrong window
  const tokens = text.split(/[\s.]+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    if (/^[0-9A-Za-z]{44}$/.test(tokens[i])) {
      const check = validateChave(tokens[i]);
      if (check.ok) return check.chave;
    }
    if (i + 11 <= tokens.length) {
      const win = tokens.slice(i, i + 11);
      if (win.every((t) => /^[0-9A-Za-z]{4}$/.test(t))) {
        const check = validateChave(win.join(''));
        if (check.ok) return check.chave;
      }
    }
  }
  return null;
}

function emissaoOf(text: string): { dia: string; iso: string } {
  const m = text.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return { dia: '', iso: '' };
  const dia = `${m[3]}-${m[2]}-${m[1]}`;
  const time = m[4] ? `${m[4]}:${m[5]}:${m[6] ?? '00'}` : '00:00:00';
  return { dia, iso: `${dia}T${time}-03:00` };
}

function emitterName(lines: string[]): string {
  for (const line of lines.slice(0, 25)) {
    const m = line.match(/^(.{3,80}?)\s+CNPJ[:\s]/i);
    if (m && !/consumidor|destinat/i.test(m[1])) return m[1].trim();
  }
  // tela de consulta da NFC-e: o nome do emitente fica numa linha e "CNPJ: ..." na linha seguinte
  const head = lines.slice(0, 25);
  for (let i = 1; i < head.length; i++) {
    if (/^CNPJ[:\s]/i.test(head[i]) && !/consumidor|destinat|^CNPJ/i.test(head[i - 1]))
      return head[i - 1].trim();
  }
  return '';
}

export function parsePdfText(lines: string[], tokens?: PdfToken[]): ParseResult {
  const cleaned = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const all = cleaned.join('\n');
  // PDF sem camada de texto: "Microsoft Print to PDF" desenha as letras como vetores e PDF escaneado é imagem.
  // O olho vê a chave, mas não há texto para ler; dizer isso em vez de "não encontrei a chave".
  if (all.replace(/\s/g, '').length < 30) {
    return {
      ok: false,
      error:
        'Este PDF não tem texto selecionável (foi gerado por "Microsoft Print to PDF" ou é uma imagem escaneada), então não consigo ler a chave. Gere o PDF de novo pelo navegador usando "Salvar como PDF" (não "Microsoft Print to PDF") ou envie o XML da nota.',
    };
  }
  const chave = findChave(all);
  if (!chave) {
    return {
      ok: false,
      error:
        'Não encontrei a chave de acesso (44 dígitos) neste PDF. Se for um PDF escaneado (imagem), envie o XML da nota.',
    };
  }
  const modelo = modeloFromChave(chave);
  if (modelo !== '55' && modelo !== '65' && modelo !== '59') {
    return { ok: false, error: `Modelo de nota não suportado: ${modelo}.` };
  }

  const itens: FiscalItem[] = [];
  const pushItem = (
    codigo: string,
    nome: string,
    ncm: string,
    cfop: string,
    unidade: string,
    qtd: number,
    unit: number,
    total: number
  ): void => {
    if (![qtd, unit, total].every((v) => Number.isFinite(v)) || !(qtd > 0) || nome.length < 3)
      return;
    // sanity: qty x unit should be close to the total (± 1 cent per unit, or a discount of up to 100%)
    if (
      Math.abs(qtd * unit - total) > Math.max(0.05, qtd * unit * 0.5) &&
      total > qtd * unit + 0.05
    )
      return;
    itens.push({
      n: itens.length + 1,
      codigo,
      nome: nome.trim(),
      ean: '',
      ncm,
      cfop,
      unidade: unidade.toUpperCase(),
      quantidade: qtd,
      precoUnitario: unit,
      precoUnitarioLiquido: Math.round((total / qtd) * 10000) / 10000,
      valorBruto: Math.round(qtd * unit * 100) / 100,
      desconto: Math.max(0, Math.round((qtd * unit - total) * 100) / 100),
      valorTotal: total,
      reforma: {
        hasFields: false,
        cstIbsCbs: null,
        classTrib: null,
        vCbs: null,
        vIbs: null,
        vIs: null,
      },
    });
  };
  for (const line of cleaned) {
    const d = line.match(DANFE);
    if (d) {
      pushItem(d[1], d[2], d[3], d[4], d[5], br(d[6]), br(d[7]), br(d[8]));
      continue;
    }
    const c = line.match(CUPOM);
    if (c) pushItem(c[1], c[2], '', '', c[4], br(c[3]), br(c[5]), br(c[6]));
  }
  // tela de consulta da NFC-e impressa pelo navegador (cupom estreito, item em 1-3 linhas): leitura por posição
  if (itens.length === 0 && tokens && tokens.length > 0) {
    for (const r of consultaRows(tokens))
      pushItem(r.codigo, r.nome, '', '', r.unidade, r.qtd, r.unit, r.total);
  }
  if (itens.length === 0) {
    return {
      ok: false,
      error:
        'Encontrei a chave de acesso, mas não consegui reconhecer a tabela de itens deste PDF. Envie o XML da nota (é mais confiável).',
    };
  }

  const emissao = emissaoOf(all);
  const doc: FiscalDoc = {
    modelo: modelo as FiscalDoc['modelo'],
    chave,
    numero: String(Number(normalizeChave(chave).slice(25, 34))), // nNF (or nCFe block) from the key
    serie: String(Number(normalizeChave(chave).slice(22, 25))),
    emissao: emissao.iso,
    emissaoDia: emissao.dia,
    emitente: {
      cnpj: cnpjFromChave(chave),
      nome: emitterName(cleaned),
      fantasia: '',
      uf: UF_BY_CODE[chave.slice(0, 2)] ?? '',
      municipio: '',
    },
    valorTotal: itens.reduce((s, i) => s + i.valorTotal, 0),
    itens,
    autorizada: null,
    origem: 'pdf',
    avisos: [
      'Itens lidos do PDF por reconhecimento de texto: CONFIRA nomes, quantidades e preços antes de importar.',
      'PDF não traz protocolo de autorização nem os campos da reforma tributária; prefira o XML.',
    ],
  };
  if (!doc.emissaoDia)
    doc.avisos.push('Não consegui ler a data de emissão: a nota será importada sem data.');
  return { ok: true, doc };
}

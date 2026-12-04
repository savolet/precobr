import { XMLParser } from 'fast-xml-parser';
import {
  cnpjFromChave,
  modeloFromChave,
  normalizeChave,
  UF_BY_CODE,
  validateChave,
} from './chave.ts';
import type { FiscalDoc, FiscalItem, ParseResult } from './types.ts';

/**
 * XML parser for Brazilian consumer-purchase documents:
 *   - NF-e   (model 55)  <nfeProc>/<NFe>/<infNFe>
 *   - NFC-e  (model 65)  same layout as the NF-e (used by SP and every other state)
 *   - CF-e   (model 59)  <CFe>/<infCFe> — SAT cupom fiscal eletrônico (SP)
 *
 * PRIVACY (LGPD): the consumer's CPF/name (<dest>) is NEVER read, stored or returned. Only the issuer (a company) and the
 * item lines are extracted.
 *
 * Security: XML with DOCTYPE / ENTITY declarations is rejected (legitimate fiscal XML has none), and size is capped.
 */

export const MAX_XML_CHARS = 10_000_000;
const MAX_ITEMS = 5000;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false, // keep every value as text: codes like "00123" or "SEM GTIN" must not become numbers
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  isArray: (name) => name === 'det' || name === 'NFe' || name === 'infAdic',
});

type Node = Record<string, unknown>;

const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

function dig(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const key of path.split('.')) {
    if (Array.isArray(cur)) cur = cur[0];
    if (!isNode(cur)) return undefined;
    cur = cur[key];
  }
  return Array.isArray(cur) ? cur[0] : cur;
}

function text(obj: unknown, path: string): string {
  const v = dig(obj, path);
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
}

function num(obj: unknown, path: string): number {
  const t = text(obj, path).replace(',', '.');
  const n = Number(t);
  return t !== '' && Number.isFinite(n) ? n : 0;
}

function optNum(obj: unknown, path: string): number | null {
  const t = text(obj, path).replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** First numeric value of an element called `key` anywhere below `obj`. */
function findNum(obj: unknown, key: string, depth = 0): number | null {
  if (depth > 8 || obj === null || typeof obj !== 'object') return null;
  if (Array.isArray(obj)) {
    for (const el of obj) {
      const r = findNum(el, key, depth + 1);
      if (r !== null) return r;
    }
    return null;
  }
  for (const [k, v] of Object.entries(obj as Node)) {
    if (k === key && (typeof v === 'string' || typeof v === 'number')) {
      const n = Number(String(v).replace(',', '.'));
      if (Number.isFinite(n)) return n;
    }
    if (typeof v === 'object') {
      const r = findNum(v, key, depth + 1);
      if (r !== null) return r;
    }
  }
  return null;
}

function findText(obj: unknown, key: string, depth = 0): string | null {
  if (depth > 8 || obj === null || typeof obj !== 'object') return null;
  if (Array.isArray(obj)) {
    for (const el of obj) {
      const r = findText(el, key, depth + 1);
      if (r !== null) return r;
    }
    return null;
  }
  for (const [k, v] of Object.entries(obj as Node)) {
    if (k === key && (typeof v === 'string' || typeof v === 'number')) return String(v).trim();
    if (typeof v === 'object') {
      const r = findText(v, key, depth + 1);
      if (r !== null) return r;
    }
  }
  return null;
}

/** Declared tax-reform values of one item (NT 2025.002 groups IBSCBS and IS under det/imposto). */
function parseReformaDeclared(imposto: unknown): FiscalItem['reforma'] {
  const ibscbs = dig(imposto, 'IBSCBS');
  const is = dig(imposto, 'IS');
  const hasIbsCbs = isNode(ibscbs);
  const hasIs = isNode(is);
  const vIbsDirect = hasIbsCbs ? findNum(ibscbs, 'vIBS') : null;
  const vIbsUf = hasIbsCbs ? findNum(ibscbs, 'vIBSUF') : null;
  const vIbsMun = hasIbsCbs ? findNum(ibscbs, 'vIBSMun') : null;
  const vIbs =
    vIbsDirect !== null
      ? vIbsDirect
      : vIbsUf !== null || vIbsMun !== null
        ? (vIbsUf ?? 0) + (vIbsMun ?? 0)
        : null;
  return {
    hasFields: hasIbsCbs || hasIs,
    cstIbsCbs: hasIbsCbs ? findText(ibscbs, 'CST') : null,
    classTrib: hasIbsCbs ? findText(ibscbs, 'cClassTrib') : null,
    vCbs: hasIbsCbs ? findNum(ibscbs, 'vCBS') : null,
    vIbs,
    vIs: hasIs ? findNum(is, 'vIS') : null,
  };
}

function parseItems(dets: unknown, isSat: boolean): FiscalItem[] {
  const list = Array.isArray(dets) ? dets : dets ? [dets] : [];
  const items: FiscalItem[] = [];
  for (const det of list.slice(0, MAX_ITEMS)) {
    const prod = dig(det, 'prod');
    if (!isNode(prod)) continue;
    const quantidade = num(prod, 'qCom');
    const vUnCom = num(prod, 'vUnCom');
    const vProd = num(prod, 'vProd');
    const desconto = num(prod, 'vDesc');
    // SAT carries the net item value in vItem; NF-e/NFC-e: vProd - vDesc
    const valorTotal =
      (isSat ? optNum(prod, 'vItem') : null) ?? Math.round((vProd - desconto) * 100) / 100;
    if (!(quantidade > 0) || !(valorTotal >= 0) || text(prod, 'xProd') === '') continue;
    const ean = text(prod, 'cEAN');
    items.push({
      n: Number(isNode(det) ? (det['@_nItem'] as string) : 0) || items.length + 1,
      codigo: text(prod, 'cProd'),
      nome: text(prod, 'xProd'),
      ean: ean === 'SEM GTIN' || /^0+$/.test(ean) ? '' : ean,
      ncm: text(prod, 'NCM'),
      cfop: text(prod, 'CFOP'),
      unidade: text(prod, 'uCom'),
      quantidade,
      precoUnitario: vUnCom,
      // what was really paid per unit (after discount); equals vUnCom when there is no discount
      precoUnitarioLiquido: Math.round((valorTotal / quantidade) * 10000) / 10000,
      valorBruto: vProd,
      desconto,
      valorTotal,
      reforma: parseReformaDeclared(isNode(det) ? det['imposto'] : undefined),
    });
  }
  return items;
}

const fail = (error: string): ParseResult => ({ ok: false, error });

/** "2026-12-01T10:30:00-03:00" -> "2026-12-01"; "20261201" -> "2026-12-01"; invalid -> "". */
function dayOf(raw: string): string {
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  return compact ? `${compact[1]}-${compact[2]}-${compact[3]}` : '';
}

export function parseFiscalXml(xmlText: string): ParseResult {
  if (typeof xmlText !== 'string' || xmlText.trim() === '') return fail('Arquivo vazio.');
  if (xmlText.length > MAX_XML_CHARS)
    return fail('Arquivo grande demais para ser uma nota fiscal.');
  if (/<!DOCTYPE|<!ENTITY/i.test(xmlText)) return fail('XML com DOCTYPE/ENTITY não é aceito.');

  let root: Node;
  try {
    root = parser.parse(xmlText) as Node;
  } catch {
    return fail('Arquivo XML inválido.');
  }
  if (!isNode(root)) return fail('Arquivo XML inválido.');

  // documents that are NOT a purchase note: say what they are instead of "invalid"
  if ('procEventoNFe' in root || 'envEvento' in root || 'evento' in root || 'retEvento' in root) {
    return fail(
      'Este XML é um evento (cancelamento, carta de correção etc.), não uma nota. Envie o XML da nota.'
    );
  }
  if ('CFeCanc' in root || 'CfeCanc' in root)
    return fail('Este XML é o cancelamento de um cupom fiscal (CF-e), não a venda.');
  if (
    'NFSe' in root ||
    'CompNfse' in root ||
    'GerarNfseResposta' in root ||
    'ConsultarNfseResposta' in root
  ) {
    return fail('NFS-e (nota de serviço) ainda não é suportada: ela não traz preços de produtos.');
  }
  if ('cteProc' in root || 'CTe' in root || 'procInutNFe' in root || 'inutNFe' in root) {
    return fail('Este tipo de documento (CT-e, inutilização etc.) não é uma nota de compra.');
  }

  const avisos: string[] = [];

  // ── NF-e / NFC-e ──────────────────────────────────────────────────────────────
  const nfeProc = dig(root, 'nfeProc');
  const nfeNode = (dig(nfeProc ?? root, 'NFe') ?? dig(root, 'enviNFe.NFe')) as unknown;
  const infNFe = dig(nfeNode, 'infNFe');
  if (isNode(infNFe)) {
    const idAttr = String(infNFe['@_Id'] ?? '').replace(/^NFe/i, '');
    const chave = normalizeChave(idAttr || text(nfeProc, 'protNFe.infProt.chNFe'));
    const modelo = text(infNFe, 'ide.mod') || modeloFromChave(chave);
    if (modelo !== '55' && modelo !== '65')
      return fail(`Modelo de nota não suportado: ${modelo || '?'}.`);

    const check = validateChave(chave);
    if (!check.ok) avisos.push(check.reason);

    const emissaoRaw = text(infNFe, 'ide.dhEmi') || text(infNFe, 'ide.dEmi');
    const cStat = text(nfeProc, 'protNFe.infProt.cStat');
    const autorizada = cStat === '' ? null : cStat === '100' || cStat === '150';
    if (autorizada === false)
      return fail(`Nota não autorizada (situação ${cStat}): cancelada, denegada ou rejeitada.`);
    if (autorizada === null)
      avisos.push(
        'XML sem protocolo de autorização: não foi possível confirmar que a nota foi autorizada.'
      );

    const itens = parseItems(infNFe['det'], false);
    if (itens.length === 0) return fail('A nota não tem itens válidos.');
    const enderUf = text(infNFe, 'emit.enderEmit.UF');
    const doc: FiscalDoc = {
      modelo: modelo as '55' | '65',
      chave: check.ok ? check.chave : chave,
      numero: text(infNFe, 'ide.nNF'),
      serie: text(infNFe, 'ide.serie'),
      emissao: emissaoRaw,
      emissaoDia: dayOf(emissaoRaw),
      emitente: {
        cnpj: text(infNFe, 'emit.CNPJ') || (check.ok ? cnpjFromChave(chave) : ''),
        nome: text(infNFe, 'emit.xNome'),
        fantasia: text(infNFe, 'emit.xFant'),
        uf: enderUf || UF_BY_CODE[chave.slice(0, 2)] || '',
        municipio: text(infNFe, 'emit.enderEmit.xMun'),
      },
      valorTotal: num(infNFe, 'total.ICMSTot.vNF') || itens.reduce((s, i) => s + i.valorTotal, 0),
      itens,
      autorizada,
      origem: 'xml',
      avisos,
    };
    if (!doc.emissaoDia) avisos.push('Data de emissão ausente ou ilegível.');
    return { ok: true, doc };
  }

  // ── CF-e SAT (SP) ─────────────────────────────────────────────────────────────
  const infCFe = dig(root, 'CFe.infCFe') ?? dig(root, 'infCFe');
  if (isNode(infCFe)) {
    const chave = normalizeChave(String(infCFe['@_Id'] ?? '').replace(/^CFe/i, ''));
    const check = validateChave(chave);
    if (!check.ok) avisos.push(check.reason);

    const dEmi = text(infCFe, 'ide.dEmi');
    const hEmi = text(infCFe, 'ide.hEmi');
    const day = dayOf(dEmi);
    // SAT stamps local time without offset; SP = Brasília (UTC-3, no daylight saving since 2019)
    const emissao = day
      ? `${day}T${/^\d{6}$/.test(hEmi) ? `${hEmi.slice(0, 2)}:${hEmi.slice(2, 4)}:${hEmi.slice(4, 6)}` : '00:00:00'}-03:00`
      : '';

    const itens = parseItems(infCFe['det'], true);
    if (itens.length === 0) return fail('O cupom não tem itens válidos.');
    avisos.push('CF-e SAT não traz protocolo de autorização no XML.');
    const doc: FiscalDoc = {
      modelo: '59',
      chave: check.ok ? check.chave : chave,
      numero: text(infCFe, 'ide.nCFe'),
      serie: text(infCFe, 'ide.nserieSAT'),
      emissao,
      emissaoDia: day,
      emitente: {
        cnpj: text(infCFe, 'emit.CNPJ') || (check.ok ? cnpjFromChave(chave) : ''),
        nome: text(infCFe, 'emit.xNome'),
        fantasia: text(infCFe, 'emit.xFant'),
        // SAT's issuer address has no UF field: it comes from the state code of the access key
        uf: UF_BY_CODE[chave.slice(0, 2)] || '',
        municipio: text(infCFe, 'emit.enderEmit.xMun'),
      },
      valorTotal: num(infCFe, 'total.vCFe') || itens.reduce((s, i) => s + i.valorTotal, 0),
      itens,
      autorizada: null,
      origem: 'xml',
      avisos,
    };
    if (!doc.emissaoDia) avisos.push('Data de emissão ausente ou ilegível.');
    return { ok: true, doc };
  }

  return fail('Não reconheci este XML como NF-e, NFC-e ou CF-e.');
}

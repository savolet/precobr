// Leitura de extrato bancário (OFX e CSV) para lançar gastos no Pix e em dinheiro.
// Roda NO NAVEGADOR: o arquivo nunca sai da máquina; só as linhas que o usuário aceitar vão para o banco do projeto.
// LGPD: extrato traz nome de terceiros e pedaços de CPF/CNPJ. sanitizeDescription() remove documentos e telefones antes de gravar.
import { parseBrNumber } from '../parseBrNumber.ts';

export type StatementKind = 'pix' | 'saque' | 'outro';

export interface StatementRow {
  /** AAAA-MM-DD */
  data: string;
  /** sempre positivo: só débitos (saídas) viram linha */
  valor: number;
  descricao: string;
  /** id do banco (FITID) ou hash estável; evita lançar o mesmo extrato duas vezes */
  ref: string;
  tipo: StatementKind;
}

export interface ParsedStatement {
  rows: StatementRow[];
  /** créditos (entradas) ignorados: não são gasto */
  ignoredCredits: number;
  /** linhas que não consegui ler (data ou valor inválido); o usuário precisa saber */
  unreadable: number;
}

/** Tira CPF/CNPJ (inteiros ou mascarados), telefones e e-mails da descrição; deixa só o texto útil. */
export function sanitizeDescription(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim();
  s = s.replace(/\b[\w.-]+@[\w-]+(\.[\w-]+)+\b/g, ' '); // e-mail
  s = s.replace(/\b\d{12,}\b/g, ' '); // sequências longas (conta, protocolo): primeiro, para não serem 'mordidas' por CPF/telefone
  s = s.replace(/[\d*•.]{3}[.\s]?[\d*•]{3}[.\s]?[\d*•]{3}[-\s]?[\d*•]{2}/g, ' '); // CPF inteiro ou mascarado
  s = s.replace(/\b\d{2}[.\s]?\d{3}[.\s]?\d{3}\/?\d{4}-?\d{2}\b/g, ' '); // CNPJ
  s = s.replace(/\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, ' '); // telefone
  s = s.replace(/\b\d{9,11}\b/g, ' '); // o que sobrou de longo
  s = s.replace(/[•*]{2,}/g, ' ');
  s = s.replace(/\s+/g, ' ').replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '');
  return s.slice(0, 120);
}

function classify(desc: string): StatementKind {
  const t = desc
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/\bsaque\b|saque\s|retirada.*(caixa|atm)|\batm\b/.test(t)) return 'saque';
  if (/\bpix\b/.test(t)) return 'pix';
  return 'outro';
}

/** Hash simples e estável (FNV-1a) para linhas sem id do banco. */
export function stableRef(parts: (string | number)[]): string {
  let h = 0x811c9dc5;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'h' + h.toString(16).padStart(8, '0');
}

/** Linhas sem id do banco e idênticas (mesmo dia, valor e texto) são gastos distintos: diferencia por ocorrência. */
function disambiguate(rows: StatementRow[]): StatementRow[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    if (!r.ref.startsWith('h')) return r;
    const n = (seen.get(r.ref) ?? 0) + 1;
    seen.set(r.ref, n);
    return n === 1 ? r : { ...r, ref: `${r.ref}#${n}` };
  });
}

function isValidDate(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// ── OFX ───────────────────────────────────────────────────────────────────────────────────────────────────────────
function ofxField(block: string, tag: string): string {
  const m = new RegExp('<' + tag + '>([^<\\r\\n]*)', 'i').exec(block);
  return m ? m[1].trim() : '';
}

/** OFX: valor com ponto decimal ("-12.50"); alguns bancos brasileiros usam vírgula. */
function ofxAmount(raw: string): number {
  const s = raw.replace(/\s+/g, '');
  if (!/^[-+]?[\d.,]+$/.test(s)) return NaN;
  const norm = s.includes(',') && !s.includes('.') ? s.replace(',', '.') : s.replace(/,/g, '');
  return Number(norm);
}

export function parseOfx(text: string): ParsedStatement {
  const rows: StatementRow[] = [];
  let ignoredCredits = 0;
  let unreadable = 0;
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  for (const raw of blocks) {
    const block = raw.split(/<\/STMTTRN>/i)[0];
    const dt = ofxField(block, 'DTPOSTED');
    const amt = ofxAmount(ofxField(block, 'TRNAMT'));
    const iso = /^\d{8}/.test(dt) ? `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}` : '';
    if (!isValidDate(iso) || !Number.isFinite(amt) || amt === 0) {
      unreadable++;
      continue;
    }
    if (amt > 0) {
      ignoredCredits++;
      continue;
    }
    const memo = [ofxField(block, 'NAME'), ofxField(block, 'MEMO')].filter(Boolean).join(' - ');
    const descricao = sanitizeDescription(memo) || 'Sem descrição';
    const valor = Math.round(Math.abs(amt) * 100) / 100;
    const fit = ofxField(block, 'FITID');
    rows.push({
      data: iso,
      valor,
      descricao,
      ref: fit ? `ofx:${fit}` : stableRef([iso, valor, descricao]),
      tipo: classify(memo),
    });
  }
  return { rows: disambiguate(rows), ignoredCredits, unreadable };
}

// ── CSV ───────────────────────────────────────────────────────────────────────────────────────────────────────────
function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

function detectDelimiter(header: string): string {
  const counts: [string, number][] = [';', ',', '\t'].map((d) => [d, header.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ';';
}

function plain(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** dd/mm/aaaa, dd-mm-aaaa, aaaa-mm-dd (com ou sem hora); devolve AAAA-MM-DD ou ''. */
export function parseDateBr(raw: string): string {
  const s = raw.trim().split(/[ T]/)[0];
  let m = /^(\d{2})[/.-](\d{2})[/.-](\d{4})$/.exec(s);
  if (m) {
    const iso = `${m[3]}-${m[2]}-${m[1]}`;
    return isValidDate(iso) ? iso : '';
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m && isValidDate(s) ? s : '';
}

/** Valor de CSV de banco: "-1.234,56", "R$ 12,30", "(12,30)", "12,30 D". Negativo/D/parênteses = saída. */
export function parseMoneyCell(raw: string): number {
  let s = raw.trim();
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (/\bD\b\s*$/i.test(s)) {
    neg = true;
    s = s.replace(/\bD\b\s*$/i, '');
  }
  s = s.replace(/\bC\b\s*$/i, '');
  if (/^[-−–]/.test(s) || /[-−–]$/.test(s)) {
    neg = true;
    s = s.replace(/^[-−–]\s*|\s*[-−–]$/g, '');
  }
  s = s.replace(/^R\$\s*/i, '').replace(/^[-−–]\s*/, '');
  const n = parseBrNumber(s);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

export function parseCsv(text: string): ParsedStatement {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  // o cabeçalho pode vir depois de linhas de título: procura a primeira linha com data E valor/débito
  let hi = -1;
  let delim = ';';
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const d = detectDelimiter(lines[i]);
    const cols = splitCsvLine(lines[i], d).map(plain);
    if (
      cols.some((c) => /^(data|date)/.test(c)) &&
      cols.some((c) => /(valor|amount|debito|saida)/.test(c))
    ) {
      hi = i;
      delim = d;
      break;
    }
  }
  if (hi < 0) return { rows: [], ignoredCredits: 0, unreadable: Math.max(0, lines.length - 1) };

  const head = splitCsvLine(lines[hi], delim).map(plain);
  const find = (re: RegExp) => head.findIndex((c) => re.test(c));
  const iDate = find(/^(data|date)/);
  const iDesc = find(
    /(descri|historico|memo|lancamento|estabelecimento|favorecido|beneficiario|detalhe)/
  );
  const iAmt = find(/^(valor|amount)/);
  const iDeb = find(/(debito|saida)/);
  const iCred = find(/(credito|entrada)/);
  const iId = find(/^(id|identificador|documento|fitid|codigo)/);

  const rows: StatementRow[] = [];
  let ignoredCredits = 0;
  let unreadable = 0;
  for (const line of lines.slice(hi + 1)) {
    const c = splitCsvLine(line, delim);
    if (c.length < 2) continue;
    const iso = parseDateBr(c[iDate] ?? '');
    let amt = NaN;
    if (iAmt >= 0) amt = parseMoneyCell(c[iAmt] ?? '');
    if (!Number.isFinite(amt) && iDeb >= 0) {
      const deb = parseMoneyCell(c[iDeb] ?? '');
      const cred = iCred >= 0 ? parseMoneyCell(c[iCred] ?? '') : NaN;
      if (Number.isFinite(deb) && deb !== 0) amt = -Math.abs(deb);
      else if (Number.isFinite(cred) && cred !== 0) amt = Math.abs(cred);
    }
    if (!iso || !Number.isFinite(amt) || amt === 0) {
      // linha de saldo/total sem data é ruído; com data e sem valor legível conta como não lida
      if (iso) unreadable++;
      continue;
    }
    if (amt > 0) {
      ignoredCredits++;
      continue;
    }
    const descRaw = iDesc >= 0 ? (c[iDesc] ?? '') : '';
    const descricao = sanitizeDescription(descRaw) || 'Sem descrição';
    const valor = Math.round(Math.abs(amt) * 100) / 100;
    const id = iId >= 0 ? (c[iId] ?? '').trim() : '';
    rows.push({
      data: iso,
      valor,
      descricao,
      ref: id ? `csv:${id}` : stableRef([iso, valor, descricao]),
      tipo: classify(descRaw),
    });
  }
  return { rows: disambiguate(rows), ignoredCredits, unreadable };
}

/** Escolhe o parser pelo conteúdo. */
export function parseStatement(text: string): ParsedStatement {
  return /<STMTTRN>/i.test(text) ? parseOfx(text) : parseCsv(text);
}

// ── PDF (texto já extraído em linhas, no navegador) ──────────────────────────────────────────────────────────────────
// Layouts de banco variam. Regra de ouro: só aceita a linha se data, valor E sentido (saída/entrada) estiverem claros.
// Qualquer dúvida (2+ valores na linha, sem sinal nem palavra de sentido, sem ano) vira "ilegível": errar VALOR é pior que perguntar.
const MONTHS: Record<string, number> = {
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
};
const MONEY_RE =
  /(?:[-−–]\s*)?(?:R\$\s*)?(?:[-−–]\s*)?\d{1,3}(?:\.\d{3})*,\d{2}(?:\s*[DC]\b)?|(?:[-−–]\s*)?(?:R\$\s*)?\d+,\d{2}(?:\s*[DC]\b)?/g;
const DATE_RES: { re: RegExp; make: (m: RegExpExecArray, year: number) => string }[] = [
  { re: /\b(\d{2})[/.](\d{2})[/.](\d{4})\b/, make: (m) => `${m[3]}-${m[2]}-${m[1]}` },
  { re: /\b(\d{2})[/.](\d{2})[/.](\d{2})\b(?![/.\d])/, make: (m) => `20${m[3]}-${m[2]}-${m[1]}` },
  {
    re: /\b(\d{1,2})\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s+(\d{4})\b/i,
    make: (m) =>
      `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`,
  },
];
const OUT_WORDS =
  /\b(enviad[oa]|pagamento|pago|compra|debito|saque|tarifa|transferencia enviada|pix enviado|boleto)\b/;
const IN_WORDS =
  /\b(recebid[oa]|credito|deposito|estorno|rendimento|salario|transferencia recebida|pix recebido|reembolso)\b/;

function findDate(line: string): { iso: string; rest: string } | null {
  for (const d of DATE_RES) {
    const m = d.re.exec(line);
    if (!m) continue;
    const iso = d.make(m, 0);
    if (isValidDate(iso))
      return {
        iso,
        rest: (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)).trim(),
      };
  }
  return null;
}

export function parsePdfStatement(lines: string[]): ParsedStatement {
  const rows: StatementRow[] = [];
  let ignoredCredits = 0;
  let unreadable = 0;
  let currentDate = '';
  let lastText = ''; // layout em linhas separadas (data / descrição / valor): a descrição vem na linha anterior ao valor
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const found = findDate(line);
    const body = found ? found.rest : line;
    if (found) currentDate = found.iso;
    const monies = body.match(MONEY_RE) ?? [];
    if (monies.length === 0) {
      if (body.trim()) lastText = body.trim(); // pode ser a descrição do valor que vem na próxima linha
      continue;
    }
    if (!currentDate || /\b(saldo|total|limite)\b/.test(plain(body))) {
      if (!/\b(saldo|total|limite)\b/.test(plain(body))) unreadable++;
      continue; // linha de saldo/total não é movimento
    }
    if (monies.length > 1) {
      unreadable++; // valor e saldo na mesma linha: não adivinho qual é qual
      continue;
    }
    const amtRaw = monies[0] ?? '';
    let desc = body.replace(amtRaw, ' ');
    if (!desc.trim() && lastText) desc = lastText;
    lastText = '';
    // o Itaú termina a descrição com a data curta colada ("NILZA P23/12"): é ruído
    desc = desc.replace(/\s*\d{2}\/\d{2}\s*$/, '');
    const t = plain(desc);
    let amt = parseMoneyCell(amtRaw);
    if (!Number.isFinite(amt) || amt === 0) {
      unreadable++;
      continue;
    }
    if (amt > 0 && !/\bC\s*$/i.test(amtRaw)) {
      const out = OUT_WORDS.test(t);
      const inn = IN_WORDS.test(t);
      if (out === inn) {
        unreadable++; // sem sinal e sem palavra de sentido (ou as duas): não sei se é saída
        continue;
      }
      if (out) amt = -amt;
    }
    if (amt > 0) {
      ignoredCredits++;
      continue;
    }
    const descricao = sanitizeDescription(desc) || 'Sem descrição';
    const valor = Math.round(Math.abs(amt) * 100) / 100;
    rows.push({
      data: currentDate,
      valor,
      descricao,
      ref: stableRef([currentDate, valor, descricao]),
      tipo: classify(desc),
    });
  }
  return { rows: disambiguate(rows), ignoredCredits, unreadable };
}

// Checagem de duplicidade ANTES de aceitar um gasto no Pix ou em dinheiro (pedido do dono, 29/12/2026):
// varre o mês do gasto, o anterior e o posterior; valor igual + nome muito semelhante => indica, e o usuário decide.
// Nada é descartado sozinho. O mesmo gasto pode aparecer como Pix no extrato e como nota fiscal do mercado.

export interface PoolItem {
  id: string;
  /** AAAA-MM-DD */
  data: string;
  valor: number;
  nome: string;
  origem: 'nota' | 'lancamento';
}

export interface Candidate {
  key: string;
  data: string;
  valor: number;
  nome: string;
}

/** provavel: valor igual E nome muito semelhante. possivel: valor igual, nome diferente, mas a menos de 4 dias. */
export type MatchLevel = 'provavel' | 'possivel';

export interface DupMatch {
  item: PoolItem;
  level: MatchLevel;
  /** 0 a 1 */
  similarity: number;
  /** dias entre as datas (absoluto) */
  dias: number;
}

/** Limite de semelhança de nome para "provável". */
export const SIMILARITY_THRESHOLD = 0.5;
/** Sem nome parecido, só vale como "possível" se a data for praticamente a mesma. */
export const POSSIBLE_MAX_DAYS = 3;

// palavras que não identificam o estabelecimento (forma de pagamento, tipo societário, ramo genérico)
const STOP = new Set(
  (
    'pix enviado recebido enviada transferencia transf pagamento pagto pgto compra debito credito cartao ltda eireli epp me sa ' +
    'de da do dos das e em com para ref doc ted dep deposito online app mercado supermercado supermercados loja lojas ' +
    'comercio comercial industria servicos servico'
  ).split(' ')
);

function plain(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokens(s: string): string[] {
  return plain(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !STOP.has(t));
}

function trigrams(s: string): Set<string> {
  const t = ` ${s} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= t.length; i++) out.add(t.slice(i, i + 3));
  return out;
}

/** Semelhança de nome, 0 a 1: o maior entre a sobreposição de palavras e o coeficiente de trigramas. */
export function nameSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const sa = new Set(ta);
  const sb = new Set(tb);
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  const overlap = inter / Math.min(sa.size, sb.size);
  const ga = trigrams(ta.join(' '));
  const gb = trigrams(tb.join(' '));
  let gi = 0;
  for (const g of ga) if (gb.has(g)) gi++;
  const dice = (2 * gi) / (ga.size + gb.size);
  return Math.max(overlap, dice);
}

function monthIndex(iso: string): number {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}

function dayNumber(iso: string): number {
  return Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
}

const cents = (v: number) => Math.round(v * 100);

/** Primeiro e último dia da janela (mês anterior ao primeiro gasto até o mês posterior ao último): o que buscar no banco. */
export function windowRange(dates: string[]): { from: string; to: string } | null {
  if (dates.length === 0) return null;
  const idx = dates.map(monthIndex);
  const lo = Math.min(...idx) - 1;
  const hi = Math.max(...idx) + 1;
  const first = (m: number) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`;
  const last = (m: number) => {
    const y = Math.floor(m / 12);
    const mo = (m % 12) + 1;
    const d = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  return { from: first(lo), to: last(hi) };
}

/** Para cada candidato, os itens do banco (notas e lançamentos) que parecem ser o mesmo gasto. Só devolve quem tem indício. */
export function findDuplicates(cands: Candidate[], pool: PoolItem[]): Map<string, DupMatch[]> {
  const out = new Map<string, DupMatch[]>();
  const byValue = new Map<number, PoolItem[]>();
  for (const p of pool) {
    const k = cents(p.valor);
    const arr = byValue.get(k);
    if (arr) arr.push(p);
    else byValue.set(k, [p]);
  }
  for (const c of cands) {
    const same = byValue.get(cents(c.valor));
    if (!same) continue;
    const cm = monthIndex(c.data);
    const matches: DupMatch[] = [];
    for (const p of same) {
      if (Math.abs(monthIndex(p.data) - cm) > 1) continue; // fora do mês corrente, anterior e posterior
      const similarity = nameSimilarity(c.nome, p.nome);
      const dias = Math.abs(dayNumber(c.data) - dayNumber(p.data));
      if (similarity >= SIMILARITY_THRESHOLD)
        matches.push({ item: p, level: 'provavel', similarity, dias });
      else if (dias <= POSSIBLE_MAX_DAYS)
        matches.push({ item: p, level: 'possivel', similarity, dias });
    }
    if (matches.length > 0) {
      matches.sort(
        (x, y) =>
          (x.level === y.level ? 0 : x.level === 'provavel' ? -1 : 1) ||
          x.dias - y.dias ||
          y.similarity - x.similarity
      );
      out.set(c.key, matches);
    }
  }
  return out;
}

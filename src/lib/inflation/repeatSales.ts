/**
 * Índice de preços por VENDAS REPETIDAS (Bailey-Muth-Nourse com pesos de Case-Shiller e ajuste robusto).
 *
 * Por que existe: o encadeamento estrito entre períodos vizinhos (price_index() em SQL, método de Jevons) só usa produtos
 * presentes em DOIS períodos consecutivos. Com notas fiscais esparsas (1 compra por mês, cestas diferentes) quase nada se repete
 * entre meses vizinhos e a cadeia quebra. Aqui cada par de observações do MESMO produto, mesmo com meses no meio, vira uma equação
 *
 *     ln(p_b / p_a) = I(b) − I(a)
 *
 * e todas as equações são resolvidas juntas por mínimos quadrados ponderados, com I(base) = 0. Um produto visto em janeiro e em
 * outubro liga os dois meses mesmo sem nenhuma observação em setembro.
 *
 * Decisões de projeto:
 *  - pares fora de [0,25x ; 4x] são descartados (troca de embalagem ou casamento errado de produto, não inflação);
 *  - peso 1/(1 + gapPenalty·(intervalo − 1)): pares longos acumulam mais ruído que pares curtos (ideia de Case-Shiller);
 *  - IRLS com biweight de Tukey e escala MAD: um par absurdo que passou do filtro de razão não distorce o índice;
 *  - só entra no índice o componente conectado MAIOR (em número de pares); períodos fora dele ficam sem valor, em vez de um
 *    número sem âncora;
 *  - período com menos de `minPairs` pares NÃO gera valor (confiança 'insuficiente'), como no SQL;
 *  - devolve erro-padrão do log-índice de cada período (da matriz de covariância do ajuste).
 *
 * Função PURA: não lê banco nem rede. Quem chama é responsável por alimentá-la com pares que respeitem o piso de privacidade
 * (ver supabase/migrations/20261206150000_price_series_pairs.sql: só admin).
 */

export interface PricePair {
  /** índice do período inicial (0..periodCount-1) */
  from: number;
  /** índice do período final, maior que `from` */
  to: number;
  /** ln(preço final / preço inicial) */
  lr: number;
}

export interface RepeatSalesOptions {
  /** mínimo de pares que tocam o período para ele receber valor (padrão 10) */
  minPairs?: number;
  /** pares que tocam o período para confiança 'alta' (padrão 30) */
  highPairs?: number;
  /** razão mínima e máxima aceitas, p_final/p_inicial (padrão 0,25 e 4) */
  minRatio?: number;
  maxRatio?: number;
  /** penalidade do peso por período de intervalo (padrão 0,25) */
  gapPenalty?: number;
  /** iterações máximas do ajuste robusto (padrão 25) */
  maxIter?: number;
}

export type Confidence = 'base' | 'alta' | 'media' | 'insuficiente';

export interface PeriodResult {
  period: number;
  /** base 100 no primeiro período do componente principal; null se sem valor */
  index: number | null;
  /** erro-padrão aproximado do índice, em pontos de índice (null sem valor ou na base) */
  se: number | null;
  /** pares aceitos que tocam o período */
  nPairs: number;
  confidence: Confidence;
}

const DEFAULTS = {
  minPairs: 10,
  highPairs: 30,
  minRatio: 0.25,
  maxRatio: 4,
  gapPenalty: 0.25,
  maxIter: 25,
};

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Gauss-Jordan com pivô parcial. Devolve a inversa ou null se singular. */
function invert(a: number[][]): number[][] | null {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12) return null;
    [m[c], m[p]] = [m[p], m[c]];
    const d = m[c][c];
    for (let j = 0; j < 2 * n; j++) m[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) m[r][j] -= f * m[c][j];
    }
  }
  return m.map((row) => row.slice(n));
}

export function repeatSalesIndex(
  periodCount: number,
  pairs: PricePair[],
  options: RepeatSalesOptions = {}
): PeriodResult[] {
  const o = { ...DEFAULTS, ...options };
  const empty = (): PeriodResult[] =>
    Array.from({ length: periodCount }, (_, p) => ({
      period: p,
      index: null,
      se: null,
      nPairs: 0,
      confidence: 'insuficiente' as Confidence,
    }));
  if (periodCount < 1) return [];

  // 1) pares válidos
  const lo = Math.log(o.minRatio);
  const hi = Math.log(o.maxRatio);
  const valid = pairs.filter(
    (p) =>
      Number.isInteger(p.from) &&
      Number.isInteger(p.to) &&
      p.from >= 0 &&
      p.to < periodCount &&
      p.from < p.to &&
      Number.isFinite(p.lr) &&
      p.lr >= lo &&
      p.lr <= hi
  );
  if (valid.length === 0) return empty();

  // 2) componente conectado principal (union-find sobre períodos)
  const parent = Array.from({ length: periodCount }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  for (const p of valid) parent[find(p.from)] = find(p.to);
  const pairsByRoot = new Map<number, number>();
  for (const p of valid) pairsByRoot.set(find(p.from), (pairsByRoot.get(find(p.from)) ?? 0) + 1);
  let mainRoot = -1;
  let best = -1;
  for (const [r, n] of pairsByRoot) {
    if (n > best || (n === best && r < mainRoot)) {
      best = n;
      mainRoot = r;
    }
  }
  const inMain = (p: number) => find(p) === mainRoot;
  const use = valid.filter((p) => inMain(p.from));
  const periodsMain = Array.from(new Set(use.flatMap((p) => [p.from, p.to]))).sort((a, b) => a - b);
  const base = periodsMain[0];
  const unknowns = periodsMain.filter((p) => p !== base);
  const col = new Map<number, number>(unknowns.map((p, i) => [p, i]));
  const k = unknowns.length;
  const result = empty();

  const nTouch = new Array<number>(periodCount).fill(0);
  for (const p of use) {
    nTouch[p.from]++;
    nTouch[p.to]++;
  }
  for (let p = 0; p < periodCount; p++) result[p].nPairs = nTouch[p];

  // 3) ajuste ponderado robusto (IRLS, biweight de Tukey, escala MAD)
  const baseW = use.map((p) => 1 / (1 + o.gapPenalty * (p.to - p.from - 1)));
  let robust = use.map(() => 1);
  let I = new Array<number>(k).fill(0);
  let inv: number[][] | null = null;
  let sigma2 = 0;
  for (let iter = 0; iter < o.maxIter; iter++) {
    const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    const rhs = new Array<number>(k).fill(0);
    use.forEach((p, i) => {
      const w = baseW[i] * robust[i];
      if (w <= 0) return;
      const cb = col.get(p.to);
      const ca = col.get(p.from);
      if (cb !== undefined) {
        A[cb][cb] += w;
        rhs[cb] += w * p.lr;
      }
      if (ca !== undefined) {
        A[ca][ca] += w;
        rhs[ca] -= w * p.lr;
      }
      if (cb !== undefined && ca !== undefined) {
        A[cb][ca] -= w;
        A[ca][cb] -= w;
      }
    });
    if (k === 0) break;
    inv = invert(A);
    if (!inv) return empty();
    const next = inv.map((row) => row.reduce((s, v, j) => s + v * rhs[j], 0));
    const at = (p: number) => (p === base ? 0 : next[col.get(p)!]);
    const res = use.map((p) => p.lr - (at(p.to) - at(p.from)));
    const scale = Math.max(1.4826 * median(res.map(Math.abs)), 0.005);
    const nextRobust = res.map((r) => {
      const u = r / (4.685 * scale);
      return Math.abs(u) < 1 ? (1 - u * u) ** 2 : 0;
    });
    const change = Math.max(...next.map((v, j) => Math.abs(v - I[j])), 0);
    I = next;
    robust = nextRobust;
    sigma2 =
      res.reduce((s, r, i) => s + baseW[i] * robust[i] * r * r, 0) / Math.max(1, use.length - k);
    if (change < 1e-9) break;
  }

  // 4) monta o resultado
  const covDiag = inv ? inv.map((row, j) => row[j] * sigma2) : [];
  for (const p of periodsMain) {
    const r = result[p];
    if (p === base) {
      r.index = 100;
      r.se = null;
      r.confidence = 'base';
      continue;
    }
    if (r.nPairs < o.minPairs) {
      r.confidence = 'insuficiente';
      continue;
    }
    const j = col.get(p)!;
    const lnI = I[j];
    r.index = Math.round(100 * Math.exp(lnI) * 1000) / 1000;
    r.se = Math.round(100 * Math.exp(lnI) * Math.sqrt(Math.max(0, covDiag[j])) * 1000) / 1000;
    r.confidence = r.nPairs >= o.highPairs ? 'alta' : 'media';
  }
  return result;
}

/**
 * Monta os pares a partir de séries observadas: para cada série (produto+unidade), os pares de observações CONSECUTIVAS
 * (cada observação entra em no máximo dois pares, sem contagem dupla). `series` mapeia o id da série a {período, preço}.
 */
export function pairsFromSeries(
  series: Map<string, { period: number; price: number }[]>
): PricePair[] {
  const out: PricePair[] = [];
  for (const obs of series.values()) {
    const s = obs.filter((o) => o.price > 0).sort((a, b) => a.period - b.period);
    for (let i = 1; i < s.length; i++) {
      if (s[i].period === s[i - 1].period) continue;
      out.push({
        from: s[i - 1].period,
        to: s[i].period,
        lr: Math.log(s[i].price / s[i - 1].price),
      });
    }
  }
  return out;
}

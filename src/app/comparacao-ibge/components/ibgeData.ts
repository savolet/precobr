// IBGE stratification and basket comparison — data comes from Supabase.
// PrecoBR prices: average of scanned chain prices in cesta_basica_chain_prices.
// IBGE/IPCA prices: admin-managed table ibge_reference_prices (per quarter).

import { createClient } from '@/lib/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';

export interface EconomicStrata {
  id: string;
  label: string;
  description: string;
  incomeRange: string;
  color: string;
  bgColor: string;
  population: number;
}

export interface BasketItem {
  itemId: string;
  name: string;
  category: string;
  unit: string;
  ibgeWeight: number;
  precobrPrice: number;
  ibgePrice: number | null;
  divergencePct: number | null;
  chainsCount: number;
}

export interface StrataBasket {
  strataId: string;
  quarter: string;
  totalPrecobr: number;
  totalIbge: number;
  divergencePct: number | null;
  divergenceR$: number | null;
  itemsWithReference: number;
  totalItems: number;
  lastScannedAt: string | null;
  items: BasketItem[];
}

export interface QuarterlyPoint {
  quarter: string;
  strataId: string;
  precobrTotal: number;
  ibgeTotal: number;
  divergencePct: number | null;
}

export interface IbgeDataset {
  strata: EconomicStrata[];
  baskets: StrataBasket[];
  currentQuarter: string;
}

interface StrataRow {
  id: string;
  label: string;
  description: string | null;
  income_range: string | null;
  color: string;
  population_pct: number | string;
}

interface ComparisonRow {
  strata_id: string;
  item_id: string;
  item_name: string;
  category: string;
  unit: string;
  ibge_weight: number | string;
  quantity_factor: number | string;
  precobr_price: number | string | null;
  ibge_price: number | string | null;
  chains_count: number;
  last_scanned_at: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function getCurrentQuarterLabel(date: Date = new Date()): string {
  const q = Math.floor(date.getMonth() / 3) + 1;
  return `Q${q}-${date.getFullYear()}`;
}

function quarterSortKey(q: string): number {
  const m = /^Q([1-4])-(\d{4})$/.exec(q);
  if (!m) return 0;
  return Number(m[2]) * 10 + Number(m[1]);
}

export function sortQuarters(quarters: string[]): string[] {
  return [...quarters].sort((a, b) => quarterSortKey(a) - quarterSortKey(b));
}

function mapStrata(rows: StrataRow[]): EconomicStrata[] {
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    description: r.description ?? '',
    incomeRange: r.income_range ?? '',
    color: r.color,
    bgColor: '',
    population: Number(r.population_pct),
  }));
}

function buildBasket(strataId: string, quarter: string, rows: ComparisonRow[]): StrataBasket {
  const mine = rows.filter((r) => r.strata_id === strataId);
  const items: BasketItem[] = mine
    .filter((r) => r.precobr_price !== null)
    .map((r) => {
      const factor = Number(r.quantity_factor);
      const pb = round2(Number(r.precobr_price) * factor);
      const ib = r.ibge_price === null ? null : round2(Number(r.ibge_price) * factor);
      return {
        itemId: r.item_id,
        name: r.item_name,
        category: r.category,
        unit: r.unit,
        ibgeWeight: Number(r.ibge_weight),
        precobrPrice: pb,
        ibgePrice: ib,
        divergencePct: ib !== null && ib > 0 ? round2(((pb - ib) / ib) * 100) : null,
        chainsCount: r.chains_count,
      };
    });

  // Divergence is computed only on items that have both a scanned price and an IBGE reference.
  const comparable = items.filter((i) => i.ibgePrice !== null);
  const totalPrecobr = round2(comparable.reduce((s, i) => s + i.precobrPrice, 0));
  const totalIbge = round2(comparable.reduce((s, i) => s + (i.ibgePrice ?? 0), 0));
  const hasRef = comparable.length > 0 && totalIbge > 0;
  const lastScanned = mine.reduce<string | null>((acc, r) => {
    if (!r.last_scanned_at) return acc;
    return !acc || r.last_scanned_at > acc ? r.last_scanned_at : acc;
  }, null);

  return {
    strataId,
    quarter,
    totalPrecobr,
    totalIbge,
    divergencePct: hasRef ? round2(((totalPrecobr - totalIbge) / totalIbge) * 100) : null,
    divergenceR$: hasRef ? round2(totalPrecobr - totalIbge) : null,
    itemsWithReference: comparable.length,
    totalItems: items.length,
    lastScannedAt: lastScanned,
    items,
  };
}

export async function fetchStrata(): Promise<EconomicStrata[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('ibge_strata')
    .select('id, label, description, income_range, color, population_pct')
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return mapStrata((data ?? []) as StrataRow[]);
}

export async function fetchAvailableQuarters(): Promise<string[]> {
  const supabase = createClient();
  // Paginated: one row per item x strata x quarter grows past the ~1000-row PostgREST cap over time.
  const data = await fetchAllRows<{ quarter: string }>((from, to) =>
    supabase
      .from('ibge_reference_prices')
      .select('quarter')
      .order('quarter')
      .order('item_id')
      .range(from, to)
  );
  const set = new Set<string>(data.map((r) => r.quarter));
  set.add(getCurrentQuarterLabel());
  return sortQuarters(Array.from(set));
}

export async function fetchBaskets(quarter: string): Promise<StrataBasket[]> {
  const supabase = createClient();
  const [strata, cmp] = await Promise.all([
    fetchStrata(),
    supabase.rpc('get_ibge_comparison', { p_quarter: quarter }),
  ]);
  if (cmp.error) throw new Error(cmp.error.message);
  const rows = (cmp.data ?? []) as ComparisonRow[];
  return strata.map((s) => buildBasket(s.id, quarter, rows));
}

export async function fetchIbgeDataset(quarter: string): Promise<IbgeDataset> {
  const [strata, baskets] = await Promise.all([fetchStrata(), fetchBaskets(quarter)]);
  return { strata, baskets, currentQuarter: quarter };
}

// Evolution across quarters that have IBGE reference data (no invented history).
export async function fetchQuarterlyEvolution(
  quarters: string[]
): Promise<Record<string, QuarterlyPoint[]>> {
  const result: Record<string, QuarterlyPoint[]> = {};
  const all = await Promise.all(quarters.map((q) => fetchBaskets(q)));
  all.forEach((baskets, idx) => {
    baskets.forEach((b) => {
      if (b.divergencePct === null) return;
      if (!result[b.strataId]) result[b.strataId] = [];
      result[b.strataId].push({
        quarter: quarters[idx],
        strataId: b.strataId,
        precobrTotal: b.totalPrecobr,
        ibgeTotal: b.totalIbge,
        divergencePct: b.divergencePct,
      });
    });
  });
  return result;
}

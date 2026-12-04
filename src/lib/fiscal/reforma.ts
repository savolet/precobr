/**
 * Tax reform (IBS / CBS / Imposto Seletivo) — computed ONLY for documents issued on or after 2027-01-01.
 *
 * Product decision (user, 2026-12-04): the new taxes are computed from 1 January 2027. Documents issued before that date
 * are never computed (their IBS/CBS test fields, informational in 2026, are ignored).
 *
 * Two sources, in order of authority:
 *  1. DECLARED: the values printed by the issuer in the XML (det/imposto/IBSCBS and IS groups: vCBS, vIBS, vIS ...);
 *  2. ESTIMATED: base x rate, using rates the administrator registered in `tax_reform_rates` with their validity dates.
 *     NO rate is hard-coded here: the rates are still set by regulation (LC 214/2025 and Senate resolutions) and a wrong
 *     number in a tax feature is worse than a missing one.
 *
 * Money is handled in integer cents to avoid floating point drift.
 */

export const REFORMA_INICIO = '2027-01-01';

/** True when the issue date (YYYY-MM-DD, as written on the document, Brasília time) is on/after the start. */
export function isReformaVigente(emissaoDia: string | null | undefined): boolean {
  return !!emissaoDia && /^\d{4}-\d{2}-\d{2}$/.test(emissaoDia) && emissaoDia >= REFORMA_INICIO;
}

export type ReformaStatus =
  | 'fora_vigencia'
  | 'declarado'
  | 'estimado'
  | 'sem_campos'
  | 'sem_aliquota';

export interface ReformaInput {
  /** Item value used as tax base when estimating (vProd - vDesc), in R$ */
  baseItem: number;
  declared: { vCbs: number | null; vIbs: number | null; vIs: number | null; hasFields: boolean };
}

export interface RateEntry {
  tax: 'CBS' | 'IBS' | 'IS';
  ratePct: number;
  /** YYYY-MM-DD, inclusive */
  validFrom: string;
  /** YYYY-MM-DD, inclusive; null = open ended */
  validTo: string | null;
}

export interface ReformaResult {
  status: ReformaStatus;
  vCbs: number | null;
  vIbs: number | null;
  vIs: number | null;
}

const toCents = (v: number) => Math.round(v * 100);
const fromCents = (c: number) => c / 100;

/** Rate valid on the given day for a tax, or null. Latest validFrom wins when ranges overlap. */
export function rateOn(rates: RateEntry[], tax: RateEntry['tax'], day: string): number | null {
  const valid = rates
    .filter((r) => r.tax === tax && r.validFrom <= day && (r.validTo === null || r.validTo >= day))
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
  return valid.length ? valid[0].ratePct : null;
}

export function computeReformaItem(
  emissaoDia: string | null | undefined,
  item: ReformaInput,
  rates: RateEntry[] = []
): ReformaResult {
  if (!isReformaVigente(emissaoDia)) {
    return { status: 'fora_vigencia', vCbs: null, vIbs: null, vIs: null };
  }
  const day = emissaoDia as string;

  if (item.declared.hasFields) {
    return {
      status: 'declarado',
      vCbs: item.declared.vCbs,
      vIbs: item.declared.vIbs,
      vIs: item.declared.vIs,
    };
  }

  // not declared: estimate from the administrator-registered rates (never from invented numbers)
  const cbs = rateOn(rates, 'CBS', day);
  const ibs = rateOn(rates, 'IBS', day);
  const sel = rateOn(rates, 'IS', day);
  if (cbs === null && ibs === null && sel === null) {
    return {
      status: rates.length === 0 ? 'sem_campos' : 'sem_aliquota',
      vCbs: null,
      vIbs: null,
      vIs: null,
    };
  }
  const base = toCents(item.baseItem);
  const calc = (rate: number | null) =>
    rate === null ? null : fromCents(Math.round((base * rate) / 100));
  return { status: 'estimado', vCbs: calc(cbs), vIbs: calc(ibs), vIs: calc(sel) };
}

export interface ReformaTotals {
  vCbs: number;
  vIbs: number;
  vIs: number;
  /** items that actually contributed (declared or estimated) */
  computedItems: number;
  totalItems: number;
}

export function sumReforma(results: ReformaResult[]): ReformaTotals {
  let cbs = 0;
  let ibs = 0;
  let sel = 0;
  let computed = 0;
  for (const r of results) {
    if (r.status === 'declarado' || r.status === 'estimado') computed++;
    cbs += toCents(r.vCbs ?? 0);
    ibs += toCents(r.vIbs ?? 0);
    sel += toCents(r.vIs ?? 0);
  }
  return {
    vCbs: fromCents(cbs),
    vIbs: fromCents(ibs),
    vIs: fromCents(sel),
    computedItems: computed,
    totalItems: results.length,
  };
}

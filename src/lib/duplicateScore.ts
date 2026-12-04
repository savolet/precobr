/**
 * Duplicate-product scoring for the "Detector de Duplicados".
 *
 * Why this exists as its own module: the merge action is REAL and cannot be undone, so a wrong "high confidence" group
 * is dangerous. The previous rule gave 100% to any products with the same name, even from different brands and with
 * different EANs (e.g. nine "Açúcar Cristal 1kg" from nine brands), and summed bonuses on top.
 *
 * Rules:
 *  - HARD BLOCKS (never duplicates): both brands present and different; both units present and different.
 *  - Same EAN                                  -> 98 (certain).
 *  - Same brand + name >= 80% similar          -> min(92, similarity), minus 10 when both EANs exist and differ
 *                                                 (so a pair with conflicting EANs stays below the 85 "high" level).
 *  - Name >= 80% similar, brand missing on a side -> at most 70 (needs a human).
 *  - Anything else                             -> not a candidate.
 * A group's confidence is its WEAKEST pair (primary vs each member), not the strongest.
 */

export interface ScorableProduct {
  name: string;
  brand: string | null;
  ean: string | null;
  unit: string | null;
}

export interface PairScore {
  confidence: number;
  reasons: string[];
}

export function normalizeProductName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents: açúcar -> acucar
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function nameSimilarity(a: string, b: string): number {
  const na = normalizeProductName(a);
  const nb = normalizeProductName(b);
  if (na === nb) return 100;
  const tokensA = new Set(na.split(' ').filter((t) => t.length > 2));
  const tokensB = new Set(nb.split(' ').filter((t) => t.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let overlap = 0;
  for (const t of tokensA) if (tokensB.has(t)) overlap++;
  const union = new Set([...tokensA, ...tokensB]).size;
  return Math.round((overlap / union) * 100);
}

const normBrand = (b: string | null) =>
  (b ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const normUnit = (u: string | null) => (u ?? '').replace(/\s+/g, '').toLowerCase();
const cleanEan = (e: string | null) => {
  const v = (e ?? '').trim();
  return v && v !== '—' ? v : '';
};

/** Score of one pair, or null when the pair must not be treated as duplicates. */
export function scorePair(a: ScorableProduct, b: ScorableProduct): PairScore | null {
  const brandA = normBrand(a.brand);
  const brandB = normBrand(b.brand);
  if (brandA && brandB && brandA !== brandB) return null; // different brands are different products

  const unitA = normUnit(a.unit);
  const unitB = normUnit(b.unit);
  if (unitA && unitB && unitA !== unitB) return null; // 1kg and 5kg are different products

  const eanA = cleanEan(a.ean);
  const eanB = cleanEan(b.ean);
  const sameEan = !!eanA && eanA === eanB;
  const eanConflict = !!eanA && !!eanB && eanA !== eanB;
  const sim = nameSimilarity(a.name, b.name);
  const reasons: string[] = [];

  if (sameEan) {
    reasons.push('EAN idêntico');
    if (sim >= 60) reasons.push(`Nome ${sim}% similar`);
    if (brandA && brandA === brandB) reasons.push('Mesma marca');
    return { confidence: 98, reasons };
  }

  if (sim < 80) return null;

  if (brandA && brandA === brandB) {
    reasons.push(`Nome ${sim}% similar`, 'Mesma marca');
    let confidence = Math.min(92, sim);
    if (eanConflict) {
      confidence -= 10;
      reasons.push('EANs diferentes (conferir)');
    }
    if (unitA && unitA === unitB) reasons.push('Mesma unidade');
    return { confidence, reasons };
  }

  // brand missing on at least one side: name alone is weak evidence
  reasons.push(`Nome ${sim}% similar`, 'Marca não informada');
  return { confidence: Math.min(70, sim - 20), reasons };
}

/** Group confidence = weakest pair; reasons = union of the pairs' reasons. */
export function scoreGroup(
  primary: ScorableProduct,
  members: ScorableProduct[]
): { confidence: number; reasons: string[] } {
  let confidence = 100;
  const reasons = new Set<string>();
  for (const m of members) {
    const s = scorePair(primary, m);
    if (!s) continue;
    confidence = Math.min(confidence, s.confidence);
    s.reasons.forEach((r) => reasons.add(r));
  }
  return { confidence: members.length ? confidence : 0, reasons: Array.from(reasons) };
}

/**
 * priceContext.ts
 * Shared utilities for displaying product names and price context throughout the app.
 *
 * Rules:
 * - Always show full product name: Brand + Type + Weight (e.g. "Feijão Carioca Camil 1kg")
 * - Single brand price → show as-is
 * - Average of same brand across multiple chains → "Média [Brand] em X redes"
 * - Average across multiple brands → show all brand names in tooltip
 */

export interface ProductInfo {
  name: string;
  brand?: string | null;
  unit?: string | null;
  category?: string | null;
}

/**
 * Returns the full product display name: "Brand Name Unit" when brand/unit are available,
 * otherwise falls back to the raw name.
 *
 * Examples:
 *   { name: "Feijão Carioca", brand: "Camil", unit: "1kg" } → "Feijão Carioca Camil 1kg"
 *   { name: "Arroz Tipo 1 Branco 5kg", brand: "Camil" }     → "Arroz Tipo 1 Branco 5kg"  (brand already in name)
 *   { name: "Feijão Carioca Camil 1kg" }                    → "Feijão Carioca Camil 1kg"
 */
export function buildFullProductName(product: ProductInfo): string {
  const { name, brand, unit } = product;
  if (!name) return '—';

  const nameLower = name.toLowerCase();
  const brandLower = (brand ?? '').toLowerCase();
  const unitLower = (unit ?? '').toLowerCase();

  // Build parts to append only if not already present in name
  const parts: string[] = [name];

  if (brand && brand.trim() && !nameLower.includes(brandLower)) {
    parts.push(brand.trim());
  }
  if (unit && unit.trim() && !nameLower.includes(unitLower)) {
    parts.push(unit.trim());
  }

  return parts.join(' ');
}

export type PriceContextType =
  | 'single'           // single brand, single chain
  | 'brand_avg'        // same brand, multiple chains
  | 'multi_brand_avg'; // multiple brands averaged

export interface PriceContext {
  type: PriceContextType;
  /** Short inline label shown next to the price */
  inlineLabel: string;
  /** Full tooltip text with all details */
  tooltip: string;
  /** Brand names involved (for multi-brand avg) */
  brands?: string[];
  /** Number of chains (for brand_avg) */
  chainCount?: number;
  /** Brand name (for brand_avg) */
  brand?: string;
}

/**
 * Builds the price context descriptor for a given price display.
 *
 * @param brand - The brand of the product (null/undefined if unknown)
 * @param chainCount - How many chains contributed to this price (1 = single chain)
 * @param allBrands - All brand names when averaging across multiple brands
 */
export function buildPriceContext(
  brand: string | null | undefined,
  chainCount: number,
  allBrands?: string[]
): PriceContext {
  // Multi-brand average
  if (allBrands && allBrands.length > 1) {
    const uniqueBrands = Array.from(new Set(allBrands.filter(Boolean)));
    const brandList = uniqueBrands.join(', ');
    return {
      type: 'multi_brand_avg',
      inlineLabel: `Média ${uniqueBrands.length} marcas`,
      tooltip: `Média entre ${uniqueBrands.length} marcas: ${brandList}`,
      brands: uniqueBrands,
    };
  }

  // Same brand, multiple chains
  if (brand && chainCount > 1) {
    return {
      type: 'brand_avg',
      inlineLabel: `Média ${brand} em ${chainCount} redes`,
      tooltip: `Preço médio de ${brand} coletado em ${chainCount} redes`,
      brand,
      chainCount,
    };
  }

  // Single brand, single chain (or unknown brand)
  return {
    type: 'single',
    inlineLabel: '',
    tooltip: brand ? `Preço único de ${brand}` : 'Preço de uma única fonte',
    brand: brand ?? undefined,
  };
}

/**
 * Inline badge component props for price context.
 * Returns className and text for a small badge next to a price.
 */
export function getPriceContextBadgeProps(ctx: PriceContext): {
  text: string;
  className: string;
} | null {
  if (ctx.type === 'single') return null;

  if (ctx.type === 'brand_avg') {
    return {
      text: ctx.inlineLabel,
      className:
        'inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 ml-1',
    };
  }

  if (ctx.type === 'multi_brand_avg') {
    return {
      text: ctx.inlineLabel,
      className:
        'inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/20 ml-1',
    };
  }

  return null;
}

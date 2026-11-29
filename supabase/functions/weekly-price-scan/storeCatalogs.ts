/**
 * PrecoBR – Store-direct price fetching
 *
 * Prices are read directly from each supermarket chain's own public online
 * catalog (VTEX "catalog_system/pub/products/search" endpoint that the store
 * websites themselves use). No SEFAZ, no simulated prices.
 *
 * Each chain in STORE_CATALOGS maps a `supermarket_chains.id` to the host of
 * its online store. Chains without a reachable public catalog are NOT given
 * made-up prices: they are reported as "no data" so dashboards stay honest.
 */

export interface CatalogProductRef {
  id: string;
  name: string;
  ean: string | null;
  brand?: string | null;
}

export interface StorePrice {
  productId: string;
  chainId: string;
  price: number;
  inStock: boolean;
  url: string;
  matchedName: string;
}

export interface ChainFetchResult {
  chainId: string;
  prices: StorePrice[];
  requests: number;
  failures: number;
  blocked: boolean;
  error?: string;
}

// chain id (supermarket_chains.id) -> store catalog host
export const STORE_CATALOGS: Record<string, string> = {
  // South
  'chain-zaffari': 'www.zaffari.com.br',
  'chain-giassi': 'www.giassi.com.br',
  'chain-bistek': 'www.bistek.com.br',
  'chain-muffato': 'www.supermuffato.com.br',
  'chain-super-muffato-mt': 'www.supermuffato.com.br',
  'chain-super-muffato-pe': 'www.supermuffato.com.br',
  'chain-savegnago': 'www.savegnago.com.br',
  // Southeast
  'chain-supernosso-df': 'www.supernosso.com',
  'chain-super-nosso-es': 'www.supernosso.com',
  'chain-prezunic': 'www.prezunic.com.br',
  'chain-oba': 'www.hortifruti.com.br',
  'chain-hortifruti': 'www.hortifruti.com.br',
  // Center-West / Northeast
  'chain-bretas-go': 'www.bretas.com.br',
  'chain-gbarbosa-ba': 'www.gbarbosa.com.br',
  'chain-cencosud': 'www.gbarbosa.com.br',
  // Others with VTEX storefronts
  'chain-mambo': 'www.mambo.com.br',
  'chain-superprix': 'www.superprix.com.br',
  // Large groups (stricter bot protection – tried with browser-like headers)
  'chain-carrefour': 'mercado.carrefour.com.br',
  'chain-assai': 'www.assai.com.br',
  'chain-atacadao': 'www.atacadao.com.br',
  'chain-gpa': 'www.paodeacucar.com',
  'chain-pao-de-acucar-pr': 'www.paodeacucar.com',
  'chain-comper-go': 'www.comper.com.br',
  'chain-comper-ms': 'www.comper.com.br',
  'chain-fort-atacadista': 'www.fortatacadista.com.br',
  'chain-fort-atacadista-ms': 'www.fortatacadista.com.br',
  'chain-tenda': 'www.tendaatacado.com.br',
};

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(s: string): string[] {
  return normalize(s)
    .split(' ')
    .filter((t) => t.length > 1);
}

// Share of the product's tokens that also appear in the candidate name
function nameSimilarity(wanted: string, candidate: string): number {
  const a = tokens(wanted);
  const b = new Set(tokens(candidate));
  if (a.length === 0) return 0;
  const hit = a.filter((t) => b.has(t)).length;
  return hit / a.length;
}

interface VtexOffer {
  Price?: number;
  AvailableQuantity?: number;
}
interface VtexItem {
  ean?: string;
  sellers?: Array<{ commertialOffer?: VtexOffer }>;
}
interface VtexProduct {
  productName?: string;
  link?: string;
  linkText?: string;
  items?: VtexItem[];
}

async function vtexSearch(host: string, query: string): Promise<VtexProduct[] | null> {
  const url = `https://${host}/api/catalog_system/pub/products/search?${query}&_from=0&_to=9`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(10000) });
  if (res.status === 403 || res.status === 401 || res.status === 429) {
    throw new Error(`BLOCKED:${res.status}`);
  }
  if (!res.ok && res.status !== 206) return null;
  const data = await res.json().catch(() => null);
  return Array.isArray(data) ? (data as VtexProduct[]) : null;
}

function pickOffer(p: VtexProduct): { price: number; inStock: boolean; ean: string } | null {
  for (const item of p.items ?? []) {
    for (const seller of item.sellers ?? []) {
      const offer = seller.commertialOffer;
      const price = Number(offer?.Price ?? 0);
      if (price > 0) {
        return {
          price,
          inStock: Number(offer?.AvailableQuantity ?? 0) > 0,
          ean: String(item.ean ?? ''),
        };
      }
    }
  }
  return null;
}

/**
 * Fetches the current price of every given product from ONE chain's own store.
 * Matching: exact EAN first, then a name search accepted only when the name is
 * a close match (so a price is never attached to the wrong product).
 */
export async function fetchChainPrices(
  chainId: string,
  products: CatalogProductRef[],
  options: { delayMs?: number; maxRequests?: number } = {}
): Promise<ChainFetchResult> {
  const host = STORE_CATALOGS[chainId];
  const result: ChainFetchResult = { chainId, prices: [], requests: 0, failures: 0, blocked: false };
  if (!host) {
    result.error = 'Sem catálogo online público configurado para esta rede';
    return result;
  }

  const delayMs = options.delayMs ?? 250;
  const maxRequests = options.maxRequests ?? 400;
  let consecutiveFailures = 0;

  for (const product of products) {
    if (result.requests >= maxRequests) break;
    if (consecutiveFailures >= 5) {
      result.error = result.error ?? 'Muitas falhas consecutivas – varredura da rede interrompida';
      break;
    }

    try {
      let matched: { p: VtexProduct; offer: { price: number; inStock: boolean; ean: string } } | null = null;

      // 1) exact EAN lookup
      if (product.ean && /^\d{8,14}$/.test(product.ean)) {
        result.requests++;
        const byEan = await vtexSearch(host, `fq=alternateIds_Ean:${encodeURIComponent(product.ean)}`);
        for (const p of byEan ?? []) {
          const offer = pickOffer(p);
          if (offer && (offer.ean === product.ean || (p.items ?? []).some((i) => i.ean === product.ean))) {
            matched = { p, offer };
            break;
          }
        }
        await sleep(delayMs);
      }

      // 2) free-text name search, accepted only on a close name match
      if (!matched) {
        result.requests++;
        const term = [product.brand, product.name].filter(Boolean).join(' ').slice(0, 80);
        const byName = await vtexSearch(host, `ft=${encodeURIComponent(term)}`);
        let best: { p: VtexProduct; offer: { price: number; inStock: boolean; ean: string }; score: number } | null =
          null;
        for (const p of byName ?? []) {
          const offer = pickOffer(p);
          if (!offer) continue;
          const score = nameSimilarity(product.name, p.productName ?? '');
          if (score >= 0.8 && (!best || score > best.score)) best = { p, offer, score };
        }
        if (best) matched = { p: best.p, offer: best.offer };
        await sleep(delayMs);
      }

      consecutiveFailures = 0;
      if (matched) {
        result.prices.push({
          productId: product.id,
          chainId,
          price: Math.round(matched.offer.price * 100) / 100,
          inStock: matched.offer.inStock,
          url: matched.p.link ?? `https://${host}/${matched.p.linkText ?? ''}/p`,
          matchedName: matched.p.productName ?? product.name,
        });
      }
    } catch (err) {
      result.failures++;
      consecutiveFailures++;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('BLOCKED')) {
        result.blocked = true;
        result.error = `Loja bloqueou o acesso automatizado (${msg.replace('BLOCKED:', 'HTTP ')})`;
        break;
      }
      result.error = result.error ?? msg;
    }
  }

  return result;
}

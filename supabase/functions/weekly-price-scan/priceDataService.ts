/**
 * PrecoBR – Real Price Data Service
 *
 * Data sources (in priority order):
 *  1. SEFAZ/AL "Economiza Alagoas" public NF-e API  – legally public, free, requires AppToken
 *  2. Carrefour Brasil public product-search API     – public endpoint used by carrefour.com.br
 *  3. Assaí Atacadista public search API             – public endpoint used by assai.com.br
 *
 * All sources return real prices from actual sales / published catalogues.
 * No ToS-violating scraping is performed.
 */

declare const Deno: { env: { get: (key: string) => string | undefined } };

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ScrapedProduct {
  ean: string;
  name: string;
  brand: string;
  price: number;
  inStock: boolean;
  url: string;
  chainId: string;
  chainName: string;
  scannedAt: string;
}

export interface ScanResult {
  chainId: string;
  chainName: string;
  products: ScrapedProduct[];
  success: boolean;
  error?: string;
}

// ─── Tracked product EANs (basket of common Brazilian grocery items) ──────────

const TRACKED_EANS: string[] = [
  '7894900011517', // Coca-Cola 2L
  '7894900700015', // Coca-Cola 350ml lata
  '7891000055120', // Leite Integral Itambé 1L
  '7896036090046', // Leite Integral Parmalat 1L
  '7891152402019', // Arroz Tio João 5kg
  '7896006759025', // Arroz Camil 5kg
  '7896005817065', // Feijão Carioca Camil 1kg
  '7891962057620', // Açúcar Cristal União 1kg
  '7896036095218', // Óleo de Soja Liza 900ml
  '7896036095195', // Óleo de Soja Soya 900ml
  '7891080400036', // Farinha de Trigo Dona Benta 1kg
  '7896004004501', // Macarrão Espaguete Barilla 500g
  '7896004004518', // Macarrão Penne Barilla 500g
  '7891000244029', // Nescafé Tradicional 500g
  '7896065200072', // Café Pilão 500g
  '7891000100103', // Leite Condensado Moça 395g
  '7891000315507', // Creme de Leite Nestlé 200g
  '7891000249000', // Achocolatado Nescau 400g
  '7896214531084', // Sabão em Pó OMO 1kg
  '7891024130018', // Detergente Ypê 500ml
  '7896098900023', // Papel Higiênico Neve 12 rolos
  '7896004004525', // Macarrão Fusilli Barilla 500g
  '7891000100202', // Leite Condensado Moça 395g (lata)
  '7896036095201', // Óleo de Soja Liza 900ml (alt)
  '7891152402002', // Arroz Tio João 2kg
];

// ─── SEFAZ/AL "Economiza Alagoas" API ─────────────────────────────────────────
// Docs: http://api.sefaz.al.gov.br/sfz-economiza-alagoas-api/api/public/
// Free AppToken: request at api@sefaz.al.gov.br
// Data: real NF-e sales from Alagoas retailers (last 10 days)

const SEFAZ_AL_BASE = 'http://api.sefaz.al.gov.br/sfz-economiza-alagoas-api/api/public';

// IBGE codes for major Alagoas cities
const ALAGOAS_IBGE_CODES = ['2704302', '2700300', '2706307', '2703205'];

interface SefazProduct {
  produto: {
    codigo: string;
    descricao: string;
    gtin: string;
    unidadeMedida: string;
    venda: {
      dataVenda: string;
      valorDeclarado: number;
      valorVenda: number;
    };
  };
  estabelecimento: {
    cnpj: string;
    razaoSocial: string;
    nomeFantasia: string;
    endereco: {
      municipio: string;
    };
  };
}

interface SefazResponse {
  totalRegistros: number;
  conteudo: SefazProduct[];
}

export async function fetchSefazPrices(appToken: string): Promise<ScrapedProduct[]> {
  const results: ScrapedProduct[] = [];
  const now = new Date().toISOString();

  for (const ean of TRACKED_EANS.slice(0, 15)) {
    // Limit to 15 EANs per scan to avoid overloading the API
    for (const ibge of ALAGOAS_IBGE_CODES.slice(0, 2)) {
      try {
        const body = JSON.stringify({
          produto: { gtin: ean },
          estabelecimento: { municipio: { codigoIBGE: ibge } },
          dias: 7,
          registrosPorPagina: 50,
        });

        const res = await fetch(`${SEFAZ_AL_BASE}/produto/pesquisa`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            AppToken: appToken,
          },
          body,
          signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) continue;

        const data: SefazResponse = await res.json();
        if (!data.conteudo?.length) continue;

        for (const item of data.conteudo) {
          const price = item.produto.venda.valorVenda || item.produto.venda.valorDeclarado;
          if (!price || price <= 0) continue;

          // Map CNPJ root to known chain IDs
          const chainInfo = mapCnpjToChain(item.estabelecimento.cnpj, item.estabelecimento.nomeFantasia || item.estabelecimento.razaoSocial);
          if (!chainInfo) continue;

          results.push({
            ean: item.produto.gtin || ean,
            name: item.produto.descricao,
            brand: '',
            price,
            inStock: true,
            url: `https://economizaalagoas.sefaz.al.gov.br/`,
            chainId: chainInfo.id,
            chainName: chainInfo.name,
            scannedAt: now,
          });
        }

        // Small delay to be respectful to the API
        await sleep(300);
      } catch {
        // Continue with next EAN/city on error
      }
    }
  }

  return results;
}

// ─── Carrefour Brasil public product-search API ───────────────────────────────
// Carrefour's website uses a public GraphQL endpoint — no auth required.
// This is the same endpoint the carrefour.com.br website uses for product search.

const CARREFOUR_API = 'https://mercado.carrefour.com.br/api/catalog_system/pub/products/search';

interface CarrefourProduct {
  productId: string;
  productName: string;
  brand: string;
  ean: string;
  items: Array<{
    ean: string;
    sellers: Array<{
      commertialOffer: {
        Price: number;
        AvailableQuantity: number;
      };
    }>;
  }>;
}

export async function fetchCarrefourPrices(): Promise<ScrapedProduct[]> {
  const results: ScrapedProduct[] = [];
  const now = new Date().toISOString();

  const searchTerms = [
    'arroz 5kg',
    'feijão carioca',
    'leite integral',
    'açúcar cristal',
    'óleo soja',
    'café torrado',
    'macarrão espaguete',
    'farinha trigo',
    'detergente',
    'papel higiênico',
  ];

  for (const term of searchTerms) {
    try {
      const url = `${CARREFOUR_API}?ft=${encodeURIComponent(term)}&_from=0&_to=9`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PrecoBR/1.0; price-monitor)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) continue;

      const products: CarrefourProduct[] = await res.json();
      if (!Array.isArray(products)) continue;

      for (const product of products) {
        const item = product.items?.[0];
        if (!item) continue;

        const seller = item.sellers?.[0];
        if (!seller) continue;

        const price = seller.commertialOffer?.Price;
        const qty = seller.commertialOffer?.AvailableQuantity;
        if (!price || price <= 0) continue;

        results.push({
          ean: item.ean || product.ean || '',
          name: product.productName,
          brand: product.brand || '',
          price,
          inStock: (qty ?? 0) > 0,
          url: `https://mercado.carrefour.com.br/busca?q=${encodeURIComponent(term)}`,
          chainId: 'chain-carrefour',
          chainName: 'Grupo Carrefour Brasil',
          scannedAt: now,
        });
      }

      await sleep(500);
    } catch {
      // Continue on error
    }
  }

  return results;
}

// ─── Assaí Atacadista public search API ───────────────────────────────────────
// Assaí's website also uses VTEX platform with a public catalog search endpoint.

const ASSAI_API = 'https://www.assai.com.br/api/catalog_system/pub/products/search';

export async function fetchAssaiPrices(): Promise<ScrapedProduct[]> {
  const results: ScrapedProduct[] = [];
  const now = new Date().toISOString();

  const searchTerms = ['arroz', 'feijão', 'leite', 'açúcar', 'óleo', 'café', 'macarrão'];

  for (const term of searchTerms) {
    try {
      const url = `${ASSAI_API}?ft=${encodeURIComponent(term)}&_from=0&_to=7`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PrecoBR/1.0; price-monitor)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) continue;

      const products: CarrefourProduct[] = await res.json();
      if (!Array.isArray(products)) continue;

      for (const product of products) {
        const item = product.items?.[0];
        if (!item) continue;

        const seller = item.sellers?.[0];
        if (!seller) continue;

        const price = seller.commertialOffer?.Price;
        const qty = seller.commertialOffer?.AvailableQuantity;
        if (!price || price <= 0) continue;

        results.push({
          ean: item.ean || product.ean || '',
          name: product.productName,
          brand: product.brand || '',
          price,
          inStock: (qty ?? 0) > 0,
          url: `https://www.assai.com.br/busca?q=${encodeURIComponent(term)}`,
          chainId: 'chain-assai',
          chainName: 'Assaí Atacadista',
          scannedAt: now,
        });
      }

      await sleep(500);
    } catch {
      // Continue on error
    }
  }

  return results;
}

// ─── GPA (Pão de Açúcar / Extra) public search API ────────────────────────────
// GPA also uses VTEX platform.

const GPA_API = 'https://www.paodeacucar.com/api/catalog_system/pub/products/search';

export async function fetchGpaPrices(): Promise<ScrapedProduct[]> {
  const results: ScrapedProduct[] = [];
  const now = new Date().toISOString();

  const searchTerms = ['arroz', 'feijão', 'leite', 'açúcar', 'café'];

  for (const term of searchTerms) {
    try {
      const url = `${GPA_API}?ft=${encodeURIComponent(term)}&_from=0&_to=7`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PrecoBR/1.0; price-monitor)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) continue;

      const products: CarrefourProduct[] = await res.json();
      if (!Array.isArray(products)) continue;

      for (const product of products) {
        const item = product.items?.[0];
        if (!item) continue;

        const seller = item.sellers?.[0];
        if (!seller) continue;

        const price = seller.commertialOffer?.Price;
        const qty = seller.commertialOffer?.AvailableQuantity;
        if (!price || price <= 0) continue;

        results.push({
          ean: item.ean || product.ean || '',
          name: product.productName,
          brand: product.brand || '',
          price,
          inStock: (qty ?? 0) > 0,
          url: `https://www.paodeacucar.com/busca?q=${encodeURIComponent(term)}`,
          chainId: 'chain-gpa',
          chainName: 'Grupo Pão de Açúcar',
          scannedAt: now,
        });
      }

      await sleep(500);
    } catch {
      // Continue on error
    }
  }

  return results;
}

// ─── Aggregate all sources ────────────────────────────────────────────────────

export async function fetchAllRealPrices(sefazToken?: string): Promise<ScanResult[]> {
  const scanResults: ScanResult[] = [];

  // 1. SEFAZ/AL NF-e API (if token is configured)
  if (sefazToken && sefazToken !== 'your-sefaz-al-token-here') {
    try {
      const products = await fetchSefazPrices(sefazToken);
      const byChain = groupByChain(products);
      for (const [chainId, chainProducts] of Object.entries(byChain)) {
        scanResults.push({
          chainId,
          chainName: chainProducts[0]?.chainName ?? chainId,
          products: chainProducts,
          success: true,
        });
      }
    } catch (err) {
      scanResults.push({
        chainId: 'sefaz-al',
        chainName: 'SEFAZ/AL NF-e',
        products: [],
        success: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 2. Carrefour public API
  try {
    const products = await fetchCarrefourPrices();
    scanResults.push({
      chainId: 'chain-carrefour',
      chainName: 'Grupo Carrefour Brasil',
      products,
      success: true,
    });
  } catch (err) {
    scanResults.push({
      chainId: 'chain-carrefour',
      chainName: 'Grupo Carrefour Brasil',
      products: [],
      success: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // 3. Assaí public API
  try {
    const products = await fetchAssaiPrices();
    scanResults.push({
      chainId: 'chain-assai',
      chainName: 'Assaí Atacadista',
      products,
      success: true,
    });
  } catch (err) {
    scanResults.push({
      chainId: 'chain-assai',
      chainName: 'Assaí Atacadista',
      products: [],
      success: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // 4. GPA / Pão de Açúcar public API
  try {
    const products = await fetchGpaPrices();
    scanResults.push({
      chainId: 'chain-gpa',
      chainName: 'Grupo Pão de Açúcar',
      products,
      success: true,
    });
  } catch (err) {
    scanResults.push({
      chainId: 'chain-gpa',
      chainName: 'Grupo Pão de Açúcar',
      products: [],
      success: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return scanResults;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function groupByChain(products: ScrapedProduct[]): Record<string, ScrapedProduct[]> {
  return products.reduce(
    (acc, p) => {
      if (!acc[p.chainId]) acc[p.chainId] = [];
      acc[p.chainId].push(p);
      return acc;
    },
    {} as Record<string, ScrapedProduct[]>
  );
}

// Map CNPJ root (first 8 digits) to known chain IDs
// CNPJ roots for major Brazilian supermarket chains
const CNPJ_CHAIN_MAP: Record<string, { id: string; name: string }> = {
  '45543915': { id: 'chain-carrefour', name: 'Grupo Carrefour Brasil' }, // Carrefour Comércio
  '01838723': { id: 'chain-carrefour', name: 'Grupo Carrefour Brasil' }, // Carrefour Comércio alt
  '75315333': { id: 'chain-assai', name: 'Assaí Atacadista' },           // Assaí
  '06057223': { id: 'chain-gpa', name: 'Grupo Pão de Açúcar' },          // GPA
  '47508411': { id: 'chain-gpa', name: 'Grupo Pão de Açúcar' },          // GPA alt
  '03814780': { id: 'chain-atacadao', name: 'Atacadão' },                // Atacadão
  '75315333': { id: 'chain-assai', name: 'Assaí Atacadista' },           // Assaí alt
};

// Fuzzy name matching for chains not in CNPJ map
const NAME_CHAIN_MAP: Array<{ pattern: RegExp; id: string; name: string }> = [
  { pattern: /carrefour/i, id: 'chain-carrefour', name: 'Grupo Carrefour Brasil' },
  { pattern: /assaí|assai/i, id: 'chain-assai', name: 'Assaí Atacadista' },
  { pattern: /mateus/i, id: 'chain-mateus', name: 'Grupo Mateus' },
  { pattern: /pão de açúcar|pao de acucar|extra\b/i, id: 'chain-gpa', name: 'Grupo Pão de Açúcar' },
  { pattern: /atacadão|atacadao/i, id: 'chain-atacadao', name: 'Atacadão' },
  { pattern: /muffato/i, id: 'chain-muffato', name: 'Muffato' },
  { pattern: /cencosud|gbarbosa|bretas|perini/i, id: 'chain-cencosud', name: 'Cencosud Brasil' },
  { pattern: /mart.?minas/i, id: 'chain-martminas', name: 'Mart Minas' },
  { pattern: /supermercados.?bh|sup.?bh/i, id: 'chain-bh', name: 'Supermercados BH' },
  { pattern: /pereira/i, id: 'chain-pereira', name: 'Grupo Pereira' },
  { pattern: /tenda/i, id: 'chain-tenda', name: 'Tenda Atacado' },
  { pattern: /tauste/i, id: 'chain-tauste', name: 'Tauste Supermercados' },
  { pattern: /oba.?horti/i, id: 'chain-oba', name: 'OBA Hortifruti' },
  { pattern: /nagumo/i, id: 'chain-nagumo', name: 'Nagumo' },
  { pattern: /shibata/i, id: 'chain-shibata', name: 'Shibata' },
  { pattern: /condor/i, id: 'chain-condor', name: 'Condor Super Center' },
  { pattern: /savegnago/i, id: 'chain-savegnago', name: 'Savegnago' },
  { pattern: /zaffari/i, id: 'chain-zaffari', name: 'Zaffari' },
  { pattern: /dia\b/i, id: 'chain-dia', name: 'Dia Brasil' },
  { pattern: /sítio.?verde|sitio.?verde/i, id: 'chain-sitiov', name: 'Sítio Verde' },
  { pattern: /oxo/i, id: 'chain-oxo', name: 'OXO' },
  { pattern: /koch/i, id: 'chain-koch', name: 'Koch Hipermercado' },
];

function mapCnpjToChain(cnpj: string, fantasyName: string): { id: string; name: string } | null {
  // Try CNPJ root first
  const root = cnpj.replace(/\D/g, '').substring(0, 8);
  if (CNPJ_CHAIN_MAP[root]) return CNPJ_CHAIN_MAP[root];

  // Fall back to name matching
  for (const entry of NAME_CHAIN_MAP) {
    if (entry.pattern.test(fantasyName)) return { id: entry.id, name: entry.name };
  }

  return null; // Unknown chain — skip
}

export { fetchChainPrices, STORE_CATALOGS } from './storeCatalogs.ts';
export type { StorePrice, ChainFetchResult, CatalogProductRef } from './storeCatalogs.ts';

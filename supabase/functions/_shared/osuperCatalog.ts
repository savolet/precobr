// Catálogo da plataforma "osuper" (Comper e Fort Atacadista): API REST pública usada pelo próprio site.
//   GET https://sense.osuper.com.br/{redeId}/{lojaId}/v2/search?search=<termo>&size=<n>&from=<n>
// Resposta: { hits: [{ id, name, saleUnit: 'UN'|'KG', pricing: { price }, quantity: { inStock } }], total, hasNext }
// Aqui só se converte o resultado para o formato VTEX que cestaCollect.extractReadings já entende, para reaproveitar
// TODAS as regras (nome estrito, exclusões, tamanho de pacote, faixa de preço, "por kg" para itens de peso variável).
// TypeScript puro: roda em Deno (edge function) e em Node (testes).
import type { VtexProduct } from './cestaCollect.ts';

export interface OsuperHit {
  id?: string | number;
  iid?: string | number;
  name?: string;
  saleUnit?: string;
  pricing?: { price?: number; promotionalPrice?: number };
  quantity?: { inStock?: number };
}

/**
 * Loja virtual de referência de cada rede-estado do PreçoBR no osuper (cada loja tem preço próprio; usamos UMA por estado,
 * a da capital ou da maior cidade com loja virtual ativa, conferida em 22/12/2026 pelo endereço no próprio site).
 * Comper online: DF, MS, MT, SC. Fort Atacadista online: RS, SC, SP. NÃO preencher estado sem loja (nada de copiar de outro estado):
 * chain-comper-go (Comper não tem loja virtual em GO), chain-fort-atacadista (cadastro PR; Fort online não tem loja no PR)
 * e chain-fort-atacadista-ms (sem loja no MS) ficam fora.
 */
export const OSUPER_STORES: Record<string, { company: number; store: number; origin: string }> = {
  'chain-comper-ms': { company: 335, store: 1584, origin: 'https://www.comper.com.br' }, // Campo Grande/MS
  'chain-comper-mt': { company: 335, store: 1590, origin: 'https://www.comper.com.br' }, // Cuiabá/MT
  'chain-comper-df': { company: 335, store: 1587, origin: 'https://www.comper.com.br' }, // Brasília/DF
  'chain-comper-sc': { company: 335, store: 1613, origin: 'https://www.comper.com.br' }, // Itajaí/SC
  'chain-fort-sc': { company: 334, store: 1638, origin: 'https://www.fortatacadista.com.br' }, // São José/SC
  'chain-fort-rs': { company: 334, store: 1694, origin: 'https://www.fortatacadista.com.br' }, // Porto Alegre/RS
  'chain-fort-sp': { company: 334, store: 1637, origin: 'https://www.fortatacadista.com.br' }, // São Paulo/SP
};

// A API só filtra pelo termo com size <= 20 (acima disso devolve o catálogo inteiro, ~22 mil itens): usamos 12, como o site.
export const OSUPER_PAGE_SIZE = 12;
export const OSUPER_MAX_PAGES = 3;
/** Resposta com mais hits que o tamanho da página = API fora do modo de busca: descarta (nunca processa catálogo inteiro). */
export function osuperHits(json: unknown): { hits: OsuperHit[]; hasNext: boolean } {
  const j = json as { hits?: unknown; hasNext?: unknown } | null;
  if (!j || !Array.isArray(j.hits) || j.hits.length > OSUPER_PAGE_SIZE)
    return { hits: [], hasNext: false };
  return { hits: j.hits as OsuperHit[], hasNext: j.hasNext === true };
}

export const osuperSearchUrl = (
  company: number,
  store: number,
  term: string,
  from = 0,
  size = OSUPER_PAGE_SIZE
): string =>
  `https://sense.osuper.com.br/${company}/${store}/v2/search?search=${encodeURIComponent(term)}&size=${size}&from=${from}&sortField=_score&sortOrder=desc`;

/** hits do osuper -> produtos no formato VTEX. Item sem preço ou sem estoque vira Price 0 / Avail 0 (a regra o descarta). */
export function osuperToVtex(hits: OsuperHit[]): VtexProduct[] {
  const out: VtexProduct[] = [];
  for (const h of hits) {
    if (!h || typeof h.name !== 'string') continue;
    // preço de venda atual (promocional quando houver), igual ao "Price" da VTEX
    const promo = Number(h.pricing?.promotionalPrice);
    const price = promo > 0 ? promo : Number(h.pricing?.price);
    const inStock = Number(h.quantity?.inStock ?? 0);
    out.push({
      productName: h.name,
      items: [
        {
          itemId: String(h.iid ?? h.id ?? ''),
          name: h.name,
          // saleUnit KG = vendido por peso (preço já é por kg); UN = por unidade/pacote
          measurementUnit: String(h.saleUnit ?? '').toUpperCase() === 'KG' ? 'kg' : 'un',
          sellers: [
            {
              commertialOffer: {
                Price: price > 0 ? price : 0,
                AvailableQuantity: inStock > 0 ? inStock : 0,
              },
            },
          ],
        },
      ],
    });
  }
  return out;
}

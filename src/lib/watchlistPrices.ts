/**
 * Preços atuais dos produtos monitorados (Monitor de Produtos, Lista de Observação e widget do painel).
 *
 * Regras (as mesmas telas liam chain_prices sem filtro e cortavam nas 5 redes mais baratas):
 *  - só entra preço > 0, em estoque e lido nos últimos `maxAgeDays` dias (preço velho ou de produto
 *    indisponível não é "preço atual" e não pode disparar alerta);
 *  - mínimo, máximo e média são calculados sobre TODAS as redes válidas; só a lista exibida é cortada;
 *  - produto sem nenhum preço válido fica com avg/min/max/weekly = null ("sem preço atual"):
 *    products.avg_price e products.weekly_change de produtos sem coleta são resto de carga antiga.
 */
export const WATCHLIST_MAX_AGE_DAYS = 14;

export interface RawChainPrice {
  product_id: string;
  price: number | string | null;
  in_stock: boolean | null;
  scanned_at: string | null;
  chain_name: string | null;
  color?: string | null;
}

export interface ChainPriceView {
  chain_name: string;
  price: number;
  color: string;
}

export interface WatchlistPriceSummary {
  product_id: string;
  /** média simples entre as redes com preço válido (null = sem preço atual) */
  avg_price: number | null;
  min_price: number | null;
  max_price: number | null;
  /** número de redes com preço válido */
  chain_count: number;
  /** variação semanal (products.weekly_change) — só quando há preço atual */
  weekly_change: number | null;
  /** todas as redes válidas, da mais barata para a mais cara */
  chain_prices: ChainPriceView[];
}

export function isCurrentPrice(
  row: Pick<RawChainPrice, 'price' | 'in_stock' | 'scanned_at'>,
  now: number = Date.now(),
  maxAgeDays: number = WATCHLIST_MAX_AGE_DAYS
): boolean {
  const price = Number(row.price);
  if (!Number.isFinite(price) || price <= 0) return false;
  if (row.in_stock === false) return false;
  if (!row.scanned_at) return false;
  const t = Date.parse(row.scanned_at);
  if (!Number.isFinite(t)) return false;
  return now - t <= maxAgeDays * 86_400_000;
}

export function summarizeWatchlistPrices(
  productIds: string[],
  rows: RawChainPrice[],
  weeklyById: Record<string, number | null>,
  now: number = Date.now()
): Record<string, WatchlistPriceSummary> {
  const byProduct = new Map<string, ChainPriceView[]>();
  for (const r of rows) {
    if (!isCurrentPrice(r, now)) continue;
    const list = byProduct.get(r.product_id) ?? [];
    list.push({
      chain_name: r.chain_name ?? 'N/A',
      price: Number(r.price),
      color: r.color ?? '#6B7280',
    });
    byProduct.set(r.product_id, list);
  }

  const out: Record<string, WatchlistPriceSummary> = {};
  for (const pid of productIds) {
    const chains = (byProduct.get(pid) ?? []).sort((a, b) => a.price - b.price);
    if (chains.length === 0) {
      out[pid] = {
        product_id: pid,
        avg_price: null,
        min_price: null,
        max_price: null,
        chain_count: 0,
        weekly_change: null,
        chain_prices: [],
      };
      continue;
    }
    const sum = chains.reduce((s, c) => s + c.price, 0);
    out[pid] = {
      product_id: pid,
      avg_price: sum / chains.length,
      min_price: chains[0].price,
      max_price: chains[chains.length - 1].price,
      chain_count: chains.length,
      weekly_change: weeklyById[pid] ?? null,
      chain_prices: chains,
    };
  }
  return out;
}

/** Valida os limites de um alerta. Devolve mensagem de erro ou null se estiver correto. */
export function validateAlertThresholds(min: number | null, max: number | null): string | null {
  if (min != null && (!Number.isFinite(min) || min <= 0)) return 'Preço mínimo inválido.';
  if (max != null && (!Number.isFinite(max) || max <= 0)) return 'Preço máximo inválido.';
  if (min != null && max != null && min > max)
    return 'O preço mínimo não pode ser maior que o máximo.';
  return null;
}

/** Converte o texto do campo (aceita vírgula) em número; vazio = null; texto inválido = NaN. */
export function parseAlertInput(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  return Number(t.replace(',', '.'));
}

// Formatos das linhas lidas do Supabase pelos componentes de elasticidade.
// Um join do PostgREST pode vir como objeto ou como lista, por isso o tipo Rel.
type Rel<T> = T | T[] | null;

/** chain_prices com join em products e supermarket_chains. */
export interface ChainPriceJoinRow {
  price: number;
  scanned_at: string;
  product_id: string;
  chain_id: string;
  products: Rel<{ name?: string; category?: string | null }>;
  supermarket_chains?: Rel<{ name?: string }>;
}

/** chain_prices só com as colunas numéricas. */
export interface ChainPriceSlimRow {
  price: number;
  product_id: string;
  chain_id: string;
}

export interface ProductCategoryRow {
  id: string;
  category: string | null;
}

export interface ProductNameRow {
  id: string;
  name: string;
}

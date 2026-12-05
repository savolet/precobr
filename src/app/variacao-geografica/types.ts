// Formato das linhas de chain_prices lidas pelos componentes de variação geográfica.
// Um join do PostgREST pode vir como objeto ou como lista, por isso o tipo Rel.
type Rel<T> = T | T[] | null;

export interface GeoChainRef {
  id?: string;
  name: string;
  short_name: string;
  color?: string | null;
  stores?: number | null;
  last_scan?: string | null;
}

export interface GeoProductRef {
  category?: string | null;
}

export interface GeoPriceRow {
  chain_id: string;
  price: number;
  price_change?: number | null;
  scanned_at?: string;
  products?: Rel<GeoProductRef>;
  supermarket_chains?: Rel<GeoChainRef>;
}

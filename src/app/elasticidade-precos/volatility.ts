import { createClient } from '@/lib/supabase/client';

/** Um item = mesmo produto, na mesma rede, com a mesma chave de item da loja, ao longo do período (série diária). */
export interface VolItem {
  product_id: string;
  produto: string;
  categoria: string;
  chain_id: string;
  rede: string;
  dias: number;
  min: number;
  max: number;
  media: number;
  primeiro: number;
  ultimo: number;
  amplitude: number;
  metade1: number | null;
  metade2: number | null;
}

export interface Volatility {
  dias: number;
  itens: VolItem[];
  totais: {
    itens: number;
    produtos: number;
    redes: number;
    alta_volatilidade: number;
    amplitude_media: number | null;
    produtos_total: number;
    produtos_com_preco: number;
  };
  cobertura_por_rede: {
    chain_id: string;
    rede: string;
    cobertura: number;
    variacao_media: number | null;
  }[];
}

/** Agregado no servidor (get_price_volatility): nunca mistura redes e não depende do teto de linhas do cliente. */
export async function fetchVolatility(
  days: number,
  chain: string,
  category: string
): Promise<Volatility | null> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc('get_price_volatility', {
    p_days: days,
    p_chain: chain === 'all' ? null : chain,
    p_category: category === 'all' ? null : category,
  });
  if (error) {
    console.info('fetchVolatility error:', error.message);
    return null;
  }
  return data as Volatility;
}

import { createClient } from '@/lib/supabase/client';

/** Quantidade e soma dos preços em estoque de uma rede (RPC get_chain_price_stats). */
export interface ChainPriceStat {
  chainId: string;
  count: number;
  sum: number;
}

const DEDUPE_MS = 2000;
let inflight: { at: number; promise: Promise<Map<string, ChainPriceStat>> } | null = null;

/**
 * Uma chamada para todos os componentes da página: pedidos feitos dentro de
 * 2 s reaproveitam a mesma promessa (a página monta 3 componentes juntos).
 */
export function fetchChainPriceStats(): Promise<Map<string, ChainPriceStat>> {
  const now = Date.now();
  if (inflight && now - inflight.at < DEDUPE_MS) return inflight.promise;
  const promise = (async () => {
    const { data, error } = await createClient().rpc('get_chain_price_stats');
    if (error) throw new Error(error.message);
    const map = new Map<string, ChainPriceStat>();
    for (const r of (data ?? []) as {
      chain_id: string;
      price_count: number;
      price_sum: number;
    }[]) {
      map.set(r.chain_id, {
        chainId: r.chain_id,
        count: Number(r.price_count),
        sum: Number(r.price_sum),
      });
    }
    return map;
  })();
  inflight = { at: now, promise };
  promise.catch(() => {
    if (inflight?.promise === promise) inflight = null;
  });
  return promise;
}

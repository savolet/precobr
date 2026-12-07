-- Agregação no servidor para /analytics-regional (2026-12-07).
-- Três componentes (RegionalChainsTable, RegionalKPIStrip, StateComparisonChart)
-- baixavam TODAS as linhas em estoque de chain_prices (~2,6 mil, 3 páginas cada)
-- só para somar e contar por rede. Esta função devolve uma linha por rede com
-- quantidade e soma; as telas recalculam média/spread/estado exatamente como antes.
-- SECURITY INVOKER: respeita a RLS de chain_prices (leitura pública).
-- Rollback: drop function public.get_chain_price_stats();

create or replace function public.get_chain_price_stats()
returns table (chain_id text, price_count bigint, price_sum numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select cp.chain_id::text, count(*)::bigint, sum(cp.price)::numeric
  from public.chain_prices cp
  where cp.in_stock = true
  group by cp.chain_id
$$;

revoke all on function public.get_chain_price_stats() from public;
grant execute on function public.get_chain_price_stats() to anon, authenticated;

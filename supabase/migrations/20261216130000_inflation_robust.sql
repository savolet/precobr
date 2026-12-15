-- T8 passo 2: método robusto de inflação (não substitui nada publicado; funções novas para comparar com _inflation_window).
-- Por rede: pares do MESMO item na MESMA rede (chain_id + store_item_key), preço atual (última leitura da janela) contra
-- base (última leitura até o início; ou a primeira dentro da janela com >= 24 h de distância), variação em log,
-- descartando saltos > 50% e aparando 10% de cada ponta (só com >= 10 pares). Nacional = média simples entre redes
-- (peso igual por rede) das variações geométricas por rede; redes com < 10 pares ficam de fora.
-- Produtos arquivados não entram. Rollback: drop function public.inflation_robust_national(timestamptz,timestamptz);
--   drop function public.inflation_robust_by_chain(timestamptz,timestamptz);

create or replace function public.inflation_robust_by_chain(p_start timestamptz, p_end timestamptz)
returns table (chain_id text, pairs integer, used_pairs integer, pct numeric, span_days numeric, newest timestamptz)
language sql stable security invoker set search_path = public as $$
  with cur as (
    select distinct on (h.chain_id, h.store_item_key) h.chain_id, h.store_item_key, h.price cur_price, h.scanned_at cur_at
      from chain_price_history h join products p on p.id = h.product_id and p.product_status <> 'archived'
     where h.scanned_at > p_start and h.scanned_at <= p_end and h.price > 0 and h.store_item_key is not null
     order by h.chain_id, h.store_item_key, h.scanned_at desc
  ), base_before as (
    select distinct on (h.chain_id, h.store_item_key) h.chain_id, h.store_item_key, h.price base_price, h.scanned_at base_at
      from chain_price_history h join cur using (chain_id, store_item_key)
     where h.scanned_at <= p_start and h.price > 0
     order by h.chain_id, h.store_item_key, h.scanned_at desc
  ), base_inside as (
    select distinct on (h.chain_id, h.store_item_key) h.chain_id, h.store_item_key, h.price base_price, h.scanned_at base_at
      from chain_price_history h join cur using (chain_id, store_item_key)
     where h.scanned_at > p_start and h.scanned_at <= p_end and h.price > 0
     order by h.chain_id, h.store_item_key, h.scanned_at asc
  ), pairs as (
    select c.chain_id, c.cur_price, c.cur_at,
           coalesce(bb.base_price, bi.base_price) base_price, coalesce(bb.base_at, bi.base_at) base_at,
           (bb.base_price is not null) has_before
      from cur c
      left join base_before bb using (chain_id, store_item_key)
      left join base_inside bi using (chain_id, store_item_key)
  ), valid as (
    select chain_id, ln(cur_price / base_price) r, cur_at, base_at
      from pairs
     where base_price > 0 and base_at < cur_at and (has_before or cur_at - base_at >= interval '24 hours')
       and abs(cur_price / base_price - 1) <= 0.5
  ), bounds as (
    select chain_id, count(*) n,
           percentile_cont(0.1) within group (order by r) lo, percentile_cont(0.9) within group (order by r) hi
      from valid group by chain_id
  ), used as (
    select v.chain_id, v.r, v.cur_at, v.base_at, b.n
      from valid v join bounds b using (chain_id)
     where b.n < 10 or (v.r >= b.lo and v.r <= b.hi)
  )
  select u.chain_id, max(u.n)::int, count(*)::int,
         round(((exp(avg(u.r)) - 1) * 100)::numeric, 4),
         round((avg(extract(epoch from (u.cur_at - u.base_at))) / 86400.0)::numeric, 1),
         max(u.cur_at)
    from used u group by u.chain_id
$$;

create or replace function public.inflation_robust_national(p_start timestamptz, p_end timestamptz, p_min_pairs integer default 10)
returns table (pct numeric, chains integer, pairs integer, span_days numeric, newest timestamptz)
language sql stable security invoker set search_path = public as $$
  select round(((exp(avg(ln(1 + b.pct / 100))) - 1) * 100)::numeric, 4), count(*)::int, sum(b.pairs)::int,
         round(avg(b.span_days), 1), max(b.newest)
    from public.inflation_robust_by_chain(p_start, p_end) b
   where b.pairs >= p_min_pairs
$$;
grant execute on function public.inflation_robust_by_chain(timestamptz, timestamptz) to authenticated;
grant execute on function public.inflation_robust_national(timestamptz, timestamptz, integer) to authenticated;

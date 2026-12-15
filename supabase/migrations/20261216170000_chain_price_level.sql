-- T8 passo 6: "Índice de Preço por Rede" honesto. Nível de preço RELATIVO entre redes, comparando o MESMO item (EAN):
-- para cada item ativo com preço recente (<= p_max_age_days) em pelo menos 3 redes, razão preço/mediana das redes;
-- índice da rede = média geométrica das razões (limitadas a 0,4–2,5), base 1,00 = mediana entre redes.
-- Rede com menos de 30 itens comparáveis não recebe índice. Só agregados (leitura pública na tela).
-- Rollback: drop function public.get_chain_price_level(integer);
create or replace function public.get_chain_price_level(p_max_age_days integer default 3)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d int := case when p_max_age_days between 1 and 7 then p_max_age_days else 3 end;
  v_out jsonb;
begin
  with cur as (
    select cp.catalog_item_id, cp.chain_id, cp.price, cp.scanned_at
      from public.catalog_prices cp join public.catalog_items ci on ci.id = cp.catalog_item_id and ci.active
     where cp.in_stock and cp.price > 0 and cp.scanned_at > now() - make_interval(days => d)
  ), med as (
    select catalog_item_id, percentile_cont(0.5) within group (order by price) m, count(*) n
      from cur group by catalog_item_id having count(*) >= 3
  ), ratios as (
    select c.chain_id, least(2.5, greatest(0.4, c.price / m.m)) r, c.scanned_at
      from cur c join med m using (catalog_item_id)
  ), agg as (
    select chain_id, count(*) itens, exp(avg(ln(r))) idx, max(scanned_at) ultima from ratios group by chain_id
  ), chg as (select chain_id, pct from public.inflation_robust_by_chain(now() - interval '7 days', now()))
  select coalesce(jsonb_agg(jsonb_build_object(
           'chain_id', a.chain_id, 'nome', coalesce(sc.short_name, sc.name, a.chain_id), 'cor', sc.color,
           'itens', a.itens, 'indice', case when a.itens >= 30 then round(a.idx::numeric, 3) end,
           'variacao_7d', g.pct, 'ultima_leitura', a.ultima)
           order by case when a.itens >= 30 then a.idx end desc nulls last), '[]')
    into v_out
    from agg a left join public.supermarket_chains sc on sc.id = a.chain_id left join chg g on g.chain_id = a.chain_id;
  return jsonb_build_object('idade_maxima_dias', d, 'redes', v_out);
end $$;
grant execute on function public.get_chain_price_level(integer) to anon, authenticated;

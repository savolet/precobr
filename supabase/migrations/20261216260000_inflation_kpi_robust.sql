-- KPIs de inflação (semanal/mensal/anual do painel, cache por região) passam do método simples (_inflation_window:
-- média de variações, sensível a outliers) para o robusto, o mesmo da série publicada (ver 20261216250000):
-- mesmo item na mesma rede, log, saltos >50% descartados, aparo de 10% por rede, e média geométrica entre redes com
-- >= 100 pares. Assim painel e gráfico semanal não divergem. Região: filtra as redes por coverage_region (o robusto
-- nacional não tinha filtro). Sem pares suficientes => NULL ("dados insuficientes"), nunca zero.
-- _inflation_window continua existindo (usada em /metodologia para comparar os dois métodos lado a lado).
-- Mesma lógica de inflation_robust_by_chain, com filtro opcional de redes (p_chains NULL = todas). O filtro evita calcular
-- todas as redes para cada uma das 57 regiões do cache (3,7 s por região estourava o statement_timeout do refresh).
create or replace function public.inflation_robust_by_chain_in(p_start timestamptz, p_end timestamptz, p_chains text[])
returns table (chain_id text, pairs integer, used_pairs integer, pct numeric, span_days numeric, newest timestamptz)
language sql stable security invoker set search_path = public as $$
  with cur as (
    select distinct on (h.chain_id, h.store_item_key) h.chain_id, h.store_item_key, h.price cur_price, h.scanned_at cur_at
      from chain_price_history h join products p on p.id = h.product_id and p.product_status <> 'archived'
     where h.scanned_at > p_start and h.scanned_at <= p_end and h.price > 0 and h.store_item_key is not null
       and (p_chains is null or h.chain_id = any(p_chains))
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
grant execute on function public.inflation_robust_by_chain_in(timestamptz, timestamptz, text[]) to authenticated;

-- a versão de 2 argumentos vira só um atalho (todas as redes), sem duplicar a lógica
create or replace function public.inflation_robust_by_chain(p_start timestamptz, p_end timestamptz)
returns table (chain_id text, pairs integer, used_pairs integer, pct numeric, span_days numeric, newest timestamptz)
language sql stable security invoker set search_path = public as $$
  select * from public.inflation_robust_by_chain_in(p_start, p_end, null)
$$;

create or replace function public._inflation_window_robust(p_start timestamptz, p_end timestamptz, p_region text default null)
returns table(value numeric, samples integer, newest timestamptz, span_days numeric)
language sql
stable
set search_path to 'public'
as $$
  select round(((exp(avg(ln(1 + b.pct / 100))) - 1) * 100)::numeric, 4),
         coalesce(sum(b.pairs), 0)::int,
         max(b.newest),
         round(avg(b.span_days), 1)
    from public.inflation_robust_by_chain_in(
           p_start, p_end,
           case when p_region is null or p_region = '' or p_region = 'Nacional' then null
                else coalesce((select array_agg(sc.id) from public.supermarket_chains sc where sc.coverage_region = p_region), '{}') end
         ) b
   where b.pairs >= 100
$$;

create or replace function public._compute_inflation_kpi_payload(p_region text default null)
returns jsonb
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  v_now timestamptz := now();
  w1 record; w2 record;
  m1 record; m2 record;
  y1 record; y2 record;
  v_annual numeric;
  v_annual_delta numeric;
  v_newest timestamptz;
begin
  select * into w1 from public._inflation_window_robust(v_now - interval '7 days', v_now, p_region);
  select * into w2 from public._inflation_window_robust(v_now - interval '14 days', v_now - interval '7 days', p_region);
  select * into m1 from public._inflation_window_robust(v_now - interval '30 days', v_now, p_region);
  select * into m2 from public._inflation_window_robust(v_now - interval '60 days', v_now - interval '30 days', p_region);
  select * into y1 from public._inflation_window_robust(v_now - interval '365 days', v_now, p_region);
  select * into y2 from public._inflation_window_robust(v_now - interval '730 days', v_now - interval '365 days', p_region);

  v_annual := case when y1.value is not null and coalesce(y1.span_days, 0) >= 30 then y1.value end;
  v_annual_delta := case when v_annual is not null and y2.value is not null then round(y1.value - y2.value, 4) end;

  select max(h.scanned_at) into v_newest
  from public.chain_price_history h
  join public.supermarket_chains sc on sc.id = h.chain_id
  where p_region is null or p_region = '' or p_region = 'Nacional' or sc.coverage_region = p_region;

  return jsonb_build_object(
    'weekly', w1.value,
    'weekly_delta', case when w1.value is not null and w2.value is not null then round(w1.value - w2.value, 4) end,
    'weekly_samples', coalesce(w1.samples, 0),
    'weekly_span_days', w1.span_days,
    'weekly_partial', (w1.value is not null and coalesce(w1.span_days, 0) < 5),
    'monthly', m1.value,
    'monthly_delta', case when m1.value is not null and m2.value is not null then round(m1.value - m2.value, 4) end,
    'monthly_samples', coalesce(m1.samples, 0),
    'monthly_span_days', m1.span_days,
    'monthly_partial', (m1.value is not null and coalesce(m1.span_days, 0) < 21),
    'annual', v_annual,
    'annual_delta', v_annual_delta,
    'annual_samples', coalesce(y1.samples, 0),
    'annual_span_days', y1.span_days,
    'annual_partial', (v_annual is not null and coalesce(y1.span_days, 0) < 255),
    'annual_insufficient', (y1.value is not null and coalesce(y1.span_days, 0) < 30),
    'newest_observation', v_newest
  );
end;
$function$;

-- a função original só executava para service_role/postgres; o replace mantém os grants, reafirmados aqui
revoke all on function public._compute_inflation_kpi_payload(text) from public, anon, authenticated;
grant execute on function public._compute_inflation_kpi_payload(text) to service_role;

-- Recalcula o cache já (mesma impersonação de admin que o cron noturno usa)
do $$
declare v_admin uuid; v_r jsonb; v_region text;
begin
  select up.id into v_admin from public.user_profiles up
  where up.is_active = true and up.role::text in ('admin', 'master_admin')
  order by case when up.role::text = 'master_admin' then 0 else 1 end, up.created_at nulls last, up.id limit 1;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_r := public.refresh_inflation_kpi_cache();
  for v_region in select jsonb_array_elements_text(coalesce(v_r -> 'regions', '[]'::jsonb)) loop
    perform public.refresh_inflation_kpi_cache_region(v_region);
  end loop;
end $$;

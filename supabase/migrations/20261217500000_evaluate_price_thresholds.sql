-- Alertas de limite (price_thresholds -> threshold_alerts) passam a ser conferidos no banco, todo dia,
-- sobre chain_price_history (a coleta real). Antes só a função antiga weekly-price-scan conferia, e ela lê ~50
-- produtos: o catálogo coletado (milhares de produtos) nunca disparava alerta.
--
-- Método: por produto + rede + item da loja (store_item_key), preço atual = leitura MAIS RECENTE nas últimas 36 h
-- (em estoque, > 0); preço anterior = leitura mais recente que seja de pelo menos 20 h antes dela. Só altas
-- (variação > 0) entre 0,5x e 2x são consideradas (mesma regra de refresh_product_changes: salto maior é erro de
-- leitura). Alerta quando a alta atinge o limite (pct ou R$). Para 'inflation': mediana das variações de todos os
-- pares (mínimo de 30 pares) >= limite. Um alerta por (limite, produto, rede) por dia, sem repetir.
--
-- ROLLBACK: select cron.unschedule('evaluate-price-thresholds'); drop function public.evaluate_price_thresholds();

create or replace function public.evaluate_price_thresholds()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set statement_timeout = '3min'
as $$
declare
  v_pairs int;
  v_ins int := 0;
  v_ins_infl int := 0;
  v_median numeric;
begin
  if auth.uid() is not null and not public.has_min_role('admin') then
    raise exception 'apenas admin pode avaliar limites';
  end if;

  drop table if exists tmp_thr_pairs;
  create temp table tmp_thr_pairs on commit drop as
  with cur as (
    select distinct on (h.product_id, h.chain_id, coalesce(h.store_item_key, ''))
           h.product_id, h.chain_id, coalesce(h.store_item_key, '') k, h.price, h.scanned_at
      from public.chain_price_history h
     where h.price > 0 and h.in_stock and h.scanned_at >= now() - interval '36 hours'
     order by h.product_id, h.chain_id, coalesce(h.store_item_key, ''), h.scanned_at desc
  ), prev as (
    select distinct on (c.product_id, c.chain_id, c.k)
           c.product_id, c.chain_id, c.k, h.price
      from cur c
      join public.chain_price_history h
        on h.product_id = c.product_id and h.chain_id = c.chain_id
       and coalesce(h.store_item_key, '') = c.k
       and h.price > 0 and h.in_stock
       and h.scanned_at <= c.scanned_at - interval '20 hours'
       and h.scanned_at >= c.scanned_at - interval '30 days'
     order by c.product_id, c.chain_id, c.k, h.scanned_at desc
  )
  select c.product_id, c.chain_id, c.price new_price, p.price old_price,
         (c.price / p.price - 1) * 100 pct, c.price - p.price brl
    from cur c join prev p using (product_id, chain_id, k)
   where c.price / p.price between 0.5 and 2;

  select count(*) into v_pairs from tmp_thr_pairs;

  -- por produto/categoria: a maior alta de cada produto em cada rede
  with best as (
    select distinct on (t.id, x.product_id, x.chain_id)
           t.id threshold_id, x.product_id, pr.name product_name, x.chain_id, ch.name chain_name,
           x.old_price, x.new_price, round(x.pct::numeric, 2) pct, round(x.brl::numeric, 2) brl,
           t.threshold_type, t.threshold_value
      from public.price_thresholds t
      join public.products pr
        on pr.product_status is distinct from 'archived'
       and ((t.target_type = 'product' and pr.id = t.product_id)
         or (t.target_type = 'category' and t.category is not null
             and lower(pr.category) = lower(t.category)))
      join tmp_thr_pairs x on x.product_id = pr.id
      left join public.supermarket_chains ch on ch.id = x.chain_id
     where t.active and t.target_type in ('product', 'category')
       and x.pct > 0
       and ((t.threshold_type = 'pct' and x.pct >= t.threshold_value)
         or (t.threshold_type = 'brl' and x.brl >= t.threshold_value))
     order by t.id, x.product_id, x.chain_id, x.pct desc
  ), ins as (
    insert into public.threshold_alerts
      (threshold_id, product_id, product_name, chain_id, chain_name, old_price, new_price,
       change_pct, change_brl, threshold_type, threshold_value, dismissed)
    select b.threshold_id, b.product_id, b.product_name, b.chain_id, b.chain_name, b.old_price,
           b.new_price, b.pct, b.brl, b.threshold_type, b.threshold_value, false
      from best b
     where not exists (
       select 1 from public.threshold_alerts a
        where a.threshold_id = b.threshold_id and a.product_id = b.product_id
          and a.chain_id is not distinct from b.chain_id
          and a.triggered_at >= now() - interval '20 hours')
    returning 1
  )
  select count(*) into v_ins from ins;

  -- inflação geral: mediana das variações (altas e quedas) de todos os pares comparáveis
  if v_pairs >= 30 then
    select percentile_cont(0.5) within group (order by pct) into v_median from tmp_thr_pairs;
    with ins as (
      insert into public.threshold_alerts
        (threshold_id, product_id, product_name, chain_id, chain_name, old_price, new_price,
         change_pct, change_brl, threshold_type, threshold_value, dismissed)
      select t.id, null, 'Inflação geral (mediana de ' || v_pairs || ' pares)', null, null, null, 0,
             round(v_median::numeric, 2), null, 'pct', t.threshold_value, false
        from public.price_thresholds t
       where t.active and t.target_type = 'inflation' and t.threshold_type = 'pct'
         and v_median >= t.threshold_value
         and not exists (
           select 1 from public.threshold_alerts a
            where a.threshold_id = t.id and a.triggered_at >= now() - interval '20 hours')
      returning 1
    )
    select count(*) into v_ins_infl from ins;
  end if;

  return jsonb_build_object('pairs', v_pairs, 'alerts_product_category', v_ins,
                            'alerts_inflation', v_ins_infl, 'median_pct', round(v_median::numeric, 3));
end;
$$;

revoke all on function public.evaluate_price_thresholds() from public, anon;
grant execute on function public.evaluate_price_thresholds() to authenticated;

-- 18:40 UTC: depois da coleta da cesta (18:00-18:30) e da detecção de anomalias (18:30)
select cron.unschedule('evaluate-price-thresholds')
 where exists (select 1 from cron.job where jobname = 'evaluate-price-thresholds');
select cron.schedule('evaluate-price-thresholds', '40 18 * * *', $c$
  with r as (select public.evaluate_price_thresholds() res)
  insert into public.cron_job_log (job, result) select 'evaluate_price_thresholds', res from r;
$c$);

-- T8 passo 1: histórico real do catálogo para a série de inflação.
-- catalog_price_history tem as leituras reais desde 02/12 (58 mil), mas chain_price_history (que alimenta a inflação)
-- só recebeu as da ponte a partir de 15/12. bridge_backfill_history copia as leituras que faltam (idempotente:
-- chave única product_id+chain_id+scanned_at). A ponte passa a chamá-la todo dia para os últimos 3 dias.
-- Rollback: delete from chain_price_history h using catalog_items ci, catalog_price_history c
--   where c.catalog_item_id=ci.id and ci.legacy_product_id=h.product_id and c.chain_id=h.chain_id and c.scanned_at=h.scanned_at
--   and h.scanned_at < timestamptz '2026-12-15 14:30:00+00' ; (só as anteriores à 1ª execução da ponte)

create or replace function public.bridge_backfill_history(p_since timestamptz default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into public.chain_price_history
    (product_id, chain_id, price, in_stock, price_change, scanned_at, store_item_key, matched_name, ean)
  select ci.legacy_product_id, h.chain_id, h.price, h.in_stock, h.price_change, h.scanned_at, h.store_item_key, ci.name, ci.ean
    from public.catalog_price_history h
    join public.catalog_items ci on ci.id = h.catalog_item_id and ci.active and ci.legacy_product_id is not null
    join public.supermarket_chains sc on sc.id = h.chain_id
   where h.price > 0 and (p_since is null or h.scanned_at >= p_since)
  on conflict (product_id, chain_id, scanned_at) do nothing;
  get diagnostics v = row_count;
  return v;
end $$;
revoke all on function public.bridge_backfill_history(timestamptz) from public, anon, authenticated;

create or replace function public.bridge_catalog_to_products()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_started  timestamptz := clock_timestamp();
  v_archived int := 0;
  v_hist     int := 0;
  v_restored int := 0;
  v_run_id   text := 'bridge-' || to_char(now() at time zone 'utc', 'YYYY-MM-DD-HH24MI') || '-' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_created  int;
  v_saved    int;
  v_products int;
  v_chains   int;
  v_result   jsonb;
begin
  -- 1) produtos novos para os itens reais ainda sem vínculo
  v_created := public.catalog_create_products();

  -- 2) upsert só quando a leitura do catálogo é mais nova
  drop table if exists _br;
  create temp table _br (chain_id text, n int) on commit drop;
  with src as (
    select ci.legacy_product_id product_id, cp.chain_id, cp.price, cp.in_stock, cp.price_change,
           cp.url, cp.scanned_at, cp.store_item_key, ci.name matched_name, ci.ean
      from public.catalog_prices cp
      join public.catalog_items ci on ci.id = cp.catalog_item_id and ci.active
      join public.products p on p.id = ci.legacy_product_id
      join public.supermarket_chains sc on sc.id = cp.chain_id
     where cp.price > 0
  ), up as (
    insert into public.chain_prices as t
      (product_id, chain_id, price, in_stock, price_change, url, scanned_at, store_item_key, matched_name, ean)
    select product_id, chain_id, price, in_stock, price_change, url, scanned_at, store_item_key, matched_name, ean
      from src
    on conflict (product_id, chain_id) do update
       set price = excluded.price, in_stock = excluded.in_stock, price_change = excluded.price_change,
           url = excluded.url, scanned_at = excluded.scanned_at, store_item_key = excluded.store_item_key,
           matched_name = excluded.matched_name, ean = excluded.ean
     where excluded.scanned_at > t.scanned_at
    returning t.chain_id
  )
  insert into _br select chain_id, count(*) from up group by chain_id;

  select coalesce(sum(n), 0), count(*) into v_saved, v_chains from _br;
  select count(distinct product_id) into v_products
    from public.chain_prices where product_id in (select legacy_product_id from public.catalog_items where active);

  -- 2a) leituras intermediárias do dia (catalog_price_history) para chain_price_history: o upsert acima só leva a última
  v_hist := public.bridge_backfill_history(now() - interval '3 days');

  -- 2b) ciclo de vida: item deixou de ser ativo -> produto cat-* arquivado e preço atual apagado;
  --     item voltou a ser ativo -> produto volta a 'tracked' (o histórico nunca é apagado)
  with arq as (
    update public.products p set product_status = 'archived'
     where p.id like 'cat-%' and p.product_status <> 'archived'
       and exists (select 1 from public.catalog_items ci where ci.legacy_product_id = p.id and not ci.active)
    returning p.id
  ), del as (
    delete from public.chain_prices cp where cp.product_id in (select id from arq) returning 1
  )
  select count(*) into v_archived from arq;
  update public.products p set product_status = 'tracked'
   where p.id like 'cat-%' and p.product_status = 'archived'
     and exists (select 1 from public.catalog_items ci where ci.legacy_product_id = p.id and ci.active);
  get diagnostics v_restored = row_count;

  -- 3) saúde das redes: última leitura real e status pela idade
  update public.supermarket_chains sc
     set last_scan = greatest(coalesce(sc.last_scan, '-infinity'::timestamptz), m.last_at),
         scan_status = case when m.last_at > now() - interval '48 hours' then 'success'::scan_status_type
                            else 'warning'::scan_status_type end,
         updated_at = now()
    from (select chain_id, max(scanned_at) last_at from public.catalog_prices group by chain_id) m
   where sc.id = m.chain_id;

  -- 4) registro da execução
  insert into public.scan_runs
    (id, run_date, run_time, chains_scanned, products_found, price_changes, run_status,
     started_at, finished_at, duration_ms, chains_with_data, chains_failed, prices_saved, triggered_by)
  values
    (v_run_id, (now() at time zone 'utc')::date, (now() at time zone 'utc')::time, v_chains, v_products, 0,
     'completed', v_started, clock_timestamp(),
     (extract(epoch from clock_timestamp() - v_started) * 1000)::int, v_chains, 0, v_saved, 'bridge');

  insert into public.scan_chain_results
    (run_id, chain_id, chain_name, result_status, data_source, products_found, prices_saved, started_at, finished_at)
  select v_run_id, b.chain_id, sc.name, 'success', 'live', b.n, b.n, v_started, clock_timestamp()
    from _br b join public.supermarket_chains sc on sc.id = b.chain_id;

  v_result := jsonb_build_object('produtos_criados', v_created, 'precos_gravados', v_saved,
                                 'redes_com_dados', v_chains, 'produtos_com_preco', v_products, 'historico_novo', v_hist, 'arquivados', v_archived, 'reativados', v_restored, 'run_id', v_run_id);
  insert into public.cron_job_log (job, result) values ('catalog_bridge', v_result);
  return v_result;
end $$;

revoke all on function public.bridge_catalog_to_products() from public, anon, authenticated;

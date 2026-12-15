-- T5 do plano "catálogo real nas telas (ponte)": arquivamento.
-- 1) produtos antigos sem item real e fora da cesta -> 'archived'; seus preços atuais (chain_prices) são apagados;
--    o histórico (chain_price_history) fica. Cesta = produtos que casam as regras de refresh_cesta_basica_prices.
-- 2) leitura pública de products só mostra não arquivados (admin continua vendo tudo pela política admin_scan_write_products).
-- 3) a ponte passa a arquivar/reativar produtos cat-* conforme o item real ficar inativo/ativo.
-- Backup dos arquivados em products_archive_backup. Rollback: update products p set product_status=b.product_status
--   from products_archive_backup b where b.id=p.id; recriar public_read_products using (true).

create table if not exists public.products_archive_backup as select id, product_status, now() archived_at from public.products where false;
alter table public.products_archive_backup enable row level security;
drop policy if exists admin_read_products_archive_backup on public.products_archive_backup;
create policy admin_read_products_archive_backup on public.products_archive_backup for select to authenticated using (public.has_min_role('admin'));

create or replace function public.catalog_archive_legacy(p_apply boolean default false)
returns table (n_arquivar bigint, n_cesta bigint, n_precos_apagar bigint)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  drop table if exists _arq;
  create temp table _arq on commit drop as
  with rules(item,rx,excl,basis) as (values
('cb-arroz',    '^arroz (tipo 1|branco)|^arroz agulhinha', 'integral|parboiliz|arb[oó]reo|japon|cateto|negro|vermelho|sach|pronto|risoto|bolinho|biscoito|doce', 'kg'),

    ('cb-feijao',   '^feij[aã]o carioca', 'sach|pronto|tropeiro|feijoada|caldo|enlatado|lata', 'kg'),

    ('cb-farinha',  '^farinha de trigo', 'integral|especial para|pizza|sach|mistura|bolo|rosca', 'kg'),

    ('cb-acucar',   '^a[cç][uú]car (cristal|refinado)', 'mascavo|demerara|confeit|impalp|light|ado[cç]ante|org[aâ]nico|baun|cubo|sach', 'kg'),

    ('cb-oleo',     '^[oó]leo de soja', 'girassol|milho|canola|composto|spray|azeite', 'ml900'),

    ('cb-manteiga', '^manteiga com sal', 'amendoim|cacau|margarina|garrafa|ghee|castanha|vegetal|sem sal', 'g200'),

    ('cb-leite',    '^leite (integral|uht integral|longa vida integral)', 'condensado|creme|p[oó]|desnat|semi|coco|aveia|soja|am[eê]ndoa|zero|lactose|fermentado|achocolat|f[oó]rmula', 'L'),

    ('cb-cafe',     '^caf[eé] (torrado|em p[oó]|mo[ií]do)', 'capsula|c[aá]psula|sol[uú]vel|descafe|espresso|cappuccino|pronto|bebida|gr[aã]o|instant', 'g500')
  ), old as (
    select p.id, p.name from public.products p
     where p.id not like 'cat-%' and p.product_status <> 'archived'
       and not exists (select 1 from public.catalog_items ci where ci.legacy_product_id = p.id)
  ), cesta as (
    select distinct o.id from old o join rules r on lower(o.name) ~ r.rx and not (lower(o.name) ~ r.excl)
  )
  select o.id, (o.id in (select id from cesta)) in_cesta from old o;
  if p_apply then
    insert into public.products_archive_backup select p.id, p.product_status, now() from public.products p
      where p.id in (select id from _arq where not in_cesta);
    delete from public.chain_prices where product_id in (select id from _arq where not in_cesta);
    update public.products set product_status = 'archived' where id in (select id from _arq where not in_cesta);
  end if;
  return query select (select count(*) from _arq where not in_cesta),
                      (select count(*) from _arq where in_cesta),
                      (select count(*) from public.chain_prices where product_id in (select id from _arq where not in_cesta));
end $$;
revoke all on function public.catalog_archive_legacy(boolean) from public, anon, authenticated;

drop policy if exists public_read_products on public.products;
create policy public_read_products on public.products for select to anon, authenticated using (product_status <> 'archived');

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
                                 'redes_com_dados', v_chains, 'produtos_com_preco', v_products, 'arquivados', v_archived, 'reativados', v_restored, 'run_id', v_run_id);
  insert into public.cron_job_log (job, result) values ('catalog_bridge', v_result);
  return v_result;
end $$;

revoke all on function public.bridge_catalog_to_products() from public, anon, authenticated;

-- Relatório mensal por e-mail: dados corretos.
-- Antes: "maiores altas/quedas" comparava chain_prices (UMA linha por produto/rede) consigo mesma em duas janelas =>
-- nenhuma chave nas duas janelas (0 em produção) => seção sempre vazia; "redes mais baratas" fazia a média de preços
-- de produtos DIFERENTES por rede (cesta diferente em cada rede) e lia só 5000 linhas sem ordem.
-- Agora: série de chain_price_history (mesmo produto, mesma rede) e índice de preço por rede relativo à média do
-- MESMO produto nas demais redes.
create or replace function public.monthly_report_data()
returns jsonb
language sql
stable
set search_path = public
set statement_timeout = '25s'
as $$
with recent as (
  select distinct on (h.product_id, h.chain_id) h.product_id, h.chain_id, h.price
  from chain_price_history h
  where h.scanned_at >= now() - interval '30 days' and h.price > 0 and coalesce(h.in_stock, true)
  order by h.product_id, h.chain_id, h.scanned_at desc
),
prev as (
  select h.product_id, h.chain_id, avg(h.price) price, count(*) n
  from chain_price_history h
  where h.scanned_at >= now() - interval '60 days' and h.scanned_at < now() - interval '30 days' and h.price > 0
  group by 1, 2
),
mov as (
  select p.name product_name, c.name chain_name, round(pv.price::numeric, 2) old_price, r.price new_price,
         ((r.price - pv.price) / pv.price * 100) change_pct
  from recent r
  join prev pv using (product_id, chain_id)
  join products p on p.id = r.product_id
  join supermarket_chains c on c.id = r.chain_id
  where pv.n >= 2 and p.product_status is distinct from 'archived'
    and abs((r.price - pv.price) / pv.price * 100) between 2 and 20   -- mesmo teto de refresh_product_changes (±20%): acima disso quase sempre é troca de embalagem/cadastro
),
cur as (  -- preço atual por produto/rede: última leitura dos últimos 14 dias
  select distinct on (h.product_id, h.chain_id) h.product_id, h.chain_id, h.price
  from chain_price_history h
  where h.scanned_at >= now() - interval '14 days' and h.price > 0 and coalesce(h.in_stock, true)
  order by h.product_id, h.chain_id, h.scanned_at desc
),
pm as (select product_id, avg(price) m, count(*) k from cur group by 1 having count(*) >= 3),
rel as (
  select cur.chain_id, cur.price / pm.m ratio
  from cur join pm using (product_id)
  where cur.price / pm.m between 0.4 and 2.5
),
idx as (
  select chain_id, (avg(ratio) - 1) * 100 index_pct, count(*) product_count
  from rel group by 1 having count(*) >= 30
)
select jsonb_build_object(
  'rises', coalesce((select jsonb_agg(to_jsonb(x)) from (select * from mov where change_pct > 0 order by change_pct desc limit 5) x), '[]'::jsonb),
  'drops', coalesce((select jsonb_agg(to_jsonb(x)) from (select * from mov where change_pct < 0 order by change_pct asc limit 5) x), '[]'::jsonb),
  'chains', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select c.name chain_name, round(i.index_pct::numeric, 2) index_pct, i.product_count,
             row_number() over (order by i.index_pct) rank
      from idx i join supermarket_chains c on c.id = i.chain_id
      order by i.index_pct limit 8) x), '[]'::jsonb),
  'movers_compared', (select count(*) from mov),
  'chains_compared', (select count(*) from idx)
)
$$;

revoke all on function public.monthly_report_data() from public, anon, authenticated;
grant execute on function public.monthly_report_data() to service_role;

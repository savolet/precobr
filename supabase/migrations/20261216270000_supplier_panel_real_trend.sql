-- Painel de fornecedores: três funções liam chain_prices (UMA linha por produto/rede) como se fosse série temporal.
-- Verificado em 16/12/2026: (1) "preço de 7 dias atrás" vinha de linhas de chain_prices com scanned_at <= 7 dias, ou seja,
-- o próprio preço atual desatualizado (853 linhas) -> tendência sempre "Estável"; (2) o gráfico de tendência tinha no máximo
-- 1 ponto por rede; (3) mín/máx/média incluíam 245 preços fora de estoque e 853 preços com mais de 7 dias; (4) a cobertura
-- dividia por 20 redes habilitadas, mas só 11 têm preço.
-- Agora: preço atual = em estoque, preço > 0, lido nos últimos 7 dias; variação 7d = média das variações do MESMO item na
-- MESMA rede (chain_price_history, leitura entre 14 e 7 dias atrás), só pares com variação <= 50% (mesma regra do índice);
-- sem comparação => NULL (a tela mostra "Sem comparação", nunca "Estável"); cobertura = redes com preço atual.
-- Rollback: reaplicar as definições anteriores (supabase/migrations/20261028*_supplier*.sql ou pg_get_functiondef do backup).
drop function if exists public.get_supplier_panel_products(boolean);
create function public.get_supplier_panel_products(p_only_portfolio boolean default false)
returns table(product_id text, product_name text, brand text, category text, ean text, in_portfolio boolean,
              avg_price numeric, min_price numeric, max_price numeric, chain_count integer, total_chains integer,
              change_7d_pct numeric, chains_compared integer, last_scanned_at timestamptz)
language sql stable security definer set search_path to 'public'
as $function$
  with cur as (
    select cp.product_id, cp.chain_id, cp.store_item_key, cp.price, cp.scanned_at
      from public.chain_prices cp
     where cp.in_stock and cp.price > 0 and cp.scanned_at >= now() - interval '7 days'
  ), agg as (
    select c.product_id, avg(c.price) avg_price, min(c.price) min_price, max(c.price) max_price,
           count(distinct c.chain_id)::int chain_count, max(c.scanned_at) last_scanned_at
      from cur c group by c.product_id
  ), prev as (
    select distinct on (h.product_id, h.chain_id, h.store_item_key)
           h.product_id, h.chain_id, h.store_item_key, h.price
      from public.chain_price_history h
     where h.price > 0 and h.scanned_at <= now() - interval '7 days' and h.scanned_at > now() - interval '14 days'
     order by h.product_id, h.chain_id, h.store_item_key, h.scanned_at desc
  ), pairs as (
    select c.product_id, (c.price - p.price) / p.price * 100 pct
      from cur c
      join prev p on p.product_id = c.product_id and p.chain_id = c.chain_id
                 and p.store_item_key is not distinct from c.store_item_key
     where abs(c.price / p.price - 1) <= 0.5
  ), chg as (
    select product_id, round(avg(pct), 2) pct, count(*)::int n from pairs group by product_id
  ), total as (
    select count(distinct chain_id)::int n from cur
  )
  select pr.id, pr.name, coalesce(sp.brand, pr.brand), coalesce(sp.category, pr.category), coalesce(sp.ean, pr.ean),
         (sp.id is not null), round(a.avg_price, 2), a.min_price, a.max_price, a.chain_count, t.n,
         g.pct, coalesce(g.n, 0), a.last_scanned_at
    from public.products pr
    join agg a on a.product_id = pr.id
    cross join total t
    left join chg g on g.product_id = pr.id
    left join public.supplier_products sp on sp.product_id = pr.id and sp.user_id = auth.uid()
   where pr.product_status <> 'archived'
     and (not p_only_portfolio or sp.id is not null)
   order by (sp.id is not null) desc, pr.name asc;
$function$;

drop function if exists public.get_supplier_product_chain_prices(text);
create function public.get_supplier_product_chain_prices(p_product_id text)
returns table(chain_id text, chain_name text, price numeric, scanned_at timestamptz, price_7d_ago numeric)
language sql stable security definer set search_path to 'public'
as $function$
  with cur as (
    select cp.chain_id, cp.store_item_key, cp.price, cp.scanned_at
      from public.chain_prices cp
     where cp.product_id = p_product_id and cp.in_stock and cp.price > 0 and cp.scanned_at >= now() - interval '7 days'
  ), prev as (
    select distinct on (h.chain_id, h.store_item_key) h.chain_id, h.store_item_key, h.price
      from public.chain_price_history h
     where h.product_id = p_product_id and h.price > 0
       and h.scanned_at <= now() - interval '7 days' and h.scanned_at > now() - interval '14 days'
     order by h.chain_id, h.store_item_key, h.scanned_at desc
  )
  select c.chain_id, sc.name, c.price, c.scanned_at, p.price
    from cur c
    join public.supermarket_chains sc on sc.id = c.chain_id
    left join prev p on p.chain_id = c.chain_id and p.store_item_key is not distinct from c.store_item_key
   order by c.price asc;
$function$;

drop function if exists public.get_supplier_product_trend(text, integer);
create function public.get_supplier_product_trend(p_product_id text, p_weeks integer default 6)
returns table(week_start date, chain_id text, chain_name text, avg_price numeric)
language sql stable security definer set search_path to 'public'
as $function$
  select date_trunc('week', h.scanned_at)::date, h.chain_id, sc.name, round(avg(h.price), 2)
    from public.chain_price_history h
    join public.supermarket_chains sc on sc.id = h.chain_id
   where h.product_id = p_product_id and h.price > 0
     and h.scanned_at >= now() - make_interval(weeks => greatest(least(coalesce(p_weeks, 6), 26), 1))
   group by 1, h.chain_id, sc.name
   order by 1 asc, sc.name asc;
$function$;

-- painel exige login: sem execução para anon (antes herdava o grant padrão)
revoke all on function public.get_supplier_panel_products(boolean) from public, anon;
revoke all on function public.get_supplier_product_chain_prices(text) from public, anon;
revoke all on function public.get_supplier_product_trend(text, integer) from public, anon;
grant execute on function public.get_supplier_panel_products(boolean) to authenticated, service_role;
grant execute on function public.get_supplier_product_chain_prices(text) to authenticated, service_role;
grant execute on function public.get_supplier_product_trend(text, integer) to authenticated, service_role;

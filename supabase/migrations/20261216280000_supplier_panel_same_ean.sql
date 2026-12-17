-- Painel de fornecedores, 2ª correção (verificada na tela em produção, 16/12/2026):
-- (a) Spread Médio mostrava 44,5% porque 58 produtos antigos (prod-*) têm preços de itens com EAN DIFERENTE do produto
--     (136 linhas de chain_prices; ex.: Amido de Milho Maizena 500g = R$ 592,62 na Carrefour, EAN 17894000010028 = caixa
--     com 24; outra rede com EAN 7891150066106). Misturar itens diferentes é método errado: agora só entra preço cujo EAN
--     é o EAN do produto (cp.ean = pr.ean). Linhas sem EAN não entram (não dá para confirmar o item).
-- (b) A lista é ordenada por nome e agora tem desempate por id, para a paginação da tela (1000 por vez) ser estável.
-- Mesmas assinaturas e retornos das funções da migração anterior: CREATE OR REPLACE mantém os grants.
create or replace function public.get_supplier_panel_products(p_only_portfolio boolean default false)
returns table(product_id text, product_name text, brand text, category text, ean text, in_portfolio boolean,
              avg_price numeric, min_price numeric, max_price numeric, chain_count integer, total_chains integer,
              change_7d_pct numeric, chains_compared integer, last_scanned_at timestamptz)
language sql stable security definer set search_path to 'public'
as $function$
  with cur as (
    select cp.product_id, cp.chain_id, cp.store_item_key, cp.price, cp.scanned_at
      from public.chain_prices cp
      join public.products pr on pr.id = cp.product_id
     where cp.in_stock and cp.price > 0 and cp.scanned_at >= now() - interval '7 days'
       and cp.ean is not null and cp.ean = pr.ean
  ), agg as (
    select c.product_id, avg(c.price) avg_price, min(c.price) min_price, max(c.price) max_price,
           count(distinct c.chain_id)::int chain_count, max(c.scanned_at) last_scanned_at
      from cur c group by c.product_id
  ), prev as (
    select distinct on (h.product_id, h.chain_id, h.store_item_key)
           h.product_id, h.chain_id, h.store_item_key, h.price
      from public.chain_price_history h
      join public.products pr on pr.id = h.product_id
     where h.price > 0 and h.scanned_at <= now() - interval '7 days' and h.scanned_at > now() - interval '14 days'
       and h.ean is not null and h.ean = pr.ean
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
   order by (sp.id is not null) desc, pr.name asc, pr.id asc;
$function$;

create or replace function public.get_supplier_product_chain_prices(p_product_id text)
returns table(chain_id text, chain_name text, price numeric, scanned_at timestamptz, price_7d_ago numeric)
language sql stable security definer set search_path to 'public'
as $function$
  with pr as (select ean from public.products where id = p_product_id),
  cur as (
    select cp.chain_id, cp.store_item_key, cp.price, cp.scanned_at
      from public.chain_prices cp, pr
     where cp.product_id = p_product_id and cp.in_stock and cp.price > 0 and cp.scanned_at >= now() - interval '7 days'
       and cp.ean is not null and cp.ean = pr.ean
  ), prev as (
    select distinct on (h.chain_id, h.store_item_key) h.chain_id, h.store_item_key, h.price
      from public.chain_price_history h, pr
     where h.product_id = p_product_id and h.price > 0
       and h.scanned_at <= now() - interval '7 days' and h.scanned_at > now() - interval '14 days'
       and h.ean is not null and h.ean = pr.ean
     order by h.chain_id, h.store_item_key, h.scanned_at desc
  )
  select c.chain_id, sc.name, c.price, c.scanned_at, p.price
    from cur c
    join public.supermarket_chains sc on sc.id = c.chain_id
    left join prev p on p.chain_id = c.chain_id and p.store_item_key is not distinct from c.store_item_key
   order by c.price asc;
$function$;

create or replace function public.get_supplier_product_trend(p_product_id text, p_weeks integer default 6)
returns table(week_start date, chain_id text, chain_name text, avg_price numeric)
language sql stable security definer set search_path to 'public'
as $function$
  select date_trunc('week', h.scanned_at)::date, h.chain_id, sc.name, round(avg(h.price), 2)
    from public.chain_price_history h
    join public.products pr on pr.id = h.product_id
    join public.supermarket_chains sc on sc.id = h.chain_id
   where h.product_id = p_product_id and h.price > 0
     and h.ean is not null and h.ean = pr.ean
     and h.scanned_at >= now() - make_interval(weeks => greatest(least(coalesce(p_weeks, 6), 26), 1))
   group by 1, h.chain_id, sc.name
   order by 1 asc, sc.name asc;
$function$;

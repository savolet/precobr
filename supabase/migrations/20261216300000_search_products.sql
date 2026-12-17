-- Busca única de produtos no servidor (mesma regra de src/lib/searchText.ts).
-- Falha corrigida: telas buscavam `ilike '%leite%' order by name limit 30`; dos 139 produtos com "leite", 55 começam com
-- "leite" e o primeiro deles só aparece na posição 74 da ordem alfabética, então nunca entravam nos 30 primeiros.
-- Agora: todas as palavras da busca precisam aparecer no nome+marca (qualquer ordem, sem acento, sem maiúscula) e o
-- resultado é ordenado por relevância ANTES do limite: 0 nome começa com a busca; 1 busca começa no início de uma palavra;
-- 2 cada palavra começa no início de alguma palavra; 3 só dentro de palavra; 4 casou somando nome+marca.
-- Empate: nome mais curto, depois alfabético. Arquivados nunca entram. SECURITY INVOKER (RLS vale).
create or replace function public.search_text_norm(p text)
returns text language sql immutable parallel safe set search_path to 'public'
as $$
  select btrim(regexp_replace(lower(translate(coalesce(p, ''),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
    'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g'))
$$;

create or replace function public.search_products(p_query text, p_limit integer default 30, p_with_ean boolean default false)
returns table(id text, name text, brand text, category text, subcategory text, ean text, unit text,
              avg_price numeric, min_price numeric, max_price numeric, weekly_change numeric,
              cheapest_chain text, product_status text, relevance integer)
language sql stable security invoker set search_path to 'public'
as $function$
  with q as (
    select public.search_text_norm(left(p_query, 80)) qn,
           string_to_array(public.search_text_norm(left(p_query, 80)), ' ') toks
  ), base as (
    select p.*, public.search_text_norm(p.name) nn,
           public.search_text_norm(coalesce(p.name, '') || ' ' || coalesce(p.brand, '')) hay
      from public.products p
     where p.product_status <> 'archived' and (not p_with_ean or p.ean is not null)
  ), scored as (
    select b.*, q.qn, q.toks,
           not exists (select 1 from unnest(q.toks) t where position(t in b.hay) = 0) as ok
      from base b cross join q
     where q.qn <> ''
  )
  select s.id, s.name, s.brand, s.category, s.subcategory, s.ean, s.unit,
         s.avg_price, s.min_price, s.max_price, s.weekly_change, s.cheapest_chain, s.product_status::text,
         case
           when s.nn like s.qn || '%' then 0
           when position(' ' || s.qn in s.nn) > 0 then 1
           when not exists (select 1 from unnest(s.toks) t where s.nn not like t || '%' and position(' ' || t in s.nn) = 0) then 2
           when not exists (select 1 from unnest(s.toks) t where position(t in s.nn) = 0) then 3
           else 4
         end
    from scored s
   where s.ok
   order by 14, length(s.name), s.name
   limit greatest(1, least(coalesce(p_limit, 30), 500));
$function$;

grant execute on function public.search_text_norm(text) to anon, authenticated, service_role;
grant execute on function public.search_products(text, integer, boolean) to anon, authenticated, service_role;

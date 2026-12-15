-- T3 (ponte do catálogo real): fusão por EAN e criação de produtos. Só DEFINE funções e a tabela de relatório;
-- quem decide quando rodar é o operador (dry-run primeiro). Idempotente.
-- Rollback: drop function public.catalog_link_legacy(boolean); drop function public.catalog_create_products();
--           drop function public.catalog_size_key(numeric,text); drop function public.catalog_text_size_key(text);
--           drop function public.catalog_unit_label(numeric,text); drop function public.catalog_norm(text);
--           drop table public.catalog_link_report;

create or replace function public.catalog_norm(p text) returns text language sql immutable as $$
  select regexp_replace(translate(lower(coalesce(p,'')),'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'),'[^a-z0-9]','','g')
$$;

-- Chave de tamanho comparável: 1kg → '1000g', 1L → '1000ml', 12un → '12un'
create or replace function public.catalog_size_key(p_v numeric, p_u text) returns text language sql immutable as $$
  select case lower(p_u) when 'kg' then trim_scale(p_v*1000)::text||'g' when 'l' then trim_scale(p_v*1000)::text||'ml'
                         when 'g' then trim_scale(p_v)::text||'g' when 'ml' then trim_scale(p_v)::text||'ml'
                         when 'un' then trim_scale(p_v)::text||'un' end
$$;

create or replace function public.catalog_text_size_key(p text) returns text language sql immutable as $$
  select public.catalog_size_key(replace((regexp_match(lower(p),'^\s*([0-9]+(?:[.,][0-9]+)?)\s*(kg|g|l|ml|un)\s*$'))[1],',','.')::numeric,
                                 (regexp_match(lower(p),'^\s*([0-9]+(?:[.,][0-9]+)?)\s*(kg|g|l|ml|un)\s*$'))[2])
$$;

-- Rótulo no mesmo formato dos produtos antigos: '1kg', '900ml', '1L', '12un'
create or replace function public.catalog_unit_label(p_v numeric, p_u text) returns text language sql immutable as $$
  select case when p_v is null or p_u is null then null
              when lower(p_u)='g'  and p_v>=1000 then trim_scale(p_v/1000)::text||'kg'
              when lower(p_u)='ml' and p_v>=1000 then trim_scale(p_v/1000)::text||'L'
              when lower(p_u)='l'  then trim_scale(p_v)::text||'L'
              else trim_scale(p_v)::text||lower(p_u) end
$$;

create table if not exists public.catalog_link_report (
  id bigserial primary key,
  run_at timestamptz not null default now(),
  item_id bigint, product_id text, n bigint, decision text not null, reason text
);
alter table public.catalog_link_report enable row level security;
revoke all on public.catalog_link_report from anon, authenticated;
drop policy if exists catalog_link_report_admin on public.catalog_link_report;
create policy catalog_link_report_admin on public.catalog_link_report for select to authenticated using (public.has_min_role('admin'));
grant select on public.catalog_link_report to authenticated;

-- Fusão: liga item real ativo ↔ produto antigo pelo EAN registrado nas leituras (histórico + atuais) ou em products.ean.
-- Regras: mesmo tamanho; marca coerente OU >=20 leituras; empate resolvido por mais leituras (guloso); 1 item ↔ 1 produto.
create or replace function public.catalog_link_legacy(p_apply boolean default false)
returns table(item_id bigint, product_id text, n bigint, decision text, reason text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare r record; v_items bigint[] := '{}'; v_prods text[] := '{}';
begin
  drop table if exists _lk;
  create temp table _lk (item_id bigint, product_id text, n bigint, decision text, reason text) on commit drop;
  for r in
    with s as (
      select u.product_id, u.ean, count(*) n from (
        select product_id, ean from chain_price_history where ean is not null
        union all select product_id, ean from chain_prices where ean is not null) u group by 1,2
      union all select p.id, p.ean, 1 from products p where p.ean is not null),
    c as (select s.product_id, s.ean, sum(s.n) n from s group by 1,2)
    select ci.id cid, p.id pid, c.n,
           (public.catalog_size_key(ci.size_value, ci.size_unit) = public.catalog_text_size_key(p.unit)) size_ok,
           (length(public.catalog_norm(p.brand)) >= 3 and (
              (length(public.catalog_norm(ci.brand)) >= 3 and (
                  public.catalog_norm(ci.brand) like '%'||public.catalog_norm(p.brand)||'%'
               or public.catalog_norm(p.brand)  like '%'||public.catalog_norm(ci.brand)||'%'))
              or public.catalog_norm(ci.name) like '%'||public.catalog_norm(p.brand)||'%')) brand_ok
      from c join catalog_items ci on ci.ean = c.ean and ci.active and ci.legacy_product_id is null
             join products p on p.id = c.product_id
     where not exists (select 1 from catalog_items x where x.legacy_product_id = p.id)
     order by c.n desc, p.id, ci.id
  loop
    if r.cid = any(v_items) or r.pid = any(v_prods) then
      insert into _lk values (r.cid, r.pid, r.n, 'perdeu_empate', 'item ou produto já ligado a par com mais leituras');
    elsif r.size_ok is not true then
      insert into _lk values (r.cid, r.pid, r.n, 'recusado', 'tamanho diferente');
    elsif not r.brand_ok and r.n < 20 then
      insert into _lk values (r.cid, r.pid, r.n, 'recusado', 'marca incoerente com poucas leituras');
    else
      v_items := v_items || r.cid; v_prods := v_prods || r.pid;
      insert into _lk values (r.cid, r.pid, r.n, 'ligado', null);
      if p_apply then
        update catalog_items set legacy_product_id = r.pid where id = r.cid;
        update products p set name = ci.name, brand = ci.brand, ean = ci.ean,
               unit = public.catalog_unit_label(ci.size_value, ci.size_unit),
               category = public.catalog_item_category(ci.name, ci.category_group),
               discovered_at = least(p.discovered_at, ci.first_seen_at)
          from catalog_items ci where ci.id = r.cid and p.id = r.pid;
      end if;
    end if;
  end loop;
  if p_apply then
    insert into catalog_link_report (item_id, product_id, n, decision, reason) select l.item_id, l.product_id, l.n, l.decision, l.reason from _lk l;
  end if;
  return query select l.item_id, l.product_id, l.n, l.decision, l.reason from _lk l order by l.n desc;
end $$;
revoke all on function public.catalog_link_legacy(boolean) from public, anon, authenticated;

-- Novos produtos: todo item real ativo sem vínculo ganha um produto (id 'cat-<item>', status tracked). Idempotente.
create or replace function public.catalog_create_products() returns integer
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into products (id, name, brand, category, ean, unit, product_status, discovered_at)
  select 'cat-' || ci.id, ci.name, ci.brand, public.catalog_item_category(ci.name, ci.category_group), ci.ean,
         public.catalog_unit_label(ci.size_value, ci.size_unit), 'tracked', ci.first_seen_at
    from catalog_items ci where ci.active and ci.legacy_product_id is null
  on conflict (id) do nothing;
  update catalog_items ci set legacy_product_id = 'cat-' || ci.id
   where ci.active and ci.legacy_product_id is null and exists (select 1 from products p where p.id = 'cat-' || ci.id);
  get diagnostics v = row_count;
  return v;
end $$;
revoke all on function public.catalog_create_products() from public, anon, authenticated;

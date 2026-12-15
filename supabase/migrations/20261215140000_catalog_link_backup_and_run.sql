-- T3: execução ÚNICA da fusão por EAN em produção (15/12/2026), com cópia dos produtos antes de renomear.
-- Reversão: update products p set name=b.name, brand=b.brand, ean=b.ean, unit=b.unit, category=b.category, discovered_at=b.discovered_at
--             from public.catalog_link_backup b where b.id=p.id;
--           update public.catalog_items set legacy_product_id=null where legacy_product_id in (select id from public.catalog_link_backup);
create table if not exists public.catalog_link_backup as
  select p.*, now() as backed_up_at from public.products p where false;
alter table public.catalog_link_backup enable row level security;
revoke all on public.catalog_link_backup from anon, authenticated;

insert into public.catalog_link_backup
select p.*, now() from public.products p
 where p.id in (select product_id from public.catalog_link_legacy(false) where decision='ligado')
   and not exists (select 1 from public.catalog_link_backup b where b.id = p.id);

select count(*) as ligados from public.catalog_link_legacy(true) where decision = 'ligado';

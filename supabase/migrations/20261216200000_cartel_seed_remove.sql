-- 3 alertas de cartel eram SEMENTE de 11/10, exibidos como detecção real. Verificado em 16/12: (1) nenhuma das redes citadas tem
-- uma linha sequer em chain_price_history/chain_prices para o produto do alerta; (2) o nome do produto no alerta não bate com o
-- produto referenciado (ex.: "Óleo de Soja 900ml" -> prod-003 Leite Integral); (3) os 3 foram criados no mesmo instante.
-- Critério da remoção: alerta SEM nenhum histórico de preço do produto nas redes citadas. Backup em cartel_alerts_seed_backup
-- (só admin lê); alertas reais continuam vindo de refresh_scan_derived_data().
-- Rollback: insert into cartel_alerts select * from cartel_alerts_seed_backup;
create table if not exists public.cartel_alerts_seed_backup as select * from public.cartel_alerts where false;
alter table public.cartel_alerts_seed_backup enable row level security;
drop policy if exists admin_read_cartel_alerts_seed_backup on public.cartel_alerts_seed_backup;
create policy admin_read_cartel_alerts_seed_backup on public.cartel_alerts_seed_backup for select to authenticated using (public.has_min_role('admin'));

insert into public.cartel_alerts_seed_backup
select a.* from public.cartel_alerts a
where a.created_at < '2026-10-12'
  and a.product_id in ('prod-003','prod-004','prod-007')
  and not exists (
    select 1 from unnest(a.chains_involved) c
    join public.supermarket_chains sc on sc.name = c or sc.short_name = c
    join public.chain_price_history h on h.chain_id = sc.id and h.product_id = a.product_id)
  and not exists (select 1 from public.cartel_alerts_seed_backup b where b.id = a.id);

delete from public.cartel_alerts a
where a.id in (select id from public.cartel_alerts_seed_backup);

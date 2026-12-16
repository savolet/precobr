-- Série semanal publicada (inflation_metrics) passa do método simples (média de variações, sensível a outliers)
-- para o robusto (inflation_robust_national: mesmo item na mesma rede, log, saltos >50% descartados, aparo de 10%,
-- mínimo de 100 pares por rede). Verificado em 16/12: na semana de 14/12 a mediana dos pares era 0,000 e a média +1,04
-- (6% dos pares com |var| >= 20% puxavam a média); robusto = +0,27.
-- As 4 primeiras semanas (02/11 a 23/11) eram irreproduzíveis: o histórico daquelas semanas tem ~520 itens (e 7.252
-- linhas sem store_item_key em 02/11) e o recálculo dá valores diferentes dos publicados (ex.: 02/11 publicado 0,94 vs
-- recalculado -0,08); o método robusto não as calcula (<100 pares por rede). Passam a "dados insuficientes" (sem linha).
-- Backup em inflation_metrics_backup_20261216 (só admin lê).
-- Rollback: delete from inflation_metrics; insert into inflation_metrics select * from inflation_metrics_backup_20261216;
create table if not exists public.inflation_metrics_backup_20261216 as select * from public.inflation_metrics where false;
alter table public.inflation_metrics_backup_20261216 enable row level security;
drop policy if exists admin_read_inflation_metrics_backup on public.inflation_metrics_backup_20261216;
create policy admin_read_inflation_metrics_backup on public.inflation_metrics_backup_20261216 for select to authenticated using (public.has_min_role('admin'));

insert into public.inflation_metrics_backup_20261216
select m.* from public.inflation_metrics m
where not exists (select 1 from public.inflation_metrics_backup_20261216 b where b.id = m.id);

delete from public.inflation_metrics where week_date < '2026-11-30';

create or replace function public.refresh_inflation_metrics(p_weeks integer default 3, p_start_week date default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_ok boolean;
  v_weeks integer := least(greatest(coalesce(p_weeks, 3), 1), 104);
  v_last_monday date := date_trunc('week', now())::date;
  v_first date;
  v_last date;
  v_monday date;
  v_res record;
  v_written integer := 0;
  v_unchanged integer := 0;
  v_skipped integer := 0;
  v_rows integer;
  v_start timestamptz;
  v_end timestamptz;
  v_has_history boolean;
begin
  select public.has_min_role('admin') into v_ok;
  if v_ok is not true then
    raise exception 'Forbidden: apenas Admin e Master Admin podem atualizar as métricas de inflação';
  end if;

  select exists (select 1 from public.chain_price_history limit 1) into v_has_history;
  if not v_has_history then
    return jsonb_build_object('weeks_written', 0, 'weeks_unchanged', 0, 'weeks_skipped', 0,
      'weeks_requested', v_weeks, 'reason', 'sem histórico de preços');
  end if;

  if p_start_week is null then
    v_first := v_last_monday - ((v_weeks - 1) * 7);
    v_last := v_last_monday;
  else
    v_first := date_trunc('week', p_start_week)::date;
    v_last := least(v_first + ((v_weeks - 1) * 7), v_last_monday);
  end if;

  v_monday := v_first;
  while v_monday <= v_last loop
    v_start := v_monday::timestamp at time zone 'UTC';
    v_end := least(v_start + interval '7 days', now());
    if v_end > v_start then
      -- método robusto: mesmo item na mesma rede; NULL quando não há pares suficientes (nunca zero)
      select * into v_res from public.inflation_robust_national(v_start, v_end);
      if v_res.pct is not null and coalesce(v_res.pairs, 0) > 0 then
        insert into public.inflation_metrics (week_date, week_label, inflacao, ipca, produtos, computed_by)
        values (v_monday, to_char(v_monday, 'DD/MM'), round(v_res.pct, 2), null, v_res.pairs, 'robust_v1')
        on conflict (week_date) do update
          set inflacao = excluded.inflacao,
              week_label = excluded.week_label,
              produtos = excluded.produtos,
              computed_by = excluded.computed_by
          -- nunca troca uma semana por recálculo mais fraco (menos pares) do MESMO método; linha de método
          -- antigo é sempre substituída; pula regravações sem mudança
          where (public.inflation_metrics.computed_by is distinct from excluded.computed_by
                 or public.inflation_metrics.produtos is null
                 or public.inflation_metrics.produtos <= excluded.produtos)
            and (public.inflation_metrics.inflacao is distinct from excluded.inflacao
                 or public.inflation_metrics.produtos is distinct from excluded.produtos
                 or public.inflation_metrics.computed_by is distinct from excluded.computed_by);
        get diagnostics v_rows = row_count;
        if v_rows > 0 then v_written := v_written + 1; else v_unchanged := v_unchanged + 1; end if;
      else
        v_skipped := v_skipped + 1;
      end if;
    end if;
    v_monday := v_monday + 7;
  end loop;

  return jsonb_build_object('weeks_written', v_written, 'weeks_unchanged', v_unchanged,
    'weeks_skipped', v_skipped, 'weeks_requested', v_weeks, 'start_week', v_first, 'end_week', v_last);
end;
$function$;

-- Recalcula 30/11, 07/12 e 14/12 com o método novo (mesma impersonação de admin que o cron usa)
do $$
declare v_admin uuid; v_r jsonb;
begin
  select up.id into v_admin from public.user_profiles up
  where up.is_active = true and up.role::text in ('admin', 'master_admin')
  order by case when up.role::text = 'master_admin' then 0 else 1 end, up.created_at nulls last, up.id limit 1;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_r := public.refresh_inflation_metrics(3, '2026-11-30'::date);
  raise notice 'refresh: %', v_r;
end $$;

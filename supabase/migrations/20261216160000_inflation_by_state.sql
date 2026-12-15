-- T8 passo 5: variação por estado SEM vício. Estado só tem número se tiver rede REGIONAL confirmada de estado único
-- (reach='regional', reach_confirmed, 1 estado) com >= 100 pares; peso igual por rede dentro do estado.
-- Redes regionais de vários estados (ex.: Muffato PR/SP) e redes nacionais NÃO são atribuídas a nenhum estado:
-- a região do preço não é conhecida. Nada é interpolado nem emprestado do nacional.
-- Rollback: drop function public.get_inflation_by_state(integer);
create or replace function public.get_inflation_by_state(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d int := case when p_days in (7, 14, 30) then p_days else 7 end;
  v_end timestamptz := now();
  v_start timestamptz;
  v_estados jsonb; v_fora jsonb;
begin
  v_start := v_end - make_interval(days => d);
  with b as (select * from public.inflation_robust_by_chain(v_start, v_end)),
  c as (
    select sc.id, coalesce(sc.short_name, sc.name) nome, sc.reach, sc.reach_states, sc.reach_confirmed,
           b.pairs, b.pct, b.newest
      from public.supermarket_chains sc join b on b.chain_id = sc.id
  ), single_state as (
    select reach_states[1] uf, id, nome, pairs, pct, newest from c
     where reach = 'regional' and reach_confirmed and coalesce(array_length(reach_states, 1), 0) = 1
  ), st as (
    select uf,
           jsonb_agg(jsonb_build_object('nome', nome, 'pares', pairs, 'pct', pct, 'entra', pairs >= 100) order by pairs desc) redes,
           count(*) filter (where pairs >= 100) n_validas,
           sum(pairs) filter (where pairs >= 100) pares,
           round(((exp(avg(ln(1 + pct / 100)) filter (where pairs >= 100)) - 1) * 100)::numeric, 4) pct,
           max(newest) newest
      from single_state group by uf
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'uf', uf, 'redes', redes, 'redes_validas', n_validas, 'pares', coalesce(pares, 0),
           'pct', case when n_validas > 0 then pct end, 'ultima_leitura', newest) order by uf), '[]')
    into v_estados from st;
  select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'alcance', reach, 'estados', reach_states, 'pares', pairs) order by pairs desc), '[]')
    into v_fora from (
      select coalesce(sc.short_name, sc.name) nome, sc.reach, sc.reach_states, b.pairs
        from public.supermarket_chains sc join public.inflation_robust_by_chain(v_start, v_end) b on b.chain_id = sc.id
       where not (sc.reach = 'regional' and sc.reach_confirmed and coalesce(array_length(sc.reach_states, 1), 0) = 1)) z;
  return jsonb_build_object('janela_dias', d, 'ate', v_end, 'estados', v_estados, 'redes_sem_estado', v_fora);
end $$;
grant execute on function public.get_inflation_by_state(integer) to anon, authenticated;

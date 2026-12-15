-- T8 passo 4: mínimo de 100 pares por rede para entrar no índice nacional (rede com poucos pares pesava igual às grandes).
-- Rollback: recriar as funções com 10.
create or replace function public.inflation_robust_national(p_start timestamptz, p_end timestamptz, p_min_pairs integer default 100)
returns table (pct numeric, chains integer, pairs integer, span_days numeric, newest timestamptz)
language sql stable security invoker set search_path = public as $$
  select round(((exp(avg(ln(1 + b.pct / 100))) - 1) * 100)::numeric, 4), count(*)::int, sum(b.pairs)::int,
         round(avg(b.span_days), 1), max(b.newest)
    from public.inflation_robust_by_chain(p_start, p_end) b
   where b.pairs >= p_min_pairs
$$;

create or replace function public.get_inflation_comparison(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d int := case when p_days in (7, 14, 30) then p_days else 7 end;
  v_end timestamptz := now();
  v_start timestamptz;
  v_old record; v_new record; v_chains jsonb; v_flag boolean := false;
begin
  v_start := v_end - make_interval(days => d);
  select * into v_old from public._inflation_window(v_start, v_end);
  select * into v_new from public.inflation_robust_national(v_start, v_end);
  with _ic as (select * from public.inflation_robust_by_chain(v_start, v_end))
  select coalesce(jsonb_agg(row order by (row->>'pares')::int desc), '[]') into v_chains from (
    select jsonb_build_object(
      'chain_id', c.chain_id, 'nome', coalesce(sc.short_name, sc.name, c.chain_id), 'pares', c.pairs, 'pct', c.pct,
      'entra_no_nacional', c.pairs >= 100,
      'nacional_sem_a_rede', case when c.pairs >= 100 then (
          select round(((exp(avg(ln(1 + o.pct / 100))) - 1) * 100)::numeric, 4)
            from _ic o where o.pairs >= 100 and o.chain_id <> c.chain_id) end,
      'alcance', sc.reach, 'estados', sc.reach_states) row
    from _ic c left join public.supermarket_chains sc on sc.id = c.chain_id) x;
  select coalesce(bool_or(abs((r->>'nacional_sem_a_rede')::numeric - v_new.pct) >= 0.3), false) into v_flag
    from jsonb_array_elements(v_chains) r where r->>'nacional_sem_a_rede' is not null and v_new.pct is not null;
  return jsonb_build_object(
    'janela_dias', d, 'ate', v_end,
    'atual', jsonb_build_object('pct', v_old.value, 'pares', v_old.samples, 'dias_medios', v_old.span_days),
    'robusto', jsonb_build_object('pct', v_new.pct, 'redes', v_new.chains, 'pares', v_new.pairs, 'dias_medios', v_new.span_days),
    'redes', v_chains, 'aviso_concentracao', v_flag);
end $$;
grant execute on function public.get_inflation_comparison(integer) to anon, authenticated;

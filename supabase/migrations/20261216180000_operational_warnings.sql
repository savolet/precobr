-- T7 (restante): avisos operacionais para /admin/backlog. Só admin lê. Rollback: drop function public.get_operational_warnings();
create or replace function public.get_operational_warnings()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_last timestamptz; v_res jsonb; v_cat timestamptz; v_out jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not public.has_min_role('admin') then
    raise exception 'Forbidden: apenas admin';
  end if;
  select ran_at, result into v_last, v_res from public.cron_job_log where job = 'catalog_bridge' order by ran_at desc limit 1;
  select max(scanned_at) into v_cat from public.catalog_prices;

  if v_last is null then
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', 'ponte_nunca', 'nivel', 'erro',
      'titulo', 'A ponte do catálogo nunca rodou', 'detalhe', 'Sem registro em cron_job_log (job catalog_bridge).'));
  elsif v_last < now() - interval '30 hours' then
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', 'ponte_parada', 'nivel', 'erro',
      'titulo', 'A ponte do catálogo está parada há mais de 30 horas',
      'detalhe', 'Última execução: ' || to_char(v_last at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || ' (Brasília). Telas e inflação podem estar com preço velho. Confira o cron catalog-bridge.'));
  elsif coalesce((v_res->>'precos_gravados')::int, 0) = 0 then
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', 'ponte_zero', 'nivel', 'aviso',
      'titulo', 'A última execução da ponte não copiou nenhum preço',
      'detalhe', 'Pode ser que o catálogo não tenha leituras novas. Confira se a coleta por categoria rodou.'));
  end if;

  if v_cat is null or v_cat < now() - interval '30 hours' then
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', 'catalogo_velho', 'nivel', 'erro',
      'titulo', 'O catálogo real está sem leitura nova há mais de 30 horas',
      'detalhe', 'Última leitura: ' || coalesce(to_char(v_cat at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), 'nenhuma') || ' (Brasília). A coleta price-scan-by-category pode ter parado.'));
  end if;
  return v_out;
end $$;
revoke all on function public.get_operational_warnings() from public, anon;
grant execute on function public.get_operational_warnings() to authenticated;

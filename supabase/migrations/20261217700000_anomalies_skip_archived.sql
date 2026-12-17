-- Anomalias: 30 anomalias abertas eram de produtos ARQUIVADOS (descontinuados/duplicados). A tela lista o produto
-- por junção que a leitura não devolve para arquivados, então as linhas apareciam sem nome, mas os totais (KPIs)
-- as contavam. Agora:
--  1) a detecção não gera anomalia para produto arquivado;
--  2) as abertas/revisadas de produtos arquivados são dispensadas (status 'dismissed', com nota), sem apagar.
-- ROLLBACK: update anomaly_detections set anomaly_status='open', notes=replace(notes,' [Dispensada automaticamente: produto arquivado]','')
--           where notes like '%[Dispensada automaticamente: produto arquivado]'; e recriar a função anterior.

create or replace function public.detect_price_anomalies()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  inserted_count integer;
begin
  if auth.uid() is not null and not public.has_min_role('master_admin') then
    raise exception 'apenas master_admin pode executar a detecção de anomalias';
  end if;

  -- produto arquivado não tem mais o que revisar
  update public.anomaly_detections a
     set anomaly_status = 'dismissed'::anomaly_status,
         notes = coalesce(a.notes, '') || ' [Dispensada automaticamente: produto arquivado]',
         updated_at = now()
    from public.products p
   where p.id = a.product_id and p.product_status = 'archived'
     and a.anomaly_status in ('open'::anomaly_status, 'reviewed'::anomaly_status);

  insert into public.anomaly_detections as a
         (product_id, chain_id, detected_at, current_price, baseline_price, seasonal_expected_price,
          pct_deviation, z_score, severity, anomaly_status, detection_method, notes, observed_at, item_key)
  select c.product_id, c.chain_id, now(), c.current_price, c.baseline_price, null,
         c.pct_deviation, c.z_score, c.severity::anomaly_severity, 'open'::anomaly_status, 'robust_z',
         format('Preço %s %s%% em relação à mediana dos últimos %s dias (R$ %s → R$ %s; observação anterior R$ %s). Item da loja: %s',
                case when c.pct_deviation > 0 then 'subiu' else 'caiu' end,
                abs(c.pct_deviation)::text, c.history_days::text,
                to_char(c.baseline_price, 'FM999990.00'), to_char(c.current_price, 'FM999990.00'),
                to_char(c.previous_price, 'FM999990.00'),
                coalesce(nullif(c.matched_name, ''), '(sem nome)')),
         c.observed_at, nullif(c.item_key, '')
    from public.price_anomaly_candidates() c
   where exists (select 1 from public.products p
                  where p.id = c.product_id and p.product_status is distinct from 'archived')
     and not exists (
       select 1 from public.anomaly_detections x
        where x.product_id = c.product_id and x.chain_id = c.chain_id
          and coalesce(x.item_key, '') = c.item_key and x.observed_at = c.observed_at
     )
  on conflict do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$function$;

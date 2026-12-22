-- Redes osuper por estado (Comper MT/DF/SC, Fort SC/RS/SP), cada uma com a loja virtual de referência de
-- supabase/functions/_shared/osuperCatalog.ts (preço osuper é por loja). Só alimentam a cesta (osuper não expõe EAN,
-- então não entram no índice regional por produto). stores=0 e revenue nulo = desconhecido, não inventado.
-- Rollback: delete from supermarket_chains where id in ('chain-comper-mt','chain-comper-df','chain-comper-sc','chain-fort-sc','chain-fort-rs','chain-fort-sp');
insert into public.supermarket_chains
  (id, name, short_name, badge_class, color, stores, enabled, state, coverage_region, headquarters_city, lat, lng,
   reach, reach_states, reach_confirmed)
values
  ('chain-comper-mt','Comper Supermercados MT','Comper MT','chain-badge-comper-mt','#7C3AED',0,true,'MT','Cuiabá (loja virtual de referência)','Cuiabá',-15.6014,-56.0979,'regional','{MT}',true),
  ('chain-comper-df','Comper Supermercados DF','Comper DF','chain-badge-comper-df','#7C3AED',0,true,'DF','Brasília (loja virtual de referência)','Brasília',-15.7939,-47.8828,'regional','{DF}',true),
  ('chain-comper-sc','Comper Supermercados SC','Comper SC','chain-badge-comper-sc','#7C3AED',0,true,'SC','Itajaí (loja virtual de referência)','Itajaí',-26.9078,-48.6619,'regional','{SC}',true),
  ('chain-fort-sc','Fort Atacadista SC','Fort SC','chain-badge-fort-sc','#DC2626',0,true,'SC','São José (loja virtual de referência)','São José',-27.6136,-48.6366,'regional','{SC}',true),
  ('chain-fort-rs','Fort Atacadista RS','Fort RS','chain-badge-fort-rs','#DC2626',0,true,'RS','Porto Alegre (loja virtual de referência)','Porto Alegre',-30.0346,-51.2177,'regional','{RS}',true),
  ('chain-fort-sp','Fort Atacadista SP','Fort SP','chain-badge-fort-sp','#DC2626',0,true,'SP','São Paulo (loja virtual de referência)','São Paulo',-23.5505,-46.6333,'regional','{SP}',true)
on conflict (id) do nothing;

-- A coleta da cesta passa de 4 para 6 blocos (as redes osuper são paginadas e mais lentas): crons 4 e 5 a 18:40/18:50 UTC,
-- ainda antes do refresh das 19:10 UTC. ROLLBACK: select cron.unschedule('cesta-scan-chunk-4'), cron.unschedule('cesta-scan-chunk-5');
DO $do$
DECLARE n integer;
BEGIN
  FOR n IN 4..5 LOOP
    PERFORM cron.unschedule('cesta-scan-chunk-' || n) WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cesta-scan-chunk-' || n);
    PERFORM cron.schedule(
      'cesta-scan-chunk-' || n,
      (n * 10)::text || ' 18 * * *',
      'select net.http_post(url := ''https://ejrwuggrxzrxlqhzzuup.supabase.co/functions/v1/cesta-basket-scan'', '
        || 'headers := public.scan_cron_headers(), '
        || 'body := ''{"source":"cron","chunk":' || n::text || '}''::jsonb);'
    );
  END LOOP;
END
$do$;

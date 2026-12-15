-- Alcance confirmado pelo dono em 14/12/2026. Oba (SP/DF/GO) segue não confirmada.
-- Rollback: update supermarket_chains set reach_confirmed=false where id in (...);
update public.supermarket_chains set reach_confirmed=true
 where id in ('chain-assai','chain-atacadao','chain-carrefour','chain-gpa');
update public.supermarket_chains set reach='regional', reach_states='{PR,SP}', reach_confirmed=true where id='chain-muffato';
update public.supermarket_chains set reach='regional', reach_states='{SP}', reach_confirmed=true where id in ('chain-tenda','chain-savegnago');

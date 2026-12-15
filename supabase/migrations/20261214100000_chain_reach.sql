-- Alcance das redes (nacional x regional) e estados onde têm lojas.
-- Base do mapa honesto: estado só é colorido com preço de rede REGIONAL daquele estado.
-- Rollback: alter table supermarket_chains drop column reach, drop column reach_states, drop column reach_confirmed;
alter table public.supermarket_chains
  add column if not exists reach text check (reach in ('national','regional')),
  add column if not exists reach_states text[] not null default '{}',
  add column if not exists reach_confirmed boolean not null default false;

-- Nacionais (preço online sem região conhecida: entram no índice nacional, nunca no mapa por estado)
update public.supermarket_chains set reach='national', reach_confirmed=false
 where id in ('chain-assai','chain-atacadao','chain-carrefour','chain-gpa');

-- Regionais PROPOSTOS (reach_confirmed=false até o dono confirmar)
update public.supermarket_chains set reach='regional', reach_states='{PR,SP}', reach_confirmed=false where id='chain-muffato';
update public.supermarket_chains set reach='regional', reach_states='{SP,DF,GO}', reach_confirmed=false where id='chain-oba';
update public.supermarket_chains set reach='regional', reach_states='{SP}', reach_confirmed=false where id='chain-savegnago';
update public.supermarket_chains set reach='regional', reach_states='{SP}', reach_confirmed=false where id='chain-tenda';

-- Demais redes com estado já cadastrado: regionais naquele estado
update public.supermarket_chains set reach='regional', reach_states=array[state], reach_confirmed=true
 where reach is null and state is not null and state <> '';

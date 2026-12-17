-- Previsão de Demanda: as 80 "previsões" vinham de uma migração com RANDOM() (preço base * número sorteado),
-- ou seja, números inventados, e todas já estavam no passado. São removidas: sem rotina de cálculo, a tela
-- deve dizer "sem previsões calculadas" em vez de mostrar sorteio.
-- Calendário de feriados: datas de fato (Páscoa por cálculo: 5/4/2026 e 28/3/2027), acrescentando Sexta-feira
-- Santa, Páscoa, Consciência Negra (feriado nacional desde 2024) e o ano de 2027. A coluna impact_level é uma
-- classificação editorial (não medida).
-- ROLLBACK: os dados removidos eram aleatórios e não têm como ser reconstruídos; feriados: delete from
-- regional_holidays where holiday_date >= '2027-01-01' or name in ('Sexta-feira Santa','Páscoa','Consciência Negra');

delete from public.demand_forecasts
 where forecast_date < current_date + 1;

insert into public.regional_holidays (name, holiday_date, state_code, region, holiday_type, impact_level)
select v.name, v.d::date, null, null, v.t, v.i
  from (values
    ('Sexta-feira Santa',        '2026-04-03', 'religious', 'high'),
    ('Páscoa',                   '2026-04-05', 'religious', 'high'),
    ('Consciência Negra',        '2026-11-20', 'public',    'medium'),
    ('Confraternização Universal','2027-01-01', 'public',    'high'),
    ('Carnaval',                 '2027-02-08', 'religious', 'high'),
    ('Carnaval',                 '2027-02-09', 'religious', 'high'),
    ('Quarta-feira de Cinzas',   '2027-02-10', 'religious', 'medium'),
    ('Sexta-feira Santa',        '2027-03-26', 'religious', 'high'),
    ('Páscoa',                   '2027-03-28', 'religious', 'high'),
    ('Tiradentes',               '2027-04-21', 'public',    'medium'),
    ('Dia do Trabalho',          '2027-05-01', 'public',    'high'),
    ('Corpus Christi',           '2027-05-27', 'religious', 'medium'),
    ('Independência do Brasil',  '2027-09-07', 'public',    'medium'),
    ('Nossa Sra. Aparecida',     '2027-10-12', 'religious', 'medium'),
    ('Finados',                  '2027-11-02', 'religious', 'medium'),
    ('Proclamação da República', '2027-11-15', 'public',    'medium'),
    ('Consciência Negra',        '2027-11-20', 'public',    'medium'),
    ('Véspera de Natal',         '2027-12-24', 'commercial','high'),
    ('Natal',                    '2027-12-25', 'religious', 'high'),
    ('Véspera de Ano Novo',      '2027-12-31', 'commercial','high')
  ) as v(name, d, t, i)
 where not exists (
   select 1 from public.regional_holidays h
    where h.name = v.name and h.holiday_date = v.d::date and h.state_code is null);

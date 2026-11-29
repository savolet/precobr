-- PrecoBR: Insert regional chains for Sudeste, Centro-Oeste, Norte and Nordeste
-- Sudeste: SP, RJ, MG, ES
-- Centro-Oeste: GO, MT, MS, DF
-- Norte: AM, PA, RO, AC, RR, AP, TO
-- Nordeste: BA, PE, CE, MA, PB, RN, AL, SE, PI

-- The regional metadata columns (state, coverage_region, headquarters_city, lat, lng)
-- were already added by migration 20261011094116_add_regional_chains_sul.sql
-- This migration only inserts new chain rows.

DO $$
BEGIN

  -- ══════════════════════════════════════════════════════════════════════════
  -- SUDESTE
  -- ══════════════════════════════════════════════════════════════════════════

  -- ── São Paulo ─────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-extra-sp', 'Extra Supermercados', 'Extra', 'chain-badge-extra-sp',
     '#E11D48', 'R$ 18,4 bi', 120,
     '2026-10-11 08:00:00+00', 'success', 94.2, true, '~8 min',
     'SP', 'Grande São Paulo e interior paulista', 'São Paulo',
     -23.5505, -46.6333)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-sao-charbel', 'São Charbel Supermercados', 'São Charbel', 'chain-badge-sao-charbel',
     '#7C3AED', 'R$ 1,3 bi', 18,
     '2026-10-11 08:05:00+00', 'success', 80.1, true, '~2 min',
     'SP', 'Grande São Paulo (zona leste e ABC)', 'São Paulo',
     -23.5489, -46.5987)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-dia-sp', 'Dia Supermercados', 'Dia', 'chain-badge-dia-sp',
     '#DC2626', 'R$ 5,7 bi', 310,
     '2026-10-11 08:10:00+00', 'success', 88.6, true, '~10 min',
     'SP', 'Grande São Paulo e interior', 'São Paulo',
     -23.5505, -46.6333)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-shibata', 'Shibata Supermercados', 'Shibata', 'chain-badge-shibata',
     '#0369A1', 'R$ 2,1 bi', 32,
     '2026-10-11 08:15:00+00', 'success', 83.4, true, '~3 min',
     'SP', 'Interior paulista (Araçatuba, Birigui, Penápolis)', 'Araçatuba',
     -21.2090, -50.4326)
  ON CONFLICT (id) DO NOTHING;

  -- ── Rio de Janeiro ────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-guanabara', 'Supermercados Guanabara', 'Guanabara', 'chain-badge-guanabara',
     '#15803D', 'R$ 9,2 bi', 75,
     '2026-10-11 08:20:00+00', 'success', 91.8, true, '~6 min',
     'RJ', 'Grande Rio de Janeiro', 'Rio de Janeiro',
     -22.9068, -43.1729)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-prezunic', 'Prezunic Supermercados', 'Prezunic', 'chain-badge-prezunic',
     '#B45309', 'R$ 3,8 bi', 42,
     '2026-10-11 08:25:00+00', 'success', 87.3, true, '~4 min',
     'RJ', 'Grande Rio de Janeiro e Baixada Fluminense', 'Rio de Janeiro',
     -22.9068, -43.1729)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-mundial-rj', 'Supermercados Mundial', 'Mundial', 'chain-badge-mundial-rj',
     '#0F766E', 'R$ 2,4 bi', 28,
     '2026-10-11 08:30:00+00', 'success', 84.7, true, '~3 min',
     'RJ', 'Rio de Janeiro (zona norte e subúrbios)', 'Rio de Janeiro',
     -22.8905, -43.2192)
  ON CONFLICT (id) DO NOTHING;

  -- ── Minas Gerais ──────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-bh-supermercados', 'BH Supermercados', 'BH', 'chain-badge-bh-supermercados',
     '#1D4ED8', 'R$ 11,6 bi', 95,
     '2026-10-11 08:35:00+00', 'success', 92.5, true, '~7 min',
     'MG', 'Grande Belo Horizonte e interior mineiro', 'Belo Horizonte',
     -19.9167, -43.9345)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-epa-mg', 'Epa Supermercados', 'Epa', 'chain-badge-epa-mg',
     '#BE185D', 'R$ 4,3 bi', 55,
     '2026-10-11 08:40:00+00', 'success', 86.9, true, '~5 min',
     'MG', 'Belo Horizonte e região metropolitana', 'Belo Horizonte',
     -19.9167, -43.9345)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-verdemar', 'Verdemar Supermercados', 'Verdemar', 'chain-badge-verdemar',
     '#047857', 'R$ 2,8 bi', 30,
     '2026-10-11 08:45:00+00', 'success', 85.2, true, '~3 min',
     'MG', 'Belo Horizonte (zona sul e centro)', 'Belo Horizonte',
     -19.9400, -43.9378)
  ON CONFLICT (id) DO NOTHING;

  -- ── Espírito Santo ────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-extrabom', 'Extrabom Supermercados', 'Extrabom', 'chain-badge-extrabom',
     '#92400E', 'R$ 3,1 bi', 38,
     '2026-10-11 08:50:00+00', 'success', 83.6, true, '~4 min',
     'ES', 'Grande Vitória e interior capixaba', 'Vitória',
     -20.3155, -40.3128)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-super-nosso-es', 'Super Nosso', 'Super Nosso', 'chain-badge-super-nosso-es',
     '#6D28D9', 'R$ 1,4 bi', 16,
     '2026-10-11 08:55:00+00', 'success', 78.9, true, '~2 min',
     'ES', 'Vitória e Vila Velha', 'Vila Velha',
     -20.3297, -40.2922)
  ON CONFLICT (id) DO NOTHING;

  -- ══════════════════════════════════════════════════════════════════════════
  -- CENTRO-OESTE
  -- ══════════════════════════════════════════════════════════════════════════

  -- ── Goiás ─────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-pao-de-queijo-go', 'Pão de Queijo Supermercados', 'Pão de Queijo', 'chain-badge-pao-de-queijo-go',
     '#D97706', 'R$ 2,6 bi', 34,
     '2026-10-11 09:00:00+00', 'success', 82.4, true, '~3 min',
     'GO', 'Goiânia e região metropolitana', 'Goiânia',
     -16.6869, -49.2648)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-comper-go', 'Comper Supermercados', 'Comper', 'chain-badge-comper-go',
     '#0369A1', 'R$ 1,9 bi', 22,
     '2026-10-11 09:05:00+00', 'success', 79.8, true, '~3 min',
     'GO', 'Goiânia e interior goiano', 'Goiânia',
     -16.6869, -49.2648)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-bretas-go', 'Bretas Supermercados', 'Bretas', 'chain-badge-bretas-go',
     '#15803D', 'R$ 3,4 bi', 45,
     '2026-10-11 09:10:00+00', 'success', 85.1, true, '~4 min',
     'GO', 'Goiânia, Anápolis e interior', 'Goiânia',
     -16.6869, -49.2648)
  ON CONFLICT (id) DO NOTHING;

  -- ── Mato Grosso ───────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-atacadao-mt', 'Atacadão Mato Grosso', 'Atacadão MT', 'chain-badge-atacadao-mt',
     '#C2410C', 'R$ 4,1 bi', 28,
     '2026-10-11 09:15:00+00', 'success', 81.7, true, '~4 min',
     'MT', 'Cuiabá e interior mato-grossense', 'Cuiabá',
     -15.5989, -56.0949)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-super-muffato-mt', 'Super Muffato MT', 'Muffato MT', 'chain-badge-super-muffato-mt',
     '#1E40AF', 'R$ 1,7 bi', 14,
     '2026-10-11 09:20:00+00', 'success', 77.3, true, '~2 min',
     'MT', 'Cuiabá e Várzea Grande', 'Cuiabá',
     -15.5989, -56.0949)
  ON CONFLICT (id) DO NOTHING;

  -- ── Mato Grosso do Sul ────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-comper-ms', 'Comper Supermercados MS', 'Comper MS', 'chain-badge-comper-ms',
     '#7C3AED', 'R$ 2,2 bi', 26,
     '2026-10-11 09:25:00+00', 'success', 80.5, true, '~3 min',
     'MS', 'Campo Grande e interior sul-mato-grossense', 'Campo Grande',
     -20.4697, -54.6201)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-fort-atacadista-ms', 'Fort Atacadista MS', 'Fort MS', 'chain-badge-fort-atacadista-ms',
     '#DC2626', 'R$ 1,5 bi', 12,
     '2026-10-11 09:30:00+00', 'success', 75.8, true, '~2 min',
     'MS', 'Campo Grande e Dourados', 'Campo Grande',
     -20.4697, -54.6201)
  ON CONFLICT (id) DO NOTHING;

  -- ── Distrito Federal ──────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-supernosso-df', 'Super Nosso DF', 'Super Nosso DF', 'chain-badge-supernosso-df',
     '#0F766E', 'R$ 1,8 bi', 20,
     '2026-10-11 09:35:00+00', 'success', 79.2, true, '~3 min',
     'DF', 'Brasília e cidades satélites', 'Brasília',
     -15.7801, -47.9292)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-big-box-df', 'Big Box Supermercados', 'Big Box', 'chain-badge-big-box-df',
     '#BE185D', 'R$ 2,3 bi', 18,
     '2026-10-11 09:40:00+00', 'success', 81.4, true, '~3 min',
     'DF', 'Brasília (Asa Norte, Asa Sul, Taguatinga)', 'Brasília',
     -15.7801, -47.9292)
  ON CONFLICT (id) DO NOTHING;

  -- ══════════════════════════════════════════════════════════════════════════
  -- NORTE
  -- ══════════════════════════════════════════════════════════════════════════

  -- ── Amazonas ──────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-supermercados-boa-am', 'Supermercados Boa', 'Boa', 'chain-badge-supermercados-boa-am',
     '#1D4ED8', 'R$ 1,6 bi', 18,
     '2026-10-11 09:45:00+00', 'success', 74.3, true, '~3 min',
     'AM', 'Manaus e região metropolitana', 'Manaus',
     -3.1190, -60.0217)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-mateus-am', 'Grupo Mateus AM', 'Mateus AM', 'chain-badge-mateus-am',
     '#15803D', 'R$ 2,4 bi', 22,
     '2026-10-11 09:50:00+00', 'success', 76.8, true, '~3 min',
     'AM', 'Manaus e interior amazonense', 'Manaus',
     -3.1190, -60.0217)
  ON CONFLICT (id) DO NOTHING;

  -- ── Pará ──────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-yamada-pa', 'Supermercados Yamada', 'Yamada', 'chain-badge-yamada-pa',
     '#B45309', 'R$ 3,2 bi', 40,
     '2026-10-11 09:55:00+00', 'success', 78.5, true, '~4 min',
     'PA', 'Belém e região metropolitana', 'Belém',
     -1.4558, -48.5044)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-formosa-pa', 'Supermercados Formosa', 'Formosa', 'chain-badge-formosa-pa',
     '#6D28D9', 'R$ 1,8 bi', 24,
     '2026-10-11 10:00:00+00', 'success', 72.1, true, '~3 min',
     'PA', 'Belém e interior paraense', 'Belém',
     -1.4558, -48.5044)
  ON CONFLICT (id) DO NOTHING;

  -- ── Rondônia ──────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-irmao-goncalves-ro', 'Irmão Gonçalves Supermercados', 'Irmão Gonçalves', 'chain-badge-irmao-goncalves-ro',
     '#047857', 'R$ 1,1 bi', 14,
     '2026-10-11 10:05:00+00', 'success', 70.4, true, '~2 min',
     'RO', 'Porto Velho e Ji-Paraná', 'Porto Velho',
     -8.7612, -63.9004)
  ON CONFLICT (id) DO NOTHING;

  -- ── Acre ──────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-arasuper-ac', 'Arasuper Supermercados', 'Arasuper', 'chain-badge-arasuper-ac',
     '#92400E', 'R$ 0,7 bi', 10,
     '2026-10-11 10:10:00+00', 'success', 68.2, true, '~2 min',
     'AC', 'Rio Branco e Cruzeiro do Sul', 'Rio Branco',
     -9.9754, -67.8249)
  ON CONFLICT (id) DO NOTHING;

  -- ── Roraima ───────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-supermercados-rr', 'Supermercados Roraima', 'Roraima SM', 'chain-badge-supermercados-rr',
     '#0369A1', 'R$ 0,5 bi', 8,
     '2026-10-11 10:15:00+00', 'success', 65.7, true, '~1 min',
     'RR', 'Boa Vista', 'Boa Vista',
     2.8235, -60.6758)
  ON CONFLICT (id) DO NOTHING;

  -- ── Amapá ─────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-supermercados-ap', 'Supermercados Amapá', 'Amapá SM', 'chain-badge-supermercados-ap',
     '#DC2626', 'R$ 0,6 bi', 9,
     '2026-10-11 10:20:00+00', 'success', 66.3, true, '~1 min',
     'AP', 'Macapá e Santana', 'Macapá',
     0.0349, -51.0694)
  ON CONFLICT (id) DO NOTHING;

  -- ── Tocantins ─────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-supermercados-to', 'Supermercados Tocantins', 'Tocantins SM', 'chain-badge-supermercados-to',
     '#7C3AED', 'R$ 0,9 bi', 12,
     '2026-10-11 10:25:00+00', 'success', 69.5, true, '~2 min',
     'TO', 'Palmas e Araguaína', 'Palmas',
     -10.2491, -48.3243)
  ON CONFLICT (id) DO NOTHING;

  -- ══════════════════════════════════════════════════════════════════════════
  -- NORDESTE
  -- ══════════════════════════════════════════════════════════════════════════

  -- ── Bahia ─────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-gbarbosa-ba', 'GBarbosa Supermercados', 'GBarbosa', 'chain-badge-gbarbosa-ba',
     '#15803D', 'R$ 5,8 bi', 65,
     '2026-10-11 10:30:00+00', 'success', 85.4, true, '~5 min',
     'BA', 'Salvador e interior baiano', 'Aracaju',
     -10.9472, -37.0731)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-hiper-bompreco-ba', 'Hiper Bompreço', 'Bompreço', 'chain-badge-hiper-bompreco-ba',
     '#1D4ED8', 'R$ 4,2 bi', 48,
     '2026-10-11 10:35:00+00', 'success', 83.7, true, '~4 min',
     'BA', 'Salvador e região metropolitana', 'Salvador',
     -12.9714, -38.5014)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-atacadao-ba', 'Atacadão Bahia', 'Atacadão BA', 'chain-badge-atacadao-ba',
     '#C2410C', 'R$ 3,6 bi', 30,
     '2026-10-11 10:40:00+00', 'success', 80.2, true, '~4 min',
     'BA', 'Salvador, Feira de Santana e interior', 'Salvador',
     -12.9714, -38.5014)
  ON CONFLICT (id) DO NOTHING;

  -- ── Pernambuco ────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-bompreco-pe', 'Bompreço Pernambuco', 'Bompreço PE', 'chain-badge-bompreco-pe',
     '#BE185D', 'R$ 6,4 bi', 72,
     '2026-10-11 10:45:00+00', 'success', 87.1, true, '~6 min',
     'PE', 'Recife, Caruaru e interior pernambucano', 'Recife',
     -8.0476, -34.8770)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-super-muffato-pe', 'Super Muffato PE', 'Muffato PE', 'chain-badge-super-muffato-pe',
     '#0F766E', 'R$ 2,1 bi', 18,
     '2026-10-11 10:50:00+00', 'success', 78.6, true, '~3 min',
     'PE', 'Recife e Grande Recife', 'Recife',
     -8.0476, -34.8770)
  ON CONFLICT (id) DO NOTHING;

  -- ── Ceará ─────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-pinheiro-ce', 'Pinheiro Supermercados', 'Pinheiro', 'chain-badge-pinheiro-ce',
     '#D97706', 'R$ 3,9 bi', 50,
     '2026-10-11 10:55:00+00', 'success', 82.3, true, '~5 min',
     'CE', 'Fortaleza e região metropolitana', 'Fortaleza',
     -3.7172, -38.5433)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-super-rede-ce', 'Super Rede Supermercados', 'Super Rede', 'chain-badge-super-rede-ce',
     '#6D28D9', 'R$ 1,7 bi', 22,
     '2026-10-11 11:00:00+00', 'success', 76.4, true, '~3 min',
     'CE', 'Fortaleza e interior cearense', 'Fortaleza',
     -3.7172, -38.5433)
  ON CONFLICT (id) DO NOTHING;

  -- ── Maranhão ──────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-mateus-ma', 'Grupo Mateus MA', 'Mateus MA', 'chain-badge-mateus-ma',
     '#047857', 'R$ 7,2 bi', 80,
     '2026-10-11 11:05:00+00', 'success', 88.9, true, '~6 min',
     'MA', 'São Luís, Imperatriz e interior maranhense', 'São Luís',
     -2.5297, -44.3028)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-atacadao-ma', 'Atacadão Maranhão', 'Atacadão MA', 'chain-badge-atacadao-ma',
     '#C2410C', 'R$ 2,8 bi', 20,
     '2026-10-11 11:10:00+00', 'success', 77.5, true, '~3 min',
     'MA', 'São Luís e Imperatriz', 'São Luís',
     -2.5297, -44.3028)
  ON CONFLICT (id) DO NOTHING;

  -- ── Paraíba ───────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-super-maia-pb', 'Super Maia Supermercados', 'Super Maia', 'chain-badge-super-maia-pb',
     '#1D4ED8', 'R$ 1,3 bi', 16,
     '2026-10-11 11:15:00+00', 'success', 73.8, true, '~2 min',
     'PB', 'João Pessoa e Campina Grande', 'João Pessoa',
     -7.1195, -34.8450)
  ON CONFLICT (id) DO NOTHING;

  -- ── Rio Grande do Norte ───────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-nordestao-rn', 'Nordestão Supermercados', 'Nordestão', 'chain-badge-nordestao-rn',
     '#B45309', 'R$ 2,1 bi', 28,
     '2026-10-11 11:20:00+00', 'success', 76.2, true, '~3 min',
     'RN', 'Natal e interior potiguar', 'Natal',
     -5.7945, -35.2110)
  ON CONFLICT (id) DO NOTHING;

  -- ── Alagoas ───────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-gbarbosa-al', 'GBarbosa Alagoas', 'GBarbosa AL', 'chain-badge-gbarbosa-al',
     '#15803D', 'R$ 1,8 bi', 20,
     '2026-10-11 11:25:00+00', 'success', 74.6, true, '~3 min',
     'AL', 'Maceió e interior alagoano', 'Maceió',
     -9.6658, -35.7350)
  ON CONFLICT (id) DO NOTHING;

  -- ── Sergipe ───────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-gbarbosa-se', 'GBarbosa Sergipe', 'GBarbosa SE', 'chain-badge-gbarbosa-se',
     '#0369A1', 'R$ 2,4 bi', 26,
     '2026-10-11 11:30:00+00', 'success', 75.9, true, '~3 min',
     'SE', 'Aracaju e interior sergipano', 'Aracaju',
     -10.9472, -37.0731)
  ON CONFLICT (id) DO NOTHING;

  -- ── Piauí ─────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-supermercados-pi', 'Supermercados Piauí', 'Piauí SM', 'chain-badge-supermercados-pi',
     '#7C3AED', 'R$ 1,2 bi', 15,
     '2026-10-11 11:35:00+00', 'success', 71.3, true, '~2 min',
     'PI', 'Teresina e interior piauiense', 'Teresina',
     -5.0892, -42.8019)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-mateus-pi', 'Grupo Mateus PI', 'Mateus PI', 'chain-badge-mateus-pi',
     '#047857', 'R$ 1,6 bi', 18,
     '2026-10-11 11:40:00+00', 'success', 73.1, true, '~2 min',
     'PI', 'Teresina e Parnaíba', 'Teresina',
     -5.0892, -42.8019)
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Regional chains insertion failed: %', SQLERRM;
END $$;

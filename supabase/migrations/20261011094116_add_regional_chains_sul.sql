-- PrecoBR: Add regional metadata columns and insert 15 regional chains for RS, SC, PR
-- Chains: Zaffari, Asun, Nacional, Macroatacado, Big (RS)
--         Angeloni, Giassi, Bistek, Koch, Breithaupt (SC)
--         Muffato, Condor, Festval, Fort Atacadista, Pão de Açúcar (PR)

-- Step 1: Add regional metadata columns to supermarket_chains
ALTER TABLE public.supermarket_chains
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS coverage_region TEXT,
  ADD COLUMN IF NOT EXISTS headquarters_city TEXT,
  ADD COLUMN IF NOT EXISTS lat NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS lng NUMERIC(9,6);

-- Step 2: Insert / update the 15 regional chains
DO $$
BEGIN
  -- ── Rio Grande do Sul ──────────────────────────────────────────────────────

  -- Zaffari already exists (chain-zaffari); update with regional metadata
  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-zaffari', 'Zaffari Supermercados', 'Zaffari', 'chain-badge-zaffari',
     '#9D174D', 'R$ 4,6 bi', 35,
     '2026-09-05 04:26:00+00', 'success', 92.1, true, '~4 min',
     'RS', 'Grande Porto Alegre e interior gaúcho', 'Porto Alegre',
     -30.0346, -51.2177)
  ON CONFLICT (id) DO UPDATE SET
    state              = EXCLUDED.state,
    coverage_region    = EXCLUDED.coverage_region,
    headquarters_city  = EXCLUDED.headquarters_city,
    lat                = EXCLUDED.lat,
    lng                = EXCLUDED.lng;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-asun', 'Asun Supermercados', 'Asun', 'chain-badge-asun',
     '#1D4ED8', 'R$ 2,1 bi', 28,
     '2026-10-11 06:00:00+00', 'success', 88.4, true, '~3 min',
     'RS', 'Porto Alegre e região metropolitana', 'Porto Alegre',
     -30.0277, -51.2287)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-nacional-rs', 'Nacional Supermercados', 'Nacional', 'chain-badge-nacional-rs',
     '#15803D', 'R$ 3,4 bi', 45,
     '2026-10-11 06:05:00+00', 'success', 85.7, true, '~4 min',
     'RS', 'Interior gaúcho (Passo Fundo, Caxias do Sul, Santa Maria)', 'Passo Fundo',
     -28.2620, -52.4083)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-macroatacado', 'Macroatacado', 'Macroatacado', 'chain-badge-macroatacado',
     '#92400E', 'R$ 1,8 bi', 22,
     '2026-10-11 06:10:00+00', 'success', 82.3, true, '~3 min',
     'RS', 'Interior e fronteira oeste gaúcha', 'Santa Maria',
     -29.6842, -53.8069)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-big-rs', 'Big Supermercados', 'Big', 'chain-badge-big-rs',
     '#7C3AED', 'R$ 5,2 bi', 52,
     '2026-10-11 06:15:00+00', 'success', 90.1, true, '~5 min',
     'RS', 'Porto Alegre e região metropolitana', 'Porto Alegre',
     -30.0331, -51.2300)
  ON CONFLICT (id) DO NOTHING;

  -- ── Santa Catarina ─────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-angeloni', 'Angeloni Supermercados', 'Angeloni', 'chain-badge-angeloni',
     '#0369A1', 'R$ 6,8 bi', 38,
     '2026-10-11 06:20:00+00', 'success', 91.5, true, '~4 min',
     'SC', 'Florianópolis, Joinville, Blumenau, Criciúma', 'Criciúma',
     -28.6775, -49.3695)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-giassi', 'Giassi Supermercados', 'Giassi', 'chain-badge-giassi',
     '#BE185D', 'R$ 2,3 bi', 24,
     '2026-10-11 06:25:00+00', 'success', 84.9, true, '~3 min',
     'SC', 'Sul catarinense (Criciúma, Tubarão, Araranguá)', 'Içara',
     -28.7133, -49.3008)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-bistek', 'Bistek Supermercados', 'Bistek', 'chain-badge-bistek',
     '#0F766E', 'R$ 1,9 bi', 20,
     '2026-10-11 06:30:00+00', 'success', 86.2, true, '~3 min',
     'SC', 'Grande Florianópolis', 'São José',
     -27.5954, -48.6388)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-koch', 'Koch Supermercados', 'Koch', 'chain-badge-koch',
     '#B45309', 'R$ 1,5 bi', 17,
     '2026-10-11 06:35:00+00', 'success', 83.7, true, '~2 min',
     'SC', 'Norte catarinense (Joinville, Jaraguá do Sul)', 'Joinville',
     -26.3044, -48.8487)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-breithaupt', 'Breithaupt Supermercados', 'Breithaupt', 'chain-badge-breithaupt',
     '#6D28D9', 'R$ 1,2 bi', 14,
     '2026-10-11 06:40:00+00', 'success', 81.4, true, '~2 min',
     'SC', 'Blumenau e Vale do Itajaí', 'Blumenau',
     -26.9194, -49.0661)
  ON CONFLICT (id) DO NOTHING;

  -- ── Paraná ─────────────────────────────────────────────────────────────────

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-muffato', 'Muffato Supermercados', 'Muffato', 'chain-badge-muffato',
     '#1E40AF', 'R$ 7,4 bi', 62,
     '2026-10-11 06:45:00+00', 'success', 93.2, true, '~5 min',
     'PR', 'Curitiba, norte e oeste do Paraná', 'Cascavel',
     -24.9578, -53.4595)
  ON CONFLICT (id) DO NOTHING;

  -- Condor already exists (chain-condor); update with regional metadata
  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-condor', 'Condor Super Center', 'Condor', 'chain-badge-condor',
     '#C2410C', 'R$ 8,2 bi', 57,
     '2026-09-05 04:18:00+00', 'success', 90.7, true, '~5 min',
     'PR', 'Curitiba e região metropolitana', 'Curitiba',
     -25.4284, -49.2733)
  ON CONFLICT (id) DO UPDATE SET
    state              = EXCLUDED.state,
    coverage_region    = EXCLUDED.coverage_region,
    headquarters_city  = EXCLUDED.headquarters_city,
    lat                = EXCLUDED.lat,
    lng                = EXCLUDED.lng;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-festval', 'Festval Supermercados', 'Festval', 'chain-badge-festval',
     '#047857', 'R$ 1,1 bi', 12,
     '2026-10-11 06:50:00+00', 'success', 79.8, true, '~2 min',
     'PR', 'Curitiba', 'Curitiba',
     -25.4195, -49.2646)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-fort-atacadista', 'Fort Atacadista', 'Fort', 'chain-badge-fort-atacadista',
     '#DC2626', 'R$ 4,9 bi', 48,
     '2026-10-11 06:55:00+00', 'success', 87.6, true, '~4 min',
     'PR', 'Interior paranaense (Londrina, Maringá, Cascavel)', 'Curitiba',
     -25.4284, -49.2733)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.supermarket_chains
    (id, name, short_name, badge_class, color, revenue, stores,
     last_scan, scan_status, coverage_rate, enabled, estimated_duration,
     state, coverage_region, headquarters_city, lat, lng)
  VALUES
    ('chain-pao-de-acucar-pr', 'Pão de Açúcar', 'Pão de Açúcar', 'chain-badge-pao-de-acucar-pr',
     '#16A34A', 'R$ 12,3 bi', 35,
     '2026-10-11 07:00:00+00', 'success', 88.0, true, '~4 min',
     'PR', 'Curitiba e principais cidades paranaenses', 'São Paulo',
     -25.4284, -49.2733)
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Regional chains insertion failed: %', SQLERRM;
END $$;

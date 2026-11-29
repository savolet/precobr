-- PrecoBR: Add new supermarket chains
-- Chains: Nagumo, Shibata, OXO, Sítio Verde, Condor, Savegnago, Zaffari, Dia Brasil

DO $$
BEGIN
  INSERT INTO public.supermarket_chains (id, name, short_name, badge_class, color, revenue, stores, last_scan, scan_status, coverage_rate, enabled, estimated_duration)
  VALUES
    ('chain-nagumo',     'Nagumo Supermercados',      'Nagumo',      'chain-badge-nagumo',      '#BE185D', 'R$ 1,4 bi',  22,  '2026-09-05 04:02:00+00', 'success', 87.3, true,  '~3 min'),
    ('chain-shibata',    'Shibata Supermercados',     'Shibata',     'chain-badge-shibata',     '#7E22CE', 'R$ 1,1 bi',  18,  '2026-09-05 04:07:00+00', 'success', 85.6, true,  '~2 min'),
    ('chain-oxo',        'OXO Supermercados',         'OXO',         'chain-badge-oxo',         '#0F766E', 'R$ 0,9 bi',  14,  '2026-09-05 04:11:00+00', 'warning', 79.2, true,  '~2 min'),
    ('chain-sitioverde', 'Sítio Verde Supermercados', 'Sítio Verde', 'chain-badge-sitioverde',  '#15803D', 'R$ 0,7 bi',  11,  '2026-09-05 04:14:00+00', 'success', 83.4, true,  '~2 min'),
    ('chain-condor',     'Condor Super Center',       'Condor',      'chain-badge-condor',      '#C2410C', 'R$ 8,2 bi',  57,  '2026-09-05 04:18:00+00', 'success', 90.7, true,  '~5 min'),
    ('chain-savegnago',  'Savegnago Supermercados',   'Savegnago',   'chain-badge-savegnago',   '#1E40AF', 'R$ 5,1 bi',  43,  '2026-09-05 04:22:00+00', 'success', 88.9, true,  '~4 min'),
    ('chain-zaffari',    'Zaffari Supermercados',     'Zaffari',     'chain-badge-zaffari',     '#9D174D', 'R$ 4,6 bi',  35,  '2026-09-05 04:26:00+00', 'success', 92.1, true,  '~4 min'),
    ('chain-dia',        'Dia Brasil',                'Dia',         'chain-badge-dia',         '#DC2626', 'R$ 3,3 bi',  412, '2026-09-05 04:30:00+00', 'success', 86.5, true,  '~6 min')
  ON CONFLICT (id) DO NOTHING;
END $$;

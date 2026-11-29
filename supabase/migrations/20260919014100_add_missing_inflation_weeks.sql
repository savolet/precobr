-- Add missing inflation_metrics rows for weeks 12/09 and 19/09
-- The seed data only went up to 05/09; today is 19/09 so 2 weeks are missing.

INSERT INTO public.inflation_metrics (week_date, week_label, inflacao, ipca, produtos)
VALUES
  ('2026-09-12', '12/09', 1.38, 0.58, 23184),
  ('2026-09-19', '19/09', 1.52, 0.63, 23301)
ON CONFLICT (week_date) DO UPDATE
  SET
    week_label = EXCLUDED.week_label,
    inflacao   = EXCLUDED.inflacao,
    ipca       = EXCLUDED.ipca,
    produtos   = EXCLUDED.produtos;

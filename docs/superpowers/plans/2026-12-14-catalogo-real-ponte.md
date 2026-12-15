# Plano — catálogo real nas telas (ponte)
Spec: docs/superpowers/specs/2026-12-09-catalogo-real-design.md (aprovado 14/12).

Cada tarefa: migração + teste `supabase/tests/catalog_bridge_acceptance.sql` (BEGIN…ROLLBACK, fictício) + revisão; aplicar em produção só após teste verde.

1. **T1 Alcance das redes** — 20261214100000_chain_reach.sql (FEITA, aplicada e enviada 14/12).
2. **T2 Base da ponte** — FEITA e aplicada 15/12 (migrações 20261215100000/110000/120000): índice único de chain_prices já existia; criados uq_catalog_items_legacy_product, catalog_category_rules (21 regras) e catalog_item_category(); teste supabase/tests/catalog_bridge_acceptance.sql.
3. **T3 Fusão por EAN** — vincula 200 itens a produtos antigos (maior histórico decide empate); relatório dos conflitos; cria `products` para os demais itens ativos (status `tracked`).
4. **T4 `bridge_catalog_to_products()`** — upsert idempotente em `chain_prices` (só scanned_at mais novo), saúde das redes, `scan_runs`/`scan_chain_results`, `cron_job_log`; cron 17:45 UTC.
5. **T5 Arquivamento** — produtos sem item real e fora da cesta → `archived`; apaga seus `chain_prices`; política de leitura (só admin vê arquivados); filtro `<> 'archived'` nas funções SECURITY DEFINER listadas no spec.
6. **T6 Coleta antiga** — daily/weekly-price-scan gravam só produtos da cesta (deploy pelo usuário).
7. **T7 Monitoramento e painel** — aviso se ponte >30 h ou 0 preços; "Novos produtos" real; guardrail no verify:db.
8. **T8 Inflação** — método robusto, camadas rede/estado/nacional, cobertura visível, mapa só com redes regionais confirmadas, página de metodologia.

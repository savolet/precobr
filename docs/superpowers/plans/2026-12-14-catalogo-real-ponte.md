# Plano — catálogo real nas telas (ponte)
Spec: docs/superpowers/specs/2026-12-09-catalogo-real-design.md (aprovado 14/12).

Cada tarefa: migração + teste `supabase/tests/catalog_bridge_acceptance.sql` (BEGIN…ROLLBACK, fictício) + revisão; aplicar em produção só após teste verde.

1. **T1 Alcance das redes** — 20261214100000_chain_reach.sql (FEITA, aplicada e enviada 14/12).
2. **T2 Base da ponte** — FEITA e aplicada 15/12 (migrações 20261215100000/110000/120000): índice único de chain_prices já existia; criados uq_catalog_items_legacy_product, catalog_category_rules (21 regras) e catalog_item_category(); teste supabase/tests/catalog_bridge_acceptance.sql.
3. **T3 Fusão por EAN** — FEITA 15/12 (migrações 20261215130000 funções, 20261215140000 execução): 39 produtos antigos ligados (não 200: EAN de products é inventado; o EAN real vem de chain_price_history/chain_prices); regra = mesmo tamanho + marca coerente ou ≥20 leituras + mais leituras vence; backup em catalog_link_backup, relatório em catalog_link_report. `catalog_create_products()` DEFINIDA mas NÃO executada (rodar junto com a T4, para não haver produto sem preço).
4. **T4 `bridge_catalog_to_products()`** — FEITA 15/12 (migrações 20261215150000 ponte+cron, 20261215160000 cesta ignora `cat-%`; 1ª execução: 5.331 preços, 1.854 produtos criados, 10 redes; a cesta mudou só 1 linha) — upsert idempotente em `chain_prices` (só scanned_at mais novo), saúde das redes, `scan_runs`/`scan_chain_results`, `cron_job_log`; cron 17:45 UTC.
5. **T5 Arquivamento** — produtos sem item real e fora da cesta → `archived`; apaga seus `chain_prices`; política de leitura (só admin vê arquivados); filtro `<> 'archived'` nas funções SECURITY DEFINER listadas no spec.
6. **T6 Coleta antiga** — daily/weekly-price-scan gravam só produtos da cesta (deploy pelo usuário).
7. **T7 Monitoramento e painel** — FEITA 15/12 (guardrails no verify:db; card "Custo da Cesta" no lugar de "Média Nacional"; "Novos Produtos" já conta discovered_at da semana e a ponte o alimenta; FALTA aviso em /admin/backlog e e-mail de falha) — aviso se ponte >30 h ou 0 preços; "Novos produtos" real; guardrail no verify:db.
8. **T8 Inflação** — PASSO 1 FEITO 15/12 (migração 20261216120000: histórico real de catalog_price_history copiado p/ chain_price_history, 52.881 leituras; amostra semanal 538→5.535 pares; a ponte repete isso todo dia). Faltam: método robusto, camadas, mapa, metodologia — — método robusto, camadas rede/estado/nacional, cobertura visível, mapa só com redes regionais confirmadas, página de metodologia.

**Conferir na T4/T5:** `refresh_cesta_basica_prices` casa produtos por REGEX no nome (rx/excl); após a ponte criar ~1.850 produtos reais a cesta passará a enxergá-los, e os 39 produtos renomeados mudaram de nome. Comparar a cesta antes/depois e ajustar as regras.

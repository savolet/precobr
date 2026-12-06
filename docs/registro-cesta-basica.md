# Registro — Cesta Básica (itens 1 e 2 da fila do backlog)

Última atualização: 2026-12-05. Serve de log para retomar o trabalho sem depender de conversa ou memória.

## 1. Café do Zaffari (CONCLUÍDO em produção)

- **Sintoma:** a cesta mostrava café a R$ 48,60 (500 g) no Zaffari, o mais caro entre as redes.
- **Causa:** o Zaffari tem só 2 cafés casados: Nescafé Gold 250 g (R$ 33,70) e 3 Corações Extraforte 250 g (R$ 14,90).
  `percentile_cont(0.5)` de 2 valores é a média: (67,40 + 29,80) / 2 = 48,60 por 500 g — preço que nenhum produto tem.
- **Correção:** migração `supabase/migrations/20261205120000_cesta_median_discreta.sql` troca a mediana por rede para
  `percentile_disc(0.5)` (preço atual e mês anterior). A referência entre redes (`ref`) segue com `percentile_cont`.
- **Aplicação (2026-12-05):** `supabase db query --remote --yes -f <migração>` e depois `select public.refresh_cesta_basica_prices();`
  → `refreshed: true`, 92 linhas, 55 com variação mensal.
- **Efeito medido (antes x depois, 92 linhas):** 26 linhas mudaram, todas para baixo. Café: 10 redes (−3% a −38,7%);
  açúcar: 4 (−0,6% a −51,2%); óleo: 4; leite: 3; arroz: 3; farinha: 1; feijão: 1. Zaffari café 48,60 → 29,80.
- **Rollback:** reaplicar a função de `20261204170000_cesta_prev_month_window.sql` e rodar `refresh_cesta_basica_prices()`.
  O cron `refresh-cesta-basica` (19:10 UTC) recalcula todo dia.

## 2. Itens sem preço (carne, batata, tomate, pão francês, banana) — EM ANDAMENTO

- A função `refresh_cesta_basica_prices()` só casa 8 dos 13 itens (arroz, feijão, farinha, açúcar, óleo, manteiga, leite, café).
  Os 5 acima não existem no catálogo coletado.
- Fontes de varredura (estado em 2026-12-05): só Atacadão (~205 preços) e Carrefour (~16) geram preço. Assaí e Pão de Açúcar:
  0 preços ativos desde 2026-10-16 (endpoint VTEX responde 404). Mateus e Tauste: desativados/erro.
  O robots.txt do Tauste proíbe rastreadores (exceto Googlebot) — não raspar, nem fingir ser Googlebot.
- **Decisão do dono do projeto:** preços **por kg**, usando as notas fiscais (NF-e/NFC-e) que ele mesmo importa em `/importar-nfe`.
  Pão francês é vendido por kg no Tauste, Assaí e Pão de Açúcar.
- **Plano:** mediana dos itens com unidade KG nos últimos 60 dias (`nfe_product_prices`), por rede (CNPJ do emitente → rede),
  rótulo "preço de nota fiscal"; sem nota por kg, o item segue "sem fonte". Banana vendida por dúzia: perguntar antes de converter.
  Ler apenas agregados — nunca o conteúdo das notas (LGPD; CPF/nome do consumidor nunca são gravados).
- **Estado:** aguardando a importação das notas pelo usuário. Nenhum código escrito ainda.
- **Reparos de scanner a investigar depois:** Assaí e Pão de Açúcar (VTEX 404); Tauste só com permissão escrita ou feed.

## 3. Redes irmãs com preços copiados (CONCLUÍDO em produção, 2026-12-05)

- **Sintoma:** Muffato (3 ids), Super Nosso (2 ids) e GBarbosa/Cencosud (2 ids) apareciam com os mesmos valores em cesta, rankings e variação geográfica.
- **Causa:** a varredura consulta o site sem enviar região (CEP/canal de venda) e grava o preço padrão da vitrine sob todos os ids que
  apontam para o mesmo host (`STORE_CATALOGS`). Medido nos produtos em comum dos últimos 10 dias: 100% de preço e URL idênticos
  (Muffato x3: 55 produtos; Super Nosso: 45; GBarbosa/Cencosud: 42).
- **Decisão do dono:** manter 1 por site e apagar as cópias. Mantidas: `chain-muffato`, `chain-supernosso-df` (a que `catalog-discovery`
  e `price-scan-by-category` já usam) e `chain-gbarbosa-ba`. Desativadas (`enabled=false`): `chain-super-muffato-mt`,
  `chain-super-muffato-pe`, `chain-super-nosso-es`, `chain-cencosud`.
- **Migração:** `supabase/migrations/20261205130000_redes_irmas_duplicadas.sql`, aplicada com
  `supabase db query --remote --yes -f <arquivo>`, seguida de `refresh_cesta_basica_prices()`.
- **Apagado (só cópias derivadas):** chain_price_history 7.636; chain_prices 775; catalog_item_listings 2.462; catalog_price_history 718;
  catalog_prices 196; product_ean_map 45; cesta_basica_chain_prices 29; anomaly_detections 8.
  **Preservado:** cadastro das redes, `chain_store_configs`, `chain_scan_preferences`, `scan_chain_results`, `catalog_discovery_runs`.
- **Verificação pós-aplicação:** 0 linhas das 4 redes em todas as tabelas acima; as 4 com `enabled=false`; as 3 mantidas com `enabled=true`;
  cesta recalculada: 63 linhas (eram 92), 11 redes, 8 itens, 36 com variação mensal.
- **Não precisou de deploy:** as varreduras só leem redes com `enabled=true`.
- **Rollback:** `update supermarket_chains set enabled=true where id in (...)`; as cópias apagadas não voltam (eram duplicatas).
  **NÃO reativar** sem antes a varredura enviar a região (VTEX regionId/CEP), senão as cópias voltam.
- **Aberto (opcional):** preço regional de verdade exige a varredura enviar a região da loja; hoje o dado de Muffato/Super Nosso/GBarbosa é o da vitrine padrão do site, sem região.
- **Pendente de mesma natureza:** outros ids no mesmo host em `STORE_CATALOGS` (ex.: `chain-comper-go`/`ms`, `chain-fort-atacadista`/`-ms`,
  `chain-oba`/`chain-hortifruti`, `chain-gpa`/`chain-pao-de-acucar-pr`) não mostraram preços idênticos no teste de hoje (sem produtos em comum com dados), mas
  devem ser reconferidos quando tiverem preços.

## 4. Próximo da fila

Acessibilidade → agregação no servidor → `_shared` das Edge Functions + pin do
supabase-js → conta de serviço do cron → `features` por plano → testes de UI. Cartographer só ao fim da fila.

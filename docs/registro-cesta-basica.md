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

## 3. Próximo da fila

Redes regionais duplicadas: Muffato (3 ids) e Super Nosso (2 ids) têm valores idênticos na cesta (ex.: café R$ 25,19 e R$ 28,99),
contando a mesma rede várias vezes. Depois: acessibilidade → agregação no servidor → `_shared` das Edge Functions + pin do
supabase-js → conta de serviço do cron → `features` por plano → testes de UI. Cartographer só ao fim da fila.

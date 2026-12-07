# Registro — Acessibilidade (item 4 da fila do backlog)

Última atualização: 2026-12-05.

## Medição inicial (ESLint `jsx-a11y/recommended` rodado como teste, sem alterar a config)

139 problemas em 177 arquivos `.tsx`:
- 100 `label-has-associated-control` — rótulo de campo sem ligação ao campo (leitor de tela não anuncia o nome);
- 18 `click-events-have-key-events` + 17 `no-static-element-interactions` — `div`/`span` clicável sem papel nem teclado;
- 4 `no-autofocus`.
Medição extra com `control-has-associated-label` (não faz parte do `recommended`): 15 controles sem nome acessível.

## O que foi feito

- **Rótulos (96 automáticos + 4 manuais):** `htmlFor` no `<label>` e `id` no campo (input/select/textarea/botão-seletor). Script de pareamento
  conservador; casos ambíguos (dentro de `.map`, sem controle) foram feitos à mão. Grupo de botões do formato de exportação (perfil) virou
  `role="group"` + `aria-labelledby`.
- **Cartões e linhas que expandem** (scan-monitor, deteccao-cartel, DrillDownTimeline, previsao-precos, scan-triggers, zona de upload do
  importar-nfe, AppLogo com onClick): `role="button"`, `tabIndex={0}`, `onKeyDown={clickOnKey}` (Enter/Espaço) e `aria-expanded`/`aria-pressed`
  quando cabe. Helper em `src/lib/a11y.ts` (`clickOnKey` só reage se o foco está no próprio elemento).
- **Fundos de modal/dropdown e wrappers de `stopPropagation`:** `role="presentation"`. Nos modais do `admin/users` o `stopPropagation` foi trocado
  por checagem `e.target === e.currentTarget` e o conteúdo ganhou `role="dialog"` + `aria-modal="true"`.
- **Interruptores (Toggle de configuracoes/perfil, backup automático, relatório mensal):** `role="switch"`, `aria-checked`, `aria-label`.
  O componente `Toggle` agora exige a prop `label`.
- **Cabeçalhos `<th>` vazios** (colunas de ação): texto `sr-only` "Ações".
- **Link "Pular para o conteúdo"** no `AppLayout` (`id="conteudo-principal"` no `<main>`), visível ao receber foco.
- **`autoFocus` (4):** mantido onde o foco vai para um campo aberto por ação do usuário (edição inline), com `eslint-disable` justificado.
- **Regra permanente:** `plugin:jsx-a11y/recommended` adicionado em `.eslintrc.json`. Resultado: 0 achados; teste de sanidade com um `div onClick`
  de propósito é barrado (2 erros) e o arquivo de teste foi removido.

## Verificação

`tsc` limpo, `next lint` sem erros (só o aviso antigo `inflationPct`), `next build` ok, 68 testes passando.

## Limites (o que NÃO foi verificado)

- Não rodei leitor de tela nem auditoria visual real (axe/Lighthouse no navegador): a medição é estática (lint). Contraste de cores e ordem de
  foco em fluxos complexos não foram avaliados.
- Dois `<td>` vazios decorativos em `CestaBasicaTable` ficaram como estão.
- Os rótulos "Ações" dos `<th>` são genéricos; refinar se alguma coluna tiver outro propósito.

## aria-pressed nos botões de filtro/aba (2026-12-07)
- 46 botões em 29 arquivos ganharam `aria-pressed={estado === valor}`: só onde o `onClick={() => setX(v)}` e a classe ativa usam exatamente a mesma expressão `x === v` (script de conferência; nada inferido).
- Abas (activeTab) também usam aria-pressed: anuncia a seleção; trocar por `role="tablist"/"tab"` + `aria-selected` fica como melhoria opcional.

## Lote 3 dos achados "low" (2026-12-07)
- **aria-sort em 35 cabeçalhos ordenáveis** (8 tabelas): helper `ariaSort()` em `src/lib/a11y.ts`. Em 16 cabeçalhos o clique ficava no próprio `<th>` (sem foco por teclado: tabelas regionais, marcas, elasticidade, variação geográfica); passou para um `<button type="button">` dentro do `<th>`.
- **aria-expanded em 32 botões** que abrem/fecham seção, menu ou formulário; **aria-pressed em 8** que ligam/desligam opção (atualização automática, mostrar senha, repetir em erro, notificar ao concluir) + 2 de "ordenar por preço/nome" no detalhe do produto. Classificação pelo nome do estado, revisada à mão (showPasswordSection = seção; showPwd = mostrar senha).
- **scope="col" em 379 `<th>`** dentro de `<thead>` (37 arquivos). 4 `<th>` fora de `<thead>` ficaram sem.
- Lote 4 (mesmo dia): `accessibilityLayer` nos 37 gráficos recharts (foco por teclado, setas percorrem os pontos e o leitor de tela lê cada valor); `role="alert"` em 28 blocos de erro + `DataErrorState` (alert; "vazio" = status); `role="status" aria-busy aria-label="Carregando"` em 31 estados de carregamento (inclui RoleGuard). Achados low do cartographer: fila encerrada (o resto é estilo interno).

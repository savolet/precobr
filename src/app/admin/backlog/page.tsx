'use client';

import React, { useCallback, useEffect, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import OperationalWarnings from './OperationalWarnings';
import Link from 'next/link';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  TrendingUp,
  AlertTriangle,
  MapPin,
  BarChart2,
  Mail,
  MessageSquare,
  Calculator,
  ShoppingCart,
  Globe,
  Activity,
  Copy,
  Code2,
  ChevronRight,
  Clock,
  CheckCircle2,
  Circle,
  PlayCircle,
  Pause,
  Layers,
  Store,
  CreditCard,
  Building2,
  CalendarClock,
  FlaskConical,
  CircleDot,
  ShoppingBasket,
  Landmark,
  Tag,
  Users,
  FileInput,
  Eye,
  Gauge,
  Sparkles,
} from 'lucide-react';

type FeatureStatus = 'done' | 'partial' | 'in_progress' | 'to_test' | 'pending' | 'blocked';
type FeaturePriority = 'high' | 'medium' | 'low';

interface BacklogFeature {
  id: string;
  title: string;
  description: string;
  /** What was actually verified in the code/database (not just "the page exists"). */
  evidence: string;
  category: string;
  priority: FeaturePriority;
  /** Default status; the database value (feature_backlog_status) wins when it exists. */
  status: FeatureStatus;
  effort: string;
  href?: string;
  icon: React.ReactNode;
}

// Criterion for "Concluído": the whole chain works — real data comes in, something processes it and the user sees the
// result. "Parcial" = part of that chain is missing; "A testar" = exists but was not verified yet.
// Statuses below reflect the review of 2026-12-04 (code + production database, not a browser walkthrough).
const FEATURES: BacklogFeature[] = [
  {
    id: 'price-forecasting',
    title: 'Previsão de Preços',
    description:
      'Usar tendências históricas para prever preços da próxima semana por produto e rede.',
    evidence:
      'Regressão linear no histórico real de chain_prices (método simples, sem sazonalidade). A tabela price_forecasts não é usada.',
    category: 'Inteligência',
    priority: 'high',
    status: 'done',
    effort: '3d',
    href: '/previsao-precos',
    icon: <TrendingUp size={18} />,
  },
  {
    id: 'anomaly-detection',
    title: 'Detecção de Anomalias',
    description:
      'Sinalizar automaticamente picos de preço estatisticamente incomuns vs. padrões sazonais.',
    evidence:
      'Função detect_price_anomalies (desvio robusto: mediana + MAD sobre o histórico real) com cron diário às 18:30 UTC. Os 8 registros antigos eram demonstração e ficam ocultos. Sem sazonalidade: o histórico tem só ~35 dias. Verificado em produção em 04/12: 15 detectadas na 1ª execução, sem duplicatas.',
    category: 'Inteligência',
    priority: 'high',
    status: 'done',
    effort: '3d',
    href: '/anomalias',
    icon: <AlertTriangle size={18} />,
  },
  {
    id: 'geo-price-variation',
    title: 'Variação Geográfica de Preços',
    description: 'Detalhar preços por região/cidade onde as redes operam em múltiplos estados.',
    evidence:
      'Compara por rede, não por região ou cidade. A análise por estado está em Analytics Regional.',
    category: 'Inteligência',
    priority: 'medium',
    status: 'partial',
    effort: '3d',
    href: '/variacao-geografica',
    icon: <MapPin size={18} />,
  },
  {
    id: 'price-elasticity',
    title: 'Volatilidade de Preços',
    description: 'Correlacionar variações de preço com disponibilidade de produtos entre redes.',
    evidence:
      'Mede amplitude de preço × disponibilidade, não elasticidade de demanda (não há dados de quantidade vendida).',
    category: 'Inteligência',
    priority: 'medium',
    status: 'partial',
    effort: '5d',
    href: '/elasticidade-precos',
    icon: <BarChart2 size={18} />,
  },
  {
    id: 'wholesale-coverage',
    title: 'v1.9 — Cobertura de Atacado',
    description:
      'Comparação de preços entre varejo e atacado — Atacadão, Assaí, Makro e outros atacadistas.',
    evidence:
      "17/12: a tela deixou de usar listas fixas e lê chain_prices (Atacadão: 16 produtos comparáveis; Assaí, Tenda, Fort e as demais redes de atacado: 0 preços). Falta coletar essas redes (catálogo público bloqueado ou inexistente); Makro e Sam's Club nem estão cadastrados.",
    category: 'Inteligência',
    priority: 'high',
    status: 'pending',
    effort: '5d',
    href: '/cobertura-atacado',
    icon: <Store size={18} />,
  },
  {
    id: 'api-plans',
    title: 'v2.0 — API com Planos de Acesso',
    description:
      'Monetização da API com planos Free, Pro e Enterprise. Gerenciamento de chaves e rate limits.',
    evidence:
      'Trava ativa e verificada em produção com chave real (04/12): chave validada por hash, limite do plano Free (10/min) devolve 429 na 11ª chamada, cota mensal e api_usage_log registrados; sem chave vale 60 pedidos/hora por IP (hash). Os recursos por plano (features) ainda não são aplicados: todas as rotas estão liberadas para qualquer chave.',
    category: 'Operações',
    priority: 'high',
    status: 'done',
    effort: '4d',
    href: '/api-planos',
    icon: <CreditCard size={18} />,
  },
  {
    id: 'supplier-panel',
    title: 'v2.1 — Painel para Fornecedores',
    description:
      'Fabricantes acompanham como seus produtos estão precificados em cada rede varejista, com spread e tendências.',
    evidence:
      'Usa 3 funções do banco sobre preços reais (público por decisão). A carteira de fornecedor (supplier_products) está vazia.',
    category: 'Inteligência',
    priority: 'high',
    status: 'done',
    effort: '4d',
    href: '/painel-fornecedores',
    icon: <Building2 size={18} />,
  },
  {
    id: 'scheduled-exports',
    title: 'v2.2 — Exportação Agendada',
    description:
      'Relatórios CSV enviados automaticamente por e-mail em horários definidos (diário, semanal, mensal). PDF e alertas da watchlist ainda não disponíveis.',
    evidence:
      'No ar desde 05/12/2026: cron horário (minuto 5) + Edge Function send-scheduled-exports, com envio real validado em produção (CSV anexo recebido).',
    category: 'Operações',
    priority: 'high',
    status: 'done',
    effort: '3d',
    href: '/exportacao-agendada',
    icon: <CalendarClock size={18} />,
  },
  {
    id: 'weekly-email-digest',
    title: 'Resumo Semanal por E-mail',
    description:
      'Resumo automatizado via Resend com maiores variações, inflação e watchlist toda segunda-feira.',
    evidence:
      'Consultas corrigidas e publicadas. Domínio mail.precobr.com.br verificado no Resend (05/12/2026); falta confirmar o primeiro envio real na segunda-feira.',
    category: 'Notificações',
    priority: 'high',
    status: 'to_test',
    effort: '2d',
    icon: <Mail size={18} />,
  },
  {
    id: 'whatsapp-telegram-alerts',
    title: 'v1.7 — Bot de Alertas WhatsApp/Telegram',
    description:
      'Notificações de violação de limites via WhatsApp (Twilio) e Telegram Bot API além do canal de e-mail existente.',
    evidence:
      'Não há código de Twilio nem de Telegram. Existem só a coluna phone_number e um interruptor de SMS que guardam valores sem enviar.',
    category: 'Notificações',
    priority: 'medium',
    status: 'pending',
    effort: '3d',
    icon: <MessageSquare size={18} />,
  },
  {
    id: 'budget-planner',
    title: 'Planejador de Orçamento',
    description:
      'Usuário informa orçamento mensal e recebe recomendação de cesta otimizada por rede.',
    evidence:
      'Existe e usa preços reais da cesta (21 redes × 13 itens). O parser de valores e o ranking por cobertura foram corrigidos.',
    category: 'Ferramentas',
    priority: 'medium',
    status: 'done',
    effort: '4d',
    href: '/planejador-orcamento',
    icon: <Calculator size={18} />,
  },
  {
    id: 'cheapest-basket',
    title: 'Montador de Cesta Mais Barata',
    description:
      'Dada uma lista de compras, encontrar a rede ou combinação que minimiza o gasto total.',
    evidence:
      'Existe e otimiza entre redes, mas só oferece os 13 itens da cesta básica, não o catálogo de ~1.600 produtos.',
    category: 'Ferramentas',
    priority: 'high',
    status: 'partial',
    effort: '3d',
    href: '/cesta-otimizada',
    icon: <ShoppingCart size={18} />,
  },
  {
    id: 'public-transparency',
    title: 'Página Pública de Transparência',
    description:
      'Landing page sem login com tendências de preços agregadas para SEO e confiança pública.',
    evidence: 'Existe e abre sem login (verificado: HTTP 200 anônimo). Lê produtos e inflação.',
    category: 'Ferramentas',
    priority: 'low',
    status: 'done',
    effort: '2d',
    href: '/tendencias-publicas',
    icon: <Globe size={18} />,
  },
  {
    id: 'scan-health-dashboard',
    title: 'Dashboard de Saúde dos Scans',
    description:
      'Rastrear taxas de sucesso, padrões de falha e atualidade dos dados por rede ao longo do tempo.',
    evidence:
      'Existe (Operações, Monitor, Linha do Tempo). Operações passou a ler scan_chain_results (dados reais).',
    category: 'Operações',
    priority: 'medium',
    status: 'done',
    effort: '3d',
    href: '/operacoes',
    icon: <Activity size={18} />,
  },
  {
    id: 'duplicate-detector',
    title: 'Detector de Produtos Duplicados',
    description:
      'Sinalizar conflitos de EAN ou produtos cadastrados duas vezes com nomes diferentes.',
    evidence:
      'Testado no navegador (04/12): a regra antiga dava 100% a produtos de marcas e EANs diferentes (68 grupos); como a fusão é irreversível isso era perigoso. Regra nova (src/lib/duplicateScore.ts) bloqueia marca ou tamanho diferentes e usa a confiança do par mais fraco: 68 grupos viraram 6, todos para revisão humana (82%). Falta publicar e usar uma fusão real de teste.',
    category: 'Operações',
    priority: 'low',
    status: 'to_test',
    effort: '2d',
    href: '/detector-duplicados',
    icon: <Copy size={18} />,
  },
  {
    id: 'api-layer',
    title: 'Camada de API',
    description:
      'Expor dados de preços via API REST para ferramentas externas e stakeholders consultarem.',
    evidence:
      'Existe (/api/v1: produtos, redes, cesta, tendências) com documentação em /api-publica. Pública, sem chaves.',
    category: 'Operações',
    priority: 'medium',
    status: 'done',
    effort: '5d',
    href: '/api-publica',
    icon: <Code2 size={18} />,
  },
  // ── Funcionalidades que existem no menu mas não estavam listadas ───────────────────────────────────────────────
  {
    id: 'cesta-basica',
    title: 'Cesta Básica DIEESE',
    description:
      'Custo da cesta de 13 itens por rede, impacto no salário mínimo e inflação da cesta.',
    evidence:
      'Correção feita (aguarda aplicar a migração 20261204140000): a tabela passa a ser calculada dos preços reais coletados (8 dos 13 itens existem no catálogo; hortifruti, carne e pão não são coletados), com tamanho normalizado (kg, L, 500 g, 900 ml, 200 g) e totais comparados só nos itens que todas as redes têm; redes com preço idêntico são agrupadas; variação mensal só onde há histórico. Cron diário às 19:10 UTC.',
    category: 'Ferramentas',
    priority: 'high',
    status: 'to_test',
    effort: '—',
    href: '/cesta-basica',
    icon: <ShoppingBasket size={18} />,
  },
  {
    id: 'ibge-comparison',
    title: 'Comparação PreçoBR × IBGE',
    description:
      'Compara a cesta do PreçoBR com preços de referência do IBGE por estrato econômico.',
    evidence:
      'A sincronização do IPCA funciona (1.371 meses), mas ibge_reference_prices tem 0 linhas: sem referência a comparação aparece como "sem referência".',
    category: 'Inteligência',
    priority: 'medium',
    status: 'partial',
    effort: '—',
    href: '/comparacao-ibge',
    icon: <Landmark size={18} />,
  },
  {
    id: 'brands',
    title: 'Inflação por Marca',
    description: 'Ranking e tendência de preços por marca.',
    evidence:
      'Correção feita (aguarda aplicar a migração 20261204150000): a variação de 30 dias passa a ser calculada do histórico real (mediana das séries do produto) e a de 12 meses fica sem dados, porque ~35 dias de histórico não medem um ano. As telas mostram “—” em vez de 0 e não ordenam nem destacam o que não é medido.',
    category: 'Inteligência',
    priority: 'low',
    status: 'to_test',
    effort: '—',
    href: '/marcas',
    icon: <Tag size={18} />,
  },
  {
    id: 'cartel-detection',
    title: 'Detecção de Cartel',
    description: 'Alertas de reajustes simultâneos entre redes em uma mesma categoria.',
    evidence:
      'Gerador real (refresh_scan_derived_data: 3+ redes subindo o mesmo produto ≥5% em 3 dias). Parou em 11/10 porque a varredura a chama com o papel authenticated (limite de 8 s) e falhava em silêncio; rodada manual em 04/12 funcionou (1 alerta novo). Migração 20261204130000 agenda a execução diária por cron (papel postgres) e remove trechos perigosos; falta aplicar e conferir.',
    category: 'Inteligência',
    priority: 'low',
    status: 'partial',
    effort: '—',
    href: '/deteccao-cartel',
    icon: <Eye size={18} />,
  },
  {
    id: 'competitiveness-score',
    title: 'Score de Competitividade',
    description:
      'Ranking das redes por preço relativo (índice sobre a média do produto), por estado e categoria.',
    evidence:
      'Mesma função do cartel (refresh_scan_derived_data), parada pelo mesmo motivo (limite de 8 s na chamada da varredura). Recalculado manualmente em 04/12 (449 linhas). Migração 20261204130000 agenda o recálculo diário; falta aplicar e conferir. A tela avisa se o cálculo tiver mais de 7 dias.',
    category: 'Inteligência',
    priority: 'medium',
    status: 'partial',
    effort: '—',
    href: '/score-competitividade',
    icon: <Gauge size={18} />,
  },
  {
    id: 'tax-reform',
    title: 'Reforma Tributária: CBS, IBS e Imposto Seletivo nas notas',
    description: 'Calcula os novos impostos das notas importadas emitidas a partir de 01/01/2027.',
    evidence:
      'Só notas emitidas a partir de 01/01/2027 são calculadas (antes disso nada). Fonte 1: valores declarados no XML (grupos IBSCBS e IS da NT 2025.002). Fonte 2: alíquotas cadastradas pelo master admin em tax_reform_rates (nenhuma alíquota está no código). Tela de cadastro das alíquotas (só master admin) em /admin/aliquotas-reforma, com fonte oficial obrigatória. Falta conferir os nomes dos campos com um XML real de 2027.',
    category: 'Ferramentas',
    priority: 'high',
    status: 'in_progress',
    effort: '—',
    href: '/importar-nfe',
    icon: <Landmark size={18} />,
  },
  {
    id: 'demand-forecast',
    title: 'Previsão de Demanda',
    description: 'Previsão de demanda por produto, com sazonalidade.',
    evidence:
      'Demonstração: 80 previsões inseridas por migração em 11/10 (10 produtos); nenhuma rotina as atualiza; sazonalidade e correlações vazias. A tela mostra o aviso de dados de demonstração.',
    category: 'Inteligência',
    priority: 'low',
    status: 'partial',
    effort: '—',
    href: '/previsao-demanda',
    icon: <Gauge size={18} />,
  },
  {
    id: 'crowdsourcing',
    title: 'Preços Colaborativos',
    description: 'Usuários reportam preços vistos em loja, com votação e moderação.',
    evidence: 'Implementado, mas sem uso: 0 reportes em produção.',
    category: 'Ferramentas',
    priority: 'low',
    status: 'to_test',
    effort: '—',
    href: '/crowdsourcing-precos',
    icon: <Users size={18} />,
  },
  {
    id: 'nfe-import',
    title: 'Importar Notas Fiscais (NF-e, NFC-e, CF-e SAT; XML e PDF)',
    description:
      'Importa itens de notas fiscais para comparar o que o usuário pagou com o mercado.',
    evidence:
      'Reescrito em 04/12 (biblioteca src/lib/fiscal, 36 testes com notas fictícias): lê NF-e 55, NFC-e 65 (inclui a de SP) e CF-e SAT 59 em XML, e PDF com texto selecionável (heurístico, sempre com conferência); recusa cancelada/denegada/evento; bloqueia nota repetida; chave de acesso validada (CNPJ alfanumérico incluso); não lê nem guarda o CPF/nome do consumidor. Aguarda aplicar a migração 20261204160000 e testar com uma nota real sua. Não cobre NFS-e (serviço) nem consulta por QR code.',
    category: 'Ferramentas',
    priority: 'low',
    status: 'to_test',
    effort: '—',
    href: '/importar-nfe',
    icon: <FileInput size={18} />,
  },
  {
    id: 'catalog-prices',
    title: 'Catálogo e Coleta Diária de Preços',
    description: 'Descoberta do catálogo das redes (VTEX) e coleta diária de preços em 20 lotes.',
    evidence:
      'Rodando: 20 lotes por dia, ~4,6 mil preços de 10 redes em 02/12. Só 11 redes têm catálogo acessível.',
    category: 'Operações',
    priority: 'high',
    status: 'done',
    effort: '—',
    icon: <Sparkles size={18} />,
  },
  {
    id: 'inflation-by-chain',
    title: 'Inflação por Rede (coleta + notas fiscais)',
    description:
      'Índices de inflação por rede em janelas diária (média móvel de 7 dias), semanal, quinzenal, mensal, trimestral, semestral e anual. Método: mesmo produto (EAN ou código) comparado entre períodos, média geométrica (Jevons) das variações com média aparada, encadeada. Dois índices separados, coleta nos sites e notas fiscais, comparados entre si como validação, nunca fundidos num número só.',
    evidence:
      'Proposta de 06/12/2026, ainda não iniciada. Dados medidos: coleta tem 37 dias (31/10 a 06/12), 11 redes, 2.617 séries (2.248 com 2+ dias, 508 com 7+, 334 com 30+); notas vão de 08/01 a 01/12, 5 emitentes, 17 dias de compra, e só 18% dos produtos do Tauste (6% Coop e Pão de Açúcar) aparecem em 2+ meses. Hoje a cesta guarda só o último preço. Viabilidade por janela: diária só coleta (média móvel); semanal e quinzenal coleta; mensal coleta e notas comparadas; trimestral notas (coleta ainda sem 3 meses); semestral e anual só notas (coleta chega lá em meados de 2027). Plano: (1) tabela única de observações (produto, rede, data, preço, unidade, fonte) com carga das notas e da coleta; (2) funções de índice com mínimo de produtos comparáveis (ex.: 10, abaixo disso "dados insuficientes") e média aparada; (3) tela por rede com janela, índice, nº de produtos e bandeira de confiança; (4) testes fictícios e conferência com as notas reais. Rotular como índice da cesta observada, não inflação do Brasil; comparar com IPCA de alimentação do IBGE só como referência. Pede notas contínuas do ano todo e de compras recorrentes (arroz, leite, café, óleo, pão).',
    category: 'Inteligência',
    priority: 'high',
    status: 'pending',
    effort: '7d',
    icon: <TrendingUp size={18} />,
  },
  {
    id: 'spending-by-cpf',
    title: 'Gastos em Supermercado (mensal e anual, por rede, frequência e categoria)',
    description:
      'Visão MENSAL: quanto foi gasto em cada supermercado e a frequência de compras, mês a mês. Visão ANUAL: quanto foi gasto por categoria de produto (hortifrúti, carnes, laticínios, mercearia, bebidas, limpeza etc.) e, quando houver dados, quanto cada categoria inflacionou no período (índice de vendas repetidas por categoria, em % e em R$ a mais pagos pela mesma cesta).',
    evidence:
      'ENTREGUE em 06/12/2026 em /meus-gastos (por usuário logado, opção A; CPF nunca gravado): gasto mensal por rede com nº de compras, gasto anual por categoria (capítulo do NCM; nome do produto em notas de PDF) e inflação por categoria (vendas repetidas) com efeito em R$; migrações 20261206170000/180000, funções SECURITY INVOKER com filtro user_id = auth.uid() (outro usuário recebe 0 linhas, testado). Limites: categoria com poucos pares fica "dados insuficientes"; gasto por categoria soma itens e pode passar do pago quando há desconto no total. DECISÃO DO DONO (06/12/2026): opção A. Os gastos são por USUÁRIO LOGADO, cada pessoa vê só os próprios, e o CPF continua nunca sendo gravado; sem hash de CPF e sem perfil por CPF. Itens abaixo sobre CPF ficam como justificativa. Não existe. Pedido original: por CPF. BLOQUEADO por decisão de privacidade: o CPF do consumidor é lido do XML/PDF só para ser descartado e nunca é gravado (regra do projeto e LGPD, Lei 13.709/2018); agrupar gastos por CPF cria perfil de consumo de pessoa identificável (hábitos, saúde, renda) e exige base legal, finalidade, minimização, consentimento explícito e direitos de acesso, correção e exclusão. Opções: (A) por USUÁRIO LOGADO, sem gravar CPF (cada pessoa vê só os próprios gastos; as notas já têm user_id e RLS por dono; recomendado); (B) CPF pseudonimizado (hash com sal e segredo no servidor, nunca o CPF aberto) só com consentimento por escrito e tela para o titular ver e apagar; (C) agregado sem identificação. Cálculos pedidos: (1) mensal por rede = soma do valor pago dos itens (valor_total_item menos valor_desconto, ou o total da nota) agrupada por emitente e mês; frequência = nº de notas distintas por rede e mês (e dias com compra), mês a mês; (2) anual por categoria = soma por categoria no ano, com participação no total; (3) inflação por categoria = índice de vendas repetidas (src/lib/inflation/repeatSales.ts) calculado separadamente para os produtos de cada categoria, com erro-padrão e bandeira de confiança; categoria sem pares suficientes mostra "dados insuficientes", nunca um número solto; o efeito em R$ = gasto da categoria × variação do índice. Dados existentes: nfe_product_prices tem valor_total_item, valor_desconto, NCM, unidade e data; falta a categoria (mapear NCM e nome do produto para as categorias do catálogo) e deduplicar notas pela chave de acesso. Entrega prevista: tabela mensal por usuário, rede e categoria; tela com gráfico por mês (gasto e nº de compras por rede) e quadro anual por categoria com inflação; exportação CSV/PDF do próprio usuário; testes com notas fictícias.',
    category: 'Ferramentas',
    priority: 'medium',
    status: 'done',
    effort: '—',
    href: '/meus-gastos',
    icon: <ShoppingBasket size={18} />,
  },
  {
    id: 'segments-pharmacy-stage1',
    title: 'Segmentos de mercado e Farmácia (etapa 1)',
    description:
      'Notas classificadas por segmento (supermercado, farmácia, outros) com regras em dados; gastos por segmento em /meus-gastos; farmácia sensível e isolada dos agregados compartilhados; base de casas, pessoas e consentimentos.',
    evidence:
      'ENTREGUE em 09/12/2026: 12 migrações 20261208*, aplicadas em produção; segments_acceptance.sql e bloco 12 do rls_guardrails verdes; E2E 83 testes. Vazamento de 70 linhas de farmácia em price_observations achado e limpo. Em aberto para o dono: nota sem person_id segue o importador (mudança de casa altera a soma da nova casa); 8 notas legadas sugeridas como outros.',
    category: 'Ferramentas',
    priority: 'medium',
    status: 'done',
    effort: '—',
    href: '/meus-gastos',
    icon: <ShoppingBasket size={18} />,
  },
  {
    id: 'segments-households-ui',
    title: 'Telas da casa (Segmentos, etapa 1b)',
    description:
      'Telas para convidar pessoas, listar membros, gerir consentimentos e alternar a soma da casa em /meus-gastos. O banco e as RPCs já existem.',
    evidence:
      'Não iniciada. RPC my_spending_* já aceita p_scope = casa, mas há decisões e correções pendentes antes de liberar: ver docs/superpowers/specs/2026-12-09-etapa-1b-checklist.md.',
    category: 'Ferramentas',
    priority: 'medium',
    status: 'pending',
    effort: '5d',
    icon: <ShoppingBasket size={18} />,
  },
  {
    id: 'pharmacy-cmed-savings',
    title: 'Farmácia: economia genérica via CMED (etapa 2)',
    description:
      'Comparar medicamentos de marca com genéricos usando a tabela CMED e estimar economia.',
    evidence:
      'Não iniciada. Depende da etapa 1 (segmento farmácia e itens NCM 3003 a 3006 já classificados).',
    category: 'Ferramentas',
    priority: 'medium',
    status: 'pending',
    effort: '5d',
    icon: <ShoppingBasket size={18} />,
  },
  {
    id: 'pharmacy-pmc-ceiling',
    title: 'Farmácia: preço teto PMC (etapa 3)',
    description:
      'Mostrar o preço máximo ao consumidor (PMC) e sinalizar compras acima do teto. Índice de preços de farmácia só com consentimento e anonimização (mensal, mínimo de 5 pessoas distintas).',
    evidence:
      'Não iniciada. Exige consentimento por pessoa e agregação anônima antes de qualquer índice compartilhado.',
    category: 'Ferramentas',
    priority: 'medium',
    status: 'pending',
    effort: '5d',
    icon: <ShoppingBasket size={18} />,
  },
];

const STATUS_ORDER: FeatureStatus[] = [
  'pending',
  'in_progress',
  'to_test',
  'partial',
  'done',
  'blocked',
];

const STATUS_CONFIG: Record<
  FeatureStatus,
  { label: string; icon: React.ReactNode; color: string; bg: string }
> = {
  done: {
    label: 'Concluído',
    icon: <CheckCircle2 size={14} />,
    color: 'text-success',
    bg: 'bg-success/10',
  },
  partial: {
    label: 'Parcial',
    icon: <CircleDot size={14} />,
    color: 'text-warning',
    bg: 'bg-warning/10',
  },
  in_progress: {
    label: 'Em andamento',
    icon: <PlayCircle size={14} />,
    color: 'text-primary',
    bg: 'bg-primary/10',
  },
  to_test: {
    label: 'A testar',
    icon: <FlaskConical size={14} />,
    color: 'text-info',
    bg: 'bg-info/10',
  },
  pending: {
    label: 'Pendente',
    icon: <Circle size={14} />,
    color: 'text-muted-foreground',
    bg: 'bg-muted',
  },
  blocked: {
    label: 'Bloqueado',
    icon: <Pause size={14} />,
    color: 'text-danger',
    bg: 'bg-danger/10',
  },
};

const PRIORITY_CONFIG: Record<FeaturePriority, { label: string; color: string }> = {
  high: { label: 'Alta', color: 'text-danger' },
  medium: { label: 'Média', color: 'text-warning' },
  low: { label: 'Baixa', color: 'text-muted-foreground' },
};

const CATEGORIES = ['Todos', 'Inteligência', 'Notificações', 'Ferramentas', 'Operações'];

export default function BacklogPage() {
  const supabase = createClient();
  const { isMasterAdmin } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [features, setFeatures] = useState<BacklogFeature[]>(FEATURES);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  // Status chosen by an admin (feature_backlog_status) overrides the default written in the code.
  const loadStatuses = useCallback(async () => {
    const { data, error } = await supabase
      .from('feature_backlog_status')
      .select('feature_id, status');
    if (error) {
      setPersisted(false);
      return;
    }
    setPersisted(true);
    const byId = new Map(
      (data ?? []).map((r) => [r.feature_id as string, r.status as FeatureStatus])
    );
    setFeatures(FEATURES.map((f) => (byId.has(f.id) ? { ...f, status: byId.get(f.id)! } : f)));
  }, [supabase]);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  const filtered =
    selectedCategory === 'Todos'
      ? features
      : features.filter((f) => f.category === selectedCategory);

  const stats = {
    total: features.length,
    done: features.filter((f) => f.status === 'done').length,
    partial: features.filter((f) => f.status === 'partial').length,
    in_progress: features.filter((f) => f.status === 'in_progress').length,
  };

  const cycleStatus = async (id: string) => {
    if (!isMasterAdmin) return;
    const current = features.find((f) => f.id === id);
    if (!current) return;
    const next = STATUS_ORDER[(STATUS_ORDER.indexOf(current.status) + 1) % STATUS_ORDER.length];
    // optimistic update, rolled back if the database refuses
    setFeatures((prev) => prev.map((f) => (f.id === id ? { ...f, status: next } : f)));
    const { error } = await supabase
      .from('feature_backlog_status')
      .upsert({ feature_id: id, status: next, updated_at: new Date().toISOString() });
    if (error) {
      setFeatures((prev) => prev.map((f) => (f.id === id ? { ...f, status: current.status } : f)));
      toast.error(`Não foi possível salvar o status: ${error.message}`);
    }
  };

  return (
    <RoleGuard minRole="master_admin">
      <AppLayout>
        <div className="p-6 max-w-5xl mx-auto space-y-6">
          <OperationalWarnings />

          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Layers size={22} className="text-primary" />
                <h1 className="page-title">Backlog de Funcionalidades</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                {stats.total} funcionalidades · {stats.done} concluídas · {stats.partial} parciais ·{' '}
                {stats.in_progress} em andamento
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-lg">
              <Clock size={13} />
              <span>
                {persisted === false
                  ? 'Status só neste navegador (aplique a migração para gravar)'
                  : 'Clique no status para avançar (fica salvo)'}
              </span>
            </div>
          </div>

          {/* Progress bar */}
          <div className="card p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-foreground">Progresso geral</span>
              <span className="text-sm font-bold text-primary">
                {Math.round((stats.done / stats.total) * 100)}%
              </span>
            </div>
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-500"
                style={{ width: `${(stats.done / stats.total) * 100}%` }}
              />
            </div>
            <div className="flex items-center gap-4 mt-3 flex-wrap">
              {STATUS_ORDER.map((key) => {
                const cfg = STATUS_CONFIG[key];
                const count = features.filter((f) => f.status === key).length;
                return (
                  <div key={key} className="flex items-center gap-1.5">
                    <span className={cfg.color}>{cfg.icon}</span>
                    <span className="text-xs text-muted-foreground">
                      {cfg.label}: <strong className="text-foreground">{count}</strong>
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              <strong>Concluído</strong> = a cadeia inteira funciona (dado real entra, algo processa
              e o usuário vê o resultado). <strong>Parcial</strong> = falta parte dessa cadeia.{' '}
              <strong>A testar</strong> = existe, mas ainda não foi verificado.
            </p>
          </div>

          {/* Category filter */}
          <div className="flex items-center gap-2 flex-wrap">
            {CATEGORIES.map((cat) => (
              <button
                aria-pressed={selectedCategory === cat}
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                  selectedCategory === cat
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Feature list */}
          <div className="space-y-2">
            {filtered.map((feature, idx) => {
              const statusCfg = STATUS_CONFIG[feature.status];
              const priorityCfg = PRIORITY_CONFIG[feature.priority];
              return (
                <div
                  key={feature.id}
                  className="card p-4 flex items-start gap-4 hover:shadow-md transition-shadow duration-150"
                >
                  {/* Index */}
                  <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-xs font-bold text-muted-foreground">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>

                  {/* Icon */}
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 text-primary mt-0.5">
                    {feature.icon}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                      <span className="text-sm font-semibold text-foreground">{feature.title}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {feature.category}
                      </span>
                      <span className={`text-xs font-medium ${priorityCfg.color}`}>
                        ● {priorityCfg.label}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {feature.description}
                    </p>
                    <p className="text-xs text-foreground/80 leading-relaxed mt-1.5">
                      <strong>Verificado:</strong> {feature.evidence}
                    </p>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock size={11} /> Esforço: {feature.effort}
                      </span>
                    </div>
                  </div>

                  {/* Status + action */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => void cycleStatus(feature.id)}
                      disabled={!isMasterAdmin}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 hover:opacity-80 ${statusCfg.bg} ${statusCfg.color}`}
                    >
                      {statusCfg.icon}
                      {statusCfg.label}
                    </button>
                    {feature.href && feature.status !== 'pending' && (
                      <Link
                        href={feature.href}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-primary/10 text-primary hover:bg-primary/20 transition-colors duration-150"
                      >
                        Abrir <ChevronRight size={12} />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </AppLayout>
    </RoleGuard>
  );
}

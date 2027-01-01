'use client';

import React from 'react';
import AppLayout from '@/components/AppLayout';

export default function ManualTecnicoPage() {
  const handlePrint = () => {
    const content = document.querySelector('.manual-content');
    if (!content) {
      window.print();
      return;
    }

    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow?.document?.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Manual Técnico — PrecoBR</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
    *, *::before, *::after { box-sizing: border-box; }
    :root {
      --background: #F8FAFC; --foreground: #0F172A; --primary: #0F4C81;
      --primary-foreground: #FFFFFF; --muted: #F1F5F9; --muted-foreground: #64748B;
      --card: #FFFFFF; --border: #E2E8F0;
    }
    body { font-family: 'Plus Jakarta Sans', sans-serif; background: #fff; color: #0F172A; margin: 0; padding: 0; font-size: 11pt; }
    .manual-content { max-width: 900px; margin: 0 auto; padding: 24pt 32pt; }
    h1 { font-size: 2.5rem; font-weight: 800; color: #0F4C81; }
    h2 { font-size: 1.4rem; font-weight: 700; color: #0F4C81; border-bottom: 1px solid #E2E8F0; padding-bottom: 8px; margin-bottom: 16px; }
    h3 { font-size: 1rem; font-weight: 600; margin-bottom: 10px; }
    p, li { font-size: 0.85rem; color: #64748B; line-height: 1.6; }
    ul, ol { padding-left: 20px; }
    pre { background: #F1F5F9; border-radius: 8px; padding: 16px; font-size: 0.7rem; white-space: pre-wrap; word-break: break-word; overflow: visible; }
    table { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
    th { background: #F1F5F9; text-align: left; padding: 8px 12px; font-weight: 600; border: 1px solid #E2E8F0; }
    td { padding: 8px 12px; border: 1px solid #E2E8F0; color: #64748B; }
    tr:nth-child(even) td { background: #F8FAFC; }
    .bg-muted { background: #F1F5F9; }
    .bg-primary { background: #0F4C81; color: #fff; }
    .text-primary { color: #0F4C81; }
    .text-muted-foreground { color: #64748B; }
    .rounded-xl { border-radius: 12px; }
    .rounded-lg { border-radius: 8px; }
    .rounded-full { border-radius: 9999px; }
    .p-6 { padding: 24px; }
    .p-4 { padding: 16px; }
    .p-3 { padding: 12px; }
    .mb-12 { margin-bottom: 48px; }
    .mb-6 { margin-bottom: 24px; }
    .mb-4 { margin-bottom: 16px; }
    .mb-3 { margin-bottom: 12px; }
    .font-mono { font-family: monospace; }
    .font-semibold { font-weight: 600; }
    .font-bold { font-weight: 700; }
    .font-extrabold { font-weight: 800; }
    .text-center { text-align: center; }
    .text-5xl { font-size: 2.5rem; }
    .text-2xl { font-size: 1.4rem; }
    .text-lg { font-size: 1.1rem; }
    .text-sm { font-size: 0.85rem; }
    .text-xs { font-size: 0.75rem; }
    .grid { display: grid; }
    .grid-cols-2 { grid-template-columns: repeat(2, 1fr); }
    .grid-cols-3 { grid-template-columns: repeat(3, 1fr); }
    .gap-4 { gap: 16px; }
    .gap-2 { gap: 8px; }
    .border { border: 1px solid #E2E8F0; }
    .border-b { border-bottom: 1px solid #E2E8F0; }
    .border-b-2 { border-bottom: 2px solid #E2E8F0; }
    .border-border { border-color: #E2E8F0; }
    .overflow-x-auto { overflow: visible; }
    .space-y-2 > * + * { margin-top: 8px; }
    .space-y-3 > * + * { margin-top: 12px; }
    .space-y-4 > * + * { margin-top: 16px; }
    .list-disc { list-style-type: disc; }
    .pl-5 { padding-left: 20px; }
    .leading-relaxed { line-height: 1.7; }
    .inline-block { display: inline-block; }
    .uppercase { text-transform: uppercase; }
    .tracking-widest { letter-spacing: 0.1em; }
    .pb-16 { padding-bottom: 64px; }
    .pb-2 { padding-bottom: 8px; }
    .mb-16 { margin-bottom: 64px; }
    .mb-8 { margin-bottom: 32px; }
    .mb-2 { margin-bottom: 8px; }
    .max-w-md { max-width: 28rem; }
    .mx-auto { margin-left: auto; margin-right: auto; }
    .text-left { text-align: left; }
    .w-6 { width: 24px; }
    .flex { display: flex; }
    .gap-3 { gap: 12px; }
    .items-start { align-items: flex-start; }
    .mt-0\\.5 { margin-top: 2px; }
    .text-green-500 { color: #22c55e; }
    .text-red-500 { color: #ef4444; }
    .text-blue-500 { color: #3b82f6; }
    .text-amber-700 { color: #b45309; }
    .bg-amber-500\\/10 { background: #fffbeb; }
    .border-amber-500\\/30 { border-color: #fcd34d; }
    .bg-red-500\\/10 { background: #fef2f2; }
    .text-red-600 { color: #dc2626; }
    .bg-blue-500\\/10 { background: #eff6ff; }
    .text-blue-600 { color: #2563eb; }
    .px-6 { padding-left: 24px; padding-right: 24px; }
    .py-2 { padding-top: 8px; padding-bottom: 8px; }
    .px-3 { padding-left: 12px; padding-right: 12px; }
    .py-1 { padding-top: 4px; padding-bottom: 4px; }
    .px-2 { padding-left: 8px; padding-right: 8px; }
    .py-0\\.5 { padding-top: 2px; padding-bottom: 2px; }
    .rounded { border-radius: 4px; }
    .p-5 { padding: 20px; }
    .p-2 { padding: 8px; }
    .break-all { word-break: break-all; }
    section { margin-bottom: 48px; page-break-inside: avoid; }
    .print-page-break { page-break-before: always; }
    tr { page-break-inside: avoid; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    @page { size: A4; margin: 20mm 15mm; }
  </style>
</head>
<body>
  ${content?.outerHTML}
</body>
</html>`);
    printWindow?.document?.close();
    printWindow?.focus();
    setTimeout(() => {
      printWindow?.print();
    }, 800);
  };

  return (
    <AppLayout>
      <div className="no-print sticky top-14 z-20 flex justify-end px-8 py-3 bg-background border-b border-border">
        <button
          onClick={handlePrint}
          className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2 rounded-lg font-semibold text-sm hover:opacity-90 transition-opacity shadow"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Baixar PDF
        </button>
      </div>

      <div className="manual-content max-w-5xl mx-auto px-8 py-10 text-foreground">
        {/* Cover */}
        <div className="print-page-break text-center mb-16 pb-16 border-b-2 border-border">
          <div className="inline-block bg-primary text-primary-foreground px-6 py-2 rounded-full text-sm font-bold mb-6 uppercase tracking-widest">
            Confidencial — Uso Interno
          </div>
          <h1 className="text-5xl font-extrabold text-primary mb-4">PrecoBR</h1>
          <h2 className="text-2xl font-semibold text-muted-foreground mb-2">
            Manual Técnico do Sistema
          </h2>
          <p className="text-muted-foreground text-base mb-2">Versão 2.1 — Outubro 2026</p>
          <p className="text-xs text-muted-foreground mb-8">
            Atualizado automaticamente a cada 3 novas funcionalidades
          </p>
          <div className="grid grid-cols-2 gap-4 max-w-md mx-auto text-left text-sm">
            <div className="bg-muted rounded-lg p-4">
              <p className="font-semibold text-foreground">Framework</p>
              <p className="text-muted-foreground">Next.js 15 + TypeScript</p>
            </div>
            <div className="bg-muted rounded-lg p-4">
              <p className="font-semibold text-foreground">Backend</p>
              <p className="text-muted-foreground">Supabase (PostgreSQL)</p>
            </div>
            <div className="bg-muted rounded-lg p-4">
              <p className="font-semibold text-foreground">Hospedagem</p>
              <p className="text-muted-foreground">Rocket.new / Vercel</p>
            </div>
            <div className="bg-muted rounded-lg p-4">
              <p className="font-semibold text-foreground">URL de Produção</p>
              <p className="text-muted-foreground text-xs break-all">
                precobr1178.builtwithrocket.new
              </p>
            </div>
          </div>
        </div>

        {/* Table of Contents */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            Sumário
          </h2>
          <ol className="space-y-2 text-sm text-muted-foreground">
            {[
              ['1', 'Visão Geral da Arquitetura'],
              ['2', 'Stack Tecnológico'],
              ['3', 'Estrutura de Arquivos do Projeto'],
              ['4', 'Esquema do Banco de Dados'],
              ['5', 'Row Level Security (RLS) e Controle de Acesso'],
              ['6', 'Sistema de Autenticação e RBAC'],
              ['7', 'Edge Functions (Supabase)'],
              ['8', 'Serviços e Camada de Dados'],
              ['9', 'Componentes Principais'],
              ['10', 'Sistema de Alertas e Notificações'],
              ['11', 'Integrações Externas'],
              ['12', 'Variáveis de Ambiente'],
              ['13', 'Migrações do Banco de Dados'],
              ['14', 'Performance e Índices'],
              ['15', 'Segurança'],
              ['16', 'Implantação e DevOps'],
              ['17', '★ NOVO — Instalação e Setup Completo'],
              ['18', '★ NOVO — Novas Edge Functions (v2.0)'],
              ['19', '★ NOVO — Novas Tabelas do Banco (v2.0)'],
              ['20', '★ NOVO — API Pública REST'],
              ['21', '★ NOVO — Hooks e Contextos Adicionais'],
              ['22', '★ NOVO — Troubleshooting e Diagnóstico'],
              ['23', '★ NOVO — Portão de Assinaturas (Subscription Gate)'],
              ['24', '★ NOVO — Alertas de Pico de Preço: Arquitetura Técnica'],
              ['25', '★ NOVO — Agendamento de Varreduras Regionais: Implementação'],
              ['26', '★ NOVO — Inventário de Redes Regionais: Schema e API'],
              ['27', '★ NOVO — Monitor de Varreduras Admin: Arquitetura'],
              ['28', '★ NOVO — Middleware de Proteção de Rotas'],
              ['29', '★ NOVO — API notify-scan-failure'],
              ['30', '★ NOVO — Migração de Dados Regionais (Outras Regiões)'],
              ['31', '★ NOVO — Monitor de Produtos: Implementação Técnica'],
              ['32', '★ NOVO — Biblioteca Fiscal (importação de notas)'],
              ['33', '★ NOVO — Reforma Tributária (CBS, IBS, IS)'],
              ['34', '★ NOVO — Detecção de Anomalias (robust z-score)'],
              ['35', '★ NOVO — Trava de Chaves e Limites da API (api_gate)'],
              ['36', '★ NOVO — Rotinas de Recálculo (pg_cron) e Dados Derivados'],
              ['37', '★ NOVO — Verificação, CI e Procedimento de Entrega'],
              ['38', '★ NOVO — Exportação Agendada (Edge Function send-scheduled-exports)'],
              ['39', '★ NOVO — Segmentos de mercado e Farmácia (etapa 1)'],
              ['40', '★ NOVO — Catálogo real (ponte), arquivamento e índice robusto'],
            ]?.map(([n, t]) => (
              <li key={n} className="flex gap-3">
                <span
                  className={`font-bold w-6 ${t?.startsWith('★') ? 'text-green-500' : 'text-primary'}`}
                >
                  {n}.
                </span>
                <span className={t?.startsWith('★') ? 'text-foreground font-medium' : ''}>{t}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Section 1 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            1. Visão Geral da Arquitetura
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O PrecoBR é uma plataforma de monitoramento de preços de supermercados em tempo real,
            desenvolvida para rastrear, analisar e alertar sobre variações de preços em{' '}
            <strong>80+ redes varejistas</strong> brasileiras cobrindo todas as 5 regiões do Brasil.
            A arquitetura segue o padrão <strong>JAMstack</strong> com renderização híbrida (SSR +
            CSR) via Next.js 15 App Router.
          </p>
          <div className="bg-muted rounded-xl p-6 mb-6 font-mono text-xs leading-relaxed overflow-x-auto">
            <pre>{`┌─────────────────────────────────────────────────────────┐
│                    CLIENTE (Browser)                     │
│  Next.js 15 App Router · React 19 · Tailwind CSS v3     │
│  TypeScript · Recharts · Heroicons                       │
└──────────────────────┬──────────────────────────────────┘
                       │ HTTPS
┌──────────────────────▼──────────────────────────────────┐
│                  SUPABASE BACKEND                        │
│  ┌─────────────────┐  ┌──────────────────────────────┐  │
│  │  PostgreSQL DB  │  │     Edge Functions (Deno)    │  │
│  │  (30+ tabelas)  │  │  weekly-price-scan           │  │
│  │  RLS habilitado │  │  daily-price-scan            │  │
│  └────────┬────────┘  │  send-price-alert-email      │  │
│           │ Realtime  │  send-weekly-summary         │  │
│  ┌────────▼────────┐  │  admin-manage-users          │  │
│  │  Auth (JWT)     │  └──────────────┬───────────────┘  │
│  │  user_profiles  │                 │                   │
│  └─────────────────┘  ┌─────────────▼───────────────┐  │
│                        │  pg_cron (agendamento)       │  │
│                        │  Varredura semanal + diária  │  │
│                        └─────────────────────────────┘  │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│              INTEGRAÇÕES EXTERNAS                        │
│  Resend (email) · Sites das redes · Google Analytics    │
└─────────────────────────────────────────────────────────┘`}</pre>
          </div>
          <h3 className="text-lg font-semibold mb-3">Padrões Arquiteturais</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>App Router (Next.js 15):</strong> Roteamento baseado em sistema de arquivos
              com Server Components e Client Components.
            </li>
            <li>
              <strong>Client-Side Data Fetching:</strong> Todos os dados são buscados no cliente via{' '}
              <code>@supabase/supabase-js</code> com o cliente browser.
            </li>
            <li>
              <strong>Context API:</strong> AuthContext centraliza estado de autenticação e perfil
              do usuário.
            </li>
            <li>
              <strong>Realtime Subscriptions:</strong> Supabase Realtime para notificações toast em
              tempo real (alertas, scans, exports).
            </li>
            <li>
              <strong>RBAC:</strong> Controle de acesso baseado em roles (viewer, analyst, admin,
              master_admin) aplicado tanto no frontend quanto via RLS no banco.
            </li>
            <li>
              <strong>REST API Pública:</strong> Endpoints Next.js API Routes em{' '}
              <code>/api/v1/</code> para consumo externo.
            </li>
          </ul>
        </section>

        {/* Section 2 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            2. Stack Tecnológico
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Categoria
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tecnologia
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Versão
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Finalidade
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'Frontend',
                    'Next.js',
                    '15.x',
                    'Framework React com App Router, SSR/CSR híbrido',
                  ],
                  ['Frontend', 'React', '19.0.3', 'Biblioteca de UI, componentes, hooks'],
                  ['Frontend', 'TypeScript', '5.x', 'Tipagem estática, interfaces, type safety'],
                  [
                    'Estilização',
                    'Tailwind CSS',
                    '3.x',
                    'Utility-first CSS, design system customizado',
                  ],
                  [
                    'Gráficos',
                    'Recharts',
                    '2.15.2',
                    'Gráficos de linha, barras, área para dados de preços',
                  ],
                  ['Ícones', 'Heroicons / Lucide', '2.x', 'Ícones SVG para navegação e UI'],
                  [
                    'Backend',
                    'Supabase',
                    'Cloud',
                    'PostgreSQL, Auth, Realtime, Storage, Edge Functions',
                  ],
                  [
                    'Banco de Dados',
                    'PostgreSQL',
                    '15.x',
                    'Banco relacional com RLS, triggers, funções',
                  ],
                  ['Edge Functions', 'Deno', '1.x', 'Runtime para funções serverless no Supabase'],
                  [
                    'Email',
                    'Resend',
                    'API v1',
                    'Envio de emails transacionais (alertas, notificações, resumos)',
                  ],
                  [
                    'Agendamento',
                    'pg_cron',
                    'Extension',
                    'Cron jobs PostgreSQL para varreduras semanais e diárias',
                  ],
                  ['Analytics', 'Google Analytics', 'GA4', 'Rastreamento de uso e engajamento'],
                  [
                    'Fonte de Preços',
                    'Sites das próprias redes',
                    'HTTP',
                    'Preços lidos diretamente do catálogo online de cada rede (VTEX, Magento, HTML)',
                  ],
                ]?.map(([cat, tech, ver, desc], i) => (
                  <tr key={i} className={i % 2 === 0 ? 'bg-background' : 'bg-muted/30'}>
                    <td className="p-3 border border-border font-medium text-foreground">{cat}</td>
                    <td className="p-3 border border-border font-mono">{tech}</td>
                    <td className="p-3 border border-border">{ver}</td>
                    <td className="p-3 border border-border">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            3. Estrutura de Arquivos do Projeto
          </h2>
          <div className="bg-muted rounded-xl p-6 font-mono text-xs leading-relaxed overflow-x-auto">
            <pre>{`precobr/
├── public/
│   ├── assets/images/
│   │   ├── app_logo.png          # Logo da aplicação
│   │   └── no_image.png          # Placeholder de imagem
│   └── favicon.ico
├── src/
│   ├── app/                      # Next.js App Router
│   │   ├── layout.tsx            # Root layout (AuthProvider wrapper)
│   │   ├── page.tsx              # Dashboard principal (/)
│   │   ├── not-found.tsx         # Página 404
│   │   ├── login/                # Tela de login
│   │   ├── recuperar-senha/      # Recuperação de senha
│   │   ├── perfil/               # Perfil do usuário
│   │   ├── busca/                # Busca global
│   │   ├── cesta-basica/         # Cesta Básica DIEESE
│   │   ├── comparacao-ibge/      # Comparação com IPCA/IBGE
│   │   ├── marcas/               # Analytics por marca
│   │   ├── product-price-detail/ # Detalhe de produto
│   │   ├── variacao-geografica/  # Variação geográfica de preços
│   │   ├── elasticidade-precos/  # Elasticidade de preços
│   │   ├── previsao-precos/      # Previsão de preços
│   │   ├── inflacao-diaria/      # Inflação diária
│   │   ├── inflacao-por-rede/    # Índice por rede: price_index (Jevons) e vendas repetidas (admin)
│   │   ├── meus-gastos/          # Gastos do usuário por rede/mês/categoria (my_spending_*, SECURITY INVOKER)
│   │   ├── tendencias-publicas/  # Tendências públicas
│   │   ├── api-publica/          # Documentação da API pública
│   │   ├── alertas-preco/        # Gestão de alertas de preço
│   │   ├── alertas-disparados/   # Histórico de alertas disparados
│   │   ├── alertas/              # Painel de alertas
│   │   ├── configurar-alertas/   # Configuração de limiares
│   │   ├── watchlist/            # Lista de acompanhamento
│   │   ├── relatorios-salario/   # Relatórios de impacto salarial
│   │   ├── planejador-orcamento/ # Planejador de orçamento
│   │   ├── cesta-otimizada/      # Otimizador de cesta de compras
│   │   ├── anomalias/            # Detector de anomalias
│   │   ├── operacoes/            # Painel de operações
│   │   ├── monitor-scan/         # Monitor de varredura em tempo real
│   │   ├── scan-timeline/        # Timeline histórica de scans
│   │   ├── detector-duplicados/  # Detector de produtos duplicados
│   │   ├── trilha-auditoria/     # Audit trail de ações
│   │   ├── exportar-relatorios/  # Export CSV/JSON
│   │   ├── exportar-dashboard/   # Export do dashboard
│   │   ├── importar-nfe/         # Importação de notas (NF-e 55, NFC-e 65, CF-e SAT 59; XML/PDF)
│   │   ├── crowdsourcing-precos/ # Crowdsourcing de preços
│   │   ├── deteccao-cartel/      # Detecção de cartel
│   │   ├── score-competitividade/ # Score de competitividade
│   │   ├── analytics-regional/   # Analytics regional
│   │   ├── relatorio-mensal/     # Relatório mensal
│   │   ├── previsao-demanda/     # Previsão de demanda
│   │   ├── exportacao-agendada/  # Exportação agendada
│   │   ├── cobertura-atacado/    # Cobertura atacado
│   │   ├── api-planos/           # Planos de API
│   │   ├── curso/                # Curso
│   │   ├── minha-cesta/          # Minha cesta personalizada
│   │   ├── monitorar-produtos/   # Monitor de produtos com alertas
│   │   ├── painel-fornecedores/  # Painel de fornecedores
│   │   ├── admin-scan-config/    # Config de varredura (admin)
│   │   ├── admin/
│   │   │   ├── users/            # Gestão de usuários (admin)
│   │   │   ├── email-templates/  # Templates de email (admin)
│   │   │   ├── system-backup/    # Backup do sistema (admin)
│   │   │   ├── feature-engagement/ # Analytics de engajamento
│   │   │   ├── historico-sistema/  # Histórico do sistema
│   │   │   ├── backlog/          # Backlog de funcionalidades
│   │   │   ├── deploy-guide/     # Guia de deploy
│   │   │   └── gerenciar/        # Gerenciamento avançado
│   │   ├── api/
│   │   │   ├── v1/               # API REST pública
│   │   │   │   ├── products/     # GET /api/v1/products
│   │   │   │   ├── products/[id] # GET /api/v1/products/:id
│   │   │   │   ├── chains/       # GET /api/v1/chains
│   │   │   │   ├── basket/       # GET /api/v1/basket
│   │   │   │   └── price-trends/ # GET /api/v1/price-trends
│   │   │   └── trigger-scan/     # POST /api/trigger-scan
│   │   ├── auth/callback/        # OAuth callback route
│   │   └── components/           # Componentes do dashboard
│   ├── components/               # Componentes globais
│   │   ├── AppLayout.tsx         # Layout principal com sidebar
│   │   ├── Sidebar.tsx           # Navegação lateral
│   │   ├── NotificationsBell.tsx # Sino de notificações
│   │   ├── ToastNotifications.tsx # Toasts realtime
│   │   ├── RoleGuard.tsx         # Guard de autorização
│   │   └── ui/                   # Componentes UI base
│   ├── contexts/
│   │   └── AuthContext.tsx       # Contexto de autenticação
│   ├── hooks/                    # Custom React hooks
│   │   ├── useDashboardLayouts.ts
│   │   ├── useEngagementTracking.ts
│   │   ├── useRealtimeScanRefresh.ts
│   │   └── useRole.ts
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts         # Supabase browser client
│   │   │   └── server.ts         # Supabase server client
│   │   ├── services/
│   │   │   ├── dbService.ts      # Todas as queries ao banco
│   │   │   └── dashboardLayoutService.ts
│   │   ├── exportData.ts         # Utilitários de exportação
│   │   ├── featureEngagement.ts  # Rastreamento de engajamento
│   │   ├── emailNotifications.ts # Wrapper para Edge Function de email
│   │   ├── auditLogger.ts        # Logger de auditoria
│   │   ├── priceContext.ts       # Contexto de preços
│   │   └── mockData.ts           # Arquivo vazio (sem dados mock; pode ser removido)
│   └── styles/
│       ├── index.css             # CSS global (não editável)
│       └── tailwind.css          # Diretivas Tailwind + variáveis CSS
├── supabase/
│   ├── functions/
│   │   ├── weekly-price-scan/    # Edge Function de varredura semanal
│   │   ├── daily-price-scan/     # Edge Function de varredura diária
│   │   ├── send-price-alert-email/ # Edge Function de email de alerta
│   │   ├── send-weekly-summary/  # Edge Function de resumo semanal
│   │   └── admin-manage-users/   # Edge Function de gestão de usuários
│   └── migrations/               # 60+ arquivos de migração SQL
├── .env                          # Variáveis de ambiente
├── next.config.mjs               # Configuração Next.js
├── tailwind.config.js            # Configuração Tailwind
└── tsconfig.json                 # Configuração TypeScript`}</pre>
          </div>
        </section>

        {/* Section 4 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            4. Esquema do Banco de Dados
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            O banco de dados PostgreSQL contém 30+ tabelas organizadas em domínios funcionais. Todas
            as tabelas têm RLS habilitado.
          </p>

          {[
            {
              name: 'supermarket_chains',
              desc: 'Redes de supermercado monitoradas',
              cols: [
                ['id', 'TEXT PK', 'Identificador único (ex: chain-carrefour)'],
                ['name', 'TEXT NOT NULL', 'Nome completo da rede'],
                ['short_name', 'TEXT NOT NULL', 'Nome abreviado para exibição'],
                ['color', 'TEXT', 'Cor hex para badges e gráficos'],
                ['last_scan', 'TIMESTAMPTZ', 'Data/hora da última varredura'],
                ['scan_status', 'ENUM(success,warning,error)', 'Status da última varredura'],
                ['coverage_rate', 'NUMERIC(5,2)', 'Taxa de cobertura da varredura (%)'],
                ['enabled', 'BOOLEAN', 'Se a rede está ativa para varredura'],
              ],
            },
            {
              name: 'products',
              desc: 'Catálogo de produtos monitorados',
              cols: [
                ['id', 'TEXT PK', 'Identificador único (ex: prod-001)'],
                ['name', 'TEXT NOT NULL', 'Nome do produto'],
                ['brand', 'TEXT', 'Marca do produto'],
                ['category', 'TEXT', 'Categoria principal'],
                ['subcategory', 'TEXT', 'Subcategoria'],
                ['ean', 'TEXT', 'Código de barras EAN-13'],
                ['unit', 'TEXT', 'Unidade de medida (kg, L, un)'],
                ['product_status', 'ENUM(tracked,flagged,new,archived)', 'Status de monitoramento'],
                ['avg_price', 'NUMERIC(10,2)', 'Preço médio atual'],
                ['weekly_change', 'NUMERIC(6,2)', 'Variação semanal (%)'],
                ['monthly_change', 'NUMERIC(6,2)', 'Variação mensal (%)'],
                ['yearly_change', 'NUMERIC(6,2)', 'Variação anual (%)'],
                ['price_spread', 'NUMERIC(6,2)', 'Dispersão de preços (%)'],
              ],
            },
            {
              name: 'chain_prices',
              desc: 'Histórico de preços por produto e rede',
              cols: [
                ['id', 'UUID PK', 'Gerado automaticamente (gen_random_uuid())'],
                ['product_id', 'TEXT FK → products.id', 'Produto referenciado'],
                ['chain_id', 'TEXT FK → supermarket_chains.id', 'Rede referenciada'],
                ['price', 'NUMERIC(10,2) NOT NULL', 'Preço capturado'],
                ['in_stock', 'BOOLEAN', 'Disponibilidade em estoque'],
                ['price_change', 'NUMERIC(6,2)', 'Variação em relação ao scan anterior'],
                ['scanned_at', 'TIMESTAMPTZ', 'Data/hora da captura'],
              ],
            },
            {
              name: 'scan_runs',
              desc: 'Registro de execuções de varredura',
              cols: [
                ['id', 'TEXT PK', 'Identificador da execução'],
                ['run_date', 'DATE NOT NULL', 'Data da varredura'],
                ['chains_scanned', 'INTEGER', 'Número de redes varridas'],
                ['products_found', 'INTEGER', 'Total de produtos encontrados'],
                ['run_status', 'ENUM(running,completed,partial,failed)', 'Status da execução'],
                ['avg_inflation', 'NUMERIC(6,2)', 'Inflação média detectada (%)'],
              ],
            },
            {
              name: 'inflation_metrics',
              desc: 'Métricas semanais de inflação (método robusto robust_v1 desde 16/12/2026: mesmo item na mesma rede, saltos acima de 50% descartados, aparo de 10%, mínimo de 100 pares por rede; semana sem pares suficientes não tem linha)',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['week_date', 'DATE UNIQUE', 'Data da semana de referência'],
                ['week_label', 'TEXT', 'Rótulo para exibição (ex: 05/09)'],
                ['inflacao', 'NUMERIC(6,3)', 'Inflação PrecoBR calculada (%)'],
                ['ipca', 'NUMERIC(6,3)', 'IPCA oficial IBGE para comparação (%)'],
                ['produtos', 'INTEGER', 'Número de pares (mesmo item, mesma rede) na amostra'],
                ['computed_by', 'TEXT', 'Método que calculou a linha (robust_v1)'],
              ],
            },
            {
              name: 'price_alerts',
              desc: 'Alertas de preço configurados por usuários',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['product_id', 'TEXT FK → products.id', 'Produto monitorado'],
                ['chain_id', 'TEXT FK → supermarket_chains.id', 'Rede específica (opcional)'],
                ['threshold_pct', 'NUMERIC(6,2)', 'Limiar de variação (%)'],
                ['alert_status', 'ENUM(active,triggered,dismissed)', 'Status do alerta'],
              ],
            },
            {
              name: 'price_thresholds',
              desc: 'Limiares de preço configuráveis por produto ou categoria',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['label', 'TEXT NOT NULL', 'Nome descritivo do limiar'],
                ['target_type', 'TEXT CHECK(product,category)', 'Tipo de alvo'],
                ['threshold_type', 'TEXT CHECK(pct,brl)', 'Tipo de limiar: percentual ou valor R$'],
                ['threshold_value', 'NUMERIC(10,2)', 'Valor do limiar'],
                ['active', 'BOOLEAN', 'Se o limiar está ativo'],
              ],
            },
            {
              name: 'threshold_alerts',
              desc: 'Histórico de alertas disparados quando limiares são atingidos',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['threshold_id', 'UUID FK → price_thresholds.id', 'Limiar que foi atingido'],
                ['product_id', 'TEXT FK → products.id', 'Produto que disparou'],
                ['old_price', 'NUMERIC(10,2)', 'Preço anterior'],
                ['new_price', 'NUMERIC(10,2) NOT NULL', 'Novo preço'],
                ['change_pct', 'NUMERIC(6,2)', 'Variação percentual'],
                ['dismissed', 'BOOLEAN', 'Se foi dispensado pelo usuário'],
                ['triggered_at', 'TIMESTAMPTZ', 'Data/hora do disparo'],
              ],
            },
            {
              name: 'user_profiles',
              desc: 'Perfis de usuário com roles RBAC',
              cols: [
                ['id', 'UUID PK FK → auth.users.id', 'Vinculado ao usuário Supabase Auth'],
                ['email', 'TEXT UNIQUE NOT NULL', 'Email do usuário'],
                ['full_name', 'TEXT', 'Nome completo'],
                ['role', 'ENUM(viewer,analyst,admin)', 'Nível de acesso'],
                ['is_active', 'BOOLEAN', 'Se a conta está ativa'],
              ],
            },
            {
              name: 'watchlist',
              desc: 'Lista de acompanhamento de produtos por usuário',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['user_id', 'UUID FK → auth.users.id', 'Usuário dono da watchlist'],
                ['product_id', 'TEXT FK → products.id', 'Produto monitorado'],
                ['target_price', 'NUMERIC(10,2)', 'Preço-alvo para notificação (opcional)'],
                ['created_at', 'TIMESTAMPTZ', 'Data de adição à watchlist'],
              ],
            },
            {
              name: 'price_forecasts',
              desc: 'Previsões de preços calculadas por modelos estatísticos',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['product_id', 'TEXT FK → products.id', 'Produto previsto'],
                ['forecast_date', 'DATE NOT NULL', 'Data da previsão'],
                ['predicted_price', 'NUMERIC(10,2)', 'Preço previsto'],
                ['confidence_low', 'NUMERIC(10,2)', 'Limite inferior do intervalo de confiança'],
                ['confidence_high', 'NUMERIC(10,2)', 'Limite superior do intervalo de confiança'],
                ['model_type', 'TEXT', 'Tipo de modelo usado (linear, arima, etc.)'],
                ['created_at', 'TIMESTAMPTZ', 'Data de geração da previsão'],
              ],
            },
            {
              name: 'anomaly_detections',
              desc: 'Anomalias de preço detectadas automaticamente',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['product_id', 'TEXT FK → products.id', 'Produto com anomalia'],
                ['chain_id', 'TEXT FK → supermarket_chains.id', 'Rede onde ocorreu'],
                ['detected_price', 'NUMERIC(10,2)', 'Preço detectado como anômalo'],
                ['expected_price', 'NUMERIC(10,2)', 'Preço esperado pelo modelo'],
                ['deviation_stddev', 'NUMERIC(6,2)', 'Desvio em número de desvios padrão'],
                ['anomaly_type', 'TEXT', 'Tipo: spike, drop, outlier, trend_break'],
                ['severity', 'TEXT', 'Severidade: low, medium, high, critical'],
                ['detected_at', 'TIMESTAMPTZ', 'Data/hora da detecção'],
              ],
            },
            {
              name: 'duplicate_merge_decisions',
              desc: 'Decisões de resolução de produtos duplicados',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['product_id_a', 'TEXT FK → products.id', 'Primeiro produto do par'],
                ['product_id_b', 'TEXT FK → products.id', 'Segundo produto do par'],
                ['decision', 'TEXT CHECK(merge,keep_separate,ignore)', 'Decisão tomada'],
                ['primary_product_id', 'TEXT', 'Produto principal (se merge)'],
                ['decided_by', 'UUID FK → auth.users.id', 'Usuário que decidiu'],
                ['decided_at', 'TIMESTAMPTZ', 'Data/hora da decisão'],
              ],
            },
            {
              name: 'user_alert_settings',
              desc: 'Configurações personalizadas de alertas por usuário',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['user_id', 'UUID FK → auth.users.id', 'Usuário dono das configurações'],
                ['email_alerts_enabled', 'BOOLEAN', 'Receber alertas por email'],
                ['weekly_summary_enabled', 'BOOLEAN', 'Receber resumo semanal por email'],
                ['alert_frequency', 'TEXT', 'Frequência: immediate, daily, weekly'],
              ],
            },
            {
              name: 'dashboard_layouts',
              desc: 'Layouts personalizados de dashboard por usuário',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['user_id', 'UUID FK → auth.users.id', 'Usuário dono do layout'],
                ['name', 'TEXT NOT NULL', 'Nome do layout'],
                ['config', 'JSONB NOT NULL', 'Configuração: KPIs, gráficos, widgets visíveis'],
                ['is_default', 'BOOLEAN', 'Se é o layout padrão do usuário'],
              ],
            },
            {
              name: 'audit_logs',
              desc: 'Trilha de auditoria de todas as ações do sistema',
              cols: [
                ['id', 'UUID PK', 'Auto-gerado'],
                ['user_id', 'UUID FK → auth.users.id', 'Usuário que realizou a ação'],
                ['action', 'TEXT NOT NULL', 'Tipo de ação (CREATE, UPDATE, DELETE, LOGIN, etc.)'],
                ['resource_type', 'TEXT', 'Tipo de recurso afetado'],
                ['resource_id', 'TEXT', 'ID do recurso afetado'],
                ['details', 'JSONB', 'Detalhes adicionais da ação'],
                ['ip_address', 'TEXT', 'Endereço IP do usuário'],
                ['created_at', 'TIMESTAMPTZ', 'Data/hora da ação'],
              ],
            },
          ]?.map((table) => (
            <div key={table?.name} className="mb-8">
              <h3 className="text-base font-bold text-foreground mb-1 font-mono bg-muted inline-block px-3 py-1 rounded">
                {table?.name}
              </h3>
              <p className="text-sm text-muted-foreground mb-3">{table?.desc}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-muted/60">
                      <th scope="col" className="text-left p-2 font-semibold border border-border">
                        Coluna
                      </th>
                      <th scope="col" className="text-left p-2 font-semibold border border-border">
                        Tipo
                      </th>
                      <th scope="col" className="text-left p-2 font-semibold border border-border">
                        Descrição
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {table?.cols?.map(([col, type, desc], i) => (
                      <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                        <td className="p-2 border border-border font-mono text-primary">{col}</td>
                        <td className="p-2 border border-border font-mono text-muted-foreground">
                          {type}
                        </td>
                        <td className="p-2 border border-border text-muted-foreground">{desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>

        {/* Section 5 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            5. Row Level Security (RLS) e Controle de Acesso
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Todas as tabelas têm RLS habilitado. As políticas são definidas por tabela e operação.
          </p>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    SELECT
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    INSERT/UPDATE/DELETE
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Observação
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['supermarket_chains', 'Público', 'Público', 'Dados de referência'],
                  ['products', 'Público', 'Público', 'Catálogo de produtos'],
                  ['chain_prices', 'Público', 'Público', 'Histórico de preços'],
                  ['scan_runs', 'Público', 'Público', 'Logs de varredura'],
                  ['inflation_metrics', 'Público', 'Público', 'Métricas calculadas'],
                  ['price_alerts', 'Público', 'Público', 'Alertas de preço'],
                  ['price_thresholds', 'Público', 'Público', 'Limiares configurados'],
                  ['threshold_alerts', 'Público', 'Público', 'Alertas disparados'],
                  ['scan_config', 'Público', 'Público', 'Config de varredura'],
                  ['watchlist', 'Próprio usuário', 'Próprio usuário', 'Isolamento por user_id'],
                  ['price_forecasts', 'Público', 'service_role', 'Gerado pela Edge Function'],
                  [
                    'anomaly_detections',
                    'Analyst + Admin',
                    'service_role',
                    'Gerado pela Edge Function',
                  ],
                  [
                    'duplicate_merge_decisions',
                    'Analyst + Admin',
                    'Analyst + Admin',
                    'Decisões de merge',
                  ],
                  [
                    'user_alert_settings',
                    'Próprio usuário',
                    'Próprio usuário',
                    'Configurações pessoais',
                  ],
                  [
                    'user_profiles',
                    'Próprio perfil + Admin',
                    'Próprio perfil + Admin',
                    'RBAC aplicado',
                  ],
                  [
                    'dashboard_layouts',
                    'Próprio usuário',
                    'Próprio usuário',
                    'Isolamento por user_id',
                  ],
                  ['audit_logs', 'Analyst + Admin', 'service_role', 'Imutável para usuários'],
                ]?.map(([t, s, w, o], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-2 border border-border font-mono text-primary">{t}</td>
                    <td className="p-2 border border-border">{s}</td>
                    <td className="p-2 border border-border">{w}</td>
                    <td className="p-2 border border-border">{o}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Funções PostgreSQL de Suporte ao RBAC</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-4">
            <pre>{`-- Retorna o role do usuário atual
public.get_user_role() → TEXT

-- Verifica se usuário tem pelo menos o role mínimo
public.has_min_role(min_role TEXT) → BOOLEAN

-- Trigger: cria user_profile automaticamente no signup
public.handle_new_user() → TRIGGER (AFTER INSERT ON auth.users)

-- Trigger: atualiza updated_at automaticamente
public.set_updated_at() → TRIGGER (BEFORE UPDATE)`}</pre>
          </div>
        </section>

        {/* Section 6 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            6. Sistema de Autenticação e RBAC
          </h2>
          <h3 className="text-base font-semibold mb-3">
            AuthContext (src/contexts/AuthContext.tsx)
          </h3>
          <p className="text-sm text-muted-foreground mb-4">
            Contexto React global que gerencia sessão, perfil e permissões. Expõe:
          </p>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Propriedade/Método
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Tipo
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['user', 'any', 'Objeto do usuário Supabase Auth'],
                  ['session', 'any', 'Sessão JWT atual'],
                  ['loading', 'boolean', 'Estado de carregamento inicial'],
                  ['profile', 'UserProfile | null', 'Perfil completo do user_profiles'],
                  ['role', 'AppRole | null', 'Role atual: viewer | analyst | admin'],
                  ['isViewer', 'boolean', 'true para viewer, analyst e admin'],
                  ['isAnalyst', 'boolean', 'true para analyst e admin'],
                  ['isAdmin', 'boolean', 'true apenas para admin'],
                  ['canManageAlerts', 'boolean', 'Permissão para gerenciar alertas (analyst+)'],
                  ['canManageUsers', 'boolean', 'Permissão para gerenciar usuários (admin)'],
                  ['canExport', 'boolean', 'Permissão para exportar dados (admin)'],
                  ['signIn(email, password)', 'Promise', 'Login com email/senha'],
                  ['signOut()', 'Promise<void>', 'Logout e limpeza de sessão'],
                  ['refreshProfile()', 'Promise<void>', 'Recarrega perfil do banco'],
                ]?.map(([p, t, d], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-2 border border-border font-mono text-primary">{p}</td>
                    <td className="p-2 border border-border font-mono">{t}</td>
                    <td className="p-2 border border-border">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Hierarquia de Roles</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-4">
            <pre>{`viewer  ⊂  analyst  ⊂  admin  ⊂  master_admin
Fonte única: src/lib/routeAccess.ts (ROUTE_ACCESS)
  - menu lateral (Sidebar.canAccess)  - bloqueio por URL (middleware.ts)
  - tabelas do manual operacional     - teste: tests/routeAccess.test.ts
  - ajuda "?" de cada tela (PageHelp: "quem pode abrir"); textos em src/lib/pageHelp.ts,
    teste: tests/pageHelp.test.ts (toda página precisa de texto)
Perfil ainda não carregado = só o nível viewer. Rota fora da
tabela = viewer. Prefixo: a entrada mais específica vence.
Varredura manual (/api/trigger-scan, trigger-full-scan, stop-scans
e as 4 edge functions de scan via has_min_role): SÓ master_admin.
O admin NÃO dispara varredura; o cron usa o usuário de serviço.`}</pre>
          </div>
        </section>

        {/* Section 7 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            7. Edge Functions (Supabase)
          </h2>

          <h3 className="text-lg font-semibold mb-4">7.1 weekly-price-scan</h3>
          <p className="text-sm text-muted-foreground mb-3">
            <strong>Localização:</strong> <code>supabase/functions/weekly-price-scan/index.ts</code>
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            Edge Function principal responsável pela varredura semanal de preços. Executada via
            pg_cron toda quarta-feira às 02:00 UTC.
          </p>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`Fluxo de Execução:
1. Recebe trigger do pg_cron ou chamada manual HTTP POST
2. Busca redes habilitadas (enabled=true) e a configuração de loja
   de cada rede em chain_store_configs (URL, tipo de scraper, limites)
3. Para cada rede com site configurado, busca os preços direto no
   catálogo online da própria loja (VTEX, Magento, HTML/regex ou
   parser específico: Carrefour, Assaí, Pão de Açúcar)
   └── Redes sem site, bloqueadas ou sem resultado NÃO recebem preço:
       ficam sem dados e são registradas com aviso/erro
4. Não existe fallback simulado: sem preço real, nada é gravado
5. Insere/atualiza chain_prices (com a URL da página do produto)
6. Atualiza products.avg_price, weekly_change, etc. apenas para
   produtos que receberam preço real
7. Registra scan_runs e o resultado de cada rede em scan_chain_results
8. Verifica limiares (price_thresholds) e dispara threshold_alerts
9. Grava inflation_metrics e cesta_basica_chain_prices a partir
   dos preços reais coletados
10. Retorna JSON com estatísticas da execução (data_source: store-catalogs)`}</pre>
          </div>

          <h3 className="text-lg font-semibold mb-4">7.2 daily-price-scan</h3>
          <p className="text-sm text-muted-foreground mb-3">
            <strong>Localização:</strong> <code>supabase/functions/daily-price-scan/index.ts</code>
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            Edge Function para varredura diária em lotes. Divide o catálogo de produtos em fatias
            (chunks) e, a cada execução, lê os preços de uma fatia direto nos sites das redes
            habilitadas e com site configurado. Executada via pg_cron diariamente.
          </p>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`Diferenças em relação à varredura semanal:
- Processa uma fatia do catálogo por execução (run id daily-<data>-chunk<N>)
- Usa a mesma leitura direta dos sites das redes (sem preços simulados)
- Pagina a leitura de produtos (o PostgREST limita 1000 linhas por consulta)
- Grava inflation_metrics a cada chunk, apenas a partir de preços reais
- Limite de produtos por rede elevado e orçamento de tempo por execução,
  para encerrar com segurança antes do timeout da Edge Function
- Redes sem site, desativadas ou bloqueadas são ignoradas e registradas
  em scan_chain_results com aviso/erro

Agendamento: todo dia às 06:00 UTC (exceto quarta-feira)`}</pre>
          </div>

          <h3 className="text-lg font-semibold mb-4">
            7.2.1 Varredura Global (disparo manual completo)
          </h3>
          <p className="text-sm text-muted-foreground mb-3">
            <strong>Localização:</strong> <code>src/lib/services/globalScan.ts</code> e{' '}
            <code>src/app/api/trigger-full-scan/route.ts</code>
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            O botão <strong>&quot;Varredura Global&quot;</strong> (telas Gerenciar, Master Scan,
            Monitor de Varreduras e Scan Monitor) executa a varredura completa do catálogo em{' '}
            <strong>10 chunks sequenciais</strong>, orquestrados pelo navegador do administrador.
          </p>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`Fluxo da Varredura Global:
1. startAndRunGlobalScan() inicializa scan_progress (scan_id = 'latest')
   com o usuário admin autenticado (RLS)
2. Para cada chunk (1..10), o navegador chama a Edge Function
   daily-price-scan e AGUARDA a resposta real antes de seguir
3. O token de sessão é renovado automaticamente se estiver perto de expirar
4. O progresso exibido reflete chunks realmente concluídos
5. O botão "Parar" aborta a execução (AbortSignal) e marca a varredura
   como cancelada
6. Ao final, scan_progress e scan_runs são atualizados

Observação: uma varredura global legítima leva vários minutos.
Concluir em poucos segundos indica falha ou chunks ignorados.`}</pre>
          </div>

          <h3 className="text-lg font-semibold mb-4">7.3 send-price-alert-email</h3>
          <p className="text-sm text-muted-foreground mb-3">
            <strong>Localização:</strong>{' '}
            <code>supabase/functions/send-price-alert-email/index.ts</code>
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            Edge Function para envio de emails de alerta via Resend API. Suporta dois tipos de
            email: <code>threshold_breach</code> e <code>price_alert</code>.
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            Desde 01/01/2027 cada e-mail traz o link de cancelamento (<code>/cancelar-email</code>)
            e o cabeçalho <code>List-Unsubscribe</code>. A preferência fica em{' '}
            <code>alert_email_preferences</code> (padrão ligado: criar o limiar já é o pedido); a
            função consulta <code>alert_email_gate</code> antes de enviar e não envia a quem
            cancelou. O alerta continua aparecendo dentro do sistema.
          </p>

          <h3 className="text-lg font-semibold mb-4">7.4 send-weekly-summary</h3>
          <p className="text-sm text-muted-foreground mb-3">
            <strong>Localização:</strong>{' '}
            <code>supabase/functions/send-weekly-summary/index.ts</code>
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            Edge Function para envio do resumo semanal de preços por email. Desde 30/12/2026 só
            envia para quem se inscreveu em <code>weekly_email_subscriptions</code> (padrão
            desligado) e tem perfil pela função <code>can_receive_report</code>; o job{' '}
            <code>weekly-email-summary-monday</code> está desativado até a função ser reimplantada.
            Sem dados (altas, inflação, anomalias) nada é enviado. Cada e-mail leva o link{' '}
            <code>/cancelar-email?t=&lt;token&gt;</code> (RPC <code>email_unsubscribe</code>, uuid
            secreto, sem login) e os cabeçalhos <code>List-Unsubscribe</code> /{' '}
            <code>List-Unsubscribe-Post</code> (RFC 8058, POST em{' '}
            <code>/api/email/unsubscribe</code>). Corpo{' '}
            <code>
              {'{'}sendNow:true{'}'}
            </code>{' '}
            com o JWT do usuário envia só para ele (10 min entre envios). Regras comuns em{' '}
            <code>supabase/functions/_shared/emailConsent.ts</code>, também usadas por{' '}
            <code>send-monthly-report</code> e <code>send-scheduled-exports</code>.
          </p>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`Conteúdo do Resumo Semanal:
- Inflação da semana (PrecoBR vs IPCA)
- Top 5 produtos com maior alta
- Top 5 produtos com maior queda
- Rede mais barata da semana
- Alertas disparados na semana
- Link para o dashboard`}</pre>
          </div>

          <h3 className="text-lg font-semibold mb-4">7.5 admin-manage-users</h3>
          <p className="text-sm text-muted-foreground mb-3">
            <strong>Localização:</strong>{' '}
            <code>supabase/functions/admin-manage-users/index.ts</code>
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            Edge Function para operações administrativas de usuários que requerem{' '}
            <code>service_role</code>: criar usuários, alterar roles, ativar/desativar contas.
            Chamada pela tela <code>/admin/users</code>.
          </p>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-4">
            <pre>{`Operações suportadas:
- create_user: Cria usuário no Supabase Auth + user_profiles
- update_role: Altera role em user_profiles + raw_app_meta_data
- toggle_active: Ativa/desativa conta (is_active em user_profiles)
- invite_user: Envia email de convite via Supabase Auth Admin API

Autenticação: Requer JWT de usuário com role=admin`}</pre>
          </div>
        </section>

        {/* Section 8 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            8. Serviços e Camada de Dados
          </h2>
          <h3 className="text-base font-semibold mb-3">
            dbService.ts (src/lib/services/dbService.ts)
          </h3>
          <p className="text-sm text-muted-foreground mb-4">
            Módulo central de acesso ao banco. Todas as queries Supabase passam por este arquivo.
            Implementa tratamento de erros de schema e fallback gracioso.
          </p>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Função
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Retorno
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['fetchChains()', 'Chain[] | null', 'Lista todas as redes de supermercado'],
                  [
                    'fetchTopMovers(limit)',
                    'Product[] | null',
                    'Produtos com maior variação de preço',
                  ],
                  [
                    'fetchScanHistory(limit)',
                    'ScanRun[] | null',
                    'Histórico de execuções de varredura',
                  ],
                  [
                    'fetchInflationMetrics(limit)',
                    'InflationMetric[] | null',
                    'Série histórica de inflação',
                  ],
                  ['fetchScanConfig()', 'ScanConfig | null', 'Configuração atual do agendador'],
                  ['saveScanConfig(config)', 'boolean', 'Salva configuração do agendador'],
                  ['fetchPriceAlerts()', 'PriceAlert[] | null', 'Alertas de preço ativos'],
                  ['createPriceAlert(alert)', 'PriceAlert | null', 'Cria novo alerta de preço'],
                  ['deletePriceAlert(id)', 'boolean', 'Remove alerta de preço'],
                  [
                    'fetchPriceThresholds()',
                    'PriceThreshold[] | null',
                    'Lista limiares configurados',
                  ],
                  ['createPriceThreshold(threshold)', 'PriceThreshold | null', 'Cria novo limiar'],
                  [
                    'fetchThresholdAlerts(includeAll)',
                    'ThresholdAlert[] | null',
                    'Histórico de alertas disparados',
                  ],
                  ['dismissThresholdAlert(id)', 'boolean', 'Dispensa um alerta'],
                  ['fetchProducts(limit)', 'Product[] | null', 'Lista produtos para seletor'],
                  [
                    'fetchDashboardKPIs()',
                    'DashboardKPIs | null',
                    'KPIs do dashboard (paralelo otimizado)',
                  ],
                ]?.map(([fn, ret, desc], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-2 border border-border font-mono text-primary text-xs">
                      {fn}
                    </td>
                    <td className="p-2 border border-border font-mono">{ret}</td>
                    <td className="p-2 border border-border">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 9 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            9. Componentes Principais
          </h2>
          <div className="space-y-4">
            {[
              {
                name: 'AppLayout.tsx',
                path: 'src/components/AppLayout.tsx',
                desc: 'Layout raiz da aplicação. Renderiza Sidebar, barra superior com NotificationsBell, ToastNotifications e o EngagementTracker. Gerencia estado collapsed da sidebar.',
              },
              {
                name: 'Sidebar.tsx',
                path: 'src/components/Sidebar.tsx',
                desc: 'Navegação lateral com 50+ itens agrupados em: Principal, Análise, Pessoal, Sistema, Público, Fornecedores, Configurações. Filtra itens por role (minRole). Suporta modo colapsado.',
              },
              {
                name: 'DashboardClient.tsx',
                path: 'src/app/components/DashboardClient.tsx',
                desc: 'Componente client-side do dashboard principal. Carrega KPIs, gráficos e widgets. Integra LayoutSwitcher para layouts personalizados.',
              },
              {
                name: 'ToastNotifications.tsx',
                path: 'src/components/ToastNotifications.tsx',
                desc: 'Sistema de notificações toast em tempo real via Supabase Realtime. Subscreve a 4 eventos: threshold_alerts INSERT, scan_runs INSERT/UPDATE, export_logs INSERT. Auto-dismiss em 6s.',
              },
              {
                name: 'NotificationsBell.tsx',
                path: 'src/components/NotificationsBell.tsx',
                desc: 'Sino de notificações na barra superior. Exibe badge com contagem de alertas não dispensados. Dropdown com lista de alertas recentes.',
              },
              {
                name: 'RoleGuard.tsx',
                path: 'src/components/RoleGuard.tsx',
                desc: 'HOC/componente de guarda de autorização. Recebe minRole prop e redireciona ou renderiza fallback se o usuário não tiver permissão.',
              },
              {
                name: 'InflationTrendChart.tsx',
                path: 'src/app/components/InflationTrendChart.tsx',
                desc: 'Gráfico de linha (Recharts) mostrando evolução da inflação PrecoBR vs IPCA. Usa padrão Inner para evitar problemas de hidratação.',
              },
              {
                name: 'WatchlistWidget.tsx',
                path: 'src/app/components/WatchlistWidget.tsx',
                desc: 'Widget do dashboard que exibe produtos da watchlist do usuário com preços atuais e variações.',
              },
            ]?.map((comp) => (
              <div key={comp?.name} className="border border-border rounded-lg p-4">
                <h4 className="font-bold text-foreground font-mono">{comp?.name}</h4>
                <p className="text-xs text-muted-foreground font-mono mb-2">{comp?.path}</p>
                <p className="text-sm text-muted-foreground">{comp?.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 10 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            10. Sistema de Alertas e Notificações
          </h2>
          <h3 className="text-base font-semibold mb-3">Fluxo Completo de Alertas</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`1. Usuário configura limiar em /configurar-alertas
   └── Salva em price_thresholds

2. Edge Function weekly-price-scan executa varredura
   └── Para cada preço capturado, verifica limiares ativos
   └── Se limiar atingido → INSERT em threshold_alerts
   └── Detecta anomalias → INSERT em anomaly_detections

3. Supabase Realtime detecta INSERT em threshold_alerts
   └── ToastNotifications.tsx → exibe toast ⚠️
   └── emailNotifications.ts → chama send-price-alert-email
   └── NotificationsBell atualiza contagem

4. Usuário vê alerta em /alertas-disparados
   └── Pode dispensar individualmente ou em massa

5. Email enviado via Resend para administradores
6. Resumo semanal enviado via send-weekly-summary`}</pre>
          </div>
        </section>

        {/* Section 11 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            11. Integrações Externas
          </h2>
          {[
            {
              name: 'Supabase',
              type: 'Backend-as-a-Service',
              desc: 'Plataforma principal de backend. Fornece PostgreSQL, autenticação JWT, Realtime via WebSockets, Edge Functions (Deno), Storage e pg_cron.',
              config:
                'NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY (cliente browser)\nSUPABASE_SERVICE_ROLE_KEY (Edge Functions)',
            },
            {
              name: 'Resend',
              type: 'Email Transacional',
              desc: 'Serviço de envio de emails. Usado pelas Edge Functions send-price-alert-email, send-weekly-summary e send-monthly-report. Remetente: PrecoBR <relatorios@mail.precobr.com.br>, do subdomínio mail.precobr.com.br verificado no Resend (região São Paulo; registros DKIM, SPF e DMARC cadastrados no DNS do Registro.br). Verificado em 05/12/2026 com envio real de preview.',
              config:
                'RESEND_API_KEY (secret da Edge Function no Supabase). O remetente fica fixo no campo from de cada função.',
            },
            {
              name: 'Sites das próprias redes de supermercados',
              type: 'Fonte de Preços Reais',
              desc: 'As Edge Functions weekly-price-scan e daily-price-scan leem o catálogo online público de cada rede (VTEX, Magento, HTML/regex ou parser específico). Cada rede é configurada em /admin/lojas-scrapers. Redes sem site ou que bloqueiam o acesso automatizado são desativadas e ficam sem preço; nenhum valor é simulado.',
              config: 'Sem chave de API. URL e tipo de scraper por rede em chain_store_configs.',
            },
            {
              name: 'Google Analytics',
              type: 'Analytics',
              desc: 'Rastreamento de pageviews e eventos de usuário. Configurado via NEXT_PUBLIC_GA_MEASUREMENT_ID.',
              config: 'NEXT_PUBLIC_GA_MEASUREMENT_ID',
            },
          ]?.map((int) => (
            <div key={int?.name} className="border border-border rounded-lg p-5 mb-4">
              <div className="flex items-center gap-3 mb-2">
                <h3 className="font-bold text-foreground">{int?.name}</h3>
                <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                  {int?.type}
                </span>
              </div>
              <p className="text-sm text-muted-foreground mb-3">{int?.desc}</p>
              <div className="bg-muted rounded p-3 font-mono text-xs">
                <pre className="whitespace-pre-wrap">{int?.config}</pre>
              </div>
            </div>
          ))}
        </section>

        {/* Section 12 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            12. Variáveis de Ambiente
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Variável
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Obrigatória
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Escopo
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'NEXT_PUBLIC_SUPABASE_URL',
                    'Sim',
                    'Browser + Server',
                    'URL do projeto Supabase',
                  ],
                  [
                    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
                    'Sim',
                    'Browser + Server',
                    'Chave anon pública do Supabase',
                  ],
                  ['NEXT_PUBLIC_SITE_URL', 'Sim', 'Browser', 'URL de produção da aplicação'],
                  ['NEXT_PUBLIC_GA_MEASUREMENT_ID', 'Não', 'Browser', 'ID do Google Analytics 4'],
                  ['NEXT_PUBLIC_ADSENSE_ID', 'Não', 'Browser', 'ID do Google AdSense'],
                  ['RESEND_API_KEY', 'Não', 'Edge Function Secret', 'Chave API Resend para emails'],
                  [
                    'SUPABASE_SERVICE_ROLE_KEY',
                    'Não',
                    'Edge Function Secret',
                    'Chave service_role para operações admin',
                  ],
                  ['OPENAI_API_KEY', 'Não', 'Server', 'Chave OpenAI (reservado para uso futuro)'],
                  ['GEMINI_API_KEY', 'Não', 'Server', 'Chave Google Gemini (reservado)'],
                  ['ANTHROPIC_API_KEY', 'Não', 'Server', 'Chave Anthropic Claude (reservado)'],
                  ['PERPLEXITY_API_KEY', 'Não', 'Server', 'Chave Perplexity (reservado)'],
                  [
                    'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
                    'Não',
                    'Browser',
                    'Chave Stripe (reservado)',
                  ],
                ]?.map(([v, o, e, d], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-2 border border-border font-mono text-primary">{v}</td>
                    <td className="p-2 border border-border">{o}</td>
                    <td className="p-2 border border-border">{e}</td>
                    <td className="p-2 border border-border">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 mt-4 text-sm text-amber-700">
            <strong>⚠️ Segurança:</strong> Variáveis com prefixo <code>NEXT_PUBLIC_</code> são
            expostas ao browser. Nunca use chaves secretas com este prefixo. Chaves de Edge
            Functions devem ser configuradas como Secrets no painel Supabase → Settings → Edge
            Functions → Secrets.
          </div>
        </section>

        {/* Section 13 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            13. Migrações do Banco de Dados
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            As migrações são aplicadas em ordem cronológica. Cada arquivo é idempotente (usa{' '}
            <code>IF NOT EXISTS</code>, <code>ON CONFLICT DO NOTHING</code>).
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Arquivo
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Conteúdo
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    '20260905082907_precobrdb.sql',
                    'Schema inicial: supermarket_chains, products, chain_prices, scan_runs, inflation_metrics, price_alerts, scan_config. ENUMs, índices, RLS.',
                  ],
                  [
                    '20260905090000_weekly_scan_cron.sql',
                    'Configuração do pg_cron para varredura semanal automática toda quarta às 02:00 UTC.',
                  ],
                  [
                    '20260905100000_add_new_chains.sql',
                    'Adiciona 5 novas redes: Atacadão, Tauste, Tenda, OBA, Spani.',
                  ],
                  [
                    '20260905110000_chain_prices_indexes.sql',
                    'Índices adicionais em chain_prices para otimização de queries de histórico.',
                  ],
                  [
                    '20260905120000_cesta_basica.sql',
                    'Tabelas para Cesta Básica DIEESE: cesta_basica_items, cesta_basica_history.',
                  ],
                  [
                    '20260905130000_cesta_basica_scan_write.sql',
                    'Permissões de escrita para a Edge Function popular dados da cesta básica.',
                  ],
                  [
                    '20260905140000_price_thresholds.sql',
                    'Tabelas price_thresholds e threshold_alerts. Índices e RLS. Grants para service_role.',
                  ],
                  [
                    '20260905150000_brand_analytics.sql',
                    'Tabelas e views para analytics por marca: brand_price_trends, brand_market_share.',
                  ],
                  [
                    '20260905160000_rbac_user_roles.sql',
                    'RBAC completo: ENUM app_role, tabela user_profiles, funções get_user_role/has_min_role, trigger handle_new_user, políticas RLS, usuários mock.',
                  ],
                  [
                    '20260905170000_seed_chain_prices.sql',
                    'Dados seed iniciais de chain_prices (valores de exemplo). Removidos pela migração 20261019090000 assim que existirem preços reais varridos.',
                  ],
                  [
                    '20260905180000_seed_cesta_basica.sql',
                    'Itens da Cesta Básica DIEESE e preços seed de exemplo. Os preços seed são removidos pela migração 20261019090000 após a primeira varredura real; os itens permanecem.',
                  ],
                  [
                    '20260905190000_threshold_alerts_acknowledged.sql',
                    'Adiciona coluna acknowledged à threshold_alerts para controle de leitura.',
                  ],
                  [
                    '20260905210000_audit_logs.sql',
                    'Tabela audit_logs com RLS restritivo. Apenas service_role pode inserir.',
                  ],
                  [
                    '20260905220000_dashboard_query_indexes.sql',
                    '9 índices de performance para queries do dashboard.',
                  ],
                  [
                    '20260905230000_dashboard_layouts.sql',
                    'Tabela dashboard_layouts com JSONB config, is_default flag, RLS por user_id.',
                  ],
                  [
                    '20260906082315_add_username_fix_auth.sql',
                    'Correção de autenticação: adiciona username e corrige raw_app_meta_data.',
                  ],
                  [
                    '20260906230000_watchlist.sql',
                    'Tabela watchlist com RLS por user_id. Índices para queries de watchlist.',
                  ],
                  [
                    '20260906235900_watchlist_price_alerts.sql',
                    'Alertas de preço-alvo para itens da watchlist.',
                  ],
                  [
                    '20260907000100_fix_admin_role_sync.sql',
                    'Correção de sincronização de roles admin entre user_profiles e auth.users.',
                  ],
                  [
                    '20260907010000_salary_basket_reports.sql',
                    'Tabelas para relatórios de impacto salarial: salary_basket_configs, salary_basket_history.',
                  ],
                  [
                    '20260908040000_price_forecasts.sql',
                    'Tabela price_forecasts para previsões de preços. Índices e RLS.',
                  ],
                  [
                    '20260908050000_weekly_summary_cron.sql',
                    'Configuração do pg_cron para envio do resumo semanal após a varredura.',
                  ],
                  [
                    '20260908060000_anomaly_detections.sql',
                    'Tabela anomaly_detections para registro de anomalias detectadas. RLS restritivo.',
                  ],
                  [
                    '20260908180000_user_alert_settings.sql',
                    'Tabela user_alert_settings para preferências de notificação por usuário.',
                  ],
                  [
                    '20260915083347_fix_brand_analytics_security_invoker.sql',
                    'Correção de security invoker nas views de brand analytics.',
                  ],
                  [
                    '20260915093500_duplicate_merge_decisions.sql',
                    'Tabela duplicate_merge_decisions para rastrear decisões de merge de duplicados.',
                  ],
                  [
                    '20260919014100_add_missing_inflation_weeks.sql',
                    'Adiciona semanas faltantes em inflation_metrics para completar histórico.',
                  ],
                  [
                    '20260919031000_add_20_more_products_chain_prices.sql',
                    'Adiciona 20 novos produtos ao catálogo com preços históricos.',
                  ],
                  [
                    '20260924034800_daily_scan_cron.sql',
                    'Configuração do pg_cron para varredura diária (daily-price-scan) às 06:00 UTC.',
                  ],
                  [
                    '20260924223000_update_admin_password.sql',
                    'Ajuste de acesso administrativo inicial (detalhes de credenciais omitidos por segurança).',
                  ],
                ]?.map(([file, desc], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-2 border border-border font-mono text-primary text-xs">
                      {file}
                    </td>
                    <td className="p-2 border border-border">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 14 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            14. Performance e Índices
          </h2>
          <ul className="text-sm text-muted-foreground space-y-3 list-disc pl-5">
            <li>
              <strong>fetchDashboardKPIs:</strong> Usa <code>Promise.all</code> para executar 4
              queries em paralelo. Reduz tempo de carregamento em ~75%.
            </li>
            <li>
              <strong>Seleção de colunas:</strong> Todas as queries usam{' '}
              <code>select(&apos;col1, col2&apos;)</code> em vez de{' '}
              <code>select(&apos;*&apos;)</code>.
            </li>
            <li>
              <strong>Limite em chain_prices:</strong> Cap de 5.000 registros na query de KPIs para
              evitar over-fetching.
            </li>
            <li>
              <strong>9 índices de performance</strong> (migração 20260905220000):
              idx_chain_prices_product_scanned, idx_products_status_avg_price,
              idx_inflation_metrics_date_desc, idx_scan_runs_date_desc,
              idx_threshold_alerts_dismissed_triggered, idx_price_thresholds_active_type,
              idx_user_profiles_role_active, idx_dashboard_layouts_user_default,
              idx_audit_logs_user_created.
            </li>
            <li>
              <strong>Componentes Inner:</strong> Gráficos Recharts usam padrão de componente
              interno (<code>*Inner.tsx</code>) com <code>dynamic import</code> e{' '}
              <code>ssr: false</code> para evitar erros de hidratação.
            </li>
          </ul>
        </section>

        {/* Section 15 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            15. Segurança
          </h2>
          <ul className="text-sm text-muted-foreground space-y-3 list-disc pl-5">
            <li>
              <strong>RLS em todas as tabelas:</strong> Nenhuma tabela é acessível sem política
              explícita.
            </li>
            <li>
              <strong>JWT Supabase:</strong> Autenticação via tokens JWT com expiração automática e
              refresh.
            </li>
            <li>
              <strong>RBAC no frontend:</strong> RoleGuard e verificações de role em cada rota
              protegida.
            </li>
            <li>
              <strong>RBAC no banco:</strong> Políticas RLS verificam role via{' '}
              <code>has_min_role()</code> para tabelas sensíveis.
            </li>
            <li>
              <strong>Variáveis de ambiente:</strong> Chaves secretas nunca expostas ao browser (sem
              prefixo NEXT_PUBLIC_).
            </li>
            <li>
              <strong>Edge Function secrets:</strong> RESEND_API_KEY e SUPABASE_SERVICE_ROLE_KEY
              armazenados como secrets no Supabase.
            </li>
            <li>
              <strong>Audit trail:</strong> Todas as ações críticas registradas em audit_logs com
              user_id, IP e timestamp.
            </li>
            <li>
              <strong>Sem exposição de schema:</strong> Erros de banco são capturados e logados
              silenciosamente.
            </li>
          </ul>
        </section>

        {/* Section 16 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            16. Implantação e DevOps
          </h2>
          <h3 className="text-base font-semibold mb-3">Ambiente de Produção</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>URL:</strong> https://precobr1178.builtwithrocket.new
            </li>
            <li>
              <strong>Domínio Customizado:</strong> https://precobr.com.br
            </li>
            <li>
              <strong>Plataforma:</strong> Rocket.new (baseado em Vercel)
            </li>
            <li>
              <strong>Build:</strong> <code>next build</code> — gera bundle otimizado com SSR/SSG
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Comandos de Desenvolvimento</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`npm run dev      # Servidor de desenvolvimento (localhost:3000)
npm run build    # Build de produção
npm run start    # Servidor de produção local
npm run lint     # ESLint

# Supabase CLI
supabase db push                              # Aplica migrações pendentes
supabase functions deploy weekly-price-scan
supabase functions deploy daily-price-scan
supabase functions deploy send-price-alert-email
supabase functions deploy send-weekly-summary
supabase functions deploy admin-manage-users`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Configuração do pg_cron</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs">
            <pre>{`-- Varredura semanal: toda quarta-feira às 02:00 UTC
SELECT cron.schedule('weekly-price-scan', '0 2 * * 3', $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/weekly-price-scan',
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.service_role_key')),
    body := '{}'::jsonb
  )
$$);

-- Varredura diária: todo dia às 06:00 UTC (exceto quarta)
SELECT cron.schedule('daily-price-scan', '0 6 * * 0,1,2,4,5,6', $$
  SELECT net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/daily-price-scan',
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.service_role_key')),
    body := '{}'::jsonb
  )
$$);`}</pre>
          </div>
        </section>

        {/* ===== NEW SECTIONS v2.0 ===== */}

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            17. Instalação e Setup Completo
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            Procedimento completo para instalar e configurar o sistema PrecoBR do zero em um novo
            ambiente.
          </p>

          <h3 className="text-base font-semibold mb-3">Pré-requisitos</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Node.js 20+ instalado</li>
            <li>npm 10+ instalado</li>
            <li>Conta no Supabase (supabase.com)</li>
            <li>Conta no Resend (resend.com) — para emails</li>
            <li>Conta no Rocket.new ou Vercel — para hospedagem</li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Passo 1 — Clonar e Instalar Dependências</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`# Instalar dependências
npm install

# Verificar instalação
npm run build`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Passo 2 — Criar Projeto Supabase</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>Acesse app.supabase.com e crie um novo projeto</li>
            <li>Aguarde o provisionamento do banco de dados (~2 minutos)</li>
            <li>
              Acesse Settings → API e copie: <code>Project URL</code> e <code>anon public key</code>
            </li>
            <li>
              Acesse Settings → API e copie: <code>service_role key</code> (manter em segredo)
            </li>
          </ol>

          <h3 className="text-base font-semibold mb-3">
            Passo 3 — Configurar Variáveis de Ambiente
          </h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`# Edite o arquivo .env na raiz do projeto:
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-chave-anon-aqui
NEXT_PUBLIC_SITE_URL=https://seu-dominio.com
SUPABASE_SERVICE_ROLE_KEY=sua-service-role-key-aqui

# Opcional — para emails:
RESEND_API_KEY=re_xxxxxxxxxx

# Os preços vêm dos sites das próprias redes: não é preciso chave de API.
# Configure a URL de cada rede em /admin/lojas-scrapers.`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Passo 4 — Aplicar Migrações do Banco</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`# Instalar Supabase CLI
npm install -g supabase

# Fazer login
supabase login

# Linkar ao projeto
supabase link --project-ref seu-project-ref

# Aplicar todas as migrações
supabase db push

# Verificar se as migrações foram aplicadas
supabase db diff`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Passo 5 — Configurar Edge Functions</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`# Configurar secrets das Edge Functions
supabase secrets set RESEND_API_KEY=re_xxxxxxxxxx
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=sua-service-role-key

# Deploy das Edge Functions
supabase functions deploy weekly-price-scan
supabase functions deploy daily-price-scan
supabase functions deploy send-price-alert-email
supabase functions deploy send-weekly-summary
supabase functions deploy admin-manage-users`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Passo 6 — Habilitar Extensões PostgreSQL</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`-- Execute no SQL Editor do Supabase:
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Verificar extensões ativas:
SELECT * FROM pg_extension;`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">
            Passo 7 — Configurar Autenticação Supabase
          </h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>Acesse Authentication → Settings no painel Supabase</li>
            <li>
              Configure <strong>Site URL</strong>: <code>https://seu-dominio.com</code>
            </li>
            <li>
              Adicione <strong>Redirect URLs</strong>:{' '}
              <code>https://seu-dominio.com/auth/callback</code>
            </li>
            <li>
              Habilite <strong>Email confirmations</strong> se desejar verificação de email
            </li>
            <li>Configure o template de email de boas-vindas se necessário</li>
          </ol>

          <h3 className="text-base font-semibold mb-3">Passo 8 — Habilitar Realtime</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-6">
            <pre>{`-- Execute no SQL Editor do Supabase para habilitar Realtime:
ALTER PUBLICATION supabase_realtime ADD TABLE threshold_alerts;
ALTER PUBLICATION supabase_realtime ADD TABLE scan_runs;
ALTER PUBLICATION supabase_realtime ADD TABLE export_logs;`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Passo 9 — Deploy na Plataforma</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>No Rocket.new ou Vercel, conecte o repositório</li>
            <li>Configure as variáveis de ambiente na plataforma (mesmo conteúdo do .env)</li>
            <li>
              Execute o deploy: <code>npm run build</code> é executado automaticamente
            </li>
            <li>Verifique o build log para erros</li>
            <li>
              Acesse a URL de produção e faça login com uma conta de administrador previamente
              provisionada (as credenciais são fornecidas por canal seguro e nunca registradas neste
              manual)
            </li>
          </ol>

          <h3 className="text-base font-semibold mb-3">Passo 10 — Verificação Pós-Deploy</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Verificação
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Como Testar
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Resultado Esperado
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">Login</td>
                  <td className="p-3 border border-border">
                    Acessar /login com uma conta de administrador autorizada
                  </td>
                  <td className="p-3 border border-border">Redirecionado ao dashboard</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Dashboard</td>
                  <td className="p-3 border border-border">Verificar KPIs carregados</td>
                  <td className="p-3 border border-border">Dados exibidos sem erros</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Realtime</td>
                  <td className="p-3 border border-border">Verificar console do browser</td>
                  <td className="p-3 border border-border">Sem erros de WebSocket</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Edge Functions</td>
                  <td className="p-3 border border-border">Executar varredura manual</td>
                  <td className="p-3 border border-border">Toast de conclusão exibido</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Email</td>
                  <td className="p-3 border border-border">Enviar email de teste em Templates</td>
                  <td className="p-3 border border-border">Email recebido na caixa de entrada</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">API Pública</td>
                  <td className="p-3 border border-border">GET /api/v1/products</td>
                  <td className="p-3 border border-border">JSON com lista de produtos</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            18. Novas Edge Functions (v2.0)
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            Detalhamento técnico das Edge Functions adicionadas na versão 2.0.
          </p>

          <h3 className="text-base font-semibold mb-3">Variáveis de Ambiente das Edge Functions</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Variável de Ambiente
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Obrigatória
                  </th>
                  <th scope="col" className="text-left p-2 font-semibold border border-border">
                    Usada por
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-2 border border-border font-mono">SUPABASE_URL</td>
                  <td className="p-2 border border-border">Sim</td>
                  <td className="p-2 border border-border">Todas as Edge Functions</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-2 border border-border font-mono">SUPABASE_SERVICE_ROLE_KEY</td>
                  <td className="p-2 border border-border">Sim</td>
                  <td className="p-2 border border-border">Todas as Edge Functions</td>
                </tr>
                <tr>
                  <td className="p-2 border border-border font-mono">RESEND_API_KEY</td>
                  <td className="p-2 border border-border">Não</td>
                  <td className="p-2 border border-border">
                    send-price-alert-email, send-weekly-summary
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Padrão de Resposta das Edge Functions</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs mb-4">
            <pre>{`// Resposta de sucesso
{
  "success": true,
  "message": "Operação concluída",
  "data": { ... },
  "timestamp": "2026-09-24T22:43:42Z"
}

// Resposta de erro
{
  "success": false,
  "error": "Descrição do erro",
  "code": "ERROR_CODE",
  "timestamp": "2026-09-24T22:43:42Z"
}

// Headers CORS obrigatórios em todas as respostas:
Access-Control-Allow-Origin: *
Access-Control-Allow-Headers: authorization, x-client-info, apikey, content-type`}</pre>
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            19. Novas Tabelas do Banco (v2.0)
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            Resumo das tabelas adicionadas na versão 2.0 e suas migrações correspondentes.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Migração
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Finalidade
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'watchlist',
                    '20260906230000_watchlist.sql',
                    'Lista de acompanhamento de produtos por usuário',
                  ],
                  [
                    'watchlist_price_alerts',
                    '20260906235900_watchlist_price_alerts.sql',
                    'Alertas de preço-alvo para itens da watchlist',
                  ],
                  [
                    'price_forecasts',
                    '20260908040000_price_forecasts.sql',
                    'Previsões de preços por produto',
                  ],
                  [
                    'anomaly_detections',
                    '20260908060000_anomaly_detections.sql',
                    'Anomalias de preço detectadas automaticamente',
                  ],
                  [
                    'user_alert_settings',
                    '20260908180000_user_alert_settings.sql',
                    'Preferências de notificação por usuário',
                  ],
                  [
                    'duplicate_merge_decisions',
                    '20260915093500_duplicate_merge_decisions.sql',
                    'Decisões de resolução de duplicados',
                  ],
                  [
                    'salary_basket_configs',
                    '20260907010000_salary_basket_reports.sql',
                    'Configurações de cestas para relatórios salariais',
                  ],
                  [
                    'salary_basket_history',
                    '20260907010000_salary_basket_reports.sql',
                    'Histórico mensal de custo de cestas salariais',
                  ],
                ]?.map(([t, m, d], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-mono text-primary text-xs">{t}</td>
                    <td className="p-3 border border-border font-mono text-xs">{m}</td>
                    <td className="p-3 border border-border">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            20. API Pública REST
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            O PrecoBR expõe uma API REST pública via Next.js API Routes. Os endpoints estão em{' '}
            <code>src/app/api/v1/</code>.
          </p>

          <h3 className="text-base font-semibold mb-3">Endpoints Disponíveis</h3>
          {[
            {
              method: 'GET',
              path: '/api/v1/products',
              desc: 'Lista todos os produtos monitorados',
              params: 'limit (opcional, padrão 50), category (opcional), status (opcional)',
              response: '{ products: Product[], total: number }',
            },
            {
              method: 'GET',
              path: '/api/v1/products/[id]',
              desc: 'Detalhes de um produto específico com histórico de preços',
              params: 'id (path param)',
              response: '{ product: Product, priceHistory: ChainPrice[] }',
            },
            {
              method: 'GET',
              path: '/api/v1/chains',
              desc: 'Lista todas as redes de supermercado monitoradas',
              params: 'enabled (opcional, boolean)',
              response: '{ chains: Chain[] }',
            },
            {
              method: 'GET',
              path: '/api/v1/basket',
              desc: 'Dados da cesta básica atual com preços e variações',
              params: 'month (opcional, formato YYYY-MM)',
              response: '{ basket: BasketItem[], totalCost: number, salaryPct: number }',
            },
            {
              method: 'GET',
              path: '/api/v1/price-trends',
              desc: 'Tendências de preços por período',
              params: 'weeks (opcional, padrão 12), category (opcional)',
              response: '{ trends: InflationMetric[], summary: TrendSummary }',
            },
          ]?.map((ep) => (
            <div key={ep?.path} className="border border-border rounded-lg p-4 mb-4">
              <div className="flex items-center gap-3 mb-2">
                <span className="bg-green-500/10 text-green-600 text-xs font-bold px-2 py-1 rounded font-mono">
                  {ep?.method}
                </span>
                <code className="text-sm font-mono text-primary">{ep?.path}</code>
              </div>
              <p className="text-sm text-muted-foreground mb-2">{ep?.desc}</p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-muted rounded p-2">
                  <p className="font-semibold text-foreground mb-1">Parâmetros</p>
                  <p className="text-muted-foreground">{ep?.params}</p>
                </div>
                <div className="bg-muted rounded p-2">
                  <p className="font-semibold text-foreground mb-1">Resposta</p>
                  <p className="text-muted-foreground font-mono">{ep?.response}</p>
                </div>
              </div>
            </div>
          ))}

          <h3 className="text-base font-semibold mb-3 mt-6">Autenticação da API</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Os endpoints <code>/api/v1/</code> são públicos e não requerem autenticação. Rate
            limiting é aplicado pelo Vercel/Rocket.new (100 req/min por IP).
          </p>

          <h3 className="text-base font-semibold mb-3">Exemplo de Uso</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-xs">
            <pre>{`# Listar produtos
curl https://precobr1178.builtwithrocket.new/api/v1/products?limit=10

# Buscar produto específico
curl https://precobr1178.builtwithrocket.new/api/v1/products/prod-001

# Tendências de preços (últimas 8 semanas)
curl https://precobr1178.builtwithrocket.new/api/v1/price-trends?weeks=8`}</pre>
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            21. Hooks e Contextos Adicionais
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            Hooks React customizados disponíveis no projeto.
          </p>
          <div className="space-y-4">
            {[
              {
                name: 'useRole',
                path: 'src/hooks/useRole.ts',
                desc: 'Acesso simplificado ao role atual do usuário sem precisar do contexto completo. Retorna: { role, isViewer, isAnalyst, isAdmin }.',
              },
              {
                name: 'useEngagementTracking',
                path: 'src/hooks/useEngagementTracking.ts',
                desc: 'Rastreamento automático de engajamento com features. Registra pageviews, cliques e ações em localStorage. Montado no AppLayout para cobertura global.',
              },
              {
                name: 'useRealtimeScanRefresh',
                path: 'src/hooks/useRealtimeScanRefresh.ts',
                desc: 'Subscrição Realtime para atualização automática do dashboard quando uma varredura é concluída. Invalida cache de KPIs e recarrega dados.',
              },
              {
                name: 'useDashboardLayouts',
                path: 'src/hooks/useDashboardLayouts.ts',
                desc: 'Gerenciamento de layouts personalizados do dashboard. Expõe: layouts, activeLayout, saveLayout, deleteLayout, setDefaultLayout.',
              },
            ]?.map((hook) => (
              <div key={hook?.name} className="border border-border rounded-lg p-4">
                <h4 className="font-bold text-foreground font-mono">{hook?.name}</h4>
                <p className="text-xs text-muted-foreground font-mono mb-2">{hook?.path}</p>
                <p className="text-sm text-muted-foreground">{hook?.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            22. Troubleshooting e Diagnóstico
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            Guia de resolução dos problemas mais comuns encontrados em produção.
          </p>

          {[
            {
              title: 'Erro: "column does not exist" nas migrações',
              severity: 'text-red-500',
              steps: [
                'Verifique se a migração está tentando inserir em colunas que não existem no schema atual',
                'Consulte o schema atual no Supabase → Table Editor',
                'Remova ou ajuste as colunas problemáticas na migração',
                'Nunca modifique migrações já aplicadas — crie uma nova migração corretiva',
              ],
            },
            {
              title: 'Edge Function retorna 401 Unauthorized',
              severity: 'text-red-500',
              steps: [
                'Verifique se SUPABASE_SERVICE_ROLE_KEY está configurado como secret da Edge Function',
                'Acesse Supabase → Settings → Edge Functions → Secrets',
                'Confirme que o secret está com o nome exato esperado pela função',
                'Faça redeploy da Edge Function após atualizar secrets',
              ],
            },
            {
              title: 'Realtime não recebe eventos',
              severity: 'text-amber-700',
              steps: [
                'Verifique se a tabela está adicionada à publicação supabase_realtime',
                'Execute: ALTER PUBLICATION supabase_realtime ADD TABLE nome_da_tabela;',
                'Verifique se o RLS permite SELECT para o usuário autenticado',
                'Abra o console do browser e verifique erros de WebSocket',
              ],
            },
            {
              title: 'Dashboard carrega mas KPIs mostram 0 ou null',
              severity: 'text-amber-700',
              steps: [
                'Verifique se a rede tem site configurado e ativa em /admin/lojas-scrapers e se o teste da loja retorna "ok"',
                'Execute uma varredura manual em /admin-scan-config',
                'Verifique o console do browser para erros de query Supabase',
                'Confirme que as políticas RLS permitem SELECT público nas tabelas de dados',
              ],
            },
            {
              title: 'Build falha com erro TypeScript',
              severity: 'text-amber-700',
              steps: [
                'Execute npm run lint para identificar erros de tipo',
                'Verifique se todas as interfaces estão definidas corretamente',
                'Confirme que não há imports de módulos inexistentes',
                'Verifique se as versões das dependências são compatíveis (package.json)',
              ],
            },
            {
              title: 'Emails não são enviados',
              severity: 'text-amber-700',
              steps: [
                'Verifique RESEND_API_KEY nos secrets da Edge Function',
                'Confirme que mail.precobr.com.br continua Verified no Resend (Domains) e que os registros DKIM/SPF/DMARC seguem na zona DNS do Registro.br',
                'Teste com "Enviar Email de Teste" em /admin/email-templates',
                'Verifique logs da Edge Function no painel Supabase → Edge Functions → Logs',
              ],
            },
          ]?.map((issue) => (
            <div key={issue?.title} className="border border-border rounded-lg p-5 mb-4">
              <h3 className={`text-base font-semibold mb-3 ${issue?.severity}`}>{issue?.title}</h3>
              <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
                {issue?.steps?.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          ))}

          <h3 className="text-base font-semibold mb-3 mt-6">Logs e Diagnóstico</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Onde Encontrar
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    O Que Verificar
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-semibold">Browser Console (F12)</td>
                  <td className="p-3 border border-border">
                    Erros de rede, erros de hidratação, erros de WebSocket
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Supabase → Logs → API</td>
                  <td className="p-3 border border-border">
                    Queries com erro, queries lentas, erros de RLS
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-semibold">
                    Supabase → Edge Functions → Logs
                  </td>
                  <td className="p-3 border border-border">
                    Erros de execução das Edge Functions, timeouts
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Supabase → Auth → Logs</td>
                  <td className="p-3 border border-border">
                    Falhas de login, tokens expirados, erros de signup
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-semibold">
                    Vercel/Rocket.new → Deployments
                  </td>
                  <td className="p-3 border border-border">
                    Erros de build, erros de runtime do servidor Next.js
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Resend Dashboard</td>
                  <td className="p-3 border border-border">
                    Emails enviados, bounces, erros de entrega
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-semibold">/trilha-auditoria</td>
                  <td className="p-3 border border-border">
                    Ações de usuários, alterações de dados, eventos do sistema
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 23 — Subscription Gate */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            23. ★ NOVO — Portão de Assinaturas (Subscription Gate)
          </h2>

          <h3 className="text-base font-semibold mb-3">Visão Geral</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O <strong>Subscription Gate</strong> é um mecanismo de controle de acesso que permite ao
            administrador habilitar ou desabilitar o cadastro de novos usuários em tempo real, sem
            necessidade de deploy ou alteração de código. O estado é persistido na tabela{' '}
            <code>scan_config</code> e lido dinamicamente pela tela de login.
          </p>

          <h3 className="text-base font-semibold mb-3">Esquema do Banco de Dados</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`-- Tabela: scan_config
-- Coluna adicionada via migração: 20260924235000_accept_new_subscribers.sql

ALTER TABLE public.scan_config
  ADD COLUMN IF NOT EXISTS accept_new_subscribers BOOLEAN NOT NULL DEFAULT false;

-- Estado inicial: FECHADO (false)
-- O admin altera via toggle em /admin/gerenciar → aba Acesso`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">
            Funções de Serviço (<code>dbService.ts</code>)
          </h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Leitura do estado atual do portão
export async function fetchSubscriptionGateStatus(): Promise<boolean> {
  const { data } = await supabase
    .from('scan_config')
    .select('accept_new_subscribers')
    .single();
  return data?.accept_new_subscribers ?? false;
}

// Atualização pelo admin
export async function updateSubscriptionGateStatus(open: boolean): Promise<void> {
  await supabase
    .from('scan_config')
    .update({ accept_new_subscribers: open });
}`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">
            Toggle Administrativo — <code>/admin/gerenciar</code>
          </h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            A aba <strong>Acesso</strong> no painel <code>/admin/gerenciar</code> renderiza um card
            com toggle que:
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              Carrega o estado atual via <code>fetchSubscriptionGateStatus()</code> ao montar o
              componente
            </li>
            <li>
              Exibe o estado como <em>Aberto</em> (verde) ou <em>Fechado</em> (vermelho)
            </li>
            <li>
              Persiste a alteração via <code>updateSubscriptionGateStatus(newState)</code> ao clicar
              no toggle
            </li>
            <li>
              Registra a ação na tabela <code>audit_logs</code> com o campo{' '}
              <code>action = &apos;subscription_gate_toggle&apos;</code>
            </li>
            <li>Exibe feedback visual (toast) confirmando a alteração</li>
          </ul>

          <h3 className="text-base font-semibold mb-3">
            Aviso na Tela de Login — <code>/login</code>
          </h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            A página de login consulta o estado do portão via{' '}
            <code>fetchSubscriptionGateStatus()</code> no <code>useEffect</code> inicial e renderiza
            um banner informativo:
          </p>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Valor em <code>scan_config</code>
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Banner exibido
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Cor
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-mono text-xs">
                    accept_new_subscribers = false
                  </td>
                  <td className="p-3 border border-border">🔒 Cadastros fechados</td>
                  <td className="p-3 border border-border">
                    <span className="inline-block bg-red-500/10 text-red-600 px-2 py-0.5 rounded text-xs">
                      Vermelho
                    </span>
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-mono text-xs">
                    accept_new_subscribers = true
                  </td>
                  <td className="p-3 border border-border">✅ Cadastros abertos</td>
                  <td className="p-3 border border-border">
                    <span className="inline-block bg-green-500/10 text-green-600 px-2 py-0.5 rounded text-xs">
                      Verde
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Fluxo de Dados</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`Admin clica no toggle (/admin/gerenciar → aba Acesso)
  └─► updateSubscriptionGateStatus(true/false)
        └─► UPDATE scan_config SET accept_new_subscribers = ?
              └─► audit_logs INSERT (action: 'subscription_gate_toggle')
                    └─► Toast de confirmação exibido

Visitante acessa /login
  └─► useEffect → fetchSubscriptionGateStatus()
        └─► SELECT accept_new_subscribers FROM scan_config
              └─► Banner renderizado (vermelho/verde)`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Estado Inicial e Padrão</h3>
          <div className="border border-amber-500/30 bg-amber-500/10 rounded-lg p-4 mb-6">
            <p className="text-sm text-amber-700 leading-relaxed">
              <strong>⚠️ Importante:</strong> A coluna <code>accept_new_subscribers</code> é criada
              com <code>DEFAULT false</code>. Isso significa que, após a migração, o portão estará{' '}
              <strong>fechado por padrão</strong>. O admin deve abrir explicitamente quando desejar
              aceitar novos cadastros.
            </p>
          </div>

          <h3 className="text-base font-semibold mb-3">Segurança e RLS</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-4">
            <li>
              A leitura de <code>scan_config.accept_new_subscribers</code> é permitida para todos
              (incluindo usuários não autenticados) para que a tela de login possa exibir o aviso
            </li>
            <li>
              A escrita (UPDATE) é restrita a usuários com role <code>admin</code> via RLS
            </li>
            <li>
              Toda alteração é auditada em <code>audit_logs</code> com o <code>user_id</code> do
              admin responsável
            </li>
          </ul>
        </section>

        {/* Section 24 — Price Spike Alerts Technical */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            24. ★ NOVO — Alertas de Pico de Preço: Arquitetura Técnica
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O componente <code>PriceSpikeAlerts</code> detecta variações abruptas de preço nos
            estados selecionados. Ele consulta a tabela <code>anomaly_detections</code> (com produto
            e rede associados) e mostra um estado vazio ou de erro quando não há dados; nenhum pico
            é gerado artificialmente.
          </p>
          <h3 className="text-base font-semibold mb-3">Arquivo</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>src/app/analytics-regional/components/PriceSpikeAlerts.tsx</code>
          </div>
          <h3 className="text-base font-semibold mb-3">Fonte de Dados</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`-- Tabela primária
SELECT * FROM anomaly_detections
ORDER BY detected_at DESC
LIMIT 50;

-- Sem fallback: sem registros, a tela exibe estado vazio`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Classificação de Severidade</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`type Severity = 'low' | 'medium' | 'high';

// Lógica de classificação:
pct_change >= 20  → 'high'   // Email automático via Resend
pct_change >= 10  → 'medium' // Alerta visual no painel
pct_change >= 5   → 'low'    // Monitoramento passivo`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Props</h3>
          <div className="overflow-x-auto mb-4">
            <table className="w-full text-sm border border-border rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Prop
                  </th>
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Tipo
                  </th>
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    'selectedStates',
                    'string[]',
                    'Códigos dos estados selecionados no Analytics Regional',
                  ],
                  ['refreshKey', 'number?', 'Incrementar para forçar re-fetch dos dados'],
                ]?.map(([prop, tipo, desc]) => (
                  <tr key={prop} className="border-b border-border">
                    <td className="px-4 py-2 border border-border font-mono text-xs">{prop}</td>
                    <td className="px-4 py-2 border border-border text-muted-foreground font-mono text-xs">
                      {tipo}
                    </td>
                    <td className="px-4 py-2 border border-border text-muted-foreground">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Interface SpikeAlert</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`interface SpikeAlert {
  id: string;
  product_name: string;
  chain_name: string;
  state: string;
  current_price: number;
  previous_price: number;
  pct_change: number;
  detected_at: string;  // ISO 8601
  severity: 'low' | 'medium' | 'high';
}`}</pre>
          </div>
        </section>

        {/* Section 25 — Schedule Regional Scans Technical */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            25. ★ NOVO — Agendamento de Varreduras Regionais: Implementação
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O componente <code>ScheduleRegionalScans</code> gerencia agendamentos de varredura
            segmentados por estado. Lê configurações da tabela <code>scan_config</code>, exibe
            histórico de <code>scan_logs</code> e dispara varreduras via{' '}
            <code>POST /api/trigger-scan</code>.
          </p>
          <h3 className="text-base font-semibold mb-3">Arquivo</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>src/app/analytics-regional/components/ScheduleRegionalScans.tsx</code>
          </div>
          <h3 className="text-base font-semibold mb-3">Fluxo de Disparo Manual</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`Operador clica "Executar"
  └─► POST /api/trigger-scan
        body: { states: string[], label: string }
          └─► Edge Function: daily-price-scan (filtrado por estado)
                └─► audit_logs INSERT (action: 'regional_scan_triggered')
                      └─► Status atualizado: 'running' → 'completed'`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Tabelas Consultadas</h3>
          <div className="overflow-x-auto mb-4">
            <table className="w-full text-sm border border-border rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Operação
                  </th>
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Finalidade
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    'scan_config',
                    'SELECT',
                    'Lê last_daily_scan e last_weekly_scan para exibir última execução',
                  ],
                  [
                    'scan_logs',
                    'SELECT',
                    'Histórico das últimas 5 varreduras com status e duração',
                  ],
                  ['audit_logs', 'INSERT', 'Registra criação e disparo de agendamentos regionais'],
                ]?.map(([tab, op, fin]) => (
                  <tr key={tab} className="border-b border-border">
                    <td className="px-4 py-2 border border-border font-mono text-xs">{tab}</td>
                    <td className="px-4 py-2 border border-border text-muted-foreground font-mono text-xs">
                      {op}
                    </td>
                    <td className="px-4 py-2 border border-border text-muted-foreground">{fin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Interface ScanSchedule</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`interface ScanSchedule {
  id: string;
  states: string[];
  frequency: 'daily' | 'weekly' | 'manual';
  next_run: string | null;
  last_run: string | null;
  status: 'idle' | 'running' | 'completed' | 'error';
  label: string;
}`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Cálculo de Próxima Execução</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`// daily  → amanhã às 06:00 (horário local)
// weekly → próxima segunda-feira às 07:00
// manual → '—' (sem agendamento automático)

function nextRunLabel(freq: 'daily' | 'weekly' | 'manual'): string`}</pre>
          </div>
        </section>

        {/* Section 26 — Regional Chain Inventory Technical */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            26. ★ NOVO — Inventário de Redes Regionais: Schema e API
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O componente <code>RegionalChainInventory</code> gerencia o inventário de redes de
            supermercado por estado. Lê e escreve na tabela <code>chains</code>, com suporte a
            busca, paginação (20 por página), ativação/desativação e adição de novas redes.
          </p>
          <h3 className="text-base font-semibold mb-3">Arquivo</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>src/app/analytics-regional/components/RegionalChainInventory.tsx</code>
          </div>
          <h3 className="text-base font-semibold mb-3">Schema da Tabela chains</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`-- Colunas relevantes para o inventário regional:
chains (
  id                uuid PRIMARY KEY,
  name              text NOT NULL,
  state             text,           -- código UF (ex: 'RS', 'SP')
  coverage_region   text,           -- 'Sul', 'Sudeste', etc.
  headquarters_city text,
  store_count       integer,
  active            boolean DEFAULT true,
  last_scan         timestamptz
)`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Operações Supabase</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`// Listar redes por estados selecionados
supabase.from('chains')
  .select('id, name, state, coverage_region, headquarters_city, store_count, active, last_scan')
  .in('state', selectedStates)
  .order('name')
  .limit(100)

// Adicionar nova rede
supabase.from('chains').insert({
  name, state, coverage_region, headquarters_city,
  store_count, active: true
}).select().single()

// Ativar / desativar
supabase.from('chains')
  .update({ active: !chain.active })
  .eq('id', chain.id)`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Mapeamento Região por Estado</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`const REGION_BY_STATE: Record<string, string> = {
  RS: 'Sul', SC: 'Sul', PR: 'Sul',
  SP: 'Sudeste', RJ: 'Sudeste', MG: 'Sudeste', ES: 'Sudeste',
  GO: 'Centro-Oeste', MT: 'Centro-Oeste', MS: 'Centro-Oeste', DF: 'Centro-Oeste',
  AM: 'Norte', PA: 'Norte', RO: 'Norte', AC: 'Norte',
  RR: 'Norte', AP: 'Norte', TO: 'Norte',
  BA: 'Nordeste', PE: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste',
  PB: 'Nordeste', RN: 'Nordeste', AL: 'Nordeste', SE: 'Nordeste', PI: 'Nordeste',
};`}</pre>
          </div>
          <h3 className="text-base font-semibold mb-3">Auditoria</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            Toda adição de rede e toda operação de &quot;Popular&quot; são registradas em{' '}
            <code>audit_logs</code> com as actions <code>regional_chain_added</code> e{' '}
            <code>regional_inventory_populated</code>, respectivamente, incluindo o{' '}
            <code>user_id</code> do operador responsável.
          </p>
          <div className="border border-amber-500/30 bg-amber-500/10 rounded-lg p-4">
            <p className="text-sm text-amber-700 leading-relaxed">
              <strong>⚠️ RLS:</strong> A tabela <code>chains</code> deve ter políticas RLS que
              permitam INSERT/UPDATE apenas para roles <code>admin</code> e{' '}
              <code>master_admin</code>. Leitura (SELECT) é permitida para todos os roles
              autenticados.
            </p>
          </div>
        </section>

        {/* Section 27 — Admin Scan Monitor Architecture */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            27. ★ NOVO — Monitor de Varreduras Admin: Arquitetura
          </h2>

          <h3 className="text-base font-semibold mb-3">Arquivo Principal</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>src/app/admin/scan-monitor/page.tsx</code>
          </div>

          <h3 className="text-base font-semibold mb-3">Fontes de Dados</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Operação
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Finalidade
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'supermarket_chains',
                    'SELECT',
                    'Lista todas as redes com status, coverage_rate, last_scan, enabled',
                  ],
                  [
                    'scan_runs',
                    'SELECT',
                    'Histórico de execuções para calcular completion rate e gráfico de tendência',
                  ],
                ]?.map(([t, o, d], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-mono text-xs text-primary">{t}</td>
                    <td className="p-3 border border-border font-mono text-xs">{o}</td>
                    <td className="p-3 border border-border">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">KPI Strip — Cálculo</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Taxa de Conclusão (%)
completionRate = (chains.filter(c => c.scan_status === 'success').length / chains.length) * 100

// Cobertura Média (%)
avgCoverage = chains.reduce((sum, c) => sum + c.coverage_rate, 0) / chains.length

// Redes Ativas
activeChains = chains.filter(c => c.enabled).length

// Erros / Avisos
errorsWarnings = chains.filter(c => ['error', 'warning'].includes(c.scan_status)).length`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Disparo Manual por Rede</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Endpoint chamado ao clicar "Executar" em uma rede
POST /api/trigger-scan
Body: { chainId: string, chainName: string }

// Estado do botão durante execução
triggerStatus[chainId] = 'triggering' | 'triggered' | 'error'

// Atualização após trigger
setTriggerStatus(prev => ({ ...prev, [chainId]: 'triggered' }))`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Notificação de Falha — Fluxo</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Botão "Notificar" inline (lista) ou "Notificar Stakeholders" (painel detalhe)
POST /api/notify-scan-failure
Body: {
  chainId: string,
  chainName: string,
  status: string,
  coverageRate: number,
  lastScan: string
}

// Estado do botão
notifyStatus[chainId] = 'idle' | 'sending' | 'sent' | 'error'`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Gráficos (Recharts)</h3>
          <div className="space-y-3 mb-6">
            {[
              {
                nome: 'Cobertura por Rede',
                tipo: 'BarChart',
                desc: 'Eixo X = nome da rede (short_name), Eixo Y = coverage_rate (%). Dados: chains ordenadas por coverage_rate DESC.',
              },
              {
                nome: 'Histórico de Conclusão',
                tipo: 'LineChart',
                desc: 'Eixo X = data da varredura (run_date), Eixo Y = completion rate calculado. Dados: últimas 10 entradas de scan_runs.',
              },
            ]?.map((g) => (
              <div key={g?.nome} className="border border-border rounded-lg p-4">
                <div className="flex items-center gap-3 mb-2">
                  <span className="font-bold text-foreground text-sm">{g?.nome}</span>
                  <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded font-mono">
                    {g?.tipo}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{g?.desc}</p>
              </div>
            ))}
          </div>

          <h3 className="text-base font-semibold mb-3">Acesso — Middleware e RoleGuard</h3>
          <p className="text-sm text-muted-foreground mb-4">
            A rota <code>/admin/scan-monitor</code> está protegida pelo middleware (
            <code>src/middleware.ts</code>) que bloqueia acesso para roles abaixo de{' '}
            <code>admin</code>. A página também usa <code>RoleGuard</code> internamente como segunda
            camada.
          </p>

          <h3 className="text-base font-semibold mb-3">Navegação — Sidebar</h3>
          <p className="text-sm text-muted-foreground">
            Item <strong>&quot;Monitor de Varreduras&quot;</strong> adicionado ao grupo{' '}
            <strong>Configurações</strong> em <code>src/components/Sidebar.tsx</code> com{' '}
            <code>minRole: &apos;admin&apos;</code> e rota <code>/admin/scan-monitor</code>.
          </p>
        </section>

        {/* Section 28 — Middleware Route Guards */}
        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            28. ★ NOVO — Middleware de Proteção de Rotas
          </h2>

          <h3 className="text-base font-semibold mb-3">Arquivo</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>src/middleware.ts</code>
          </div>

          <h3 className="text-base font-semibold mb-3">Rotas Protegidas</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Padrões de rota protegidos
const PROTECTED_ROUTES = [
  '/admin/:path*',        // Todas as sub-rotas de /admin
  '/painel-fornecedores', // Painel de fornecedores
];

// Roles com acesso permitido
const ALLOWED_ROLES = ['admin', 'master_admin'];`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Lógica de Verificação</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Fluxo do middleware (simplificado)
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Verifica se a rota é protegida
  if (!isProtectedRoute(pathname)) return NextResponse.next();

  // 2. Verifica sessão Supabase via cookie
  const session = await getSession(request);
  if (!session) {
    return NextResponse.redirect(
      new URL(\`/login?redirect=\${pathname}\`, request.url)
    );
  }

  // 3. Verifica role em user_profiles
  const role = await getUserRole(session.user.id);

  // 4. Fallback: verifica JWT metadata
  const jwtRole = session.user.app_metadata?.role;
  const effectiveRole = role ?? jwtRole;

  // 5. Verifica permissão
  if (!ALLOWED_ROLES.includes(effectiveRole)) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Configuração do Matcher</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Configuração do matcher para o Next.js
export const config = {
  matcher: [
    '/admin/:path*',
    '/painel-fornecedores',
  ],
};`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Comportamento de Redirecionamento</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Condição
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Destino
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Query Params
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">Sem sessão</td>
                  <td className="p-3 border border-border font-mono text-xs">/login</td>
                  <td className="p-3 border border-border font-mono text-xs">
                    ?redirect=/caminho-original
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Role insuficiente</td>
                  <td className="p-3 border border-border font-mono text-xs">/</td>
                  <td className="p-3 border border-border">Nenhum</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Role válido</td>
                  <td className="p-3 border border-border">Página solicitada</td>
                  <td className="p-3 border border-border">Nenhum</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Importante:</strong> O middleware é executado no Edge Runtime do Next.js,
            antes do React. Ele não tem acesso ao contexto React (<code>AuthContext</code>). A
            verificação de role é feita diretamente via Supabase server client com cookies de
            sessão.
          </div>
        </section>

        {/* Section 29 — notify-scan-failure API */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            29. ★ NOVO — API notify-scan-failure
          </h2>

          <h3 className="text-base font-semibold mb-3">Arquivo</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>src/app/api/notify-scan-failure/route.ts</code>
          </div>

          <h3 className="text-base font-semibold mb-3">Especificação do Endpoint</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Campo
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Valor
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-semibold">Método</td>
                  <td className="p-3 border border-border font-mono">POST</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">URL</td>
                  <td className="p-3 border border-border font-mono">/api/notify-scan-failure</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-semibold">Autenticação</td>
                  <td className="p-3 border border-border">
                    Sessão Supabase (cookie) — requer role admin
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Content-Type</td>
                  <td className="p-3 border border-border font-mono">application/json</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Request Body</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`{
  "chainId": "chain-carrefour",      // ID da rede com falha
  "chainName": "Grupo Carrefour",    // Nome para exibição no email
  "status": "error",                 // Status atual da varredura
  "coverageRate": 23.5,              // Taxa de cobertura (%)
  "lastScan": "2026-10-12T22:00:00Z" // ISO 8601 — hora do último scan
}`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Lógica Interna</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// 1. Busca destinatários: todos os admins/master_admins
const { data: admins } = await supabase
  .from('user_profiles')
  .select('email, full_name')
  .in('role', ['admin', 'master_admin'])
  .eq('is_active', true);

// 2. Envia email HTML via Resend para cada destinatário
await resend.emails.send({
  from: 'PrecoBR <noreply@precobr.com.br>',
  to: admins.map(a => a.email),
  subject: \`⚠️ Falha na varredura: \${chainName}\`,
  html: buildEmailHTML({ chainName, status, coverageRate, lastScan })
});

// 3. Retorna resultado
return { success: true, notified: admins.length }`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Template do Email</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Cabeçalho com logo PrecoBR e cor de alerta (vermelho)</li>
            <li>
              Título: <em>&quot;⚠️ Falha na Varredura — [Nome da Rede]&quot;</em>
            </li>
            <li>Tabela com: Rede, Status, Cobertura, Último Scan</li>
            <li>
              Botão CTA: <em>&quot;Ver Monitor de Varreduras&quot;</em> → link para{' '}
              <code>/admin/scan-monitor</code>
            </li>
            <li>Rodapé com data/hora do envio</li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Resposta</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-4 overflow-x-auto">
            <pre>{`// Sucesso
{ "success": true, "notified": 3, "message": "3 stakeholders notificados" }

// Erro (sem destinatários)
{ "success": false, "error": "Nenhum admin encontrado" }

// Erro (Resend falhou)
{ "success": false, "error": "Falha ao enviar email: [mensagem]" }`}</pre>
          </div>

          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Dependência:</strong> Requer <code>RESEND_API_KEY</code> configurado no
            arquivo <code>.env</code>. Sem esta chave, o endpoint retornará erro 500.
          </div>
        </section>

        {/* Section 30 — Regional Data Migration */}
        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            30. ★ NOVO — Migração de Dados Regionais (Outras Regiões)
          </h2>

          <h3 className="text-base font-semibold mb-3">Arquivo de Migração</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>supabase/migrations/20261012231000_seed_chain_prices_other_regions.sql</code>
          </div>

          <h3 className="text-base font-semibold mb-3">Objetivo</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            Popular a tabela <code>chain_prices</code> com dados de preços para as redes das regiões
            Sudeste, Centro-Oeste, Norte e Nordeste. Antes desta migração, apenas as redes da região
            Sul possuíam dados de preços, causando dashboards regionais vazios para as demais
            regiões.
          </p>

          <h3 className="text-base font-semibold mb-3">Estrutura da Migração</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`-- Para cada região (Sudeste, Centro-Oeste, Norte, Nordeste):
-- 1. Deleta registros existentes das redes afetadas (idempotência)
DELETE FROM chain_prices WHERE chain_id IN (
  SELECT id FROM supermarket_chains WHERE coverage_region = 'Sudeste'
);

-- 2. Insere novos registros com variação regional
INSERT INTO chain_prices (product_id, chain_id, price, in_stock, scanned_at)
SELECT
  p.id,
  c.id,
  -- Preço com variação regional aplicada
  ROUND((p.avg_price * regional_multiplier)::numeric, 2),
  true,
  NOW()
FROM products p
CROSS JOIN supermarket_chains c
WHERE c.coverage_region = 'Sudeste'
  AND p.id IN (/* top 10 produtos core */);`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Multiplicadores Regionais</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Região
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Multiplicador
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Justificativa
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">Sul</td>
                  <td className="p-3 border border-border font-mono">1.00</td>
                  <td className="p-3 border border-border">Referência (média nacional)</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Sudeste</td>
                  <td className="p-3 border border-border font-mono">1.00</td>
                  <td className="p-3 border border-border">Na média nacional</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Centro-Oeste</td>
                  <td className="p-3 border border-border font-mono">1.03</td>
                  <td className="p-3 border border-border">+3% — custo logístico moderado</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Norte</td>
                  <td className="p-3 border border-border font-mono">1.05 – 1.12</td>
                  <td className="p-3 border border-border">
                    +5–12% — alto custo logístico (Amazônia)
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Nordeste</td>
                  <td className="p-3 border border-border font-mono">1.05 – 1.12</td>
                  <td className="p-3 border border-border">
                    +5–12% — custo logístico e menor concorrência
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Volume de Dados Inseridos</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Total de registros:</strong> 450 (45 redes × 10 produtos core)
            </li>
            <li>
              <strong>Regiões cobertas:</strong> Sudeste, Centro-Oeste, Norte, Nordeste
            </li>
            <li>
              <strong>Produtos core:</strong> Arroz, Feijão, Óleo, Açúcar, Farinha, Leite, Café,
              Macarrão, Sal, Manteiga
            </li>
            <li>
              <strong>Idempotência:</strong> DELETE + INSERT garante que re-execuções não duplicam
              dados
            </li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Tabelas Afetadas</h3>
          <div className="overflow-x-auto mb-4">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Operação
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Observação
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-mono text-xs">chain_prices</td>
                  <td className="p-3 border border-border">DELETE + INSERT</td>
                  <td className="p-3 border border-border">Apenas redes das regiões afetadas</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-mono text-xs">products</td>
                  <td className="p-3 border border-border">SELECT (leitura)</td>
                  <td className="p-3 border border-border">Referência para avg_price base</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs">supermarket_chains</td>
                  <td className="p-3 border border-border">SELECT (leitura)</td>
                  <td className="p-3 border border-border">Filtra por coverage_region</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 31 — Monitor de Produtos Technical */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            31. ★ NOVO — Monitor de Produtos: Implementação Técnica
          </h2>

          <h3 className="text-base font-semibold mb-3">Arquivo Principal</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <code>src/app/monitorar-produtos/page.tsx</code>
          </div>

          <h3 className="text-base font-semibold mb-3">Fontes de Dados</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Operação
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Finalidade
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['products', 'SELECT', 'Busca de produtos para adicionar ao monitoramento'],
                  ['chain_prices', 'SELECT', 'Preços por rede para cada produto monitorado'],
                  [
                    'watchlist',
                    'SELECT / INSERT / DELETE',
                    'Persiste a lista de produtos monitorados por usuário',
                  ],
                  [
                    'price_thresholds',
                    'SELECT / INSERT / UPDATE',
                    'Alertas de preço (min/max R$) por produto',
                  ],
                  ['threshold_alerts', 'SELECT', 'Alertas disparados para exibir banners'],
                ]?.map(([t, o, d], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-mono text-xs text-primary">{t}</td>
                    <td className="p-3 border border-border font-mono text-xs">{o}</td>
                    <td className="p-3 border border-border">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Interfaces TypeScript</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`interface MonitoredProduct {
  id: string;
  name: string;
  brand: string;
  category: string;
  avg_price: number;
  weekly_change: number;
  alert?: ProductAlert;
  chainPrices?: ChainPrice[];
}

interface ProductAlert {
  id: string;
  product_id: string;
  min_price?: number;   // Limiar mínimo em R$
  max_price?: number;   // Limiar máximo em R$
  triggered: boolean;   // Se o alerta foi disparado
  triggered_at?: string;
}

interface ChainPrice {
  chain_id: string;
  chain_name: string;
  price: number;
  in_stock: boolean;
  scanned_at: string;
}`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Lógica de Detecção de Alerta</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`// Verificação de disparo de alerta (client-side)
function isAlertTriggered(product: MonitoredProduct): boolean {
  if (!product.alert) return false;
  const { min_price, max_price } = product.alert;
  const currentPrice = product.avg_price;

  if (min_price !== undefined && currentPrice < min_price) return true;
  if (max_price !== undefined && currentPrice > max_price) return true;
  return false;
}

// Banners de alerta disparados
const triggeredAlerts = monitoredProducts.filter(isAlertTriggered);`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Filtros de Exibição</h3>
          <div className="bg-muted rounded-xl p-4 font-mono text-xs mb-6 overflow-x-auto">
            <pre>{`type FilterTab = 'all' | 'with_alert' | 'triggered';

const filteredProducts = monitoredProducts
  .filter(p => {
    if (filter === 'with_alert') return !!p.alert;
    if (filter === 'triggered') return isAlertTriggered(p);
    return true; // 'all'
  })
  .filter(p =>
    searchQuery === '' ||
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );`}</pre>
          </div>

          <h3 className="text-base font-semibold mb-3">Persistência de Alertas</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            Os alertas de preço configurados no Monitor de Produtos são salvos na tabela{' '}
            <code>price_thresholds</code> com <code>target_type = &apos;product&apos;</code> e{' '}
            <code>threshold_type = &apos;brl&apos;</code>. Cada produto pode ter até dois limiares:
            um para preço mínimo e um para preço máximo.
          </p>

          <h3 className="text-base font-semibold mb-3">Navegação — Sidebar</h3>
          <p className="text-sm text-muted-foreground">
            Item <strong>&quot;Monitor de Produtos&quot;</strong> adicionado ao grupo{' '}
            <strong>Principal</strong> em <code>src/components/Sidebar.tsx</code> com{' '}
            <code>minRole: &apos;analyst&apos;</code> e rota <code>/monitorar-produtos</code>.
          </p>

          <h3 className="text-base font-semibold mb-3">Migrações Relacionadas</h3>
          <p className="text-sm text-muted-foreground">
            O Monitor de Produtos utiliza as tabelas existentes <code>watchlist</code>,{' '}
            <code>price_thresholds</code> e <code>threshold_alerts</code> — não requer novas
            migrações. As tabelas foram criadas nas migrações{' '}
            <code>20260906230000_watchlist.sql</code> e{' '}
            <code>20260905140000_price_thresholds.sql</code>.
          </p>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            32. ★ NOVO — Biblioteca Fiscal (importação de notas)
          </h2>
          <h3 className="text-base font-semibold mb-3">Arquivos</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Arquivo
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Responsabilidade
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'src/lib/fiscal/chave.ts',
                    'Chave de acesso (44, DV módulo 11) e CNPJ numérico/alfanumérico; UF pelo código',
                  ],
                  [
                    'src/lib/fiscal/parseXml.ts',
                    'XML de NF-e 55, NFC-e 65 e CF-e SAT 59 (fast-xml-parser 5.12.1); recusa evento, cancelamento, NFS-e e DOCTYPE',
                  ],
                  [
                    'src/lib/fiscal/parsePdfText.ts',
                    'Texto de DANFE/cupom em PDF: âncora na chave validada; itens por duas regex de colunas ou, se nenhuma servir, pela leitura por posição da tela de consulta; PDF sem texto devolve erro específico; sempre sinaliza conferência',
                  ],
                  [
                    'src/lib/fiscal/parsePdfConsulta.ts',
                    'Tela de consulta da NFC-e impressa em PDF (cupom estreito, item em 1-3 linhas): monta cada item a partir da âncora "Qtde.:" usando x/y dos trechos; bloco do item = linhas coladas (gap <= 5); total na coluna da direita',
                  ],
                  [
                    'src/lib/fiscal/pdfText.ts',
                    'Extrai linhas e trechos com posição (extractPdfContent) do PDF no navegador com pdfjs-dist 6.4.299 (importado dinamicamente; o arquivo não sai da máquina)',
                  ],
                  ['src/lib/fiscal/reforma.ts', 'Regras da reforma tributária (veja a seção 33)'],
                  ['src/lib/fiscal/types.ts', 'FiscalDoc, FiscalItem, ParseResult'],
                  [
                    'src/app/importar-nfe/page.tsx',
                    'Tela: leitura dos arquivos, conferência, bloqueio de nota repetida, gravação',
                  ],
                ]?.map(([a, b], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-mono text-xs text-primary">{a}</td>
                    <td className="p-3 border border-border">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Decisões de projeto</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>LGPD:</strong> o grupo <code>dest</code> (CPF e nome do consumidor) nunca é
              lido; um teste garante que o CPF fictício não aparece na saída. As tabelas não têm
              coluna para dados do consumidor.
            </li>
            <li>
              <strong>Valores como texto:</strong> o parser usa <code>parseTagValue: false</code>,
              para códigos como &quot;00123&quot; e &quot;SEM GTIN&quot; não virarem número.
            </li>
            <li>
              <strong>Preço:</strong> grava o preço líquido por unidade (valor do item menos
              desconto, dividido pela quantidade). No SAT usa <code>vItem</code>.
            </li>
            <li>
              <strong>Autorização:</strong> NF-e/NFC-e com <code>cStat</code> diferente de 100/150 é
              recusada; sem protocolo é só aviso. O SAT não traz protocolo.
            </li>
            <li>
              <strong>Teste:</strong> <code>tests/fiscalParse.test.ts</code> (casos de XML, PDF e da
              tela de consulta), só com notas e CNPJ fictícios com dígito verificador válido. Em
              05/12/2026 o leitor por posição foi conferido em 2 PDFs reais da tela de consulta de
              SP (20 e 12 itens): contagem de itens e soma dos totais bateram com o rodapé de cada
              nota. Outros emissores e outras SEFAZ podem ter layouts diferentes.
            </li>
            <li>
              <strong>PDF sem texto:</strong> &quot;Microsoft Print to PDF&quot; converte letras em
              vetores (sem camada de texto). OCR foi medido e NÃO adotado: na página limpa leu a
              chave (validada pelo dígito verificador) e o total, mas nas linhas de item sobrepostas
              a confiança caiu a 65% e só 11 de 20 códigos foram achados. Sem itens a importação não
              serve; a saída é &quot;Salvar como PDF&quot; ou o XML.
            </li>
            <li>
              <strong>tsconfig:</strong> <code>allowImportingTsExtensions</code> ligado (projeto
              noEmit) para os testes do Node importarem os módulos com extensão <code>.ts</code>.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Esquema</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Colunas adicionadas (migração 20261204160000)
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'nfe_imports',
                    'modelo, serie, origem (xml/pdf), autorizada, reforma_vigente, total_cbs, total_ibs, total_is; índice único (user_id, chave_nfe)',
                  ],
                  [
                    'nfe_product_prices',
                    'valor_desconto, class_trib, cst_ibscbs, v_cbs, v_ibs, v_is, reforma_status',
                  ],
                ]?.map(([a, b], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-mono text-xs text-primary">{a}</td>
                    <td className="p-3 border border-border">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Limites conhecidos: NFC-e não tem download público do XML (o usuário o obtém no
            estabelecimento); não há consulta por QR code nem NFS-e; os nomes dos campos IBSCBS/IS
            do XML seguem a NT 2025.002 e ainda não foram conferidos com uma nota real de 2027.
          </p>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            33. ★ NOVO — Reforma Tributária (CBS, IBS, IS)
          </h2>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Vigência:</strong> constante <code>REFORMA_INICIO = 2027-01-01</code>. Só
              notas com data de emissão (dia, horário de Brasília, como escrito na nota) nessa data
              ou depois são calculadas; antes disso o status é <code>fora_vigencia</code> e os
              valores ficam NULL.
            </li>
            <li>
              <strong>Fonte 1, declarado:</strong> valores do XML nos grupos <code>IBSCBS</code> e{' '}
              <code>IS</code> de cada item (<code>vCBS</code>, <code>vIBS</code> ou soma de{' '}
              <code>vIBSUF</code> e <code>vIBSMun</code>, <code>vIS</code>), buscados de forma
              tolerante. Tem prioridade.
            </li>
            <li>
              <strong>Fonte 2, estimado:</strong> base (valor líquido do item) vezes a alíquota
              válida na data, de <code>tax_reform_rates</code>.{' '}
              <strong>Nenhuma alíquota está no código.</strong> Vence a de maior{' '}
              <code>valid_from</code> quando há sobreposição.
            </li>
            <li>
              <strong>Dinheiro em centavos inteiros</strong> para evitar erro de ponto flutuante nas
              somas.
            </li>
            <li>
              <strong>Status por item:</strong> <code>declarado</code>, <code>estimado</code>,{' '}
              <code>sem_campos</code> (nota sem campos e sem alíquotas), <code>sem_aliquota</code>{' '}
              (há alíquotas, mas nenhuma vale na data) e <code>fora_vigencia</code>.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">tax_reform_rates</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <pre>{`tax        text    CBS | IBS | IS
rate_pct   numeric 0..100
valid_from date    >= 2027-01-01 (CHECK)
valid_to   date    nulo = sem fim
source     text    NOT NULL, minimo 5 caracteres (norma que fixa a aliquota)
RLS: leitura para authenticated; escrita somente master_admin (has_min_role)`}</pre>
          </div>
          <p className="text-xs text-muted-foreground">
            Tela de cadastro: <code>src/app/admin/aliquotas-reforma/page.tsx</code> (valida
            sobreposição de períodos no cliente).
          </p>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            34. ★ NOVO — Detecção de Anomalias (robust z-score)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Migração <code>20261204110000</code>. Duas funções:{' '}
            <code>price_anomaly_candidates()</code> (somente leitura, serve de simulação e de teste)
            e <code>detect_price_anomalies()</code> (grava os candidatos ainda não gravados e
            devolve quantas linhas inseriu). Cron <code>detect-price-anomalies</code> às 18:30 UTC.
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Série:</strong> produto, rede e item da loja, uma observação por dia (a
              última), de <code>chain_price_history</code>.
            </li>
            <li>
              <strong>Linha de base:</strong> mediana dos preços anteriores (até 30 dias, mínimo de
              5 dias). Escala: 1,4826 vezes a MAD, com piso de 2% da mediana.
            </li>
            <li>
              <strong>Critério:</strong> |z| de 4 ou mais, desvio de 15% ou mais e mudança de 5% ou
              mais desde a observação anterior (só o dia do salto é sinalizado), observação dos
              últimos 3 dias, uma anomalia por produto e rede.
            </li>
            <li>
              <strong>Severidade:</strong> pelo desvio: 50% ou mais crítica, 30% alta, 20% média,
              senão baixa.
            </li>
            <li>
              <strong>Idempotência:</strong> colunas <code>observed_at</code> e{' '}
              <code>item_key</code> com índice único parcial; rodar de novo não duplica.
            </li>
            <li>
              <strong>Limitação:</strong> sem sazonalidade (histórico de ~35 dias); erro de
              casamento de produto aparece como salto de preço. As 8 linhas antigas de seed têm{' '}
              <code>detection_method = &apos;demo_seed&apos;</code> e as telas as ocultam.
            </li>
            <li>
              <strong>Função refresh_scan_derived_data:</strong> o bloco antigo de anomalias{' '}
              <code>scan_jump</code> foi removido dela (migração 20261204130000) para não duplicar.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            35. ★ NOVO — Trava de Chaves e Limites da API (api_gate)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Migração <code>20261204120000</code>. Código: <code>src/lib/api/gate.ts</code>{' '}
            (servidor), <code>src/lib/api/gateCore.ts</code> (funções puras testadas) e a função SQL{' '}
            <code>public.api_gate(key_hash, ip_hash, endpoint)</code>.
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Fluxo:</strong> <code>withApiGate</code> envolve as 4 rotas de{' '}
              <code>/api/v1</code>. Extrai a chave (<code>x-api-key</code> ou Bearer com prefixo{' '}
              <code>pbr_</code>), calcula o SHA-256 e chama o RPC. Resposta 401 para chave inválida
              e 429 para limite excedido.
            </li>
            <li>
              <strong>Contadores:</strong> tabela <code>api_rate_counters</code> (sem grants para
              anon e authenticated; só a função definer escreve). Janelas por minuto, por hora
              (visitante) e por mês. Limpeza diária pelo cron <code>api-gate-cleanup</code>.
            </li>
            <li>
              <strong>Privacidade:</strong> o IP nunca chega ao banco em claro: SHA-256 com sal{' '}
              <code>API_RATE_SALT</code> (variável de ambiente; sem ela usa um valor padrão do
              código).
            </li>
            <li>
              <strong>Falha aberta:</strong> se o RPC falhar, a requisição passa (a API continua
              disponível).
            </li>
            <li>
              <strong>Cache:</strong> respostas de visitante são cacheadas pela CDN; por isso o{' '}
              <code>Vary: x-api-key, Authorization</code>, respostas com chave são{' '}
              <code>private, no-store</code>, e <code>X-RateLimit-Remaining</code> e{' '}
              <code>Reset</code> são omitidos nas respostas cacheáveis (ficariam congelados).
            </li>
            <li>
              <strong>Guardrail:</strong> <code>api_gate</code> está na lista de exceções do{' '}
              <code>anon_definer_unchecked</code>; o guardrail 11 garante que{' '}
              <code>api_rate_counters</code> continua sem acesso direto.
            </li>
            <li>
              <strong>Não aplicado ainda:</strong> o campo <code>features</code> dos planos (todas
              as rotas valem para qualquer chave).
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            36. ★ NOVO — Rotinas de Recálculo (pg_cron) e Dados Derivados
          </h2>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Cron (UTC)
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Função
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Migração e comportamento
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['18:30', 'detect_price_anomalies()', '20261204110000: anomalias robust_z'],
                  [
                    '18:50',
                    'refresh_scan_derived_data()',
                    '20261204130000 + 20261217300000: scores de competitividade (v2: índice vs média do mesmo produto, preços de 14 dias, 3+ redes, mínimo 30/10 produtos, nota absoluta 50 = média, +2,5 pt por 1% abaixo) e alertas de cartel; timeout 10 min; sem o DELETE do histórico',
                  ],
                  [
                    '19:10',
                    'refresh_cesta_basica_prices()',
                    '20261217100000 (substitui 20261204140000/170000): recalcula a cesta de cesta_basica_coletas (12 itens, menor preço do item por rede, faixa 0,5-2x a mediana entre redes, 3 redes por item; prev mês = coleta de 25-35 dias, mesmo método); só substitui se houver 20 ou mais linhas',
                  ],
                  [
                    '18:00-18:30',
                    'cesta-basket-scan (4 blocos)',
                    '20261217100000: edge function que busca os itens da cesta por texto (ft=) em cada rede VTEX e grava via ingest_cesta_coletas() em cesta_basica_coletas; regras em supabase/functions/_shared/cestaCollect.ts (testadas)',
                  ],
                  [
                    '18:40',
                    'evaluate_price_thresholds()',
                    '20261217500000: confere price_thresholds (produto, categoria, inflação) sobre chain_price_history e grava em threshold_alerts. Preço atual = leitura mais recente em 36 h; anterior = mesma chave de item há 20 h ou mais; só altas entre 0,5x e 2x; inflação = mediana de 30+ pares; sem repetir no mesmo dia. Substitui a conferência que existia só em weekly-price-scan (~50 produtos)',
                  ],
                  [
                    '19:20',
                    'refresh_product_changes()',
                    '20261204150000 e 180000: monthly_change do histórico (séries até ±20%); yearly_change NULL; só altera se houver 20 ou mais produtos',
                  ],
                ]?.map(([a, b, c], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border">{a}</td>
                    <td className="p-3 border border-border font-mono text-xs text-primary">{b}</td>
                    <td className="p-3 border border-border">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Lições registradas</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>Timeout por papel:</strong> o papel <code>authenticated</code> tem{' '}
              <code>statement_timeout</code> de 8 s; o <code>weekly-price-scan</code> chamava a
              função pesada com esse papel e ela falhava em silêncio (parou em 11/10). Rotinas
              pesadas rodam pelo pg_cron (papel postgres) e registram em <code>cron_job_log</code>.
              Desde 05/12/2026 a chamada foi removida da varredura (deploy feito); o cron{' '}
              <code>refresh-derived-data</code> (<code>50 18 * * *</code>) é o único responsável.
            </li>
            <li>
              <strong>NULL é diferente de 0:</strong> variação não medida fica NULL e a interface
              mostra &quot;—&quot; (<code>src/lib/formatChange.ts</code>); 0 diria que o preço não
              mudou.
            </li>
            <li>
              <strong>Comparação justa da cesta:</strong> <code>src/lib/cestaComparison.ts</code>{' '}
              compara redes só nos itens que todas têm e agrupa redes regionais com preços
              idênticos.
            </li>
            <li>
              <strong>Detector de duplicados:</strong> <code>src/lib/duplicateScore.ts</code>{' '}
              bloqueia marca ou unidade diferentes e usa o par mais fraco do grupo; a fusão é
              irreversível.
            </li>
            <li>
              <strong>Função que grava não roda em modo somente leitura:</strong> separar a consulta
              (testável) da gravação.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            37. ★ NOVO — Verificação, CI e Procedimento de Entrega
          </h2>
          <h3 className="text-base font-semibold mb-3">Antes de cada push</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs mb-4">
            <pre>{`npx tsc --noEmit -p .     # tipos: 0 erros
npx next lint            # 0 erros e 0 avisos de any (o Prettier tambem bloqueia o build)
npx next build           # o mesmo que a Vercel executa
npm test                 # 68 testes (node:test)
python scripts/check_db_refs.py   # tabelas, RPCs e colunas do codigo existem no banco`}</pre>
          </div>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>CI:</strong> <code>.github/workflows/ci.yml</code> (tsc, testes e build) roda
              a cada push. Não acessa o banco de produção de propósito: o repositório é público e um
              token vazado abriria o banco.
            </li>
            <li>
              <strong>Banco:</strong> <code>npm run verify:db</code> roda os 10 guardrails de RLS (
              <code>supabase/tests/rls_guardrails.sql</code>) e o verificador de referências, ambos
              somente leitura, com a Supabase CLI logada.
            </li>
            <li>
              <strong>Migrações:</strong> aplicadas manualmente pelo SQL Editor; o arquivo traz{' '}
              <code>ACCEPTANCE</code> e <code>ROLLBACK</code> no cabeçalho. Se a função só é criada
              (não executada), rode-a uma vez para ver o efeito sem esperar o cron.
            </li>
            <li>
              <strong>Avisos de dados:</strong> componente{' '}
              <code>src/components/DataNotice.tsx</code> (tons demo, stale e partial); o aviso de
              desatualização calcula a idade real do dado.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">
            Migrações desta fase (aplicar nesta ordem)
          </h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs">
            <pre>{`20261202130000 protege o papel (role) do usuario
20261202140000 a 190000 crons com segredo, RLS fechada, fusao de produtos, leitura restrita
20261204100000 feature_backlog_status (so master admin)
20261204110000 deteccao de anomalias
20261204120000 api_gate (chaves e limites)
20261204130000 refresh_scan_derived_data seguro + cron
20261204140000 cesta basica real + cron
20261204150000 variacoes reais + cron
20261204160000 notas (modelos 55/65/59) + tax_reform_rates
20261204170000 e 180000 janelas de ruido da cesta e das variacoes
20261205100000 exportacao agendada: claim atomico, limites, cron horario`}</pre>
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            38. ★ NOVO — Exportação Agendada (Edge Function send-scheduled-exports)
          </h2>
          <h3 className="text-base font-semibold mb-3">Fluxo</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Cron:</strong> <code>send-scheduled-exports-hourly</code> (
              <code>5 * * * *</code>) chama a função com <code>scan_cron_headers()</code> (header{' '}
              <code>x-scan-secret</code>).
            </li>
            <li>
              <strong>Reivindicação atômica:</strong>{' '}
              <code>claim_due_scheduled_exports(p_limit)</code> (SECURITY DEFINER, execução só para{' '}
              <code>service_role</code>) seleciona os vencidos com{' '}
              <code>FOR UPDATE SKIP LOCKED</code> e já grava o próximo <code>next_send_at</code> via{' '}
              <code>compute_next_export_send</code>. Duas execuções simultâneas não enviam o mesmo
              agendamento; se o cron atrasar, o envio ocorre uma vez e pula para a próxima data
              futura.
            </li>
            <li>
              <strong>Envio manual:</strong> a tela chama a função com{' '}
              <code>{'{ scheduleId }'}</code> e o JWT do usuário. A leitura do agendamento usa o
              cliente do usuário, então a RLS garante a posse. Limite de 1 envio a cada 10 minutos (
              <code>last_sent_at</code>).
            </li>
            <li>
              <strong>Relatórios suportados:</strong> price_comparison, chain_competitiveness,
              inflation_weekly, basket_summary e top_movers. O resumo da cesta mostra o custo só dos
              itens com preço, junto com a contagem de itens. watchlist_alerts lê a tabela{' '}
              <code>watchlist</code> com filtro explícito por <code>user_id</code> do dono do
              agendamento (o cliente do cron usa a chave de serviço e ignora a RLS; sem esse filtro
              um usuário receberia a lista de outro). Tipo desconhecido registra falha explícita em{' '}
              <code>export_logs</code>. Formatos: CSV (separador <code>;</code>, com BOM) e PDF
              gerado com <code>pdf-lib@1.17.1</code> (Helvetica padrão, A4 paisagem, cabeçalho
              repetido por página, texto limpo para Latin-1, máximo de 1000 linhas). Validado em
              produção em 05/12/2026 (CSV e PDF recebidos).
            </li>
            <li>
              <strong>Segurança:</strong> CSV com escape de aspas e prefixo contra injeção de
              fórmula (=, +, -, @); HTML do e-mail com escape; um e-mail por destinatário (ninguém
              vê os demais).
            </li>
            <li>
              <strong>Anti-abuso:</strong> o gatilho <code>validate_scheduled_export</code> limita a
              5 destinatários, valida o formato do e-mail e permite no máximo 10 agendamentos por
              usuário. Ele dispara só em INSERT e quando <code>recipients</code> muda.
            </li>
            <li>
              <strong>Remetente:</strong>{' '}
              <code>PrecoBR &lt;relatorios@mail.precobr.com.br&gt;</code>, mesmo domínio verificado
              das outras funções de e-mail.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Verificação</h3>
          <div className="bg-muted rounded-lg p-3 font-mono text-xs">
            <pre>{`select jobname, schedule, active from cron.job where jobname = 'send-scheduled-exports-hourly';
-- esperado: 5 * * * * | true
select has_function_privilege('authenticated','public.claim_due_scheduled_exports(integer)','execute');
-- esperado: false (so service_role executa)`}</pre>
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            39. ★ NOVO — Segmentos de mercado e Farmácia (etapa 1)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Segmentos são dados, não código. Migrações (todas aplicadas em produção, prefixo{' '}
            <code>20261208</code>): <code>100000_market_segments</code>,{' '}
            <code>110000_households_people</code>, <code>111000_households_hardening</code>,{' '}
            <code>112000_households_leave_consent</code>,{' '}
            <code>113000_households_leave_responsavel</code>,{' '}
            <code>120000_classify_nfe_segment</code>, <code>121000_segment_rules_hardening</code>,{' '}
            <code>130000_segment_categories</code>, <code>131000_ncm_category_map_freeze</code>,{' '}
            <code>140000_spending_by_segment</code>, <code>141000_spending_owner_fallback</code>,{' '}
            <code>150000_segment_isolation</code>.
          </p>
          <h3 className="text-base font-semibold mb-3">Tabelas</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tabela
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Papel
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    market_segments
                  </td>
                  <td className="p-3 border border-border">
                    Segmentos: supermercado (compartilhável), farmácia (sensível), outros.
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    segment_name_rules
                  </td>
                  <td className="p-3 border border-border">
                    Regex sobre o nome da loja. Padrão inválido é rejeitado ao salvar e ignorado na
                    importação.
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    segment_item_rules
                  </td>
                  <td className="p-3 border border-border">
                    NCMs decisivos por segmento (farmácia: só 3003 a 3006).
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    segment_category_map
                  </td>
                  <td className="p-3 border border-border">
                    Prefixo de NCM (2 a 8 dígitos) para categoria; vence o prefixo mais longo.
                    Supermercado copiado de ncm_category_map.
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    ncm_category_map
                  </td>
                  <td className="p-3 border border-border">
                    DEPRECADA e congelada (131000); a fonte agora é segment_category_map.
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    households / household_people
                  </td>
                  <td className="p-3 border border-border">
                    Casa e pessoas (com ou sem conta; só apelido). status: convidado, ativo, saiu.
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    household_share
                  </td>
                  <td className="p-3 border border-border">
                    Compartilhamento por pessoa e segmento; segmentos sensíveis desligados por
                    padrão.
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    user_consents
                  </td>
                  <td className="p-3 border border-border">
                    Consentimento por pessoa. Titular com conta consente por si; responsável só por
                    menor sem conta. INSERT força now(); só revogado_em pode mudar.
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs text-primary">
                    nfe_imports
                  </td>
                  <td className="p-3 border border-border">
                    Novas colunas: segmento e person_id (de quem é a compra). user_id continua sendo
                    quem importou e é imutável. Sem person_id, a nota é do importador.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Classificação na importação</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Trigger + <code>classify_nfe_segment</code>, em ordem: (0) correção do próprio usuário
            para aquela loja; (1) <code>nfe_rede_map</code> pela raiz do CNPJ; (2) nome da loja; (3)
            itens decisivos com 50% ou mais; senão <code>outros</code>. A correção só passa por{' '}
            <code>set_my_nfe_segment</code> (UPDATE direto em <code>segmento</code> é negado por
            column grants) e também vale para notas futuras da mesma loja daquele usuário.{' '}
            <code>segment_divergence_report()</code> é só para admin.
          </p>
          <h3 className="text-base font-semibold mb-3">Visibilidade e saída da casa</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              Enxerga a nota quem importou ou o dono da compra. Admin vê o cabeçalho das notas de
              outros, mas nunca os itens de segmentos sensíveis.
            </li>
            <li>
              Sair: status <code>saiu</code>, consentimentos próprios e os concedidos por ele a
              outros são revogados, shares apagados e o responsável de menores é limpo.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">RPCs de gastos</h3>
          <p className="text-sm text-muted-foreground mb-4">
            <code>my_spending_monthly</code>, <code>my_spending_by_category</code> e{' '}
            <code>my_price_pairs</code> recebem <code>p_year</code>, <code>p_segmento</code> (padrão{' '}
            <code>supermercado</code>) e <code>p_scope</code> (<code>eu</code> ou <code>casa</code>
            ); <code>my_segments</code> lista os segmentos com notas. O escopo <code>casa</code>{' '}
            soma só o que cada membro compartilha e nunca identifica o membro.
          </p>
          <h3 className="text-base font-semibold mb-3">Categorias, Pix/dinheiro e mapa apurado</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <code>segment_category(segmento, ncm, nome)</code>: escolha do usuário (
              <code>spending_item_overrides</code>) &gt; cache <code>segment_category_cache</code>{' '}
              &gt; cálculo (<code>segment_category_compute</code>: NCM de 4+ dígitos, regras de{' '}
              <code>segment_keyword_rules</code> com a palavra mais à esquerda vencendo, capítulo do
              NCM, &quot;Outros&quot;). O cache existe porque o PostgreSQL guarda só 32 regex
              compiladas: com 63 regras, 1.648 itens levavam 41,9 s (estouro do timeout); com cache,
              0,3 s. É preenchido pelo cron <code>category-cache-fill</code> e limpo por gatilho ao
              editar regras ou mapa.
            </li>
            <li>
              <code>manual_spendings</code> (RLS própria): data, valor, descrição já higienizada no
              navegador (sem CPF/CNPJ/telefone/e-mail), forma, categoria, fonte,{' '}
              <code>ref_externa</code> (índice único por usuário, evita reimportar o mesmo extrato)
              e <code>status</code> (<code>aceito</code> ou <code>duplicata</code>). O arquivo do
              extrato nunca é enviado: OFX, CSV e PDF (pdf.js) são lidos no cliente em{' '}
              <code>src/lib/spending/statement.ts</code>.
            </li>
            <li>
              Duplicidade em <code>src/lib/spending/duplicates.ts</code> (TypeScript, testável; o
              banco não tem <code>pg_trgm</code>): janela mês anterior a posterior, valor igual no
              centavo; &quot;provável&quot; com nome semelhante (&ge; 0,5), &quot;possível&quot; com
              nome diferente a até 3 dias. Fonte de comparação: <code>my_dup_pool</code>.
            </li>
            <li>
              <code>my_spending_map(p_year)</code> devolve o grão (fonte, mês, categoria,
              estabelecimento, município, UF); a agregação mensal a anual é feita em{' '}
              <code>src/lib/spending/spendingMap.ts</code> em centavos inteiros. Conferido: a soma
              das notas no mapa é igual à das telas de supermercado e farmácia.
            </li>
            <li>
              Farmácia (dado de saúde): <code>segment_category</code> devolve &quot;Gasto com
              farmácia&quot; para todo item do segmento enquanto{' '}
              <code>user_pharmacy_consent.detalhar</code> for falso (padrão); com aceite, usa as
              regras de farmácia. A escolha manual do usuário por item continua valendo. Limite: no
              escopo <code>casa</code> o aceite aplicado é o de quem consulta; tornar por dono da
              nota antes de abrir a casa.
            </li>
            <li>
              <code>my_category_groups()</code> alimenta o seletor de 3 grupos; categorias
              adicionadas pelo usuário ficam em <code>user_custom_categories</code> (RLS própria).
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Isolamento dos agregados compartilhados</h3>
          <p className="text-sm text-muted-foreground mb-4">
            <code>price_observations</code> (fonte <code>nfe</code>, reconstruída do zero toda
            noite) e <code>cesta_basica_nfe_prices</code> leem só segmentos compartilháveis e nunca
            NCM 3003 a 3006. Um vazamento real foi encontrado e limpo em 08/09-12-2026: 70 linhas de{' '}
            <code>price_observations</code> vindas de 20 notas de farmácia importadas em 08/12 (mais
            18 linhas obsoletas) foram removidas pela reconstrução.
          </p>
          <h3 className="text-base font-semibold mb-3">Testes e verificação</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <code>supabase/tests/segments_acceptance.sql</code> (BEGIN...ROLLBACK, dados
              fictícios); bloco 12 de <code>supabase/tests/rls_guardrails.sql</code>; E2E: 83
              testes.
            </li>
            <li>
              Legado: as 50 notas antigas ficam supermercado/&apos;legado&apos;; o relatório de
              divergência sugere 8 delas como outros (revisão do dono).
            </li>
            <li>
              <strong>Item em aberto (dono):</strong> nota sem <code>person_id</code> segue o
              importador; se ele mudar de casa, notas antigas não sensíveis passam a contar na soma
              da nova casa.
            </li>
            <li>
              Próximas etapas: 1b telas da casa (convite, membros, alternância da soma); 2 economia
              genérica CMED; 3 preço teto PMC; índice de preços de farmácia só com consentimento e
              anonimização (mensal, mínimo de 5 pessoas distintas).
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            40. ★ NOVO — Catálogo real nas telas (ponte), arquivamento e índice robusto
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Desde 15/12/2026 as telas leem o catálogo real (<code>catalog_items</code>/
            <code>catalog_prices</code>, cerca de 1.850 itens com EAN verdadeiro) por uma{' '}
            <strong>ponte</strong> que espelha os preços em <code>products</code>/
            <code>chain_prices</code>. Plano e spec em <code>docs/superpowers/</code>. Migrações
            (prefixos <code>20261214</code> a <code>20261216</code>) aplicadas em produção.
          </p>
          <h3 className="text-base font-semibold mb-3">Peças</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Alcance das redes:</strong> <code>supermarket_chains.reach</code>{' '}
              (national/regional), <code>reach_states</code>, <code>reach_confirmed</code>.
              Nacionais: Assaí, Atacadão, Carrefour, GPA.
            </li>
            <li>
              <strong>Tela regional (22/12/2026):</strong> o filtro por estado usa{' '}
              <code>state</code> OU <code>reach_states</code> (<code>src/lib/chainStates.ts</code>).
              Muffato (PR/SP), Oba (SP/GO/DF) e Savegnago (SP) aparecem em cada estado onde atuam;
              as de loja virtual única repetem o mesmo índice por estado e a tabela avisa. Os
              estados selecionados sem preço aparecem abaixo do gráfico: &quot;sem preço medido
              ainda&quot; (nenhuma rede coletada) ou &quot;sem fonte liberada&quot; (Norte e
              Nordeste exceto BA).
            </li>
            <li>
              <strong>Osuper por estado (cesta):</strong> Comper MS/MT/DF/SC e Fort SC/RS/SP, uma
              loja de referência por estado (<code>_shared/osuperCatalog.ts</code>). O osuper não
              traz EAN, então alimenta só a cesta, não o índice regional. Sem loja no estado, sem
              preço (Comper GO, Fort PR, Fort MS).
            </li>
            <li>
              <strong>Norte/Nordeste, pesquisa de 22/12/2026:</strong> Nordestão (RN) e Pinheiro
              (CE) usam a plataforma Vipcommerce, e o Mateus (11 estados) usa API própria com busca
              via Algolia. Todos exigem chave embutida no site; o <code>robots.txt</code> das lojas
              Vipcommerce veda <code>/busca</code>, <code>/filtro</code> e as rotas de catálogo, e
              não há termos de uso publicados. Decisão: não coletar sem autorização das redes (ver
              pendências).
            </li>
            <li>
              <strong>Vínculo e categorias:</strong> índice único{' '}
              <code>uq_catalog_items_legacy_product</code>, <code>catalog_category_rules</code> +{' '}
              <code>catalog_item_category()</code>, fusão por EAN em{' '}
              <code>catalog_link_legacy()</code> (39 produtos, backup em{' '}
              <code>catalog_link_backup</code>, relatório em <code>catalog_link_report</code>). O
              EAN de <code>products</code> antigo era inventado; o real vem das leituras.
            </li>
            <li>
              <strong>Ponte:</strong> <code>bridge_catalog_to_products()</code> (SECURITY DEFINER,
              sem acesso de anon/authenticated), cron <code>catalog-bridge</code> às{' '}
              <strong>17:45 UTC</strong>. Cria produtos <code>cat-&lt;id&gt;</code>, faz upsert em{' '}
              <code>chain_prices</code> só quando o <code>scanned_at</code> é mais novo, copia
              leituras intermediárias para <code>chain_price_history</code> (
              <code>bridge_backfill_history</code>, últimos 3 dias), arquiva/reativa produtos
              conforme o item, atualiza a saúde das redes e grava em <code>scan_runs</code>,{' '}
              <code>scan_chain_results</code> e <code>cron_job_log</code> (job{' '}
              <code>catalog_bridge</code>).
            </li>
            <li>
              <strong>Arquivamento:</strong> 382 produtos antigos sem item real e fora da cesta
              ficaram <code>archived</code> (backup em <code>products_archive_backup</code>). A
              política de leitura <code>public_read_products</code> só mostra não arquivados; admin
              vê tudo.
            </li>
            <li>
              <strong>Cesta básica:</strong> continua pelo método antigo (por nome).{' '}
              <code>refresh_cesta_basica_prices</code> ignora produtos <code>cat-%</code>;{' '}
              <code>products.scan_legacy</code> marca os 109 produtos varridos por{' '}
              <code>daily-price-scan</code> e <code>weekly-price-scan</code> (as duas funções
              filtram <code>scan_legacy = true</code>).
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">
            Inflação: método robusto (em comparação, ainda não publicado)
          </h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <code>inflation_robust_by_chain</code> e <code>inflation_robust_national</code>: pares
              do mesmo item na mesma rede, média geométrica aparada (10% em cada ponta), saltos
              acima de 50% descartados, nacional com peso igual por rede e mínimo de 100 pares por
              rede. Produtos arquivados não entram.
            </li>
            <li>
              <code>get_inflation_comparison</code> (método atual × robusto, com o nacional sem cada
              rede e aviso de concentração a partir de 0,3 ponto),{' '}
              <code>get_inflation_by_state</code> (só rede regional confirmada de um estado, mínimo
              de 100 pares, sem interpolação) e <code>get_chain_price_level</code> (índice de preço
              por rede: razão preço/mediana do mesmo EAN, mínimo de 30 itens). Todas devolvem só
              agregados e estão na lista de exceções do guardrail{' '}
              <code>anon_definer_unchecked</code>.
            </li>
            <li>
              <code>get_operational_warnings</code> (somente admin): ponte parada há mais de 30 h,
              última execução com 0 preços e catálogo sem leitura nova; exibida no topo de{' '}
              <code>/admin/backlog</code>. O mesmo teste roda como aviso em{' '}
              <code>npm run verify:db</code> (<code>ponte_catalogo_parada</code>,{' '}
              <code>ponte_catalogo_zero_precos</code>).
            </li>
            <li>
              Pesos de consumo por categoria (POF/IBGE) <strong>ainda não existem</strong> no índice
              nacional.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Reversão</h3>
          <p className="text-sm text-muted-foreground">
            Desligar o cron (<code>select cron.unschedule(&apos;catalog-bridge&apos;)</code>),
            recriar <code>public_read_products</code> com <code>using (true)</code> e restaurar o
            status a partir de <code>products_archive_backup</code>. Cada migração traz o rollback
            no cabeçalho. Produtos <code>cat-…</code> criados pela ponte podem ficar.
          </p>
        </section>

        {/* Footer */}
        <div className="border-t-2 border-border pt-8 mt-16 text-center text-xs text-muted-foreground">
          <p className="font-bold text-foreground mb-1">PrecoBR — Manual Técnico do Sistema v2.1</p>
          <p>Documento atualizado em 05/12/2026 · Confidencial — Uso Interno</p>
          <p className="mt-1">Atualizado automaticamente a cada 3 novas funcionalidades</p>
          <p className="mt-1">https://precobr1178.builtwithrocket.new</p>
        </div>
      </div>

      <style jsx global>{`
        @media print {
          .no-print {
            display: none !important;
          }
          .manual-content {
            max-width: 100% !important;
            padding: 20px !important;
          }
          body {
            background: white !important;
            color: black !important;
          }
          .print-page-break {
            page-break-before: always;
          }
          table {
            page-break-inside: avoid;
          }
          pre {
            white-space: pre-wrap;
            word-break: break-word;
          }
        }
      `}</style>
    </AppLayout>
  );
}

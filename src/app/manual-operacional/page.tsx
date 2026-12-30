'use client';

import React from 'react';
import AppLayout from '@/components/AppLayout';
import { ROUTE_ACCESS, ROLE_LABELS, ROLE_LEVELS, type AppRole } from '@/lib/routeAccess';

export default function ManualOperacionalPage() {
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
  <title>Manual Operacional — PrecoBR</title>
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
    .bg-green-600 { background: #16a34a; color: #fff; }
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
    .text-base { font-size: 0.9rem; }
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
    .list-decimal { list-style-type: decimal; }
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
    .max-w-xl { max-width: 36rem; }
    .mx-auto { margin-left: auto; margin-right: auto; }
    .text-left { text-align: left; }
    .w-6 { width: 24px; }
    .flex { display: flex; }
    .gap-3 { gap: 12px; }
    .items-start { align-items: flex-start; }
    .items-center { align-items: center; }
    .mt-0\\.5 { margin-top: 2px; }
    .mt-6 { margin-top: 24px; }
    .text-green-500 { color: #22c55e; }
    .text-red-500 { color: #ef4444; }
    .text-blue-500 { color: #3b82f6; }
    .text-amber-700 { color: #b45309; }
    .text-white { color: #fff; }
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
      {/* Print button */}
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
          <div className="inline-block bg-green-600 text-white px-6 py-2 rounded-full text-sm font-bold mb-6 uppercase tracking-widest">
            Manual do Operador
          </div>
          <h1 className="text-5xl font-extrabold text-primary mb-4">PrecoBR</h1>
          <h2 className="text-2xl font-semibold text-muted-foreground mb-2">
            Manual Operacional Completo
          </h2>
          <p className="text-muted-foreground text-base mb-2">Versão 2.1 — Outubro 2026</p>
          <p className="text-xs text-muted-foreground mb-8">
            Atualizado automaticamente a cada 3 novas funcionalidades
          </p>
          <p className="text-sm text-muted-foreground max-w-xl mx-auto leading-relaxed">
            Este manual descreve todas as telas, funcionalidades, fluxos de trabalho e procedimentos
            operacionais do sistema PrecoBR — plataforma de monitoramento de preços de supermercados
            em tempo real. Versão 2.1 inclui todas as novas funcionalidades adicionadas após o
            lançamento inicial, incluindo cobertura regional completa de todas as 5 regiões do
            Brasil.
          </p>
        </div>

        {/* Table of Contents */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            Sumário
          </h2>
          <ol className="space-y-2 text-sm text-muted-foreground">
            {[
              ['1', 'Introdução ao Sistema'],
              ['2', 'Acesso e Autenticação'],
              ['3', 'Perfis de Usuário e Permissões'],
              ['4', 'Navegação — Sidebar e Layout'],
              ['5', 'Painel de Preços (Dashboard Principal)'],
              ['6', 'Produtos — Detalhe de Preço'],
              ['7', 'Cesta Básica DIEESE'],
              ['8', 'Comparação IBGE'],
              ['9', 'Análise por Marcas'],
              ['10', 'Alertas de Preço (unificado a Configurar Alertas)'],
              ['11', 'Alertas Disparados (unificado à Central de Alertas)'],
              ['12', 'Configurar Alertas (Limiares)'],
              ['13', 'Exportar Relatórios'],
              ['14', 'Trilha de Auditoria'],
              ['15', 'Administração — Agendamento de Varredura'],
              ['16', 'Administração — Gestão de Usuários'],
              ['17', 'Administração — Templates de Email'],
              ['18', 'Administração — Backup do Sistema'],
              ['19', 'Administração — Engajamento de Features'],
              ['20', 'Layouts Personalizados do Dashboard'],
              ['21', 'Notificações em Tempo Real'],
              ['22', 'Procedimentos Operacionais Diários'],
              ['23', 'Procedimentos de Emergência'],
              ['24', 'Glossário'],
              ['25', '★ NOVO — Variação Geográfica de Preços'],
              ['26', '★ NOVO — Volatilidade de Preços'],
              ['27', '★ NOVO — Previsão de Preços'],
              ['28', 'Lista de Observação (unificada ao Monitor de Produtos)'],
              ['29', '★ NOVO — Relatórios de Salário'],
              ['29.1', 'Relatório Mensal por E-mail'],
              ['29.2', 'Score de Competitividade'],
              ['29.3', 'Cobertura de Atacado'],
              ['30', '★ NOVO — Planejador de Orçamento'],
              ['31', '★ NOVO — Cesta Otimizada'],
              ['32', '★ NOVO — Detector de Anomalias'],
              ['33', '★ NOVO — Painel de Operações'],
              ['34', '★ NOVO — Monitor de Scan'],
              ['35', '★ NOVO — Timeline de Scan'],
              ['36', '★ NOVO — Busca Global'],
              ['37', '★ NOVO — Detector de Duplicados'],
              ['38', '★ NOVO — Inflação Diária'],
              ['39', '★ NOVO — API Pública'],
              ['40', '★ NOVO — Tendências Públicas'],
              ['41', '★ NOVO — Perfil do Usuário'],
              ['42', '★ NOVO — Administração Avançada'],
              ['43', '★ NOVO — Exportar Dashboard'],
              ['44', '★ NOVO — Portão de Assinaturas (Subscription Gate)'],
              ['45', '★ NOVO — Alertas de Pico de Preço (Analytics Regional)'],
              ['46', '★ NOVO — Agendamento de Varreduras Regionais'],
              ['47', '★ NOVO — Inventário de Redes Regionais'],
              ['48', '★ NOVO — Monitor de Varreduras (Admin)'],
              ['49', '★ NOVO — Proteção de Rotas por Middleware'],
              ['50', '★ NOVO — Notificação de Falha de Varredura por Email'],
              ['51', '★ NOVO — Dados Regionais — Outras Regiões'],
              ['52', '★ NOVO — Monitor de Produtos (Alertas Personalizados)'],
              ['53', '★ NOVO — Importar Notas Fiscais (NF-e, NFC-e, CF-e SAT)'],
              ['54', '★ NOVO — Alíquotas da Reforma Tributária'],
              ['55', '★ NOVO — Backlog e Avisos de Qualidade dos Dados'],
              ['56', '★ NOVO — API com Chaves e Limites de Uso'],
              ['57', '★ NOVO — Rotinas Automáticas Diárias e Verificação'],
              ['58', '★ NOVO — Exportação Agendada por E-mail'],
              ['59', '★ NOVO — Catálogo real, preços do dia e como ler a inflação'],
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
            1. Introdução ao Sistema
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O <strong>PrecoBR</strong> é uma plataforma de inteligência de preços desenvolvida para
            monitorar, analisar e alertar sobre variações de preços em redes de supermercado
            brasileiras. O sistema realiza varreduras automáticas semanais e diárias, coleta dados
            de preços de <strong>80+ redes varejistas</strong> em todas as regiões do Brasil (Sul,
            Sudeste, Centro-Oeste, Norte e Nordeste), calcula métricas de inflação e disponibiliza
            dashboards analíticos em tempo real.
          </p>
          <h3 className="text-base font-semibold mb-3">Objetivos do Sistema</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Monitorar preços de produtos de consumo básico em redes de supermercado</li>
            <li>Calcular e comparar inflação real de mercado com índices oficiais (IPCA/IBGE)</li>
            <li>Alertar automaticamente quando preços ultrapassam limiares configurados</li>
            <li>Fornecer análises por marca, categoria, rede varejista e região geográfica</li>
            <li>Prever tendências de preços com modelos de forecasting</li>
            <li>Otimizar cestas de compras para maximizar economia do consumidor</li>
            <li>Exportar dados para análises externas e disponibilizar API pública</li>
            <li>Manter trilha de auditoria de todas as ações do sistema</li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Redes Monitoradas</h3>
          <p className="text-sm text-muted-foreground mb-4">
            O sistema monitora <strong>80+ redes varejistas</strong> distribuídas em todas as
            regiões do Brasil. As redes são organizadas por região geográfica:
          </p>
          <div className="space-y-4 mb-4">
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">
                🏪 Redes Nacionais (15 principais)
              </h4>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  'Grupo Carrefour Brasil',
                  'Assaí Atacadista',
                  'Grupo Mateus',
                  'Supermercados BH',
                  'Grupo Pão de Açúcar (GPA)',
                  'Muffato',
                  'Grupo Pereira',
                  'Mart Minas',
                  'Cencosud Brasil',
                  'Koch Hipermercado',
                  'Atacadão',
                  'Tauste Supermercados',
                  'Tenda Atacado',
                  'OBA Hortifruti',
                  'Spani Atacadista',
                ]?.map((r) => (
                  <div key={r} className="bg-muted rounded p-2 text-muted-foreground">
                    {r}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">
                🌿 Região Sul (RS, SC, PR) — 13 redes regionais
              </h4>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  'Zaffari (RS)',
                  'Asun (RS)',
                  'Nacional (RS)',
                  'Macroatacado (RS)',
                  'Big (RS)',
                  'Angeloni (SC)',
                  'Giassi (SC)',
                  'Bistek (SC)',
                  'Breithaupt (SC)',
                  'Festval (PR)',
                  'Fort Atacadista (PR)',
                  'Condor (PR)',
                  'Pão de Açúcar (PR)',
                ]?.map((r) => (
                  <div key={r} className="bg-muted rounded p-2 text-muted-foreground">
                    {r}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">
                🏙️ Região Sudeste (SP, RJ, MG, ES) — 12 redes regionais
              </h4>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  'Extra (SP)',
                  'São Charbel (SP)',
                  'Dia (SP)',
                  'Shibata (SP)',
                  'Guanabara (RJ)',
                  'Prezunic (RJ)',
                  'Mundial (RJ)',
                  'BH Supermercados (MG)',
                  'Epa (MG)',
                  'Verdemar (MG)',
                  'Extrabom (ES)',
                  'Super Nosso (ES)',
                ]?.map((r) => (
                  <div key={r} className="bg-muted rounded p-2 text-muted-foreground">
                    {r}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">
                🌾 Centro-Oeste (GO, MT, MS, DF) — 8 redes regionais
              </h4>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  'Pão de Queijo (GO)',
                  'Comper (GO)',
                  'Bretas (GO)',
                  'Atacadão MT',
                  'Super Muffato MT',
                  'Comper MS',
                  'Fort Atacadista MS',
                  'Super Nosso DF',
                  'Big Box DF',
                ]?.map((r) => (
                  <div key={r} className="bg-muted rounded p-2 text-muted-foreground">
                    {r}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">
                🌳 Região Norte (AM, PA, RO, AC, RR, AP, TO) — 8 redes regionais
              </h4>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  'Supermercados Boa (AM)',
                  'Grupo Mateus AM',
                  'Yamada (PA)',
                  'Formosa (PA)',
                  'Irmão Gonçalves (RO)',
                  'Arasuper (AC)',
                  'Supermercados Roraima',
                  'Supermercados Amapá',
                  'Supermercados Tocantins',
                ]?.map((r) => (
                  <div key={r} className="bg-muted rounded p-2 text-muted-foreground">
                    {r}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">
                🌊 Região Nordeste (BA, PE, CE, MA, PB, RN, AL, SE, PI) — 16 redes regionais
              </h4>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  'GBarbosa (BA)',
                  'Hiper Bompreço (BA)',
                  'Atacadão BA',
                  'Bompreço PE',
                  'Super Muffato PE',
                  'Pinheiro (CE)',
                  'Super Rede (CE)',
                  'Grupo Mateus MA',
                  'Atacadão MA',
                  'Super Maia (PB)',
                  'Nordestão (RN)',
                  'GBarbosa AL',
                  'GBarbosa SE',
                  'Supermercados Piauí',
                  'Grupo Mateus PI',
                ]?.map((r) => (
                  <div key={r} className="bg-muted rounded p-2 text-muted-foreground">
                    {r}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 text-sm text-blue-600">
            <strong>ℹ️ Cobertura Regional:</strong> Além das 15 redes nacionais, o sistema monitora
            65+ redes regionais cobrindo todas as 5 regiões do Brasil e 26 estados + DF.
          </div>
        </section>

        {/* Section 2 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            2. Acesso e Autenticação
          </h2>
          <h3 className="text-base font-semibold mb-3">URL de Acesso</h3>
          <div className="bg-muted rounded-lg p-4 font-mono text-sm mb-6">
            https://precobr1178.builtwithrocket.new
          </div>
          <h3 className="text-base font-semibold mb-3">Processo de Login</h3>
          <ol className="text-sm text-muted-foreground space-y-3 list-decimal pl-5 mb-6">
            <li>Acesse a URL do sistema no navegador (Chrome, Firefox, Edge recomendados)</li>
            <li>
              Na tela de login, insira seu <strong>email</strong> e <strong>senha</strong>{' '}
              cadastrados
            </li>
            <li>
              Clique em <strong>&quot;Entrar&quot;</strong>
            </li>
            <li>O sistema verificará suas credenciais via Supabase Auth</li>
            <li>Após autenticação bem-sucedida, você será redirecionado ao Dashboard</li>
            <li>Seu nome e role serão exibidos na parte inferior da sidebar</li>
          </ol>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700 mb-6">
            <strong>🔒 Segurança:</strong> Este manual não contém logins nem senhas. As credenciais
            de acesso são fornecidas individualmente pelo administrador por canal seguro. Nunca
            compartilhe sua senha nem a registre em documentos.
          </div>
          <h3 className="text-base font-semibold mt-6 mb-3">Recuperação de Senha</h3>
          <p className="text-sm text-muted-foreground mb-2">
            Acesse <code>/recuperar-senha</code> e insira seu email. Um link de redefinição será
            enviado para sua caixa de entrada.
          </p>
          <h3 className="text-base font-semibold mt-4 mb-3">Logout</h3>
          <p className="text-sm text-muted-foreground">
            Clique no botão <strong>&quot;Sair&quot;</strong> (ícone de saída) na parte inferior da
            sidebar. A sessão é encerrada e você é redirecionado para a tela de login.
          </p>
        </section>

        {/* Section 3 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            3. Perfis de Usuário e Permissões
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            O sistema tem 4 perfis (roles). Cada perfil herda tudo o que o anterior abre e
            acrescenta páginas novas.{' '}
            <strong>A página que o perfil não pode usar não aparece no menu</strong> e, se a pessoa
            digitar o endereço mesmo assim, o sistema a devolve ao Painel de Preços. As listas
            abaixo são geradas da mesma tabela que o menu e o bloqueio usam, então não ficam
            desatualizadas.
          </p>
          <div className="space-y-4 mb-6">
            {(
              [
                [
                  'viewer',
                  'bg-muted text-muted-foreground',
                  'Leitura e uso pessoal: consulta preços, monta a própria cesta e lista de observação, planeja o orçamento e lê os manuais.',
                ],
                [
                  'analyst',
                  'bg-blue-500/10 text-blue-600',
                  'Análise avançada e operação de alertas: tudo do Viewer, mais análises (cartel, anomalias, volatilidade), alertas, exportações e os painéis de acompanhamento das varreduras (somente leitura).',
                ],
                [
                  'admin',
                  'bg-red-500/10 text-red-600',
                  'Administração do sistema: tudo do Analista, mais usuários, lojas e scrapers, backup, templates de e-mail, agendamento e painel de fornecedores. NÃO dispara varredura manual.',
                ],
                [
                  'master_admin',
                  'bg-purple-500/10 text-purple-600',
                  'Vê e faz tudo: tudo do Admin, mais as áreas exclusivas abaixo e é o ÚNICO perfil que dispara ou interrompe varreduras manualmente.',
                ],
              ] as [AppRole, string, string][]
            ).map(([role, color, desc]) => {
              const novas = ROUTE_ACCESS.filter((e) => e.minRole === role);
              return (
                <div key={role} className="border border-border rounded-xl p-5">
                  <div className="flex items-center gap-3 mb-3">
                    <span className={`px-3 py-1 rounded-full text-sm font-bold ${color}`}>
                      {ROLE_LABELS[role]}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {role === 'viewer'
                        ? `${novas.length} páginas`
                        : `+${novas.length} páginas além do perfil anterior`}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground mb-3">{desc}</p>
                  <ul className="text-sm text-muted-foreground grid gap-x-6 gap-y-1 sm:grid-cols-2">
                    {novas.map((e) => (
                      <li key={e.path} className="flex items-start gap-2">
                        <span className="text-green-500 mt-0.5">✓</span>
                        <span>
                          {e.label} <code className="text-xs">{e.path}</code>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <h3 className="text-base font-semibold mb-3">Varredura manual: só o Master Admin</h3>
          <p className="text-sm text-muted-foreground mb-3">
            Disparar, retomar ou interromper uma varredura à mão é exclusivo do Master Admin. O
            Admin e o Analista veem o andamento e o histórico, mas os botões de disparo ficam
            desativados para eles. A regra é imposta em três camadas, não só na tela: nos botões,
            nas rotas do servidor (<code>/api/trigger-scan</code>,{' '}
            <code>/api/trigger-full-scan</code>, <code>/api/stop-scans</code>) e nas funções de
            varredura do banco (recusam início manual de quem não é Master). As varreduras
            automáticas (agendadas) rodam com o usuário de serviço e não dependem de ninguém clicar.
          </p>
          <p className="text-sm text-muted-foreground">
            Dentro de cada página, o que o usuário pode fazer (criar alerta, exportar, editar) segue
            o perfil mínimo da própria página; a exceção verificada é a varredura manual acima.
          </p>
        </section>

        {/* Section 4 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            4. Navegação — Sidebar e Layout
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            A sidebar lateral é o principal meio de navegação. Pode ser colapsada clicando no botão
            de toggle para maximizar a área de conteúdo.
          </p>
          <h3 className="text-base font-semibold mb-3">Grupos de Navegação</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Grupo
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Item
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Rota
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Role Mínimo
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {ROUTE_ACCESS.map((e, idx) => (
                  <tr key={e.path} className={idx % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-semibold">{e.group}</td>
                    <td className="p-3 border border-border">{e.label}</td>
                    <td className="p-3 border border-border font-mono text-xs">{e.path}</td>
                    <td className="p-3 border border-border">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-semibold ${
                          ROLE_LEVELS[e.minRole] >= 2
                            ? 'bg-red-500/10 text-red-600'
                            : ROLE_LEVELS[e.minRole] === 1
                              ? 'bg-blue-500/10 text-blue-600'
                              : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {ROLE_LABELS[e.minRole]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Barra Superior</h3>
          <p className="text-sm text-muted-foreground">
            A barra superior fixa exibe o <strong>Sino de Notificações</strong> com badge de
            contagem de alertas não lidos. Clique no sino para ver os alertas recentes em dropdown.
          </p>
        </section>

        {/* Section 5 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            5. Painel de Preços (Dashboard Principal)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            O dashboard é a tela principal do sistema. Exibe uma visão consolidada de todos os
            indicadores de preços em tempo real.
          </p>
          <h3 className="text-base font-semibold mb-3">KPIs (Indicadores-Chave)</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    KPI
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Descrição
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Cálculo
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'Preço Médio',
                    'Preço médio atual de todos os produtos monitorados',
                    'Média dos preços da semana atual em chain_prices',
                  ],
                  [
                    'Inflação Semanal',
                    'Variação de preços na última semana (%)',
                    'Δ% entre média da semana atual e semana anterior',
                  ],
                  [
                    'Inflação Mensal',
                    'Variação de preços no último mês (%)',
                    'Δ% entre média do mês atual e mês anterior',
                  ],
                  [
                    'Inflação Anual',
                    'Variação de preços no último ano (%)',
                    'Δ% entre média do ano atual e ano anterior',
                  ],
                  [
                    'Total de Produtos',
                    'Número de produtos monitorados ativos',
                    'COUNT de products WHERE status=tracked',
                  ],
                  [
                    'Novos Produtos',
                    'Produtos descobertos na última semana',
                    'COUNT de products WHERE discovered_at >= 7 dias',
                  ],
                  [
                    'Redes Ativas',
                    'Redes com varredura bem-sucedida',
                    'COUNT de chains WHERE enabled=true AND scan_status≠error',
                  ],
                ]?.map(([k, d, c], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-semibold">{k}</td>
                    <td className="p-3 border border-border">{d}</td>
                    <td className="p-3 border border-border text-xs">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Gráficos e Widgets</h3>
          <ul className="text-sm text-muted-foreground space-y-3 list-disc pl-5 mb-6">
            <li>
              <strong>Gráfico de Inflação (linha):</strong> Evolução semanal da inflação PrecoBR vs
              IPCA oficial. Eixo X = semanas, Eixo Y = % de variação. Dados das últimas 35 semanas.
            </li>
            <li>
              <strong>Índice de Preços por Rede (barras):</strong> Comparação do índice de preços
              entre as redes monitoradas. Permite identificar qual rede está mais cara/barata.
            </li>
            <li>
              <strong>Top Movers (tabela):</strong> 10 produtos com maior variação de preço na
              semana. Exibe nome, categoria, variação % e preço médio atual.
            </li>
            <li>
              <strong>Status de Varredura por Rede:</strong> Grid com status de cada rede (✅
              success, ⚠️ warning, ❌ error), taxa de cobertura e hora do último scan.
            </li>
            <li>
              <strong>Watchlist Widget:</strong> Exibe os produtos da sua lista de acompanhamento
              com preços atuais e variações.
            </li>
            <li>
              <strong>Banner de Alerta:</strong> Exibido quando há alertas não dispensados. Clique
              para ir à Central de Alertas.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Layouts Personalizados</h3>
          <p className="text-sm text-muted-foreground">
            Analistas e admins podem salvar configurações personalizadas do dashboard (quais KPIs,
            gráficos e widgets exibir). Use o botão <strong>&quot;Salvar Layout&quot;</strong> no
            cabeçalho do dashboard e o seletor de layouts para alternar entre configurações salvas.
          </p>
        </section>

        {/* Section 6 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            6. Produtos — Detalhe de Preço
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/product-price-detail</code> |{' '}
            <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Tela de análise detalhada de preços por produto. Permite explorar histórico de preços,
            comparar redes e identificar tendências.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes da Tela</h3>
          <ul className="text-sm text-muted-foreground space-y-3 list-disc pl-5 mb-6">
            <li>
              <strong>ProductDetailHeader:</strong> Exibe nome, marca, categoria, EAN, unidade e
              status do produto selecionado.
            </li>
            <li>
              <strong>ProductCatalogInfo:</strong> Informações do catálogo: subcategoria, data de
              descoberta, número de scans realizados.
            </li>
            <li>
              <strong>ProductInflationBadges:</strong> Badges coloridos com variação semanal, mensal
              e anual. Verde = queda, Vermelho = alta.
            </li>
            <li>
              <strong>ProductPriceHistoryChart:</strong> Gráfico de linha com histórico de preços ao
              longo do tempo. Permite filtrar por rede.
            </li>
            <li>
              <strong>ChainPriceTable:</strong> Tabela comparativa de preços por rede: preço atual,
              variação, disponibilidade em estoque, link para produto.
            </li>
            <li>
              <strong>ProductScanHistory:</strong> Histórico das últimas varreduras do produto:
              data, rede, preço capturado.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              Acesse <strong>Produtos</strong> na sidebar
            </li>
            <li>Use o seletor de produto para escolher o item desejado</li>
            <li>Analise os badges de inflação para identificar tendências</li>
            <li>Compare preços entre redes na tabela ChainPriceTable</li>
            <li>Visualize o histórico de preços no gráfico para identificar sazonalidade</li>
          </ol>
        </section>

        {/* Section 7 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            7. Cesta Básica DIEESE
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/cesta-basica</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Monitoramento da Cesta Básica conforme metodologia DIEESE. Compara o custo da cesta
            básica com o salário mínimo e o poder de compra do trabalhador.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>CestaBasicaHeader:</strong> KPIs do mês atual: custo total da cesta, variação
              mensal, percentual do salário mínimo.
            </li>
            <li>
              <strong>CestaBasicaTable:</strong> Tabela com todos os itens da cesta: produto,
              quantidade, preço unitário, preço total, variação.
            </li>
            <li>
              <strong>CestaBasicaSalaryImpact:</strong> Análise do impacto no salário: horas de
              trabalho necessárias para comprar a cesta, percentual do salário comprometido.
            </li>
            <li>
              <strong>CestaBasicaInflationPanel:</strong> Painel comparativo de inflação da cesta vs
              IPCA oficial ao longo dos meses.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Itens da Cesta Básica Monitorados</h3>
          <p className="text-sm text-muted-foreground mb-3">
            São 13 itens DIEESE: carne bovina (músculo), leite, feijão, arroz, farinha de trigo,
            batata, tomate, pão francês, café, banana, açúcar, óleo de soja e manteiga. Hoje{' '}
            <strong>12 têm preço coletado</strong>; a banana não, porque o item da cesta é por dúzia
            e não há conversão dúzia-kg definida.
          </p>
          <h3 className="text-base font-semibold mb-3">Como o preço é coletado</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              Uma coleta diária dedicada (função <code>cesta-basket-scan</code>, 18:00 UTC, em 4
              blocos de redes) busca cada item por texto no catálogo online de cada rede. Antes, os
              preços vinham só do catálogo geral, que cobria 5 a 8 itens por rede e excluía de
              propósito hortifruti, carne e padaria.
            </li>
            <li>
              Preço do item = <strong>menor preço</strong> entre os produtos que atendem à
              especificação (ex.: arroz branco tipo 1), normalizado por kg, litro ou embalagem
              padrão (café 500 g, óleo 900 ml, manteiga 200 g). Mediana não serve: mede a mistura de
              marcas de cada loja.
            </li>
            <li>
              Carne, batata, tomate e pão francês só valem quando a loja vende{' '}
              <strong>por kg</strong>; isso descarta molho de tomate, batata chips e limpador
              &ldquo;Mr Músculo&rdquo;.
            </li>
            <li>
              Valor fora de faixa contra a mediana entre redes é descartado; o item precisa de 3
              redes para entrar. O comparativo usa só os itens que todas as redes comparadas têm.
            </li>
            <li>
              A série começou em 17/12/2026. A variação mensal só aparece quando houver coleta de 25
              a 35 dias atrás (a partir de 11/01/2027); até lá fica &ldquo;sem comparação&rdquo;,
              nunca comparada com o método antigo.
            </li>
            <li>
              Só redes com catálogo online público e coletável entram (hoje 10). Redes sem catálogo
              ou que bloqueiam a coleta ficam de fora e isso aparece na cobertura.
            </li>
          </ul>
        </section>

        {/* Section 8 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            8. Comparação IBGE
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/comparacao-ibge</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Compara o PrecoBR com o IPCA oficial do IBGE, permitindo identificar divergências e
            validar a metodologia. Há duas comparações independentes:
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Variação mensal por item (dado do IBGE real):</strong> para cada item do IPCA
              com mapeamento <em>confirmado</em>, compara a variação oficial do mês com a variação
              dos nossos preços do mesmo produto (mesmo EAN) na mesma rede, média geométrica, com
              mínimo de 20 pares em 3 redes e janela de pelo menos 14 dias. Os mapeamentos entre
              item IBGE e produtos nascem como &ldquo;proposto&rdquo; e um administrador os confirma
              na própria seção; sem confirmados, nada é comparado.
            </li>
            <li>
              <strong>Cesta por estrato e trimestre (referência manual):</strong> o IPCA não publica
              preços em R$, só variações. Os preços de referência são digitados por um administrador
              e a fonte é obrigatória ao salvar. Sem referência cadastrada, as telas mostram
              &ldquo;sem referência&rdquo;, nunca zero. O preço PrecoBR usado é a média entre redes
              do menor preço do item em cada rede.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>ComparacaoHeader:</strong> Resumo das diferenças entre PrecoBR e IPCA no
              período selecionado.
            </li>
            <li>
              <strong>StrataSelector:</strong> Filtro por estrato de renda e região geográfica para
              análise segmentada.
            </li>
            <li>
              <strong>BasketComparisonTable:</strong> Tabela item a item comparando preços PrecoBR
              vs pesos IPCA.
            </li>
            <li>
              <strong>DivergenceChart:</strong> Gráfico de barras mostrando divergência entre
              PrecoBR e IPCA por categoria.
            </li>
            <li>
              <strong>QuarterlyEvolutionChart:</strong> Evolução trimestral comparativa dos dois
              índices.
            </li>
            <li>
              <strong>MethodologyPanel:</strong> Explicação da metodologia de cálculo e diferenças
              entre os índices.
            </li>
          </ul>
        </section>

        {/* Section 9 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            9. Análise por Marcas
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/marcas</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Análise de preços e participação de mercado por marca de produto.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>BrandKPIStrip:</strong> KPIs de marcas: total de marcas monitoradas, marca com
              maior alta, marca com maior queda.
            </li>
            <li>
              <strong>BrandPriceTrend:</strong> Gráfico de tendência de preços por marca ao longo do
              tempo.
            </li>
            <li>
              <strong>BrandInflationRanking:</strong> Ranking de marcas por inflação acumulada no
              período.
            </li>
            <li>
              <strong>BrandMarketShare:</strong> Gráfico de participação de mercado por marca em
              cada categoria.
            </li>
          </ul>
        </section>

        {/* Section 10 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            10. Alertas de Preço (unificado a Configurar Alertas)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/configurar-alertas</code> (a antiga{' '}
            <code>/alertas-preco</code> redireciona para cá) | <strong>Role mínimo:</strong> Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Cria os <strong>limites de alerta</strong> (é a mesma tela da seção 12). Não há envio
            por SMS nem por e-mail: os alertas que disparam aparecem na Central de Alertas (seção
            11).
          </p>
          <h3 className="text-base font-semibold mb-3">Como criar um limite</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Acesse <strong>Configurar Alertas</strong> na sidebar (grupo Sistema) e crie um novo
              limite
            </li>
            <li>
              Escolha <strong>Produto</strong> (busque pelo nome em todo o catálogo) ou{' '}
              <strong>Categoria</strong> (lista das categorias que existem no catálogo)
            </li>
            <li>
              Defina o limite em <strong>%</strong> ou em <strong>R$</strong>: o alerta dispara
              quando o preço <em>sobe</em> pelo menos esse valor
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Como o alerta dispara</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              Todo dia às 18:40 (UTC) o sistema compara, para cada produto e rede, a leitura mais
              recente (últimas 36 horas, em estoque) com a leitura anterior do{' '}
              <strong>mesmo item</strong> feita pelo menos 20 horas antes
            </li>
            <li>
              Só altas contam; variações acima de 2x ou abaixo de 0,5x são descartadas como erro de
              leitura. O alerta mostra o preço anterior e o novo para você julgar (promoções
              terminando também aparecem como alta)
            </li>
            <li>Um mesmo limite não dispara duas vezes para o mesmo produto e rede no mesmo dia</li>
          </ul>
        </section>

        {/* Section 11 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            11. Alertas Disparados (unificado à Central de Alertas)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/alertas</code> (Central de Alertas; a antiga{' '}
            <code>/alertas-disparados</code> redireciona para cá) | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Histórico dos alertas de limite disparados pela verificação diária (seção 10). Ações de
            dispensar ou reconhecer que falharem mostram uma mensagem de erro e não alteram a lista.
          </p>
          <h3 className="text-base font-semibold mb-3">Informações Exibidas</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Produto e rede onde o evento ocorreu</li>
            <li>Preço anterior e preço novo</li>
            <li>Variação percentual e em R$</li>
            <li>Limiar que foi atingido</li>
            <li>Data e hora do disparo</li>
            <li>Status: dispensado ou não</li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Ações Disponíveis</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>Dispensar alerta individual:</strong> Clique em &quot;Dispensar&quot; para
              marcar como resolvido
            </li>
            <li>
              <strong>Dispensar todos:</strong> Botão para dispensar todos os alertas não lidos de
              uma vez
            </li>
            <li>
              <strong>Filtrar por status:</strong> Exibir apenas não dispensados ou todos
            </li>
          </ul>
          <h3 className="text-base font-semibold mt-6 mb-3">
            Central de Alertas (<code>/alertas</code>, Analyst)
          </h3>
          <p className="text-sm text-muted-foreground">
            Mesma lista de alertas, com filtros por status (pendentes, reconhecidos, arquivados),
            rede e produto, ações em lote e exportação CSV. Atualiza sozinha quando um alerta novo
            entra. Mostra até os 500 mais recentes.
          </p>
        </section>

        {/* Section 12 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            12. Configurar Alertas (Limiares) — mesma tela da seção 10
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/configurar-alertas</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Configuração avançada de limiares de preço por produto específico ou por categoria
            inteira, em percentual ou valor absoluto.
          </p>
          <h3 className="text-base font-semibold mb-3">Tipos de Limiar</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tipo
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Alvo
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Exemplo
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">Percentual (%)</td>
                  <td className="p-3 border border-border">Produto específico</td>
                  <td className="p-3 border border-border">
                    Alertar se Arroz Camil subir mais de 5%
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Percentual (%)</td>
                  <td className="p-3 border border-border">Categoria</td>
                  <td className="p-3 border border-border">
                    Alertar se qualquer produto de &quot;Grãos&quot; subir mais de 8%
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Valor R$</td>
                  <td className="p-3 border border-border">Produto específico</td>
                  <td className="p-3 border border-border">
                    Alertar se Óleo de Soja subir mais de R$ 1,00
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Valor R$</td>
                  <td className="p-3 border border-border">Categoria</td>
                  <td className="p-3 border border-border">
                    Alertar se qualquer &quot;Laticínio&quot; subir mais de R$ 0,50
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Como Criar um Limiar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              Clique em <strong>&quot;Novo Limiar&quot;</strong>
            </li>
            <li>
              Defina um <strong>nome descritivo</strong> para o limiar
            </li>
            <li>
              Selecione o <strong>tipo de alvo</strong>: Produto ou Categoria
            </li>
            <li>
              Selecione o <strong>tipo de limiar</strong>: % ou R$
            </li>
            <li>
              Insira o <strong>valor do limiar</strong>
            </li>
            <li>
              Clique em <strong>&quot;Criar Limiar&quot;</strong>
            </li>
          </ol>
        </section>

        {/* Section 13 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            13. Exportar Relatórios
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/exportar-relatorios</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Exportação de dados do sistema em formatos CSV e JSON para análise externa em Excel,
            Power BI, Python, etc.
          </p>
          <h3 className="text-base font-semibold mb-3">Tipos de Relatório Disponíveis</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Preços por Rede:</strong> Todos os preços capturados por produto e rede no
              período selecionado
            </li>
            <li>
              <strong>Histórico de Inflação:</strong> Série histórica de métricas de inflação
              semanais
            </li>
            <li>
              <strong>Central de Alertas:</strong> Histórico completo de alertas com detalhes de
              variação
            </li>
            <li>
              <strong>Catálogo de Produtos:</strong> Lista completa de produtos com preços médios e
              variações
            </li>
            <li>
              <strong>Cesta Básica:</strong> Dados históricos da cesta básica
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Como Exportar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              Selecione o <strong>tipo de relatório</strong>
            </li>
            <li>
              Defina o <strong>período</strong> (data início e fim)
            </li>
            <li>
              Escolha o <strong>formato</strong>: CSV ou JSON
            </li>
            <li>
              Clique em <strong>&quot;Exportar&quot;</strong>
            </li>
            <li>O arquivo será baixado automaticamente pelo navegador</li>
          </ol>
        </section>

        {/* Section 14 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            14. Trilha de Auditoria
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/trilha-auditoria</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Registro imutável de todas as ações realizadas no sistema. Essencial para compliance,
            investigação de incidentes e rastreabilidade.
          </p>
          <h3 className="text-base font-semibold mb-3">Informações Registradas</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Usuário que realizou a ação (nome + email)</li>
            <li>Tipo de ação (LOGIN, CREATE, UPDATE, DELETE, EXPORT, etc.)</li>
            <li>Recurso afetado (tipo e ID)</li>
            <li>Detalhes adicionais (valores anteriores e novos)</li>
            <li>Endereço IP do usuário</li>
            <li>Data e hora exata</li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Filtros Disponíveis</h3>
          <p className="text-sm text-muted-foreground">
            Filtre por usuário, tipo de ação, recurso e período. Os registros são imutáveis — nenhum
            usuário pode editar ou excluir entradas da trilha de auditoria.
          </p>
        </section>

        {/* Section 15 */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            15. Administração — Agendamento de Varredura
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin-scan-config</code> | <strong>Role mínimo:</strong>{' '}
            Admin
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Configuração do agendador automático de varreduras de preços. As varreduras são
            executadas pelas Edge Functions <code>weekly-price-scan</code> e{' '}
            <code>daily-price-scan</code>.
          </p>
          <h3 className="text-base font-semibold mb-3">Parâmetros Configuráveis</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Parâmetro
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Padrão
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">Dia da Semana</td>
                  <td className="p-3 border border-border">Quarta-feira (3)</td>
                  <td className="p-3 border border-border">
                    Dia em que a varredura semanal é executada
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Hora de Início</td>
                  <td className="p-3 border border-border">02:00 UTC</td>
                  <td className="p-3 border border-border">Hora de início da varredura (UTC)</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Máx. Concorrentes</td>
                  <td className="p-3 border border-border">3</td>
                  <td className="p-3 border border-border">
                    Número máximo de redes varridas simultaneamente
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Retry em Erro</td>
                  <td className="p-3 border border-border">Ativado</td>
                  <td className="p-3 border border-border">Tentar novamente redes que falharam</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Notificar ao Concluir</td>
                  <td className="p-3 border border-border">Ativado</td>
                  <td className="p-3 border border-border">
                    Enviar notificação quando varredura terminar
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Varredura Diária</td>
                  <td className="p-3 border border-border">Ativado</td>
                  <td className="p-3 border border-border">
                    Varredura diária de inflação (daily-price-scan)
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Alertas SMS</td>
                  <td className="p-3 border border-border">Desativado</td>
                  <td className="p-3 border border-border">
                    Enviar SMS para números configurados nos alertas
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Executar Varredura Manual</h3>
          <p className="text-sm text-muted-foreground mb-6">
            Clique em <strong>&quot;Executar Varredura Agora&quot;</strong> para iniciar uma
            varredura imediata fora do agendamento. O progresso é exibido em tempo real via toast
            notification.
          </p>
          <h3 className="text-base font-semibold mb-3">Varredura Global</h3>
          <p className="text-sm text-muted-foreground mb-3">
            O botão <strong>&quot;Varredura Global&quot;</strong> (disponível em Gerenciar, Master
            Scan, Monitor de Varreduras e Scan Monitor) executa a varredura completa de todo o
            catálogo em <strong>10 etapas (chunks) sequenciais</strong>.
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              Cada etapa só começa depois que a anterior termina de fato — a barra de progresso
              reflete etapas realmente concluídas
            </li>
            <li>A varredura completa leva vários minutos; mantenha a aba aberta até o término</li>
            <li>
              Use o botão <strong>&quot;Parar&quot;</strong> para interromper a varredura a qualquer
              momento
            </li>
            <li>
              Se terminar em poucos segundos, verifique o Monitor de Varreduras: pode indicar falha
              nas etapas
            </li>
            <li>
              Os dados de inflação (Inflação Semanal e Painel de Inteligência de Preços) são
              atualizados a cada etapa concluída
            </li>
          </ul>
        </section>

        {/* Section 16 */}
        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            16. Administração — Gestão de Usuários
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin/users</code> | <strong>Role mínimo:</strong> Admin
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Gerenciamento completo de usuários do sistema: criação, convite, alteração de role e
            ativação/desativação.
          </p>
          <h3 className="text-base font-semibold mb-3">Convidar Novo Usuário</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Clique em <strong>&quot;Convidar Usuário&quot;</strong>
            </li>
            <li>
              Insira o <strong>email</strong> do novo usuário
            </li>
            <li>
              Insira o <strong>nome completo</strong>
            </li>
            <li>
              Selecione o <strong>role inicial</strong> (viewer, analyst ou admin)
            </li>
            <li>
              Clique em <strong>&quot;Enviar Convite&quot;</strong>
            </li>
            <li>O usuário receberá um email com link para definir sua senha</li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Alterar Role de Usuário</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Na lista de usuários, use o dropdown de role ao lado de cada usuário para alterar seu
            nível de acesso. A alteração é aplicada imediatamente.
          </p>
          <h3 className="text-base font-semibold mb-3">Enviar Notificação por Email</h3>
          <p className="text-sm text-muted-foreground">
            Clique no ícone de email ao lado de um usuário para enviar uma notificação personalizada
            via Resend.
          </p>
        </section>

        {/* Sections 17-24 condensed */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            17. Administração — Templates de Email
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin/email-templates</code> |{' '}
            <strong>Role mínimo:</strong> Admin
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-4">
            <li>
              <strong>Alerta de Preço:</strong> Email enviado quando um alerta de preço simples é
              disparado
            </li>
            <li>
              <strong>Violação de Limiar:</strong> Email enviado quando um limiar avançado é
              atingido
            </li>
            <li>
              <strong>Boas-vindas:</strong> Email enviado para novos usuários convidados
            </li>
            <li>
              <strong>Resumo Semanal:</strong> Email de resumo semanal de preços enviado
              automaticamente
            </li>
          </ul>
          <p className="text-sm text-muted-foreground">
            Edite assunto e corpo HTML, use variáveis dinâmicas, visualize no painel de preview e
            envie email de teste antes de salvar.
          </p>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            18. Administração — Backup do Sistema
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin/system-backup</code> | <strong>Role mínimo:</strong>{' '}
            Admin
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            Gerenciamento de backups do banco de dados. Configure frequência
            (diário/semanal/mensal), retenção e execute backups manuais. O progresso é exibido em
            tempo real.
          </p>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            19. Administração — Engajamento de Features
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin/feature-engagement</code> |{' '}
            <strong>Role mínimo:</strong> Admin
          </p>
          <p className="text-sm text-muted-foreground">
            Analytics de uso das funcionalidades: top telas por visualizações, distribuição por tipo
            de ação, feed de eventos recentes. Dados coletados automaticamente pelo hook{' '}
            <code>useEngagementTracking</code>.
          </p>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            20. Layouts Personalizados do Dashboard
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Disponível para:</strong> Analyst e Admin
          </p>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              No Dashboard, clique em <strong>&quot;Salvar Layout&quot;</strong> no cabeçalho
            </li>
            <li>Dê um nome ao layout e marque os KPIs, gráficos e widgets desejados</li>
            <li>
              Use o dropdown <strong>LayoutSwitcher</strong> para alternar entre layouts salvos
            </li>
            <li>Defina um layout como padrão ou exclua layouts não utilizados</li>
          </ol>
        </section>

        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            21. Notificações em Tempo Real
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Notificações automáticas via Supabase Realtime aparecem como toasts no canto inferior
            direito.
          </p>
          <div className="overflow-x-auto mb-4">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Evento
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Mensagem
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Cor
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">Limiar disparado</td>
                  <td className="p-3 border border-border">
                    ⚠️ &quot;[Produto]&quot; ultrapassou o limiar
                  </td>
                  <td className="p-3 border border-border text-amber-500">Âmbar</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Varredura iniciada</td>
                  <td className="p-3 border border-border">🔍 Varredura de preços iniciada</td>
                  <td className="p-3 border border-border text-blue-500">Azul</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Varredura concluída</td>
                  <td className="p-3 border border-border">✅ Varredura concluída com sucesso</td>
                  <td className="p-3 border border-border text-green-500">Verde</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Relatório exportado</td>
                  <td className="p-3 border border-border">📄 Relatório exportado com sucesso</td>
                  <td className="p-3 border border-border text-green-500">Verde</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            22. Procedimentos Operacionais Diários
          </h2>
          <h3 className="text-base font-semibold mb-3">Rotina Diária — Analista</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Acesse o <strong>Dashboard Principal</strong> e verifique os KPIs de inflação
            </li>
            <li>
              Verifique o <strong>Sino de Notificações</strong> — há alertas não lidos?
            </li>
            <li>
              Acesse <strong>Central de Alertas</strong> e revise os alertas do dia
            </li>
            <li>
              Verifique <strong>Inflação Diária</strong> para acompanhar variações do dia
            </li>
            <li>
              Verifique o <strong>Status de Varredura</strong> no dashboard — todas as redes estão
              com status success?
            </li>
            <li>
              Analise os <strong>Top Movers</strong> — há produtos com variação anormal?
            </li>
            <li>
              Verifique <strong>Anomalias</strong> para identificar comportamentos suspeitos de
              preços
            </li>
            <li>
              Se necessário, ajuste limiares em <strong>Configurar Alertas</strong>
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Rotina Semanal — Admin (Pós-Varredura)</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Verifique o log da varredura em <strong>Agendamento</strong> — status completed ou
              partial?
            </li>
            <li>
              Acesse <strong>Monitor de Scan</strong> e <strong>Timeline de Scan</strong> para
              análise detalhada
            </li>
            <li>
              Acesse <strong>Trilha de Auditoria</strong> e revise ações da semana
            </li>
            <li>
              Verifique <strong>Backup do Sistema</strong> — o backup automático foi executado?
            </li>
            <li>
              Revise <strong>Engajamento de Features</strong> — quais telas estão sendo mais usadas?
            </li>
            <li>
              Execute <strong>Detector de Duplicados</strong> para manter integridade do catálogo
            </li>
            <li>
              Exporte relatório semanal via <strong>Exportar Relatórios</strong> se necessário
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Rotina Mensal — Admin</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              Revise a lista de usuários em <strong>Gestão de Usuários</strong> — há contas
              inativas?
            </li>
            <li>
              Revise e atualize os <strong>Templates de Email</strong> se necessário
            </li>
            <li>
              Analise o relatório de inflação mensal e compare com IPCA na tela{' '}
              <strong>Comparação IBGE</strong>
            </li>
            <li>
              Verifique <strong>Histórico do Sistema</strong> para revisão de eventos do mês
            </li>
            <li>
              Revise o <strong>Backlog</strong> de funcionalidades pendentes
            </li>
          </ol>
        </section>

        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            23. Procedimentos de Emergência
          </h2>
          <h3 className="text-base font-semibold mb-3 text-red-500">
            Varredura Falhou Completamente
          </h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Acesse <strong>Monitor de Scan</strong> e <strong>Painel de Operações</strong> para
              diagnóstico
            </li>
            <li>Verifique se a Edge Function está ativa no painel Supabase → Edge Functions</li>
            <li>
              Verifique se as variáveis de ambiente estão configuradas (SUPABASE_SERVICE_ROLE_KEY)
            </li>
            <li>Execute uma varredura manual clicando em &quot;Executar Varredura Agora&quot;</li>
            <li>Se persistir, verifique os logs da Edge Function no painel Supabase</li>
          </ol>
          <h3 className="text-base font-semibold mb-3 text-red-500">
            Emails de Alerta Não Estão Sendo Enviados
          </h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Verifique se RESEND_API_KEY está configurado em Supabase → Settings → Edge Functions →
              Secrets
            </li>
            <li>
              Acesse <strong>Templates de Email</strong> e use &quot;Enviar Email de Teste&quot;
            </li>
            <li>
              Verifique o dashboard do Resend (resend.com), aba Emails, para logs de envio. Os
              e-mails saem de relatorios@mail.precobr.com.br; se o domínio mail.precobr.com.br
              deixar de aparecer como Verified em Domains, revise os registros no Registro.br
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3 text-red-500">
            Usuário Não Consegue Fazer Login
          </h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Acesse <strong>Gestão de Usuários</strong> e verifique se a conta está ativa
            </li>
            <li>Use o painel Supabase → Authentication → Users para resetar a senha</li>
            <li>Verifique se o email de confirmação foi enviado e confirmado</li>
          </ol>
          <h3 className="text-base font-semibold mb-3 text-red-500">Dashboard Não Carrega Dados</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>Verifique a conexão com a internet</li>
            <li>Abra o console do navegador (F12) e verifique erros de rede</li>
            <li>Verifique se o Supabase está operacional em status.supabase.com</li>
            <li>Tente fazer logout e login novamente para renovar a sessão</li>
          </ol>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            24. Glossário
          </h2>
          <div className="space-y-3">
            {[
              [
                'IPCA',
                'Índice Nacional de Preços ao Consumidor Amplo — índice oficial de inflação do Brasil, calculado pelo IBGE mensalmente.',
              ],
              [
                'DIEESE',
                'Departamento Intersindical de Estatística e Estudos Socioeconômicos — calcula a Cesta Básica Nacional.',
              ],
              [
                'EAN',
                'European Article Number — código de barras de 13 dígitos que identifica unicamente um produto.',
              ],
              [
                'Varredura (Scan)',
                'Processo automatizado de coleta de preços nas redes de supermercado. Executado semanalmente e diariamente pelas Edge Functions.',
              ],
              [
                'Limiar (Threshold)',
                'Valor configurado pelo usuário que, quando ultrapassado por uma variação de preço, dispara um alerta automático.',
              ],
              [
                'Edge Function',
                'Função serverless executada na infraestrutura Supabase (runtime Deno). Usada para varreduras e envio de emails.',
              ],
              [
                'RLS',
                'Row Level Security — mecanismo do PostgreSQL que controla quais linhas cada usuário pode ler/escrever.',
              ],
              [
                'RBAC',
                'Role-Based Access Control — controle de acesso baseado em papéis (viewer, analyst, admin).',
              ],
              [
                'Realtime',
                'Funcionalidade do Supabase que transmite eventos de banco de dados via WebSocket para o browser em tempo real.',
              ],
              [
                'pg_cron',
                'Extensão PostgreSQL que permite agendar jobs SQL/funções em horários específicos (similar ao cron do Linux).',
              ],
              [
                'JWT',
                'JSON Web Token — formato de token de autenticação usado pelo Supabase Auth para sessões de usuário.',
              ],
              [
                'SEFAZ/AL',
                'Secretaria da Fazenda de Alagoas — fornece API pública com preços de produtos via dados de NF-e (Economiza Alagoas).',
              ],
              [
                'NF-e',
                'Nota Fiscal Eletrônica — documento fiscal digital que contém dados de preços de produtos vendidos.',
              ],
              [
                'Cesta Básica',
                'Conjunto de produtos alimentícios essenciais definido pelo DIEESE para calcular o custo de vida do trabalhador.',
              ],
              [
                'Top Movers',
                'Produtos com maior variação de preço (positiva ou negativa) em um determinado período.',
              ],
              [
                'Price Spread',
                'Dispersão de preços de um produto entre as diferentes redes — diferença percentual entre o menor e maior preço.',
              ],
              [
                'Toast',
                'Notificação temporária que aparece na tela por alguns segundos para informar sobre um evento do sistema.',
              ],
              [
                'Audit Trail',
                'Trilha de auditoria — registro cronológico e imutável de todas as ações realizadas no sistema.',
              ],
              [
                'Elasticidade',
                'Medida de sensibilidade da demanda a variações de preço. Elasticidade alta = consumidores mudam de produto/rede com facilidade.',
              ],
              [
                'Watchlist',
                'Lista personalizada de produtos que o usuário deseja acompanhar com atenção especial.',
              ],
              [
                'Anomalia',
                'Variação de preço estatisticamente atípica que pode indicar erro de coleta, promoção ou manipulação de preços.',
              ],
              [
                'Forecast',
                'Previsão de preços futuros baseada em modelos estatísticos e histórico de variações.',
              ],
            ]?.map(([term, def]) => (
              <div key={term} className="flex gap-4 border-b border-border pb-3">
                <span className="font-bold text-primary min-w-[140px] text-sm">{term}</span>
                <span className="text-sm text-muted-foreground">{def}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ===== NEW SECTIONS v2.0 ===== */}

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            25. Variação Geográfica de Preços
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/variacao-geografica</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Análise de variação de preços por rede e categoria de produto. Utiliza dados reais do
            Supabase (chain_prices + supermarket_chains + products) para mostrar dispersão
            geográfica e comparativa entre redes.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>GeoKPIStrip:</strong> KPIs em tempo real: total de redes, produtos rastreados,
              spread de preços, rede mais barata e mais cara. Dados carregados diretamente do banco.
            </li>
            <li>
              <strong>GeoRegionMap:</strong> Ranking de redes por índice de preços. Exibe posição
              relativa de cada rede com base em preços médios reais.
            </li>
            <li>
              <strong>GeoChainHeatmap:</strong> Heatmap de preços médios por rede e categoria de
              produto. Células coloridas indicam nível de preço relativo.
            </li>
            <li>
              <strong>GeoCityTable:</strong> Tabela de preços médios por rede e categoria, com
              variação percentual.
            </li>
            <li>
              <strong>GeoFilters:</strong> Filtros dinâmicos por rede e categoria, carregados do
              banco de dados.
            </li>
            <li>
              <strong>GeoHeader:</strong> Cabeçalho com título e descrição da análise.
            </li>
          </ul>
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 text-sm text-blue-600">
            <strong>ℹ️ Nota:</strong> O banco de dados não possui colunas geográficas
            (cidade/estado). A análise exibe variação por{' '}
            <strong>rede e categoria de produto</strong>, que é o que os dados reais suportam.
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            26. Volatilidade de Preços
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/elasticidade-precos</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Mede a <strong>amplitude do preço do mesmo item na mesma rede</strong> ao longo do
            período (30, 60 ou 90 dias) e a disponibilidade (dias com preço coletado).{' '}
            <strong>Não é</strong> elasticidade-preço da demanda: o sistema não tem quantidades
            vendidas, então não existe coeficiente de elasticidade. Item = mesmo produto, mesma rede
            e mesma chave de item da loja; a série usa o último preço de cada dia e só entram itens
            com pelo menos 2 dias de preço. O cálculo é feito no servidor (
            <code>get_price_volatility</code>).
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>ElasticityKPIStrip:</strong> produtos e redes analisados, amplitude média
              (máx. vs mín. do mesmo item na mesma rede), nº de itens com amplitude acima de 10% e
              cobertura de dados.
            </li>
            <li>
              <strong>ElasticityFilters:</strong> categoria, rede e período.
            </li>
            <li>
              <strong>ElasticityScatterChart:</strong> eixo X = variação do preço (média da 2ª
              metade do período contra a 1ª), eixo Y = disponibilidade (dias com preço ÷ dias do
              período).
            </li>
            <li>
              <strong>ElasticityTable:</strong> um item por linha com mín., máx., média, variação
              primeiro→último dia, disponibilidade e score de volatilidade (amplitude ×
              disponibilidade). Mostra até 1.000 itens, os de maior amplitude.
            </li>
            <li>
              <strong>AvailabilityHeatmap:</strong> por rede, a parte do catálogo com preço no
              período e a variação média dos itens.
            </li>
          </ul>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Leitura:</strong> amplitude alta pode ser promoção real ou erro de coleta; a
            tela não descarta nenhum preço. Para inflação use o índice de mesmos itens em{' '}
            <code>/metodologia</code>.
          </div>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            27. Previsão de Preços
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/previsao-precos</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Projeta o preço de <strong>7 dias à frente</strong> do mesmo item (mesmo EAN) em cada
            rede, por uma reta de mínimos quadrados sobre o último preço de cada dia nas últimas 12
            semanas. É uma extrapolação de tendência, não uma previsão de mercado.
          </p>
          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Busque o <strong>produto</strong> pelo nome (mínimo 2 letras; a busca é no catálogo
              inteiro, só produtos com código de barras)
            </li>
            <li>
              Veja o gráfico (últimos 30 dias de preço + ponto previsto) e escolha a rede nos botões
            </li>
            <li>
              Cada cartão mostra último preço, previsão em 7 dias, variação esperada, intervalo de
              previsão de 95% e o R² (quanto a reta explica a série; — = preço constante)
            </li>
          </ol>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              Mínimo de 7 dias de preço por rede; sem isso a rede aparece em &ldquo;Redes sem
              previsão&rdquo; com o motivo.
            </li>
            <li>
              Mudança brusca de preço (20% ou mais entre dias seguidos) corta a série: só os dias
              depois dela entram, para a reta não extrapolar um degrau de promoção.
            </li>
            <li>A previsão nunca fica abaixo de R$ 0,01 (o cartão avisa quando isso acontece).</li>
          </ul>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Atenção:</strong> o histórico real começa em 31/10/2026 (poucas semanas), e
            eventos externos (promoções, safras, câmbio) causam desvios que a reta não enxerga.
          </div>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            27.1 Painel para Fornecedores
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/painel-fornecedores</code> | <strong>Role mínimo:</strong>{' '}
            Admin (a rota é protegida pelo middleware; o menu só aparece para admin)
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Mostra como cada produto está precificado em cada rede varejista: preço médio, menor e
            maior preço, quantas redes têm o item e a variação em 7 dias. Serve para o fornecedor
            ver onde o produto dele está mais caro ou mais barato.
          </p>
          <h3 className="text-base font-semibold mb-3">Como os números são calculados</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              Só entra preço <strong>em estoque, lido nos últimos 7 dias e do mesmo EAN</strong> do
              produto. Preço de item com outro código de barras (ex.: caixa com 24) fica de fora.
            </li>
            <li>
              <strong>Spread</strong> = (maior − menor) ÷ menor, só para produtos em 2 ou mais
              redes. O card mostra a <strong>mediana</strong>, porque poucos produtos com preço
              muito diferente puxam a média.
            </li>
            <li>
              <strong>Tendência (7 dias)</strong> = média das variações do mesmo item na mesma rede,
              entre a leitura de 14 a 7 dias atrás e a atual (saltos acima de 50% descartados). Sem
              comparação, a tela mostra &ldquo;Sem comparação&rdquo;, nunca &ldquo;Estável&rdquo;.
            </li>
            <li>
              <strong>Cobertura</strong> = redes com preço do item ÷ redes que têm algum preço
              coletado (hoje 11 de 20 habilitadas).
            </li>
            <li>
              O gráfico &ldquo;Evolução de Preço por Rede&rdquo; mostra a média semanal por rede
              (até 26 semanas, mesmo EAN).
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Recursos</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Busca por produto, marca ou EAN e filtro por categoria.</li>
            <li>
              &ldquo;Somente meu portfólio&rdquo;: produtos que o usuário cadastrou em{' '}
              <code>supplier_products</code> (hoje ninguém cadastrou nenhum).
            </li>
            <li>
              Exportar CSV (produto, marca, EAN, categoria, preço médio, mínimo, máximo, cobertura).
            </li>
          </ul>
        </section>

        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            28. Lista de Observação (unificada ao Monitor de Produtos)
          </h2>
          <p className="text-sm text-muted-foreground">
            A antiga tela <code>/watchlist</code> foi unificada ao Monitor de Produtos (seção 52): é
            a mesma lista, com os mesmos alertas. O endereço antigo redireciona para{' '}
            <code>/monitorar-produtos</code>. Os primeiros itens da lista continuam aparecendo no
            widget do Painel.
          </p>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            29. Relatórios de Salário
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/relatorios-salario</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Análise do impacto dos preços no poder de compra do trabalhador, segmentado por faixa
            salarial. Calcula quantos salários mínimos são necessários para cobrir diferentes cestas
            de consumo.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>SalaryReportHeader:</strong> KPIs de impacto salarial: percentual do salário
              comprometido com alimentação, variação mensal.
            </li>
            <li>
              <strong>SalaryTierSelector:</strong> Seletor de faixa salarial (1 SM, 2 SM, 3 SM, 5
              SM, 10 SM).
            </li>
            <li>
              <strong>BasketTypeSelector:</strong> Seletor do tipo de cesta (básica DIEESE,
              ampliada, personalizada).
            </li>
            <li>
              <strong>BasketCostSummary:</strong> Resumo do custo total da cesta para a faixa
              salarial selecionada.
            </li>
            <li>
              <strong>BasketProductList:</strong> Lista detalhada de produtos com preços e
              quantidades.
            </li>
            <li>
              <strong>BasketMonthlyHistory:</strong> Histórico mensal do custo da cesta vs salário.
            </li>
            <li>
              <strong>ExportPDFButton:</strong> Exporta o relatório completo em PDF.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            29.1 Relatório Mensal por E-mail
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/relatorio-mensal</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Tela para assinar ou cancelar o e-mail mensal e escolher o que ele traz. O envio é feito
            pela função <code>send-monthly-report</code>; o administrador pode pedir um preview para
            o próprio e-mail.
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            <strong>Regra de envio (desde 30/12/2026):</strong> nenhum relatório é enviado sem
            pedido do usuário. O resumo semanal vem desligado e só chega para quem o liga nesta
            tela; o mensal, para quem assina; os agendamentos, para quem os criou. Qualquer usuário
            pode clicar em <em>Enviar agora</em> e receber o relatório no próprio e-mail (intervalo
            de 10 minutos). Se não há dados suficientes, nada é enviado e a tela explica. Todo
            e-mail traz um link <em>Cancelar o recebimento</em> que funciona sem login (página{' '}
            <code>/cancelar-email</code>) e o cabeçalho de cancelamento em um clique do próprio
            programa de e-mail. O perfil mínimo de cada relatório está na tabela{' '}
            <code>report_entitlements</code> (semanal e mensal: viewer; agendamento: analyst).
          </p>
          <h3 className="text-base font-semibold mb-3">O que o e-mail traz e como é calculado</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>Maiores altas e quedas:</strong> mesmo produto na mesma rede. Compara a média
              das leituras de 30 a 60 dias atrás com a última leitura dos últimos 30 dias. Só entram
              variações de 2% a 20% (acima disso quase sempre é troca de embalagem ou erro de
              cadastro) e produtos com pelo menos 2 leituras no período anterior.
            </li>
            <li>
              <strong>Redes mais baratas:</strong> índice de preço. Cada produto é comparado com a
              média do mesmo produto nas redes que o vendem (mínimo 3 redes); o índice da rede é a
              média dessas relações, e negativo significa abaixo da média. Redes com menos de 30
              produtos comparáveis ficam de fora, e a cobertura é mostrada. Não se faz média de
              preços de produtos diferentes, porque cada rede teria uma cesta diferente.
            </li>
            <li>
              Sem dados comparáveis suficientes, o e-mail diz &ldquo;dados insuficientes&rdquo; em
              vez de listar números não confiáveis.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            29.2 Score de Competitividade
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/score-competitividade</code> |{' '}
            <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Mostra quais redes praticam preços abaixo ou acima da média do mercado, no geral ou por
            categoria e estado. Há três visões: ranking (barras e classificação), radar (top 3 por
            categoria) e mapa de calor.
          </p>
          <h3 className="text-base font-semibold mb-3">Como o score é calculado</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              Cada produto da rede é dividido pela média do <strong>mesmo produto</strong> nas redes
              que o vendem; o índice da rede é a média dessas relações. Só entram preços em estoque
              lidos nos últimos 14 dias, de produtos vendidos em 3 ou mais redes; relações fora de
              0,4 a 2,5 são descartadas como erro de cadastro.
            </li>
            <li>
              <strong>Nota de 0 a 100, absoluta:</strong> 50 = preço igual à média das redes; cada
              1% abaixo da média soma 2,5 pontos (100 = 20% ou mais abaixo; 0 = 20% ou mais acima).
              Faixas: 80+ Excelente, 65+ Bom, 50+ Regular, 35+ Fraco. Antes a nota era relativa
              (melhor rede = 100, pior = 0), o que fazia diferença de 1% parecer enorme.
            </li>
            <li>
              Redes com poucos produtos comparáveis (menos de 30 no geral; menos de 10 por categoria
              ou estado) ficam fora do ranking, e a quantidade de produtos aparece ao lado de cada
              rede. Categoria sem dado fica em branco no radar, sem nota inventada.
            </li>
            <li>
              Recalculado todo dia pela rotina de dados derivados; o aviso &ldquo;Scores
              desatualizados&rdquo; aparece se parar.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            29.3 Cobertura de Atacado
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/cobertura-atacado</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Mostra de quais redes de atacado (Atacadão, Assaí, Tenda, Fort etc.) já temos preços
            coletados e como eles se comparam ao varejo. Tem duas partes: a tabela de cobertura por
            rede e a lista de produtos comparados, com busca, filtro por rede e exportação em CSV.
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>Cobertura por rede:</strong> situação (com preços, habilitada sem preços,
              desabilitada), preços recentes, produtos comparáveis e data da última coleta. Rede sem
              preços aparece com &ldquo;dados insuficientes&rdquo;, nunca com percentual estimado.
            </li>
            <li>
              <strong>Comparação:</strong> preço do produto no atacado contra a média do{' '}
              <strong>mesmo produto</strong> nas redes de varejo (mínimo 3 redes), só com preços em
              estoque dos últimos 14 dias. Diferença negativa = atacado mais barato. É o preço de
              prateleira do item, não o de fardo ou caixa.
            </li>
            <li>
              Hoje só o Atacadão tem preços coletados; as demais redes de atacado estão cadastradas,
              mas sem coleta (catálogo online bloqueado ou inexistente). Antes de 17/12/2026 esta
              tela mostrava valores fixos de exemplo, que foram removidos.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            30. Planejador de Orçamento
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/planejador-orcamento</code> |{' '}
            <strong>Role mínimo:</strong> Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Ferramenta para planejar compras dentro de um orçamento definido, identificando a
            combinação de redes que maximiza a economia.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>BudgetPlannerHeader:</strong> Título e resumo do planejador.
            </li>
            <li>
              <strong>BudgetInput:</strong> Campo para inserir o orçamento disponível e selecionar
              produtos desejados.
            </li>
            <li>
              <strong>BasketOptimizationResults:</strong> Resultado da otimização: quais produtos
              comprar em quais redes para ficar dentro do orçamento.
            </li>
            <li>
              <strong>ChainSavingsBreakdown:</strong> Breakdown de economia por rede: quanto se
              economiza comprando cada item na rede mais barata.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              Insira o <strong>orçamento disponível</strong> em R$
            </li>
            <li>
              Adicione os <strong>produtos</strong> que deseja comprar com as quantidades
            </li>
            <li>
              Clique em <strong>&quot;Otimizar&quot;</strong>
            </li>
            <li>O sistema calculará a combinação de redes que minimiza o custo total</li>
            <li>Visualize o breakdown de economia por rede e produto</li>
          </ol>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            31. Cesta Otimizada
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/cesta-otimizada</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Otimizador de lista de compras que sugere em qual rede comprar cada produto para
            minimizar o custo total da cesta.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>OptimizerHeader:</strong> Título e instruções de uso.
            </li>
            <li>
              <strong>ShoppingListInput:</strong> Interface para montar a lista de compras: busca de
              produtos, quantidades, unidades.
            </li>
            <li>
              <strong>BasketOptimizerResults:</strong> Resultado da otimização com mapa de compras
              por rede.
            </li>
            <li>
              <strong>SavingsBreakdownTable:</strong> Tabela detalhada de economia: preço atual vs
              preço otimizado por produto.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">
            Diferença entre Cesta Otimizada e Planejador de Orçamento
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Funcionalidade
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Cesta Otimizada
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Planejador de Orçamento
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">Objetivo</td>
                  <td className="p-3 border border-border">Minimizar custo de lista definida</td>
                  <td className="p-3 border border-border">
                    Maximizar compras dentro de orçamento
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">Entrada</td>
                  <td className="p-3 border border-border">Lista de produtos desejados</td>
                  <td className="p-3 border border-border">Orçamento + lista de produtos</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border">Saída</td>
                  <td className="p-3 border border-border">Mapa de compras por rede</td>
                  <td className="p-3 border border-border">Seleção otimizada dentro do limite</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            32. Detector de Anomalias
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/anomalias</code> | <strong>Role mínimo:</strong> Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Detecção automática de anomalias em preços: variações estatisticamente atípicas que
            podem indicar erros de coleta, promoções relâmpago, manipulação de preços ou eventos de
            mercado.
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            <strong>Como funciona (atualizado em dezembro de 2026):</strong> todo dia às 18:30 UTC o
            sistema compara o preço mais recente de cada produto em cada rede com a mediana dos
            preços dos últimos 30 dias. É anomalia quando o desvio é grande (|z| de 4 ou mais), a
            variação é de 15% ou mais e o preço acabou de mudar (5% ou mais desde a coleta
            anterior). Casos de embalagem trocada no cadastro aparecem como salto de preço: marque
            como <strong>Descartada</strong> ou <strong>Confirmada</strong>. Produto arquivado não
            gera anomalia, e as que estavam abertas foram dispensadas automaticamente (com nota).
            Ainda não há análise de sazonalidade, porque o histórico tem pouco mais de um mês.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>AnomalyHeader:</strong> Título e resumo do período de análise.
            </li>
            <li>
              <strong>AnomalyKPIStrip:</strong> KPIs: total de anomalias detectadas, anomalias
              críticas, produtos afetados, redes com mais anomalias.
            </li>
            <li>
              <strong>AnomalyFilters:</strong> Filtros por severidade, tipo, produto, rede e
              período.
            </li>
            <li>
              <strong>AnomalyTrendChart:</strong> Gráfico de tendência de anomalias ao longo do
              tempo.
            </li>
            <li>
              <strong>AnomalyTable:</strong> Tabela detalhada de anomalias: produto, rede, preço
              esperado, preço detectado, desvio padrão, severidade.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Tipos de Anomalia</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Tipo
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Descrição
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Ação Recomendada
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border text-red-500 font-semibold">Spike</td>
                  <td className="p-3 border border-border">Alta súbita &gt; 3 desvios padrão</td>
                  <td className="p-3 border border-border">
                    Verificar se é erro de coleta ou evento real
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border text-amber-500 font-semibold">Drop</td>
                  <td className="p-3 border border-border">Queda súbita &gt; 3 desvios padrão</td>
                  <td className="p-3 border border-border">
                    Verificar promoção ou erro de scraping
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border text-blue-500 font-semibold">Outlier</td>
                  <td className="p-3 border border-border">Preço muito fora da faixa histórica</td>
                  <td className="p-3 border border-border">Revisar dados e considerar exclusão</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border text-muted-foreground font-semibold">
                    Trend Break
                  </td>
                  <td className="p-3 border border-border">Mudança de tendência de longo prazo</td>
                  <td className="p-3 border border-border">
                    Monitorar por 2-3 semanas para confirmar
                  </td>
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
            33. Painel de Operações
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/operacoes</code> | <strong>Role mínimo:</strong> Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Painel operacional para monitoramento da saúde do sistema de coleta de dados: taxa de
            sucesso de scrapers, frescor dos dados, padrões de falha e lacunas de cobertura.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>OpsHeader:</strong> Título e status geral do sistema.
            </li>
            <li>
              <strong>OpsKPIStrip:</strong> KPIs operacionais: uptime do sistema, taxa de sucesso de
              scans, dados frescos vs desatualizados, alertas operacionais ativos.
            </li>
            <li>
              <strong>ScraperSuccessRates:</strong> Taxa de sucesso por rede nas últimas varreduras.
              Identifica redes problemáticas.
            </li>
            <li>
              <strong>DataFreshnessGrid:</strong> Grid mostrando a idade dos dados por rede e
              produto. Células vermelhas = dados desatualizados.
            </li>
            <li>
              <strong>FailurePatterns:</strong> Análise de padrões de falha: horários, redes e
              produtos com maior incidência de erros.
            </li>
            <li>
              <strong>CoverageGapsPanel:</strong> Identificação de lacunas de cobertura: produtos
              sem dados recentes, redes sem varredura.
            </li>
            <li>
              <strong>DrillDownTimeline:</strong> Timeline detalhada de eventos operacionais para
              investigação de incidentes.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            34. Monitor de Scan
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/monitor-scan</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Monitoramento em tempo real das varreduras de preços em execução. Exibe progresso,
            status por rede e métricas da varredura atual.
          </p>
          <h3 className="text-base font-semibold mb-3">Informações Exibidas</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Status atual da varredura (running, completed, partial, failed)</li>
            <li>Progresso por rede: produtos encontrados, preços capturados, erros</li>
            <li>Tempo decorrido e estimativa de conclusão</li>
            <li>Novos produtos descobertos na varredura atual</li>
            <li>Variações de preço detectadas em tempo real</li>
            <li>Log de eventos da varredura</li>
          </ul>
          <p className="text-sm text-muted-foreground">
            O monitor atualiza automaticamente via Supabase Realtime. Não é necessário recarregar a
            página.
          </p>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            35. Timeline de Scan
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/scan-timeline</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Visualização histórica de todas as varreduras realizadas em formato de timeline. Permite
            identificar padrões, comparar execuções e investigar falhas passadas.
          </p>
          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              Selecione o <strong>período</strong> de análise (últimas 4, 8 ou 12 semanas)
            </li>
            <li>Visualize a timeline com cada varredura representada como um bloco</li>
            <li>Clique em uma varredura para ver detalhes: redes varridas, produtos, erros</li>
            <li>Compare métricas entre varreduras para identificar tendências de qualidade</li>
            <li>Filtre por status (completed, partial, failed) para focar em problemas</li>
          </ol>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            36. Busca Global
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/busca</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Busca unificada em todo o sistema: produtos, redes, categorias e alertas. Permite
            encontrar rapidamente qualquer item monitorado.
          </p>
          <h3 className="text-base font-semibold mb-3">O Que Pode Ser Buscado</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Produtos:</strong> Por nome, marca, EAN ou categoria
            </li>
            <li>
              <strong>Redes:</strong> Por nome completo ou abreviado
            </li>
            <li>
              <strong>Categorias:</strong> Navegação por categoria de produto
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>Digite o termo de busca no campo de pesquisa</li>
            <li>Os resultados aparecem em tempo real enquanto você digita</li>
            <li>Clique em um resultado para ir diretamente à tela de detalhe</li>
            <li>Use filtros para restringir por tipo de resultado</li>
          </ol>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            37. Detector de Duplicados
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/detector-duplicados</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Ferramenta para identificar e resolver produtos duplicados no catálogo. Mantém a
            integridade dos dados e evita distorções nas análises de preço.
          </p>
          <h3 className="text-base font-semibold mb-3">Componentes</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>DuplicateHeader:</strong> Título e resumo da análise de duplicados.
            </li>
            <li>
              <strong>DuplicateKPIStrip:</strong> KPIs: total de grupos duplicados, produtos
              afetados, duplicados resolvidos, pendentes.
            </li>
            <li>
              <strong>DuplicateFilters:</strong> Filtros por categoria, similaridade mínima e status
              de resolução.
            </li>
            <li>
              <strong>DuplicateGroupList:</strong> Lista de grupos de produtos potencialmente
              duplicados com score de similaridade.
            </li>
            <li>
              <strong>MergePanel:</strong> Painel para decidir como resolver cada grupo: mesclar,
              manter separados ou marcar como não-duplicado.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Processo de Resolução</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>Revise cada grupo de duplicados identificados pelo sistema</li>
            <li>
              Para cada grupo, escolha a ação: <strong>Mesclar</strong> (unificar registros),{' '}
              <strong>Manter</strong> (são produtos diferentes) ou <strong>Ignorar</strong>
            </li>
            <li>
              Ao mesclar, selecione o registro <strong>principal</strong> (que será mantido)
            </li>
            <li>
              Confirme a decisão — ela é registrada na tabela <code>duplicate_merge_decisions</code>
            </li>
          </ol>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            38. Inflação Diária
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/inflacao-diaria</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Acompanhamento diário da inflação calculada pelo PrecoBR. Complementa a análise semanal
            com granularidade maior para detectar movimentos de preço mais rapidamente.
          </p>
          <h3 className="text-base font-semibold mb-3">Informações Disponíveis</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Inflação diária acumulada no mês corrente</li>
            <li>Comparação com inflação diária do mês anterior</li>
            <li>Produtos com maior variação no dia</li>
            <li>Redes com maior movimento de preços no dia</li>
            <li>Gráfico de inflação diária acumulada vs IPCA projetado</li>
          </ul>
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 text-sm text-blue-600">
            <strong>ℹ️ Nota:</strong> A inflação diária é calculada pela Edge Function{' '}
            <code>daily-price-scan</code>, que executa varreduras de amostragem diária em um
            subconjunto de produtos e redes.
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            38-B. Meus Gastos em Supermercado
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/meus-gastos</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Mostra, a partir das <strong>suas</strong> notas importadas, o gasto mês a mês em cada
            rede com o número de compras, o gasto do ano por categoria de produto e quanto cada
            categoria inflacionou (e quanto isso representou em R$).
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Privacidade:</strong> só você vê os seus dados (nem o admin os vê aqui) e o
              CPF da nota nunca é gravado.
            </li>
            <li>
              <strong>Categoria:</strong> vem do capítulo do NCM da nota XML; em notas de PDF, que
              não trazem NCM, é inferida pelo nome do produto (o que não casa fica em
              &quot;Outros&quot;).
            </li>
            <li>
              <strong>Itens para classificar:</strong> o que as regras não conseguem decidir aparece
              numa fila. Escolha uma categoria existente ou crie uma; vale para todas as suas notas,
              as de agora e as futuras.
            </li>
            <li>
              <strong>Pix e dinheiro:</strong> lance um gasto à mão ou importe o extrato do banco
              (PDF, OFX ou CSV). O arquivo é lido no seu navegador e não é enviado; só as linhas que
              você aceitar são gravadas, sem CPF, CNPJ, telefone ou e-mail. Linhas que não dá para
              ler com segurança (sem sinal de débito, valor e saldo juntos) são contadas e nunca
              adivinhadas. Saque não é gasto: o gasto é quando você paga com o dinheiro.
            </li>
            <li>
              <strong>Duplicidade:</strong> antes de aceitar, comparo com o mês do gasto, o anterior
              e o posterior (notas e outros lançamentos). Valor igual e nome parecido é indicado
              como provável duplicata; você decide. Nada é descartado sozinho, e o que você marcar
              como duplicata fica guardado para o mesmo extrato não perguntar de novo.
            </li>
            <li>
              <strong>Escolher a categoria:</strong> primeiro o tipo (Supermercado, Farmácia ou
              Outras categorias), depois a categoria dentro dele. &quot;Adicionar categoria&quot;
              cria uma nova em qualquer um dos três tipos.
            </li>
            <li>
              <strong>Farmácia e privacidade:</strong> o nome de um remédio pode revelar uma
              condição de saúde. Por padrão, todo gasto de farmácia aparece como &quot;Gasto com
              farmácia&quot;, sem identificar produto. Só depois do seu aceite (botão na tela de
              Farmácia) os itens são separados em Medicamentos, Higiene pessoal e as demais
              categorias. Você pode desfazer o aceite quando quiser.
            </li>
            <li>
              <strong>Mapa apurado:</strong> soma notas, Pix e dinheiro por categoria,
              estabelecimento e cidade/UF, em visão mensal, trimestral, semestral ou anual. A aba
              &quot;Qualidade do dado&quot; mostra a parte documentada por nota fiscal e a parte
              ainda sem categoria. Pix e dinheiro não têm cidade e aparecem em &quot;Sem
              local&quot;.
            </li>
            <li>
              <strong>Inflação por categoria:</strong> compara o mesmo produto entre meses nas suas
              notas. Com poucas comparações a tela diz &quot;dados insuficientes&quot; em vez de um
              número.
            </li>
          </ul>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Leitura correta:</strong> o gasto por categoria soma os itens e pode ficar
            acima do pago quando a nota tem desconto no total. O efeito em R$ da inflação é uma
            estimativa.
          </div>
          <h3 className="text-base font-semibold mt-6 mb-3">
            Segmentos: supermercado, farmácia e outros
          </h3>
          <p className="text-sm text-muted-foreground mb-4">
            Cada nota importada recebe um <strong>segmento</strong> automaticamente (supermercado,
            farmácia ou outros), a partir da loja e dos produtos. A tela de Meus Gastos tem um
            seletor de <strong>Segmento</strong> e só lista os segmentos em que você tem notas no
            ano. Farmácia é tratada como dado <strong>sensível</strong>: só você vê, e esses gastos
            nunca entram nos preços e índices compartilhados do PreçoBR.
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Corrigir o segmento:</strong> em <code>/importar-nfe</code> cada nota mostra o
              segmento detectado e você pode trocá-lo. A correção vale também para as próximas notas
              da mesma loja, para você.
            </li>
            <li>
              <strong>De quem é a compra:</strong> se você participa de uma casa (grupo de pessoas),
              a importação pergunta de quem foi a compra. Sem casa, a pergunta não aparece. Nota sem
              essa informação conta como sua.
            </li>
            <li>
              <strong>Soma da casa:</strong> quando existir, soma só o que cada pessoa escolheu
              compartilhar e nunca mostra quem gastou quanto. Segmentos sensíveis vêm desligados por
              padrão.
            </li>
            <li>
              <strong>Sair da casa:</strong> seus compartilhamentos e consentimentos são encerrados
              e deixam de valer na hora.
            </li>
            <li>
              <strong>Ainda não disponível:</strong> as telas para convidar pessoas e gerenciar a
              casa (etapa 1b). Hoje a casa só é preparada nos bastidores.
            </li>
          </ul>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Atenção:</strong> a classificação é automática e pode errar em lojas de nome
            ambíguo; confira a primeira nota de cada loja. Notas antigas (anteriores ao recurso)
            ficam como supermercado.
          </div>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            38-A. Inflação por Rede
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/inflacao-por-rede</code> | <strong>Role mínimo:</strong>{' '}
            Viewer (a fonte &quot;Notas fiscais&quot; é só para Admin)
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Índice de preços de cada rede ao longo do tempo, base 100 no primeiro período, nas
            janelas diária, semanal, quinzenal, mensal, trimestral, semestral e anual. Compara o{' '}
            <strong>mesmo produto</strong> entre períodos (média geométrica aparada, encadeada) e
            mostra quantos produtos foram comparáveis e a confiança de cada ponto. Na janela diária
            mostra também a média móvel de 7 dias.
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Coleta:</strong> preços lidos nos sites das redes (região padrão do site).
              Disponível para todos, em todas as janelas.
            </li>
            <li>
              <strong>Notas fiscais (Admin):</strong> preços pagos, das notas importadas. Poucas
              compras por mês: além da cadeia comum, o estimador de <em>vendas repetidas</em> liga
              meses sem produtos em comum (linha verde).
            </li>
            <li>
              O primeiro período pode começar antes da primeira coleta e o último pode estar em
              andamento (marcado na tabela): o índice usa só os dias com preço. Se um período
              intermediário não tem produtos suficientes, os períodos seguintes também ficam sem
              índice (a cadeia se interrompe), em vez de emendar números não comparáveis.
            </li>
            <li>
              Período com poucos produtos comparáveis aparece como &quot;dados insuficientes&quot;,
              nunca como número. O servidor impõe pisos de privacidade: quem não é Admin nunca vê
              índice construído com poucas compras.
            </li>
          </ul>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Leitura correta:</strong> é o índice da{' '}
            <em>cesta que o PreçoBR observa nesta rede</em>, não a inflação do Brasil. Promoções e
            produtos que entram ou saem do site mexem no número; compare com o IPCA de alimentação
            como referência.
          </div>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            39. API Pública
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/api-publica</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Documentação e interface de teste da API REST pública do PrecoBR. Permite que
            desenvolvedores externos consumam dados de preços.
          </p>
          <h3 className="text-base font-semibold mb-3">Endpoints Disponíveis</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Endpoint
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Método
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-mono text-xs">/api/v1/products</td>
                  <td className="p-3 border border-border">GET</td>
                  <td className="p-3 border border-border">Lista todos os produtos monitorados</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-mono text-xs">
                    /api/v1/products/[id]
                  </td>
                  <td className="p-3 border border-border">GET</td>
                  <td className="p-3 border border-border">Detalhes de um produto específico</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs">/api/v1/chains</td>
                  <td className="p-3 border border-border">GET</td>
                  <td className="p-3 border border-border">Lista todas as redes monitoradas</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-mono text-xs">/api/v1/basket</td>
                  <td className="p-3 border border-border">GET</td>
                  <td className="p-3 border border-border">Dados da cesta básica atual</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-mono text-xs">
                    /api/v1/price-trends
                  </td>
                  <td className="p-3 border border-border">GET</td>
                  <td className="p-3 border border-border">Tendências de preços por período</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted-foreground">
            A tela <code>/api-publica</code> exibe documentação interativa com exemplos de
            requisição e resposta para cada endpoint.
          </p>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            40. Tendências Públicas
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/tendencias-publicas</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Painel público de tendências de preços, acessível sem autenticação. Exibe dados
            agregados e anonimizados para consumo público e transparência.
          </p>
          <h3 className="text-base font-semibold mb-3">Conteúdo Disponível</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>Inflação semanal e mensal calculada pelo PrecoBR</li>
            <li>Produtos com maior alta e maior queda no período</li>
            <li>Comparação de inflação PrecoBR vs IPCA oficial</li>
            <li>Tendências por categoria de produto</li>
            <li>Ranking de redes por nível de preços</li>
          </ul>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            41. Perfil do Usuário
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/perfil</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Tela de gerenciamento do perfil pessoal do usuário autenticado.
          </p>
          <h3 className="text-base font-semibold mb-3">Informações Editáveis</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Nome completo:</strong> Nome exibido no sistema e nos emails
            </li>
            <li>
              <strong>Email:</strong> Endereço de email para login e notificações
            </li>
            <li>
              <strong>Senha:</strong> Alteração de senha (requer senha atual)
            </li>
            <li>
              <strong>Preferências de notificação:</strong> Quais tipos de alerta receber por email
            </li>
            <li>
              <strong>Configurações de alertas pessoais:</strong> Frequência e horário de resumos
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Informações Somente Leitura</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>Role atual (somente admin pode alterar)</li>
            <li>Data de criação da conta</li>
            <li>Último acesso</li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            42. Administração Avançada
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Role mínimo:</strong> Admin
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Novas telas administrativas adicionadas na v2.0 para gestão avançada do sistema.
          </p>
          <div className="space-y-4">
            {[
              {
                rota: '/admin/historico-sistema',
                titulo: 'Histórico do Sistema',
                desc: 'Registro cronológico de todos os eventos do sistema: deploys, migrações, atualizações de configuração, incidentes e resoluções. Essencial para rastreabilidade e post-mortem de incidentes.',
              },
              {
                rota: '/admin/backlog',
                titulo: 'Backlog de Funcionalidades',
                desc: 'Lista de funcionalidades com o que foi verificado em cada uma (código e banco) e o status: Concluído, Parcial, A testar, Em andamento, Pendente ou Bloqueado. Visível só para o Master Admin; o status escolhido fica salvo no banco.',
              },
              {
                rota: '/admin/deploy-guide',
                titulo: 'Guia de Deploy',
                desc: 'Documentação passo a passo para deploy do sistema em diferentes ambientes (desenvolvimento, staging, produção). Inclui checklist de pré-deploy, comandos e procedimentos de rollback.',
              },
              {
                rota: '/admin/gerenciar',
                titulo: 'Gerenciar Sistema',
                desc: 'Painel centralizado de gerenciamento do sistema: configurações globais, manutenção de dados, limpeza de cache, reindexação e outras operações administrativas avançadas.',
              },
            ]?.map((item) => (
              <div key={item?.rota} className="border border-border rounded-lg p-4">
                <div className="flex items-center gap-3 mb-2">
                  <code className="text-xs bg-muted px-2 py-1 rounded font-mono text-primary">
                    {item?.rota}
                  </code>
                </div>
                <h4 className="font-semibold text-foreground mb-2">{item?.titulo}</h4>
                <p className="text-sm text-muted-foreground">{item?.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            43. Exportar Dashboard
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/exportar-dashboard</code> | <strong>Role mínimo:</strong>{' '}
            Analyst
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Exportação do dashboard atual como imagem (PNG) ou PDF para uso em apresentações,
            relatórios e compartilhamento.
          </p>
          <h3 className="text-base font-semibold mb-3">Opções de Exportação</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>PNG:</strong> Captura do dashboard como imagem de alta resolução
            </li>
            <li>
              <strong>PDF:</strong> Exportação formatada para impressão com cabeçalho e rodapé
            </li>
            <li>
              <strong>Seleção de componentes:</strong> Escolha quais KPIs, gráficos e widgets
              incluir na exportação
            </li>
            <li>
              <strong>Período:</strong> Inclui data/hora da exportação no documento
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Como Exportar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              Acesse <strong>Exportar Dashboard</strong> na sidebar
            </li>
            <li>Selecione os componentes a incluir</li>
            <li>Escolha o formato (PNG ou PDF)</li>
            <li>
              Clique em <strong>&quot;Exportar&quot;</strong>
            </li>
            <li>O arquivo será baixado automaticamente</li>
          </ol>
        </section>

        {/* Section 44 — Subscription Gate */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.0
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            44. ★ NOVO — Portão de Assinaturas (Subscription Gate)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota do painel admin:</strong> <code>/admin/gerenciar</code> → aba{' '}
            <strong>Acesso</strong> | <strong>Role mínimo:</strong> Admin
          </p>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            O <strong>Portão de Assinaturas</strong> é um controle administrativo que permite
            habilitar ou desabilitar o cadastro de novos usuários na plataforma. Quando fechado, a
            tela de login exibe um aviso informando que os cadastros estão temporariamente
            suspensos. O estado padrão do sistema é <strong>fechado</strong> (
            <code>accept_new_subscribers = false</code>).
          </p>

          <h3 className="text-base font-semibold mb-3">Toggle Administrativo</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O administrador controla o portão pela aba <strong>Acesso</strong> dentro de{' '}
            <code>/admin/gerenciar</code>. O toggle é persistido na tabela <code>scan_config</code>{' '}
            (coluna <code>accept_new_subscribers</code>) e toda alteração é registrada na trilha de
            auditoria.
          </p>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Estado do Toggle
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Comportamento
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Mensagem na Tela de Login
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border">
                    <span className="inline-block bg-red-500/10 text-red-600 px-2 py-0.5 rounded text-xs font-semibold">
                      Fechado (padrão)
                    </span>
                  </td>
                  <td className="p-3 border border-border">
                    Novos cadastros bloqueados; usuários existentes continuam acessando normalmente
                  </td>
                  <td className="p-3 border border-border font-mono text-xs">Cadastros fechados</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border">
                    <span className="inline-block bg-green-500/10 text-green-600 px-2 py-0.5 rounded text-xs font-semibold">
                      Aberto
                    </span>
                  </td>
                  <td className="p-3 border border-border">
                    Novos usuários podem se registrar livremente
                  </td>
                  <td className="p-3 border border-border font-mono text-xs">Cadastros abertos</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Como Ativar/Desativar o Portão</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Acesse <code>/admin/gerenciar</code> com uma conta de <strong>Admin</strong>
            </li>
            <li>
              Clique na aba <strong>Acesso</strong> no topo do painel
            </li>
            <li>
              Localize o card <strong>Aceitação de Novos Assinantes</strong>
            </li>
            <li>
              Clique no botão toggle para alternar entre <em>Aberto</em> e <em>Fechado</em>
            </li>
            <li>O estado é salvo imediatamente — não é necessário confirmar</li>
            <li>
              A ação é registrada automaticamente na <strong>Trilha de Auditoria</strong> (
              <code>/trilha-auditoria</code>)
            </li>
          </ol>

          <h3 className="text-base font-semibold mb-3">Aviso na Tela de Login</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            A tela de login (<code>/login</code>) consulta o estado do portão ao carregar e exibe um
            banner informativo abaixo do formulário:
          </p>
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="border border-red-200 bg-red-500/10 rounded-lg p-4">
              <p className="text-xs font-bold text-red-600 mb-1 uppercase tracking-wide">
                Estado: Fechado
              </p>
              <p className="text-sm text-red-600">
                🔒 Cadastros fechados — novos registros não estão sendo aceitos no momento.
              </p>
            </div>
            <div className="border border-green-200 bg-green-500/10 rounded-lg p-4">
              <p className="text-xs font-bold text-green-600 mb-1 uppercase tracking-wide">
                Estado: Aberto
              </p>
              <p className="text-sm text-green-600">
                ✅ Cadastros abertos — novos usuários podem se registrar.
              </p>
            </div>
          </div>

          <h3 className="text-base font-semibold mb-3">Comportamento no Estado Fechado</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              O aviso é exibido na tela de login para todos os visitantes (autenticados ou não)
            </li>
            <li>
              Usuários já cadastrados <strong>não são afetados</strong> — continuam fazendo login
              normalmente
            </li>
            <li>
              O botão de cadastro/registro pode ser ocultado ou desabilitado conforme a
              implementação da tela de login
            </li>
            <li>
              O estado é lido em tempo real do banco de dados a cada carregamento da página de login
            </li>
            <li>Não há expiração automática — o admin deve reabrir manualmente quando desejar</li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Casos de Uso Operacionais</h3>
          <div className="space-y-3">
            {[
              {
                titulo: 'Lançamento Controlado',
                desc: 'Manter o portão fechado durante o desenvolvimento e abrir apenas para usuários beta selecionados manualmente pelo admin.',
              },
              {
                titulo: 'Manutenção Programada',
                desc: 'Fechar o portão antes de migrações de banco de dados ou atualizações críticas para evitar novos registros durante a janela de manutenção.',
              },
              {
                titulo: 'Controle de Capacidade',
                desc: 'Limitar o crescimento da base de usuários em períodos de alta carga ou quando o plano de infraestrutura atingir limites.',
              },
              {
                titulo: 'Revisão de Segurança',
                desc: 'Fechar temporariamente após detecção de tentativas de registro em massa ou atividade suspeita.',
              },
            ]?.map((caso) => (
              <div key={caso?.titulo} className="border border-border rounded-lg p-4">
                <h4 className="font-semibold text-foreground text-sm mb-1">{caso?.titulo}</h4>
                <p className="text-sm text-muted-foreground">{caso?.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 45 — Price Spike Alerts */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            45. ★ NOVO — Alertas de Pico de Preço
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O painel <strong>Alertas de Pico de Preço</strong> detecta e exibe variações abruptas de
            preço nos estados selecionados no Analytics Regional. Cada alerta mostra o produto,
            rede, estado, preço anterior, preço atual e percentual de variação, classificados por
            severidade.
          </p>
          <h3 className="text-base font-semibold mb-3">Níveis de Severidade</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border border-border rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Severidade
                  </th>
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Variação
                  </th>
                  <th scope="col" className="text-left px-4 py-2 border border-border">
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Baixa', '5% a 9,9%', 'Monitorar — sem notificação automática'],
                  ['Média', '10% a 19,9%', 'Registrado no painel — alerta visual'],
                  ['Alta', '≥ 20%', 'Email automático enviado ao operador'],
                ]?.map(([sev, var_, acao]) => (
                  <tr key={sev} className="border-b border-border">
                    <td className="px-4 py-2 border border-border font-semibold">{sev}</td>
                    <td className="px-4 py-2 border border-border text-muted-foreground">{var_}</td>
                    <td className="px-4 py-2 border border-border text-muted-foreground">{acao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-4">
            <li>
              Acesse <strong>Analytics Regional</strong> no menu lateral (ícone de gráfico de
              barras)
            </li>
            <li>Selecione os estados desejados no seletor de estados no topo da página</li>
            <li>
              Role até o painel <strong>Alertas de Pico de Preço</strong>
            </li>
            <li>
              Use os filtros de severidade (Todos / Alta / Média / Baixa) para focar nos alertas
              mais críticos
            </li>
            <li>
              Clique no botão de atualizar (ícone de seta circular) para buscar dados mais recentes
            </li>
          </ol>
          <div className="border border-amber-500/30 bg-amber-500/10 rounded-lg p-4">
            <p className="text-sm text-amber-700 leading-relaxed">
              <strong>⚠️ Atenção:</strong> Picos de severidade Alta (≥20%) disparam emails
              automáticos via Resend para o operador responsável. Verifique as configurações de
              email em <strong>Admin → Templates de Email</strong>.
            </p>
          </div>
        </section>

        {/* Section 46 — Schedule Regional Scans */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            46. ★ NOVO — Agendamento de Varreduras Regionais
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O painel <strong>Agendamento de Varreduras Regionais</strong> permite criar, visualizar
            e disparar varreduras de preços segmentadas por estado. Diferente das varreduras globais
            (que cobrem todas as redes), as varreduras regionais focam nos estados selecionados no
            Analytics Regional.
          </p>
          <h3 className="text-base font-semibold mb-3">Frequências Disponíveis</h3>
          <div className="grid grid-cols-3 gap-3 mb-6">
            {[
              {
                freq: 'Diária',
                desc: 'Executa todo dia às 06:00. Ideal para estados com alta volatilidade de preços.',
              },
              {
                freq: 'Semanal',
                desc: 'Executa toda segunda-feira às 07:00. Recomendado para monitoramento padrão.',
              },
              {
                freq: 'Manual',
                desc: 'Executa somente quando o operador clicar em "Executar". Útil para varreduras pontuais.',
              },
            ]?.map((f) => (
              <div key={f?.freq} className="border border-border rounded-lg p-3">
                <p className="font-semibold text-foreground text-sm mb-1">{f?.freq}</p>
                <p className="text-xs text-muted-foreground">{f?.desc}</p>
              </div>
            ))}
          </div>
          <h3 className="text-base font-semibold mb-3">Criar um Novo Agendamento</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-4">
            <li>Selecione os estados desejados no seletor de estados no topo da página</li>
            <li>
              No painel de Agendamento, clique em <strong>Novo</strong>
            </li>
            <li>Informe um nome descritivo (ex: &quot;Varredura Nordeste Semanal&quot;)</li>
            <li>Escolha a frequência: Diária, Semanal ou Manual</li>
            <li>
              Clique em <strong>Criar Agendamento</strong>
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Disparar Varredura Imediata</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            Para executar uma varredura imediatamente (independente do agendamento), clique no botão{' '}
            <strong>Executar</strong> ao lado do agendamento desejado. O status mudará para &quot;Em
            andamento&quot; e o histórico será atualizado ao concluir.
          </p>
          <div className="border border-blue-500/30 bg-blue-500/10 rounded-lg p-4">
            <p className="text-sm text-blue-600 leading-relaxed">
              <strong>ℹ️ Nota:</strong> O histórico recente exibe as últimas 5 varreduras com data,
              hora, quantidade de produtos escaneados e duração total.
            </p>
          </div>
        </section>

        {/* Section 47 — Regional Chain Inventory */}
        <section className="mb-12 print-page-break">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            47. ★ NOVO — Inventário de Redes Regionais
          </h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O painel <strong>Inventário de Redes Regionais</strong> exibe e gerencia todas as redes
            de supermercado cadastradas nos estados selecionados. Permite adicionar novas redes,
            ativar/desativar redes existentes e popular o inventário a partir dos dados de migração
            do banco de dados.
          </p>
          <h3 className="text-base font-semibold mb-3">Indicadores do Painel</h3>
          <div className="grid grid-cols-3 gap-3 mb-6">
            {[
              { label: 'Redes', desc: 'Total de redes cadastradas nos estados selecionados' },
              { label: 'Ativas', desc: 'Redes com status ativo — incluídas nas varreduras' },
              { label: 'Lojas', desc: 'Soma total de lojas físicas de todas as redes' },
            ]?.map((ind) => (
              <div key={ind?.label} className="border border-border rounded-lg p-3">
                <p className="font-semibold text-foreground text-sm mb-1">{ind?.label}</p>
                <p className="text-xs text-muted-foreground">{ind?.desc}</p>
              </div>
            ))}
          </div>
          <h3 className="text-base font-semibold mb-3">Adicionar Nova Rede</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-4">
            <li>
              Clique em <strong>Adicionar</strong> no painel de Inventário
            </li>
            <li>Preencha: Nome da Rede, Estado, Cidade Sede e Número de Lojas</li>
            <li>
              Clique em <strong>Adicionar Rede</strong> — a rede será salva na tabela{' '}
              <code>chains</code> do banco de dados
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Popular Inventário</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            O botão <strong>Popular</strong> recarrega o inventário a partir dos dados de migração
            do banco de dados (tabela <code>chains</code>), garantindo que todas as redes
            cadastradas nas migrações regionais estejam visíveis. Use após aplicar novas migrações
            de redes.
          </p>
          <h3 className="text-base font-semibold mb-3">Ativar / Desativar Redes</h3>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            Clique no badge de status (<strong>Ativa</strong> / <strong>Inativa</strong>) na coluna
            Status para alternar o estado da rede. Redes inativas não são incluídas nas varreduras
            automáticas.
          </p>
          <div className="border border-border rounded-lg p-4 bg-muted/30">
            <p className="text-xs font-semibold text-foreground mb-2">Busca no Inventário</p>
            <p className="text-sm text-muted-foreground">
              Use o campo de busca para filtrar redes por nome, código de estado (ex:
              &quot;RS&quot;) ou cidade sede. A busca é em tempo real e não requer confirmação.
            </p>
          </div>
        </section>

        {/* Section 48 — Admin Scan Monitor */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            48. Monitor de Varreduras (Admin)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin/scan-monitor</code> | <strong>Role mínimo:</strong>{' '}
            Admin
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Painel administrativo avançado para monitoramento e controle das varreduras de preços
            por rede. Permite disparar varreduras manualmente por rede, acompanhar status em tempo
            real e notificar stakeholders em caso de falha.
          </p>

          <h3 className="text-base font-semibold mb-3">KPI Strip em Tempo Real</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    KPI
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'Taxa de Conclusão (%)',
                    'Percentual de redes com varredura bem-sucedida na última execução',
                  ],
                  [
                    'Cobertura Média (%)',
                    'Média da taxa de cobertura de produtos entre todas as redes ativas',
                  ],
                  ['Redes Ativas', 'Número de redes com enabled=true no banco de dados'],
                  [
                    'Erros / Avisos',
                    'Contagem de redes com status error ou warning na última varredura',
                  ],
                ]?.map(([k, d], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-semibold">{k}</td>
                    <td className="p-3 border border-border">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Painel de Disparo Manual por Rede</h3>
          <p className="text-sm text-muted-foreground mb-4">
            A coluna esquerda exibe todas as redes monitoradas com seu status atual. Para cada rede
            é possível:
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Disparar varredura individual:</strong> Botão &quot;Executar&quot; ao lado de
              cada rede inicia uma varredura imediata apenas para aquela rede via{' '}
              <code>POST /api/trigger-scan</code>
            </li>
            <li>
              <strong>Ver status em tempo real:</strong> Badge colorido indica o estado atual:{' '}
              <span className="text-green-500 font-semibold">success</span>,{' '}
              <span className="text-amber-500 font-semibold">warning</span>,{' '}
              <span className="text-red-500 font-semibold">error</span>
            </li>
            <li>
              <strong>Notificar stakeholders:</strong> Botão &quot;Notificar&quot; aparece inline em
              redes com status error/failed para enviar email imediato sem sair da página
            </li>
            <li>
              <strong>Selecionar rede para detalhes:</strong> Clique em qualquer rede para abrir o
              painel de detalhes na coluna direita
            </li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Painel de Detalhes da Rede</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Ao selecionar uma rede, a coluna direita exibe:
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Nome completo, status atual e taxa de cobertura</li>
            <li>Data e hora da última varredura</li>
            <li>Gráfico de barras com histórico de cobertura das últimas varreduras</li>
            <li>
              Botão <strong>&quot;Notificar Stakeholders por E-mail&quot;</strong> (visível apenas
              quando status é error/failed) — envia email HTML via Resend para todos os usuários
              admin e master_admin
            </li>
            <li>Alerta vermelho destacando o status de falha quando aplicável</li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Gráficos</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Gráfico de Cobertura por Rede (barras):</strong> Exibe a taxa de cobertura
              atual de cada rede em ordem decrescente. Permite identificar visualmente quais redes
              estão com cobertura baixa.
            </li>
            <li>
              <strong>Histórico de Taxa de Conclusão (linha):</strong> Evolução da taxa de conclusão
              geral das varreduras ao longo das últimas execuções.
            </li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Notificação de Falha por Email</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Ao clicar em &quot;Notificar&quot; (inline na lista) ou &quot;Notificar Stakeholders por
            E-mail&quot; (no painel de detalhes), o sistema:
          </p>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Chama <code>POST /api/notify-scan-failure</code> com os dados da rede
            </li>
            <li>O endpoint busca todos os emails de usuários com role admin/master_admin</li>
            <li>
              Envia email HTML via Resend com: nome da rede, status, taxa de cobertura, hora do
              último scan e link direto para o monitor
            </li>
            <li>O botão exibe estados visuais: enviando → enviado / erro</li>
          </ol>

          <h3 className="text-base font-semibold mb-3">Acesso e Navegação</h3>
          <p className="text-sm text-muted-foreground">
            O Monitor de Varreduras está acessível no grupo <strong>Configurações</strong> da
            sidebar com o item <strong>&quot;Monitor de Varreduras&quot;</strong>. Requer role{' '}
            <strong>Admin</strong> ou <strong>Master Admin</strong>.
          </p>
        </section>

        {/* Section 49 — Middleware Route Guards */}
        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            49. Proteção de Rotas por Middleware
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Arquivo:</strong> <code>src/middleware.ts</code> |{' '}
            <strong>Aplicado automaticamente pelo Next.js</strong>
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            O sistema possui proteção automática de rotas via middleware Next.js. Certas páginas são
            bloqueadas para usuários sem o role adequado, com redirecionamento automático.
          </p>

          <h3 className="text-base font-semibold mb-3">Rotas Protegidas</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Rota
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Role Exigido
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Redirecionamento se Negado
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-mono text-xs">/admin/*</td>
                  <td className="p-3 border border-border">
                    <span className="bg-red-500/10 text-red-600 px-2 py-0.5 rounded text-xs font-semibold">
                      admin / master_admin
                    </span>
                  </td>
                  <td className="p-3 border border-border">
                    Dashboard (<code>/</code>)
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-mono text-xs">
                    /painel-fornecedores
                  </td>
                  <td className="p-3 border border-border">
                    <span className="bg-red-500/10 text-red-600 px-2 py-0.5 rounded text-xs font-semibold">
                      admin / master_admin
                    </span>
                  </td>
                  <td className="p-3 border border-border">
                    Dashboard (<code>/</code>)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Comportamento por Tipo de Usuário</h3>
          <div className="space-y-3 mb-6">
            {[
              {
                tipo: 'Não autenticado',
                cor: 'bg-muted text-muted-foreground',
                desc: 'Redirecionado para /login?redirect=<caminho-original>. Após login bem-sucedido, retorna à página solicitada.',
              },
              {
                tipo: 'Autenticado sem role admin',
                cor: 'bg-amber-500/10 text-amber-700',
                desc: 'Redirecionado para o Dashboard (/). Não é exibida mensagem de erro — o redirecionamento é silencioso.',
              },
              {
                tipo: 'Admin / Master Admin',
                cor: 'bg-green-500/10 text-green-600',
                desc: 'Acesso liberado normalmente. O middleware não interfere.',
              },
            ]?.map((item) => (
              <div key={item?.tipo} className={`border rounded-lg p-4 ${item?.cor}`}>
                <p className="font-semibold text-sm mb-1">{item?.tipo}</p>
                <p className="text-sm">{item?.desc}</p>
              </div>
            ))}
          </div>

          <h3 className="text-base font-semibold mb-3">Como o Middleware Verifica o Role</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>Verifica se existe sessão Supabase válida no cookie de autenticação</li>
            <li>
              Consulta <code>user_profiles.role</code> no banco de dados para o usuário autenticado
            </li>
            <li>
              Como fallback, verifica <code>raw_app_meta_data.role</code> no JWT (para casos onde o
              perfil ainda não foi carregado)
            </li>
            <li>Se o role não for admin ou master_admin, executa o redirecionamento</li>
          </ol>

          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 text-sm text-blue-600">
            <strong>ℹ️ Nota:</strong> O middleware é a primeira linha de defesa. As páginas também
            possuem verificação de role no frontend via <code>RoleGuard</code> como camada adicional
            de segurança.
          </div>
        </section>

        {/* Section 50 — Notify Scan Failure */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            50. Notificação de Falha de Varredura por Email
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Endpoint:</strong> <code>POST /api/notify-scan-failure</code> |{' '}
            <strong>Acessível via:</strong> Monitor de Varreduras (<code>/admin/scan-monitor</code>)
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Funcionalidade que permite ao administrador notificar todos os stakeholders (usuários
            admin e master_admin) sobre uma falha de varredura em uma rede específica, diretamente
            do Monitor de Varreduras, sem precisar sair da página.
          </p>

          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Acesse <strong>Monitor de Varreduras</strong> (<code>/admin/scan-monitor</code>)
            </li>
            <li>
              Identifique uma rede com status{' '}
              <span className="text-red-500 font-semibold">error</span> ou{' '}
              <span className="text-red-500 font-semibold">failed</span>
            </li>
            <li>
              Clique no botão <strong>&quot;Notificar&quot;</strong> inline na linha da rede,{' '}
              <em>ou</em>
            </li>
            <li>
              Selecione a rede para abrir o painel de detalhes e clique em{' '}
              <strong>&quot;Notificar Stakeholders por E-mail&quot;</strong>
            </li>
            <li>
              Aguarde a confirmação — o botão exibe &quot;Enviando...&quot; durante o processo
            </li>
            <li>
              Ao concluir, o botão exibe &quot;Enviado ✓&quot; (verde) ou &quot;Erro&quot;
              (vermelho)
            </li>
          </ol>

          <h3 className="text-base font-semibold mb-3">Conteúdo do Email Enviado</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>Nome da rede com falha</li>
            <li>Status atual da varredura</li>
            <li>Taxa de cobertura da última varredura</li>
            <li>Data e hora do último scan</li>
            <li>
              Link direto para o Monitor de Varreduras (<code>/admin/scan-monitor</code>)
            </li>
            <li>Email formatado em HTML com identidade visual PrecoBR</li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Destinatários</h3>
          <p className="text-sm text-muted-foreground mb-4">
            O sistema busca automaticamente todos os usuários com role <strong>admin</strong> ou{' '}
            <strong>master_admin</strong> na tabela <code>user_profiles</code> e envia o email para
            todos simultaneamente via Resend.
          </p>

          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-700">
            <strong>⚠️ Pré-requisito:</strong> A variável <code>RESEND_API_KEY</code> deve estar
            configurada no arquivo <code>.env</code> para que o envio funcione. Verifique em{' '}
            <strong>Admin → Templates de Email → Enviar Email de Teste</strong> se o serviço está
            operacional.
          </div>
        </section>

        {/* Section 51 — Regional Data Seeding */}
        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            51. Dados Regionais — Outras Regiões
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Migração:</strong>{' '}
            <code>20261012231000_seed_chain_prices_other_regions.sql</code>
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            O banco de dados foi populado com dados de preços para todas as regiões do Brasil, além
            do Sul (que já possuía dados). Isso garante que os dashboards regionais exibam dados
            reais para todas as redes cadastradas.
          </p>

          <h3 className="text-base font-semibold mb-3">Regiões com Dados Disponíveis</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Região
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Redes Cobertas
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Variação de Preço vs Média Nacional
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-semibold">Sul</td>
                  <td className="p-3 border border-border">Redes regionais SUL</td>
                  <td className="p-3 border border-border">Referência (média nacional)</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Sudeste</td>
                  <td className="p-3 border border-border">Redes regionais SE</td>
                  <td className="p-3 border border-border">Na média nacional</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-semibold">Centro-Oeste</td>
                  <td className="p-3 border border-border">Redes regionais CO</td>
                  <td className="p-3 border border-border">~3% acima da média</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Norte</td>
                  <td className="p-3 border border-border">Redes regionais N</td>
                  <td className="p-3 border border-border">~5–12% acima (custo logístico)</td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-semibold">Nordeste</td>
                  <td className="p-3 border border-border">Redes regionais NE</td>
                  <td className="p-3 border border-border">~5–12% acima (custo logístico)</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Volume de Dados</h3>
          <p className="text-sm text-muted-foreground mb-4">
            A migração inseriu <strong>450 registros</strong> de preços (45 redes × 10 produtos
            core) para as regiões Sudeste, Centro-Oeste, Norte e Nordeste. Os preços refletem
            variações regionais realistas baseadas em custos logísticos e dinâmica de mercado local.
          </p>

          <h3 className="text-base font-semibold mb-3">Impacto nas Telas</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Analytics Regional:</strong> Agora exibe dados reais para todas as regiões
              selecionadas
            </li>
            <li>
              <strong>Variação Geográfica:</strong> Heatmap e tabelas populados com dados de todas
              as regiões
            </li>
            <li>
              <strong>Inventário de Redes Regionais:</strong> Redes de todas as regiões com preços
              associados
            </li>
            <li>
              <strong>Dashboard Principal:</strong> KPIs de inflação refletem dados nacionais mais
              abrangentes
            </li>
          </ul>

          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 text-sm text-blue-600">
            <strong>ℹ️ Nota:</strong> A migração é idempotente — pode ser executada múltiplas vezes
            sem duplicar dados. Ela deleta e re-insere os registros das redes afetadas a cada
            execução.
          </div>
        </section>

        {/* Section 52 — Monitor de Produtos */}
        <section className="mb-12 print-page-break">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-widest">
            Novo na v2.1
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            52. Monitor de Produtos (Alertas Personalizados)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/monitorar-produtos</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Tela para escolher produtos do catálogo, ver o preço atual em cada rede e configurar
            alertas de preço (mínimo e máximo em R$) por produto. Usa a mesma lista da Lista de
            Observação (seção 28) e as mesmas regras de preço atual e de alerta.
          </p>

          <h3 className="text-base font-semibold mb-3">Funcionalidades Principais</h3>
          <ul className="text-sm text-muted-foreground space-y-3 list-disc pl-5 mb-6">
            <li>
              <strong>Adicionar produto ao monitoramento:</strong> o painel de busca inline pesquisa
              no catálogo inteiro (todas as palavras, sem acento, por relevância) e adiciona com um
              clique.
            </li>
            <li>
              <strong>Configurar alertas de preço por produto:</strong> Para cada produto
              monitorado, defina um preço mínimo (R$) e/ou máximo (R$). O alerta dispara quando
              alguma rede tem preço ≤ mínimo ou ≥ máximo. Só contam preços em estoque, lidos nos
              últimos 14 dias, de todas as redes. A verificação acontece ao abrir a tela; não há
              e-mail nem verificação em segundo plano.
            </li>
            <li>
              <strong>Banners de alerta disparados:</strong> Quando um limiar é cruzado, um banner
              de alerta aparece no topo da tela com o produto, preço atual e o limiar violado. Pode
              ser dispensado individualmente.
            </li>
            <li>
              <strong>Breakdown de preços por rede:</strong> cada card mostra a média, o menor e o
              maior preço entre as redes com preço atual e as 5 redes mais baratas. Produto sem
              preço nos últimos 14 dias mostra &quot;Sem preço atual&quot;, sem média nem variação.
            </li>
          </ul>

          <h3 className="text-base font-semibold mb-3">Filtros e Busca</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Filtro
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Descrição
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                <tr>
                  <td className="p-3 border border-border font-semibold">Todos</td>
                  <td className="p-3 border border-border">Exibe todos os produtos monitorados</td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Com alerta</td>
                  <td className="p-3 border border-border">
                    Exibe apenas produtos com alertas de preço configurados
                  </td>
                </tr>
                <tr>
                  <td className="p-3 border border-border font-semibold">Disparados</td>
                  <td className="p-3 border border-border">
                    Exibe apenas produtos cujos alertas foram disparados
                  </td>
                </tr>
                <tr className="bg-muted/20">
                  <td className="p-3 border border-border font-semibold">Busca por texto</td>
                  <td className="p-3 border border-border">
                    Filtra produtos pelo nome em tempo real
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold mb-3">Como Usar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Acesse <strong>Monitor de Produtos</strong> na sidebar (grupo Principal)
            </li>
            <li>
              Clique em <strong>&quot;Adicionar Produto&quot;</strong> para abrir o painel de busca
            </li>
            <li>Digite o nome do produto e selecione-o na lista de resultados</li>
            <li>O produto aparece na lista de monitoramento com preço atual e variação</li>
            <li>
              Clique em <strong>&quot;Configurar Alerta&quot;</strong> no card do produto
            </li>
            <li>
              Defina o <strong>preço mínimo</strong> e/ou <strong>preço máximo</strong> em R$
            </li>
            <li>Salve — o alerta fica ativo e é verificado cada vez que você abre a tela</li>
            <li>Se algum preço cruzar o limite, o card fica marcado até você dispensar</li>
          </ol>

          <h3 className="text-base font-semibold mb-3">Acesso e Navegação</h3>
          <p className="text-sm text-muted-foreground">
            O Monitor de Produtos está acessível no grupo <strong>Principal</strong> da sidebar com
            o item <strong>&quot;Monitor de Produtos&quot;</strong>. Substitui a antiga Lista de
            Observação (o endereço <code>/watchlist</code> redireciona para cá). Requer role mínimo{' '}
            <strong>Analyst</strong>.
          </p>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            52-B. Ajuda em cada tela (ícone &quot;?&quot;)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Toda tela tem um ícone <strong>?</strong> no canto superior direito (nas telas sem barra
            superior, como o login, ele fica flutuante no canto). Ao passar o mouse, focar com o
            teclado ou tocar, abre a caixa <strong>&quot;O que é esta página&quot;</strong> com: o
            que a tela faz, observações de leitura (por exemplo, quando aparece &quot;dados
            insuficientes&quot;), <strong>quem pode abrir</strong> e um link para este manual.
          </p>
          <p className="text-sm text-muted-foreground">
            O campo &quot;quem pode abrir&quot; vem da mesma tabela que monta o menu e bloqueia o
            acesso por endereço, então nunca diverge dele. Os textos ficam em{' '}
            <code>src/lib/pageHelp.ts</code>; um teste automático falha se uma tela for criada sem
            texto de ajuda.
          </p>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            52-A. Previsão de Demanda
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/previsao-demanda</code> | <strong>Role mínimo:</strong>{' '}
            Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Tela com três abas: <strong>Previsões</strong> (picos de preço previstos por produto),{' '}
            <strong>Feriados</strong> (calendário regional) e <strong>Correlações</strong> (produtos
            cujos preços andam juntos). <strong>Hoje só o calendário de feriados é real</strong>: o
            calendário nacional e regionais de 2026 e 2027 (Páscoa e Carnaval calculados; o campo
            &quot;impacto&quot; é uma classificação editorial, não medida). Não existe rotina que
            calcule previsões ou correlações, e as previsões de exemplo (valores sorteados) foram
            removidas; as abas aparecem vazias, com aviso. Para a previsão de preço de um produto
            com histórico real, use <strong>Previsão de Preços</strong>.
          </p>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            53. Importar Notas Fiscais (NF-e, NFC-e, CF-e SAT)
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/importar-nfe</code> | <strong>Role mínimo:</strong> Viewer
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Importa os preços que você pagou em compras reais. Aceita NF-e (modelo 55), NFC-e
            (modelo 65, a nota de consumidor, inclusive a de SP) e cupom CF-e SAT (modelo 59), em{' '}
            <strong>XML</strong> (exato, recomendado) ou <strong>PDF</strong> com texto selecionável
            (reconhecimento por texto: sempre exige conferência).
          </p>
          <h3 className="text-base font-semibold mb-3">Passo a passo</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Obtenha o arquivo da nota (veja &quot;Como obter o XML&quot; abaixo; a própria tela
              tem o bloco recolhível &quot;Como obter o XML da NFC-e&quot;).
            </li>
            <li>
              Arraste um ou vários arquivos <code>.xml</code> ou <code>.pdf</code> para a área
              pontilhada, ou clique para selecionar.
            </li>
            <li>
              Confira o emitente, a chave de acesso e a tabela de itens. Desmarque os itens que não
              deseja importar. Notas de PDF mostram o aviso &quot;PDF: conferir&quot;.
            </li>
            <li>
              <strong>PDF da NFC-e:</strong> gere o PDF pelo navegador em Imprimir → Destino{' '}
              <em>Salvar como PDF</em>. Não use &quot;Microsoft Print to PDF&quot;: ele transforma
              as letras em desenho, o PDF fica sem texto e o importador avisa que não consegue ler a
              chave. A tela de consulta da NFC-e (cupom estreito, item em 1 a 3 linhas) é lida por
              posição e confere com o total da nota. O preço de cada item é o preço unitário da
              nota; o desconto, quando existe, vale só no total.
            </li>
            <li>
              Clique em <strong>Importar Preços</strong> (ou <strong>Confirmar e Importar</strong>{' '}
              no caso de PDF).
            </li>
            <li>
              Use <strong>Histórico</strong> para ver as notas já importadas.
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Como obter o XML</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>NF-e (55):</strong> o XML é baixado do portal da SEFAZ pela chave de acesso ou
              vem por e-mail do fornecedor.
            </li>
            <li>
              <strong>NFC-e (65) e cupom SAT (59):</strong> não têm download público na maioria dos
              estados. Peça o XML <strong>ao estabelecimento</strong> (no caixa, informando o
              e-mail, ou depois pelo SAC com a chave de 44 dígitos). Confira a pasta de spam.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Regras que o sistema aplica</h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Situação
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    O que acontece
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['Nota cancelada, denegada ou rejeitada', 'Recusada, com o motivo na tela'],
                  [
                    'Arquivo de evento (cancelamento, carta de correção)',
                    'Recusado: envie o XML da nota',
                  ],
                  ['NFS-e (nota de serviço)', 'Recusada: não traz preço de produto'],
                  ['Mesma nota importada de novo', 'Bloqueada (o botão fica desabilitado)'],
                  [
                    'Dígito verificador da chave inválido',
                    'Aviso amarelo; a nota ainda pode ser importada',
                  ],
                  [
                    'PDF escaneado (foto) ou sem a tabela reconhecível',
                    'Recusado, com a orientação de usar o XML',
                  ],
                  ['Item com desconto', 'Grava o preço efetivamente pago (após o desconto)'],
                ]?.map(([a, b], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border">{a}</td>
                    <td className="p-3 border border-border">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Privacidade (LGPD)</h3>
          <p className="text-sm text-muted-foreground mb-6">
            O CPF e o nome do consumidor que constam na nota{' '}
            <strong>não são lidos nem guardados</strong>: só o emitente (empresa) e os itens. Os
            PDFs são lidos no seu navegador e não são enviados a nenhum servidor. Cada usuário vê
            apenas as próprias notas; só o administrador enxerga todas.
          </p>
          <h3 className="text-base font-semibold mb-3">Novos impostos (a partir de 01/01/2027)</h3>
          <p className="text-sm text-muted-foreground">
            Notas emitidas <strong>antes</strong> de 01/01/2027 não têm CBS, IBS nem Imposto
            Seletivo calculados (a tela informa). Notas emitidas a partir dessa data mostram os
            valores por item e o total: primeiro os que o emitente informou no XML; se não informou,
            uma estimativa com as alíquotas cadastradas na seção 54.
          </p>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            54. Alíquotas da Reforma Tributária
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin/aliquotas-reforma</code> |{' '}
            <strong>Role mínimo:</strong> Master Admin
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Cadastro das alíquotas de CBS, IBS e Imposto Seletivo usadas para{' '}
            <strong>estimar</strong> os novos impostos das notas emitidas a partir de 01/01/2027 que
            não trazem esses valores no XML. <strong>Nenhuma alíquota vem pré-cadastrada</strong>:
            elas dependem de lei complementar e de resolução do Senado.
          </p>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              Informe imposto, alíquota em %, vigência (a partir de 01/01/2027) e a{' '}
              <strong>fonte oficial</strong> (obrigatória).
            </li>
            <li>
              O sistema bloqueia períodos que se sobrepõem para o mesmo imposto: encerre a alíquota
              anterior antes de cadastrar a nova.
            </li>
            <li>
              Remover uma alíquota não altera notas já importadas, só as próximas estimativas.
            </li>
            <li>
              Sem alíquota cadastrada e sem valores no XML, a nota mostra &quot;não foi possível
              calcular&quot; em vez de um número inventado.
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            55. Backlog de Funcionalidades e Avisos de Qualidade dos Dados
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rota:</strong> <code>/admin/backlog</code> | <strong>Role mínimo:</strong>{' '}
            Master Admin
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Lista cada funcionalidade com o que foi <strong>verificado</strong> no código e nos
            dados reais. O status escolhido (clique no botão do status) fica salvo no banco.
            Critério de <strong>Concluído</strong>: a cadeia inteira funciona (dado real entra, uma
            rotina processa e o usuário vê o resultado).
          </p>
          <h3 className="text-base font-semibold mb-3">Status</h3>
          <ul className="text-sm text-muted-foreground space-y-1 list-disc pl-5 mb-6">
            <li>
              <strong>Concluído</strong>, <strong>Parcial</strong> (falta parte da cadeia),{' '}
              <strong>A testar</strong>, <strong>Em andamento</strong>, <strong>Pendente</strong> e{' '}
              <strong>Bloqueado</strong>.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Avisos amarelos nas telas</h3>
          <div className="overflow-x-auto mb-2">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Aviso
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Significa
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  [
                    'Dados ilustrativos / de demonstração',
                    'Valores fixos ou carregados uma vez por migração; nada os atualiza (hoje: a aba de previsões da Previsão de Demanda, que está vazia de propósito)',
                  ],
                  [
                    'Desatualizado',
                    'A rotina que gera o dado parou; o aviso mostra a idade (Cartel, Score de Competitividade, Cesta Básica)',
                  ],
                  [
                    'Parcial',
                    'O dado é real, mas incompleto; o aviso diz o que falta (Cesta Básica: 12 de 13 itens, sem banana; Marcas: só 30 dias)',
                  ],
                ]?.map(([a, b], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-medium">{a}</td>
                    <td className="p-3 border border-border">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Variações que não podem ser medidas aparecem como <strong>&quot;—&quot;</strong> (nunca
            como 0%), porque 0% afirmaria que o preço não mudou.
          </p>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            56. API com Chaves e Limites de Uso
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            <strong>Rotas:</strong> <code>/api-planos</code> (criar chaves) e{' '}
            <code>/api-publica</code> (documentação) | <strong>Role mínimo:</strong> Viewer
          </p>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Acesso
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Limite
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['Sem chave', '60 pedidos por hora por IP (guardado apenas como hash)'],
                  ['Plano Free', '10 pedidos por minuto e 1.000 por mês'],
                  ['Plano Pro', '100 pedidos por minuto e 50.000 por mês'],
                  ['Chave inválida ou revogada', 'Resposta 401'],
                  ['Acima do limite', 'Resposta 429 com o cabeçalho Retry-After'],
                ]?.map(([a, b], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border font-medium">{a}</td>
                    <td className="p-3 border border-border">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              Envie a chave no cabeçalho <code>x-api-key</code> (ou{' '}
              <code>Authorization: Bearer</code>).
            </li>
            <li>
              A chave aparece <strong>uma única vez</strong> ao ser criada: copie e guarde. Nunca a
              compartilhe em chat ou e-mail; se vazar, revogue em <code>/api-planos</code>.
            </li>
            <li>
              As respostas trazem <code>X-RateLimit-Limit</code>, <code>X-RateLimit-Remaining</code>{' '}
              e <code>X-RateLimit-Reset</code> (para chamadas com chave).
            </li>
          </ul>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            57. Rotinas Automáticas Diárias e Verificação do Sistema
          </h2>
          <h3 className="text-base font-semibold mb-3">
            Rotinas (horários em UTC; Brasília = UTC menos 3)
          </h3>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Hora
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    Rotina
                  </th>
                  <th scope="col" className="text-left p-3 font-semibold border border-border">
                    O que atualiza
                  </th>
                </tr>
              </thead>
              <tbody className="text-muted-foreground">
                {[
                  ['04:10', 'api-gate-cleanup', 'Limpa contadores antigos da API'],
                  ['06:30', 'inflation-refresh-nightly', 'Inflação e KPIs regionais'],
                  ['18:30', 'detect-price-anomalies', 'Anomalias de preço (tela Anomalias)'],
                  ['18:50', 'refresh-derived-data', 'Score de competitividade e alertas de cartel'],
                  [
                    '19:10',
                    'refresh-cesta-basica',
                    'Preços da Cesta Básica (a partir dos preços reais)',
                  ],
                  [
                    '19:20',
                    'refresh-product-changes',
                    'Variação mensal dos produtos (anual fica sem dados)',
                  ],
                  ['Segunda 08:00', 'weekly-email-summary-monday', 'E-mail semanal de resumo'],
                  [
                    'Toda hora (:05)',
                    'send-scheduled-exports-hourly',
                    'Envio das exportações agendadas por e-mail',
                  ],
                ]?.map(([h, r, d], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 border border-border">{h}</td>
                    <td className="p-3 border border-border font-mono text-xs">{r}</td>
                    <td className="p-3 border border-border">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="text-base font-semibold mb-3">Conferência semanal (administrador)</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>
              No PowerShell, na pasta do projeto, rode <code>npm run verify:db</code>. O resultado
              esperado termina com &quot;GUARDRAILS LIMPOS&quot; e &quot;0 coluna(s)
              inexistente(s)&quot;.
            </li>
            <li>
              No SQL Editor, confira que as rotinas rodaram:{' '}
              <code>select job, ran_at from cron_job_log order by ran_at desc limit 20;</code>
            </li>
            <li>
              Abra <code>/admin/backlog</code> e leia os avisos de dados desatualizados.
            </li>
            <li>
              Confira o backup em <code>F:\Backup-PrecoBR\_backup_historico.txt</code> (deve ter
              &quot;OK&quot; nas últimas execuções).
            </li>
          </ol>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            58. Exportação Agendada por E-mail
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Em <strong>Exportação Agendada</strong> (<code>/exportacao-agendada</code>) você cria um
            relatório que o sistema envia sozinho por e-mail, na frequência escolhida (diária,
            semanal ou mensal). Os e-mails saem de <code>relatorios@mail.precobr.com.br</code>, com
            o relatório em <strong>CSV ou PDF anexo</strong> e as primeiras 20 linhas no corpo da
            mensagem.
          </p>
          <h3 className="text-base font-semibold mb-3">Como criar um agendamento</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>Clique em novo agendamento e dê um nome.</li>
            <li>
              Escolha o relatório: comparação de preços, competitividade por rede, inflação semanal,
              resumo da cesta básica ou maiores variações de 30 dias.
            </li>
            <li>
              Escolha o formato: CSV (planilha, com ponto e vírgula) ou PDF (tabela em A4 paisagem,
              até 1000 linhas).
            </li>
            <li>Escolha a frequência, o dia e a hora (horário de Brasília).</li>
            <li>Adicione os destinatários, um por vez (no máximo 5).</li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Regras e limites</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Horário:</strong> o sistema verifica de hora em hora, no minuto 5. Um
              agendamento das 08:00 sai por volta de 08:05.
            </li>
            <li>
              <strong>Limites:</strong> até 5 destinatários por agendamento e 10 agendamentos por
              usuário. Cada destinatário recebe um e-mail separado e não vê os demais.
            </li>
            <li>
              <strong>Enviar agora:</strong> envia o agendamento na hora, só o seu, e no máximo 1
              vez a cada 10 minutos.
            </li>
            <li>
              <strong>Alertas da Watchlist:</strong> envia a lista dos seus produtos monitorados com
              os alertas de preço mínimo/máximo, se foram disparados, a rede, o preço e a data. Só
              entram os produtos da sua própria watchlist. Sem itens na watchlist, nada é enviado e
              o motivo aparece no histórico. A hora é sempre cheia (sem minutos): o envio sai no
              minuto 5.
            </li>
            <li>
              <strong>Relatório sem dados:</strong> nada é enviado e o motivo aparece no histórico.
            </li>
            <li>
              <strong>Histórico:</strong> cada tentativa, com sucesso ou falha e o motivo, fica no
              histórico de envios da própria tela.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Se o e-mail não chegar</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
            <li>Veja o histórico de envios na tela e leia a mensagem de erro.</li>
            <li>Confira a pasta de spam.</li>
            <li>
              Veja a aba Emails no painel do Resend (resend.com) e confirme que o domínio{' '}
              <code>mail.precobr.com.br</code> está Verified.
            </li>
          </ol>
        </section>

        <section className="mb-12">
          <div className="inline-block bg-green-600 text-white px-4 py-1 rounded-full text-xs font-bold mb-4 uppercase tracking-wide">
            Novo — Dezembro 2026
          </div>
          <h2 className="text-2xl font-bold text-primary border-b border-border pb-2 mb-6">
            59. ★ NOVO — Catálogo real, preços do dia e como ler a inflação
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            A partir de 15/12/2026 as telas mostram os produtos do <strong>catálogo real</strong>{' '}
            (cerca de 1.850 itens com código de barras verdadeiro, em 10 redes com preço recente).
            Todo dia às 14:45 (horário de Brasília) uma rotina copia os preços novos para as telas.
            Os 382 produtos antigos que não tinham correspondência foram arquivados e não aparecem
            mais para os usuários; o histórico deles foi guardado.
          </p>
          <h3 className="text-base font-semibold mb-3">O que mudou nas telas</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5 mb-6">
            <li>
              <strong>Painel:</strong> o card “Média Nacional” virou <strong>Custo da Cesta</strong>
              : média do custo da cesta básica entre as redes comparáveis, nos itens que todas elas
              têm. Sem dados suficientes, mostra “—”.
            </li>
            <li>
              <strong>Variação Geográfica:</strong> novo quadro com a variação por estado. Só
              aparece estado com preço de rede própria da região; os demais ficam como “sem
              cobertura”. O “Índice de Preço por Rede” compara o mesmo produto entre redes (1,00 é a
              mediana); rede com menos de 30 itens comparáveis fica sem índice.
            </li>
            <li>
              <strong>/metodologia (pública):</strong> explica o método e mostra lado a lado o
              cálculo atual e o robusto (7, 14 e 30 dias), com aviso quando uma rede sozinha move o
              índice nacional.
            </li>
            <li>
              <strong>Cesta básica:</strong> continua com a coleta por nome; só 109 produtos são
              varridos para ela.
            </li>
          </ul>
          <h3 className="text-base font-semibold mb-3">Rotina de conferência</h3>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5 mb-6">
            <li>
              Abra <strong>Admin → Backlog</strong>. No topo aparece “Ponte do catálogo em dia”
              (verde) ou um aviso (amarelo/vermelho): ponte parada há mais de 30 horas, última
              execução sem nenhum preço copiado, ou catálogo sem leitura nova.
            </li>
            <li>
              Ponte parada: confira o agendamento <code>catalog-bridge</code> e o registro{' '}
              <code>catalog_bridge</code> no histórico de rotinas. Catálogo velho: a coleta por
              categoria (12:30–17:15 UTC) parou.
            </li>
            <li>
              Rode <code>npm run verify:db</code>: os avisos <code>ponte_catalogo_parada</code> e{' '}
              <code>ponte_catalogo_zero_precos</code> aparecem na lista quando houver problema.
            </li>
          </ol>
          <h3 className="text-base font-semibold mb-3">Como ler os números de inflação</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              A série passou por <strong>quebra de amostra em 15/12/2026</strong> (antes, cerca de
              540 pares por semana; depois, mais de 5.000). Não compare diretamente com semanas
              anteriores.
            </li>
            <li>
              Uma queda forte numa só rede (como a campanha do Muffato em 10 e 13/12, com cortes de
              cerca de 20%) move o índice. A tela avisa quando isso acontece. O número publicado
              ainda é o método antigo; o robusto está em comparação por algumas semanas.
            </li>
            <li>
              Isto não é o IPCA: ainda não há pesos de consumo por categoria (POF/IBGE) e os preços
              vêm de lojas online.
            </li>
          </ul>
        </section>

        {/* Footer */}
        <div className="border-t-2 border-border pt-8 mt-16 text-center text-xs text-muted-foreground">
          <p className="font-bold text-foreground mb-1">
            PrecoBR — Manual Operacional Completo v2.1
          </p>
          <p>Documento atualizado em 15/12/2026 · Para uso interno e treinamento de operadores</p>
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
        }
      `}</style>
    </AppLayout>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  PlayCircle,
  Lock,
  Users,
  BarChart2,
  TrendingUp,
  Bell,
  ShoppingBasket,
  Search,
  Shield,
  Zap,
  Globe,
  ArrowRight,
  Star,
  Clock,
  GraduationCap,
} from 'lucide-react';

interface Lesson {
  id: string;
  title: string;
  duration: string;
  description: string;
  free?: boolean;
}

interface Module {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  lessons: Lesson[];
  color: string;
}

interface Track {
  id: string;
  label: string;
  icon: React.ReactNode;
  tagline: string;
  color: string;
  bg: string;
  modules: Module[];
}

const tracks: Track[] = [
  {
    id: 'iniciante',
    label: 'Iniciante',
    icon: <Star size={20} />,
    tagline: 'Comece do zero e domine o básico do PrecoBR',
    color: 'text-emerald-700',
    bg: 'bg-emerald-50 border-emerald-200',
    modules: [
      {
        id: 'ini-1',
        title: 'Primeiros Passos',
        description: 'Entenda o que é o PrecoBR e como criar sua conta.',
        icon: <Globe size={20} />,
        color: 'bg-emerald-100 text-emerald-700',
        lessons: [
          {
            id: 'ini-1-1',
            title: 'O que é o PrecoBR?',
            duration: '5 min',
            description:
              'Visão geral da plataforma: monitoramento de preços de supermercados em tempo real no Brasil.',
            free: true,
          },
          {
            id: 'ini-1-2',
            title: 'Criando sua conta e fazendo login',
            duration: '4 min',
            description: 'Passo a passo para se cadastrar, confirmar e-mail e acessar o painel.',
            free: true,
          },
          {
            id: 'ini-1-3',
            title: 'Navegando pelo painel principal',
            duration: '6 min',
            description:
              'Conheça o menu lateral, os KPIs do topo e como interpretar o painel de preços.',
            free: true,
          },
          {
            id: 'ini-1-4',
            title: 'Entendendo os perfis de acesso',
            duration: '4 min',
            description:
              'Diferença entre Visualizador, Analista e Administrador — o que cada um pode fazer.',
            free: true,
          },
        ],
      },
      {
        id: 'ini-2',
        title: 'Buscando Produtos',
        description: 'Aprenda a encontrar produtos e comparar preços entre redes.',
        icon: <Search size={20} />,
        color: 'bg-teal-100 text-teal-700',
        lessons: [
          {
            id: 'ini-2-1',
            title: 'Usando a busca de produtos',
            duration: '5 min',
            description:
              'Como pesquisar por nome, categoria ou código de barras e filtrar resultados.',
            free: true,
          },
          {
            id: 'ini-2-2',
            title: 'Comparando preços entre redes',
            duration: '7 min',
            description:
              'Visualize a tabela de preços por rede e identifique onde o produto está mais barato.',
            free: true,
          },
          {
            id: 'ini-2-3',
            title: 'Histórico de preços de um produto',
            duration: '6 min',
            description: 'Leia o gráfico de histórico e entenda variações ao longo do tempo.',
            free: true,
          },
          {
            id: 'ini-2-4',
            title: 'Adicionando produtos à Lista de Observação',
            duration: '4 min',
            description: 'Salve produtos para acompanhar sem precisar buscá-los toda vez.',
            free: true,
          },
        ],
      },
      {
        id: 'ini-3',
        title: 'Cesta Básica e Orçamento',
        description: 'Use a cesta básica e o planejador para economizar nas compras.',
        icon: <ShoppingBasket size={20} />,
        color: 'bg-lime-100 text-lime-700',
        lessons: [
          {
            id: 'ini-3-1',
            title: 'O que é a Cesta Básica no PrecoBR',
            duration: '5 min',
            description: 'Como a plataforma calcula e atualiza os preços da cesta básica regional.',
            free: true,
          },
          {
            id: 'ini-3-2',
            title: 'Encontrando a cesta mais barata',
            duration: '6 min',
            description:
              'Use a Cesta Mais Barata para descobrir qual rede oferece o menor custo total.',
            free: true,
          },
          {
            id: 'ini-3-3',
            title: 'Planejador de Orçamento: primeiros passos',
            duration: '7 min',
            description: 'Defina seu orçamento mensal e veja sugestões de compra otimizadas.',
            free: true,
          },
          {
            id: 'ini-3-4',
            title: 'Configurando alertas de preço simples',
            duration: '5 min',
            description:
              'Crie um alerta para ser notificado quando um produto atingir o preço desejado.',
            free: true,
          },
        ],
      },
    ],
  },
  {
    id: 'intermediario',
    label: 'Intermediário',
    icon: <TrendingUp size={20} />,
    tagline: 'Aprofunde sua análise e use recursos avançados de monitoramento',
    color: 'text-blue-700',
    bg: 'bg-blue-50 border-blue-200',
    modules: [
      {
        id: 'int-1',
        title: 'Análise de Inflação e Tendências',
        description: 'Interprete dados de inflação e tendências de preços.',
        icon: <TrendingUp size={20} />,
        color: 'bg-blue-100 text-blue-700',
        lessons: [
          {
            id: 'int-1-1',
            title: 'Lendo o painel de Inflação Diária',
            duration: '8 min',
            description: 'Entenda os índices calculados pelo PrecoBR e como compará-los ao IPCA.',
            free: true,
          },
          {
            id: 'int-1-2',
            title: 'Comparação com dados do IBGE',
            duration: '9 min',
            description: 'Use a tela de Comparação IBGE para cruzar dados reais com os oficiais.',
            free: false,
          },
          {
            id: 'int-1-3',
            title: 'Previsão de Preços: como interpretar',
            duration: '8 min',
            description: 'Leia os gráficos de previsão e entenda o intervalo de confiança.',
            free: false,
          },
          {
            id: 'int-1-4',
            title: 'Tendências Públicas: dados sem login',
            duration: '5 min',
            description: 'Compartilhe links de tendências com pessoas que não têm conta.',
            free: true,
          },
        ],
      },
      {
        id: 'int-2',
        title: 'Analytics Regional',
        description: 'Monitore variações de preço por estado e rede regional.',
        icon: <BarChart2 size={20} />,
        color: 'bg-indigo-100 text-indigo-700',
        lessons: [
          {
            id: 'int-2-1',
            title: 'Visão geral do Analytics Regional',
            duration: '7 min',
            description: 'KPIs regionais, comparação entre estados e índice de preços por rede.',
            free: false,
          },
          {
            id: 'int-2-2',
            title: 'Variação Geográfica: mapa e heatmap',
            duration: '9 min',
            description: 'Interprete o mapa de variação e o heatmap de redes por cidade.',
            free: false,
          },
          {
            id: 'int-2-3',
            title: 'Agendando varreduras regionais',
            duration: '6 min',
            description: 'Configure scans automáticos para regiões específicas.',
            free: false,
          },
          {
            id: 'int-2-4',
            title: 'Alertas de pico de preço regional',
            duration: '7 min',
            description:
              'Crie regras de alerta para variações acima de um limiar em regiões definidas.',
            free: false,
          },
        ],
      },
      {
        id: 'int-3',
        title: 'Alertas e Watchlist Avançados',
        description: 'Domine o sistema de alertas para nunca perder uma variação.',
        icon: <Bell size={20} />,
        color: 'bg-violet-100 text-violet-700',
        lessons: [
          {
            id: 'int-3-1',
            title: 'Central de Alertas: visão geral',
            duration: '6 min',
            description: 'Entenda os tipos de alerta: preço, threshold, anomalia e scan.',
            free: false,
          },
          {
            id: 'int-3-2',
            title: 'Configurando thresholds por produto',
            duration: '8 min',
            description:
              'Defina limites de variação percentual e absoluta por produto ou categoria.',
            free: false,
          },
          {
            id: 'int-3-3',
            title: 'Alertas disparados: histórico e ações',
            duration: '6 min',
            description: 'Revise alertas passados, reconheça-os e ajuste as regras.',
            free: false,
          },
          {
            id: 'int-3-4',
            title: 'Notificações em tempo real',
            duration: '5 min',
            description:
              'Como o PrecoBR usa Supabase Realtime para atualizar alertas sem recarregar a página.',
            free: false,
          },
        ],
      },
    ],
  },
  {
    id: 'avancado',
    label: 'Avançado',
    icon: <Zap size={20} />,
    tagline: 'Domine análises profundas, API e administração da plataforma',
    color: 'text-orange-700',
    bg: 'bg-orange-50 border-orange-200',
    modules: [
      {
        id: 'adv-1',
        title: 'Análises Estatísticas Avançadas',
        description: 'Volatilidade de preços, anomalias, marcas e detecção de padrões.',
        icon: <BarChart2 size={20} />,
        color: 'bg-orange-100 text-orange-700',
        lessons: [
          {
            id: 'adv-1-1',
            title: 'Volatilidade de Preços: conceito e leitura',
            duration: '10 min',
            description:
              'Entenda o gráfico de dispersão de volatilidade e o heatmap de disponibilidade.',
            free: false,
          },
          {
            id: 'adv-1-2',
            title: 'Detecção de Anomalias: como funciona',
            duration: '9 min',
            description: 'Algoritmo de detecção, KPIs de anomalia e filtros por rede e produto.',
            free: false,
          },
          {
            id: 'adv-1-3',
            title: 'Analytics de Marcas',
            duration: '8 min',
            description:
              'Presença no catálogo, ranking de inflação por marca e tendências de preço.',
            free: false,
          },
          {
            id: 'adv-1-4',
            title: 'Relatórios Salariais e impacto da inflação',
            duration: '9 min',
            description: 'Cruzamento entre custo da cesta e salário mínimo por estado.',
            free: false,
          },
        ],
      },
      {
        id: 'adv-2',
        title: 'API Pública e Exportações',
        description: 'Integre dados do PrecoBR em seus sistemas externos.',
        icon: <Globe size={20} />,
        color: 'bg-amber-100 text-amber-700',
        lessons: [
          {
            id: 'adv-2-1',
            title: 'Visão geral da API Pública',
            duration: '8 min',
            description: 'Endpoints disponíveis: produtos, preços, cesta, redes e tendências.',
            free: false,
          },
          {
            id: 'adv-2-2',
            title: 'Autenticação e limites de requisição',
            duration: '7 min',
            description: 'Como usar o token de acesso e respeitar os rate limits por plano.',
            free: false,
          },
          {
            id: 'adv-2-3',
            title: 'Exportando relatórios em CSV e PDF',
            duration: '6 min',
            description:
              'Use a tela de Exportar Relatórios para gerar arquivos agendados ou sob demanda.',
            free: false,
          },
          {
            id: 'adv-2-4',
            title: 'Exportando o dashboard personalizado',
            duration: '5 min',
            description: 'Salve layouts de dashboard e exporte como imagem ou PDF.',
            free: false,
          },
        ],
      },
      {
        id: 'adv-3',
        title: 'Administração e Operações',
        description: 'Para administradores: gerenciar usuários, scans e sistema.',
        icon: <Shield size={20} />,
        color: 'bg-red-100 text-red-700',
        lessons: [
          {
            id: 'adv-3-1',
            title: 'Gerenciamento de usuários e papéis',
            duration: '8 min',
            description: 'Criar, editar e remover usuários; atribuir papéis viewer/analyst/admin.',
            free: false,
          },
          {
            id: 'adv-3-2',
            title: 'Monitor de Varreduras e Operações',
            duration: '9 min',
            description: 'Acompanhe o status dos scrapers, taxas de sucesso e falhas por rede.',
            free: false,
          },
          {
            id: 'adv-3-3',
            title: 'Trilha de Auditoria e Logs',
            duration: '7 min',
            description: 'Rastreie todas as ações do sistema com filtros por usuário, ação e data.',
            free: false,
          },
          {
            id: 'adv-3-4',
            title: 'Detector de Duplicados e qualidade de dados',
            duration: '8 min',
            description: 'Identifique e mescle produtos duplicados para manter o catálogo limpo.',
            free: false,
          },
        ],
      },
    ],
  },
];

const totalLessons = tracks.reduce(
  (acc, t) => acc + t.modules.reduce((a, m) => a + m.lessons.length, 0),
  0
);
const totalModules = tracks.reduce((acc, t) => acc + t.modules.length, 0);

export default function CursoPage() {
  const [activeTrack, setActiveTrack] = useState<string>('iniciante');
  const [openModules, setOpenModules] = useState<Record<string, boolean>>({ 'ini-1': true });

  const toggleModule = (id: string) => {
    setOpenModules((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const currentTrack = tracks.find((t) => t.id === activeTrack)!;

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-[Plus_Jakarta_Sans,sans-serif]">
      {/* Header */}
      <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#0F4C81] flex items-center justify-center">
              <BarChart2 size={16} className="text-white" />
            </div>
            <span className="font-extrabold text-[#0F172A] text-lg tracking-tight">PrecoBR</span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="text-sm text-[#64748B] hidden sm:block">Curso Gratuito</span>
            <Link
              href="/login"
              className="bg-[#0F4C81] text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-[#0d3f6e] transition-colors"
            >
              Acessar Plataforma
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-gradient-to-br from-[#0F4C81] via-[#1a5fa0] to-[#0d3f6e] text-white py-16 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center gap-2 mb-4">
            <GraduationCap size={20} className="text-blue-200" />
            <span className="text-blue-200 text-sm font-semibold uppercase tracking-widest">
              Curso Oficial PrecoBR
            </span>
          </div>
          <h1 className="text-4xl md:text-5xl font-extrabold mb-4 leading-tight">
            Aprenda a usar o PrecoBR
            <br />
            <span className="text-blue-200">do básico ao avançado</span>
          </h1>
          <p className="text-blue-100 text-lg max-w-2xl mb-8">
            Trilhas de aprendizado para todos os perfis — do usuário que quer economizar nas compras
            ao analista que precisa de dados profundos de mercado.
          </p>
          <div className="flex flex-wrap gap-6">
            <div className="flex items-center gap-2 text-blue-100">
              <BookOpen size={16} />
              <span className="text-sm font-medium">{totalModules} módulos</span>
            </div>
            <div className="flex items-center gap-2 text-blue-100">
              <PlayCircle size={16} />
              <span className="text-sm font-medium">{totalLessons} aulas</span>
            </div>
            <div className="flex items-center gap-2 text-blue-100">
              <Users size={16} />
              <span className="text-sm font-medium">3 trilhas de nível</span>
            </div>
            <div className="flex items-center gap-2 text-blue-100">
              <Clock size={16} />
              <span className="text-sm font-medium">~4h de conteúdo</span>
            </div>
          </div>
        </div>
      </section>

      {/* Track Selector */}
      <div className="max-w-6xl mx-auto px-6 py-10">
        <div className="flex flex-col sm:flex-row gap-4 mb-10">
          {tracks.map((track) => (
            <button
              aria-pressed={activeTrack === track.id}
              key={track.id}
              onClick={() => setActiveTrack(track.id)}
              className={`flex-1 flex items-start gap-3 p-5 rounded-2xl border-2 text-left transition-all ${
                activeTrack === track.id
                  ? `${track.bg} border-current ${track.color} shadow-sm`
                  : 'bg-white border-[#E2E8F0] text-[#64748B] hover:border-[#CBD5E1]'
              }`}
            >
              <div
                className={`mt-0.5 ${activeTrack === track.id ? track.color : 'text-[#94A3B8]'}`}
              >
                {track.icon}
              </div>
              <div>
                <div
                  className={`font-bold text-base ${activeTrack === track.id ? track.color : 'text-[#0F172A]'}`}
                >
                  {track.label}
                </div>
                <div className="text-xs text-[#64748B] mt-0.5 leading-snug">{track.tagline}</div>
                <div className="text-xs font-medium mt-2 text-[#94A3B8]">
                  {track.modules.length} módulos ·{' '}
                  {track.modules.reduce((a, m) => a + m.lessons.length, 0)} aulas
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Modules */}
        <div className="space-y-4">
          {currentTrack.modules.map((module, mIdx) => (
            <div
              key={module.id}
              className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden shadow-sm"
            >
              <button
                onClick={() => toggleModule(module.id)}
                className="w-full flex items-center gap-4 p-5 text-left hover:bg-[#F8FAFC] transition-colors"
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${module.color}`}
                >
                  {module.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider">
                      Módulo {mIdx + 1}
                    </span>
                  </div>
                  <div className="font-bold text-[#0F172A] text-base">{module.title}</div>
                  <div className="text-sm text-[#64748B] mt-0.5">{module.description}</div>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="text-xs text-[#94A3B8] hidden sm:block">
                    {module.lessons.length} aulas
                  </span>
                  {openModules[module.id] ? (
                    <ChevronDown size={18} className="text-[#94A3B8]" />
                  ) : (
                    <ChevronRight size={18} className="text-[#94A3B8]" />
                  )}
                </div>
              </button>

              {openModules[module.id] && (
                <div className="border-t border-[#F1F5F9]">
                  {module.lessons.map((lesson, lIdx) => (
                    <div
                      key={lesson.id}
                      className="flex items-start gap-4 px-5 py-4 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#FAFBFC] transition-colors"
                    >
                      <div className="flex-shrink-0 mt-0.5">
                        {lesson.free ? (
                          <PlayCircle size={20} className="text-[#0F4C81]" />
                        ) : (
                          <Lock size={20} className="text-[#CBD5E1]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[#0F172A] text-sm">
                            {lIdx + 1}. {lesson.title}
                          </span>
                          {lesson.free && (
                            <span className="text-xs bg-emerald-100 text-emerald-700 font-semibold px-2 py-0.5 rounded-full">
                              Grátis
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                          {lesson.description}
                        </p>
                      </div>
                      <div className="flex-shrink-0 flex items-center gap-2">
                        <span className="text-xs text-[#94A3B8] flex items-center gap-1">
                          <Clock size={12} />
                          {lesson.duration}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="mt-12 bg-gradient-to-r from-[#0F4C81] to-[#1a5fa0] rounded-2xl p-8 text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl font-extrabold mb-2">Pronto para começar?</h2>
            <p className="text-blue-100 text-sm max-w-md">
              Crie sua conta gratuita e acesse o PrecoBR agora. As aulas marcadas como
              &quot;Grátis&quot; estão disponíveis sem login.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 flex-shrink-0">
            <Link
              href="/login"
              className="flex items-center gap-2 bg-white text-[#0F4C81] font-bold px-6 py-3 rounded-xl hover:bg-blue-50 transition-colors text-sm"
            >
              Acessar Plataforma
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>

        {/* Footer note */}
        <div className="mt-8 text-center text-xs text-[#94A3B8]">
          © {new Date().getFullYear()} PrecoBR · Monitoramento de Preços no Brasil ·{' '}
          <Link href="/" className="underline hover:text-[#64748B]">
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

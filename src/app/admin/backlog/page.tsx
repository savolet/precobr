'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import Link from 'next/link';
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
} from 'lucide-react';

type FeatureStatus = 'done' | 'in_progress' | 'pending' | 'blocked';
type FeaturePriority = 'high' | 'medium' | 'low';

interface BacklogFeature {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: FeaturePriority;
  status: FeatureStatus;
  effort: string;
  href?: string;
  icon: React.ReactNode;
}

const FEATURES: BacklogFeature[] = [
  {
    id: 'price-forecasting',
    title: 'Previsão de Preços',
    description:
      'Usar tendências históricas para prever preços da próxima semana por produto e rede.',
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
    category: 'Inteligência',
    priority: 'high',
    status: 'done',
    effort: '4d',
    href: '/anomalias',
    icon: <AlertTriangle size={18} />,
  },
  {
    id: 'geo-price-variation',
    title: 'Variação Geográfica de Preços',
    description: 'Detalhar preços por região/cidade onde as redes operam em múltiplos estados.',
    category: 'Inteligência',
    priority: 'medium',
    status: 'done',
    effort: '3d',
    href: '/variacao-geografica',
    icon: <MapPin size={18} />,
  },
  {
    id: 'price-elasticity',
    title: 'Elasticidade de Preços',
    description: 'Correlacionar variações de preço com disponibilidade de produtos entre redes.',
    category: 'Inteligência',
    priority: 'medium',
    status: 'done',
    effort: '5d',
    href: '/elasticidade-precos',
    icon: <BarChart2 size={18} />,
  },
  {
    id: 'wholesale-coverage',
    title: 'v1.9 — Cobertura de Atacado',
    description:
      'Comparação de preços entre varejo e atacado — Atacadão, Assaí, Makro e outros atacadistas.',
    category: 'Inteligência',
    priority: 'high',
    status: 'done',
    effort: '3d',
    href: '/cobertura-atacado',
    icon: <Store size={18} />,
  },
  {
    id: 'api-plans',
    title: 'v2.0 — API com Planos de Acesso',
    description:
      'Monetização da API com planos Free, Pro e Enterprise. Gerenciamento de chaves e rate limits.',
    category: 'Operações',
    priority: 'high',
    status: 'done',
    effort: '5d',
    href: '/api-planos',
    icon: <CreditCard size={18} />,
  },
  {
    id: 'supplier-panel',
    title: 'v2.1 — Painel para Fornecedores',
    description:
      'Fabricantes acompanham como seus produtos estão precificados em cada rede varejista, com spread e tendências.',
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
      'Relatórios CSV e PDF enviados automaticamente por e-mail em horários definidos (diário, semanal, mensal).',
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
    category: 'Notificações',
    priority: 'high',
    status: 'done',
    effort: '2d',
    icon: <Mail size={18} />,
  },
  {
    id: 'whatsapp-telegram-alerts',
    title: 'v1.7 — Bot de Alertas WhatsApp/Telegram',
    description:
      'Notificações de violação de limites via WhatsApp (Twilio) e Telegram Bot API além do canal de e-mail existente.',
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
    category: 'Ferramentas',
    priority: 'medium',
    status: 'pending',
    effort: '4d',
    icon: <Calculator size={18} />,
  },
  {
    id: 'cheapest-basket',
    title: 'Montador de Cesta Mais Barata',
    description:
      'Dada uma lista de compras, encontrar a rede ou combinação que minimiza o gasto total.',
    category: 'Ferramentas',
    priority: 'high',
    status: 'pending',
    effort: '4d',
    icon: <ShoppingCart size={18} />,
  },
  {
    id: 'public-transparency',
    title: 'Página Pública de Transparência',
    description:
      'Landing page sem login com tendências de preços agregadas para SEO e confiança pública.',
    category: 'Ferramentas',
    priority: 'low',
    status: 'pending',
    effort: '2d',
    icon: <Globe size={18} />,
  },
  {
    id: 'scan-health-dashboard',
    title: 'Dashboard de Saúde dos Scans',
    description:
      'Rastrear taxas de sucesso, padrões de falha e atualidade dos dados por rede ao longo do tempo.',
    category: 'Operações',
    priority: 'medium',
    status: 'pending',
    effort: '3d',
    icon: <Activity size={18} />,
  },
  {
    id: 'duplicate-detector',
    title: 'Detector de Produtos Duplicados',
    description:
      'Sinalizar conflitos de EAN ou produtos cadastrados duas vezes com nomes diferentes.',
    category: 'Operações',
    priority: 'low',
    status: 'pending',
    effort: '2d',
    icon: <Copy size={18} />,
  },
  {
    id: 'api-layer',
    title: 'Camada de API',
    description:
      'Expor dados de preços via API REST para ferramentas externas e stakeholders consultarem.',
    category: 'Operações',
    priority: 'medium',
    status: 'pending',
    effort: '5d',
    icon: <Code2 size={18} />,
  },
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
  in_progress: {
    label: 'Em andamento',
    icon: <PlayCircle size={14} />,
    color: 'text-primary',
    bg: 'bg-primary/10',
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
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [features, setFeatures] = useState<BacklogFeature[]>(FEATURES);

  const filtered =
    selectedCategory === 'Todos'
      ? features
      : features.filter((f) => f.category === selectedCategory);

  const stats = {
    total: features.length,
    done: features.filter((f) => f.status === 'done').length,
    in_progress: features.filter((f) => f.status === 'in_progress').length,
    pending: features.filter((f) => f.status === 'pending').length,
  };

  const cycleStatus = (id: string) => {
    const order: FeatureStatus[] = ['pending', 'in_progress', 'done', 'blocked'];
    setFeatures((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const idx = order.indexOf(f.status);
        return { ...f, status: order[(idx + 1) % order.length] };
      })
    );
  };

  return (
    <RoleGuard minRole="admin">
      <AppLayout>
        <div className="p-6 max-w-5xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Layers size={22} className="text-primary" />
                <h1 className="page-title">Backlog de Funcionalidades</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                {stats.total} funcionalidades planejadas · {stats.done} concluídas ·{' '}
                {stats.in_progress} em andamento
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-lg">
              <Clock size={13} />
              <span>Clique no status para avançar</span>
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
            <div className="flex items-center gap-4 mt-3">
              {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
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
          </div>

          {/* Category filter */}
          <div className="flex items-center gap-2 flex-wrap">
            {CATEGORIES.map((cat) => (
              <button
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
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock size={11} /> Esforço: {feature.effort}
                      </span>
                    </div>
                  </div>

                  {/* Status + action */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => cycleStatus(feature.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 hover:opacity-80 ${statusCfg.bg} ${statusCfg.color}`}
                    >
                      {statusCfg.icon}
                      {statusCfg.label}
                    </button>
                    {feature.href && feature.status === 'done' && (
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

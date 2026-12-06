'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import AppLogo from '@/components/ui/AppLogo';
import {
  LayoutDashboard,
  Package,
  TrendingUp,
  RefreshCw,
  Settings,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
  Database,
  SlidersHorizontal,
  ShoppingBasket,
  BellRing,
  Scale,
  Tag,
  Users,
  LogOut,
  Shield,
  Bell,
  Siren,
  FileDown,
  ClipboardList,
  Mail,
  HardDrive,
  Activity,
  BookOpen,
  Rocket,
  Search,
  Clock,
  Settings2,
  History,
  Bookmark,
  FileBarChart2,
  Layers,
  Wallet,
  Scissors,
  Globe,
  AlertTriangle,
  UserCircle2,
  MapPin,
  BellDot,
  Code2,
  Copy,
  MonitorCheck,
  Flame,
  Zap,
  GraduationCap,
  CalendarDays,
  ShieldAlert,
  BarChart2,
  BarChart3,
  Trophy,
  FileText,
  Store,
  CreditCard,
  Building2,
  CalendarClock,
  Eye,
  Timer,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ReactNode;
  badge?: number;
  group?: string;
  minRole?: 'viewer' | 'analyst' | 'admin' | 'master_admin';
}

const ROLE_LEVELS = { viewer: 0, analyst: 1, admin: 2, master_admin: 3 };

const navItems: NavItem[] = [
  {
    id: 'nav-dashboard',
    label: 'Painel de Preços',
    href: '/',
    icon: <LayoutDashboard size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-tendencias-publicas',
    label: 'Tendências Públicas',
    href: '/tendencias-publicas',
    icon: <Globe size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-api-publica',
    label: 'API Pública',
    href: '/api-publica',
    icon: <Code2 size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-api-planos',
    label: 'API — Planos de Acesso',
    href: '/api-planos',
    icon: <CreditCard size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-busca',
    label: 'Busca de Produtos',
    href: '/busca',
    icon: <Search size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-watchlist',
    label: 'Lista de Observação',
    href: '/watchlist',
    icon: <Bookmark size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-monitorar-produtos',
    label: 'Monitor de Produtos',
    href: '/monitorar-produtos',
    icon: <Eye size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-products',
    label: 'Produtos',
    href: '/product-price-detail',
    icon: <Package size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-cesta-basica',
    label: 'Cesta Básica',
    href: '/cesta-basica',
    icon: <ShoppingBasket size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-minha-cesta',
    label: 'Minha Cesta',
    href: '/minha-cesta',
    icon: <ShoppingCart size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-relatorio-mensal',
    label: 'Relatório Mensal',
    href: '/relatorio-mensal',
    icon: <CalendarDays size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-cesta-otimizada',
    label: 'Cesta Mais Barata',
    href: '/cesta-otimizada',
    icon: <Scissors size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-relatorios-salario',
    label: 'Relatórios Salariais',
    href: '/relatorios-salario',
    icon: <FileBarChart2 size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-planejador-orcamento',
    label: 'Planejador de Orçamento',
    href: '/planejador-orcamento',
    icon: <Wallet size={18} />,
    group: 'principal',
    minRole: 'viewer',
  },
  {
    id: 'nav-analytics-regional',
    label: 'Analytics Regional',
    href: '/analytics-regional',
    icon: <BarChart2 size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-variacao-geografica',
    label: 'Variação Geográfica',
    href: '/variacao-geografica',
    icon: <MapPin size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-elasticidade-precos',
    label: 'Elasticidade de Preços',
    href: '/elasticidade-precos',
    icon: <BarChart3 size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-previsao-precos',
    label: 'Previsão de Preços',
    href: '/previsao-precos',
    icon: <TrendingUp size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-inflacao-diaria',
    label: 'Inflação Diária',
    href: '/inflacao-diaria',
    icon: <Flame size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-meus-gastos',
    label: 'Meus Gastos',
    href: '/meus-gastos',
    icon: <Wallet size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-inflacao-por-rede',
    label: 'Inflação por Rede',
    href: '/inflacao-por-rede',
    icon: <BarChart3 size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-anomalias',
    label: 'Detecção de Anomalias',
    href: '/anomalias',
    icon: <AlertTriangle size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-score-competitividade',
    label: 'Score de Competitividade',
    href: '/score-competitividade',
    icon: <Trophy size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-deteccao-cartel',
    label: 'Detecção de Cartel',
    href: '/deteccao-cartel',
    icon: <ShieldAlert size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-previsao-demanda',
    label: 'Previsão de Demanda',
    href: '/previsao-demanda',
    icon: <Zap size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-crowdsourcing-precos',
    label: 'Crowdsourcing de Preços',
    href: '/crowdsourcing-precos',
    icon: <Users size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-importar-nfe',
    label: 'Importar NF-e / SEFAZ',
    href: '/importar-nfe',
    icon: <FileText size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-cobertura-atacado',
    label: 'Cobertura de Atacado',
    href: '/cobertura-atacado',
    icon: <Store size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-painel-fornecedores',
    label: 'Painel para Fornecedores',
    href: '/painel-fornecedores',
    icon: <Building2 size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-exportacao-agendada',
    label: 'Exportação Agendada',
    href: '/exportacao-agendada',
    icon: <CalendarClock size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-comparacao-ibge',
    label: 'Comparação IBGE',
    href: '/comparacao-ibge',
    icon: <Scale size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-marcas',
    label: 'Marcas',
    href: '/marcas',
    icon: <Tag size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-inflation',
    label: 'Inflação',
    href: '/product-price-detail',
    icon: <TrendingUp size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-chains',
    label: 'Redes',
    href: '/',
    icon: <ShoppingCart size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-reports',
    label: 'Relatórios',
    href: '/',
    icon: <BarChart3 size={18} />,
    group: 'analise',
    minRole: 'viewer',
  },
  {
    id: 'nav-exportar-relatorios',
    label: 'Exportar Relatórios',
    href: '/exportar-relatorios',
    icon: <FileDown size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-exportar-dashboard',
    label: 'Exportar Dashboard',
    href: '/exportar-dashboard',
    icon: <FileDown size={18} />,
    group: 'analise',
    minRole: 'analyst',
  },
  {
    id: 'nav-scans',
    label: 'Varreduras',
    href: '/scan-timeline',
    icon: <RefreshCw size={18} />,
    group: 'sistema',
    minRole: 'viewer',
  },
  {
    id: 'nav-monitor-scan',
    label: 'Monitor de Varreduras',
    href: '/monitor-scan',
    icon: <MonitorCheck size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-historico-varreduras',
    label: 'Histórico de Desempenho',
    href: '/historico-varreduras',
    icon: <BarChart3 size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-scan-triggers',
    label: 'Gatilhos de Varredura',
    href: '/scan-triggers',
    icon: <Zap size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-operacoes',
    label: 'Operações de Scraping',
    href: '/operacoes',
    icon: <Activity size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-scan-timeline',
    label: 'Linha do Tempo',
    href: '/scan-timeline',
    icon: <Clock size={18} />,
    group: 'sistema',
    minRole: 'viewer',
  },
  {
    id: 'nav-catalog',
    label: 'Catálogo',
    href: '/',
    icon: <Database size={18} />,
    group: 'sistema',
    minRole: 'viewer',
  },
  {
    id: 'nav-alerts',
    label: 'Alertas de Preço',
    href: '/alertas-preco',
    icon: <BellRing size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-alertas-disparados',
    label: 'Alertas Disparados',
    href: '/alertas-disparados',
    icon: <Siren size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-alertas',
    label: 'Central de Alertas',
    href: '/alertas',
    icon: <BellDot size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-configurar-alertas',
    label: 'Configurar Alertas',
    href: '/configurar-alertas',
    icon: <Bell size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-detector-duplicados',
    label: 'Detector de Duplicados',
    href: '/detector-duplicados',
    icon: <Copy size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-trilha-auditoria',
    label: 'Trilha de Auditoria',
    href: '/trilha-auditoria',
    icon: <ClipboardList size={18} />,
    group: 'sistema',
    minRole: 'analyst',
  },
  {
    id: 'nav-settings',
    label: 'Configurações',
    href: '/configuracoes',
    icon: <Settings size={18} />,
    group: 'config',
    minRole: 'viewer',
  },
  {
    id: 'nav-admin-scan',
    label: 'Agendamento',
    href: '/admin-scan-config',
    icon: <SlidersHorizontal size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-config-varredura',
    label: 'Intervalos e Cobertura',
    href: '/configuracao-varredura',
    icon: <Timer size={18} />,
    group: 'config',
    minRole: 'analyst',
  },
  {
    id: 'nav-admin-lojas-scrapers',
    label: 'Lojas e Scrapers',
    href: '/admin/lojas-scrapers',
    icon: <Store size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-admin-scan-monitor',
    label: 'Monitor de Varreduras',
    href: '/admin/scan-monitor',
    icon: <Shield size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-master-scan',
    label: 'Varredura Global (Master)',
    href: '/admin/master-scan',
    icon: <Zap size={18} />,
    group: 'config',
    minRole: 'master_admin',
  },
  {
    id: 'nav-admin-gerenciar',
    label: 'Gerenciar Sistema',
    href: '/admin/gerenciar',
    icon: <Settings2 size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-historico-sistema',
    label: 'Histórico do Sistema',
    href: '/admin/historico-sistema',
    icon: <History size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-admin-users',
    label: 'Usuários',
    href: '/admin/users',
    icon: <Users size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-email-templates',
    label: 'Templates de Email',
    href: '/admin/email-templates',
    icon: <Mail size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-system-backup',
    label: 'Backup do Sistema',
    href: '/admin/system-backup',
    icon: <HardDrive size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-feature-engagement',
    label: 'Engajamento',
    href: '/admin/feature-engagement',
    icon: <Activity size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-manual-tecnico',
    label: 'Manual Técnico',
    href: '/manual-tecnico',
    icon: <BookOpen size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-curso',
    label: 'Curso PrecoBR',
    href: '/curso',
    icon: <GraduationCap size={18} />,
    group: 'config',
    minRole: 'viewer',
  },
  {
    id: 'nav-manual-operacional',
    label: 'Manual Operacional',
    href: '/manual-operacional',
    icon: <BookOpen size={18} />,
    group: 'config',
    minRole: 'viewer',
  },
  {
    id: 'nav-deploy-guide',
    label: 'Guia de Deploy',
    href: '/admin/deploy-guide',
    icon: <Rocket size={18} />,
    group: 'config',
    minRole: 'admin',
  },
  {
    id: 'nav-aliquotas-reforma',
    label: 'Alíquotas da Reforma',
    href: '/admin/aliquotas-reforma',
    icon: <Layers size={18} />,
    group: 'config',
    minRole: 'master_admin',
  },
  {
    id: 'nav-backlog',
    label: 'Backlog de Features',
    href: '/admin/backlog',
    icon: <Layers size={18} />,
    group: 'config',
    minRole: 'master_admin',
  },
  {
    id: 'nav-perfil',
    label: 'Meu Perfil',
    href: '/perfil',
    icon: <UserCircle2 size={18} />,
    group: 'config',
    minRole: 'viewer',
  },
];

const groupLabels: Record<string, string> = {
  principal: 'Principal',
  analise: 'Análise',
  sistema: 'Sistema',
  config: 'Configurações',
};

const ROLE_BADGE: Record<string, { label: string; color: string }> = {
  viewer: { label: 'Viewer', color: 'text-muted-foreground bg-muted' },
  analyst: { label: 'Analista', color: 'text-primary bg-primary/10' },
  admin: { label: 'Admin', color: 'text-accent bg-accent/10' },
  master_admin: { label: 'Master Admin', color: 'text-destructive bg-destructive/10' },
};

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const { role, profile, signOut } = useAuth();

  const groups = ['principal', 'analise', 'sistema', 'config'];

  const isVisible = (item: NavItem) => {
    if (!item.minRole || !role) return true;
    return ROLE_LEVELS[role] >= ROLE_LEVELS[item.minRole];
  };

  return (
    <aside
      className="sidebar-transition flex flex-col h-screen bg-card border-r border-border fixed left-0 top-0 z-40 overflow-hidden"
      style={{ width: collapsed ? 'var(--sidebar-collapsed)' : 'var(--sidebar-width)' }}
    >
      {/* Logo */}
      <div className="flex items-center h-16 px-4 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <AppLogo size={32} />
          {!collapsed && (
            <span className="font-extrabold text-base text-primary tracking-tight truncate">
              PrecoBR
            </span>
          )}
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto scrollbar-thin py-3">
        {groups.map((group) => {
          const items = navItems.filter((n) => n.group === group && isVisible(n));
          if (!items.length) return null;
          return (
            <div key={`group-${group}`} className="mb-1">
              {!collapsed && <p className="metric-label px-4 py-2">{groupLabels[group]}</p>}
              {items.map((item) => {
                const isActive =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <div key={item.id} className="relative group/nav px-2">
                    <Link
                      href={item.href}
                      title={item.label}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 mb-0.5 ${
                        isActive
                          ? 'bg-primary/10 text-primary'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      <span className="flex-shrink-0">{item.icon}</span>
                      {!collapsed && (
                        <span className="flex-1 min-w-0 leading-tight break-words">
                          {item.label}
                        </span>
                      )}
                      {!collapsed && item.badge !== undefined && (
                        <span
                          className={`text-xs font-semibold px-1.5 py-0.5 rounded-full ${
                            item.badge > 0
                              ? 'bg-danger/10 text-danger'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                    {/* Tooltip for collapsed */}
                    {collapsed && (
                      <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2 py-1 bg-foreground text-primary-foreground text-xs rounded-md whitespace-nowrap opacity-0 group-hover/nav:opacity-100 transition-opacity duration-150 pointer-events-none z-50">
                        {item.label}
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="ml-1 text-accent">({item.badge})</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {group !== 'config' && !collapsed && (
                <div className="mx-4 my-2 border-t border-border" />
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="border-t border-border p-3 flex-shrink-0">
        {!collapsed && (
          <Link
            href="/perfil"
            className="flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-muted transition-colors duration-150 cursor-pointer mb-2"
          >
            <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
              <span className="text-xs font-bold text-primary">
                {profile?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground truncate">
                {profile?.full_name || 'Usuário'}
              </p>
              <div className="flex items-center gap-1">
                {role && (
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${ROLE_BADGE[role]?.color}`}
                  >
                    {ROLE_BADGE[role]?.label}
                  </span>
                )}
              </div>
            </div>
            {role === 'admin' && <Shield size={13} className="text-accent flex-shrink-0" />}
          </Link>
        )}
        {!collapsed && (
          <button
            onClick={() => signOut?.()}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-all duration-150 text-sm font-medium mb-1"
          >
            <LogOut size={14} />
            <span>Sair</span>
          </button>
        )}
        <button
          onClick={onToggle}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-all duration-150 text-sm font-medium"
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
        >
          {collapsed ? (
            <ChevronRight size={16} />
          ) : (
            <>
              <ChevronLeft size={16} />
              <span>Recolher</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}

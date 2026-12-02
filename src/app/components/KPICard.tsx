import React from 'react';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Calendar,
  CalendarDays,
  CalendarRange,
  PackagePlus,
  Store,
} from 'lucide-react';

type Severity = 'danger' | 'warning' | 'success' | 'neutral';
type Trend = 'up' | 'down';

interface KPICardProps {
  id: string;
  label: string;
  sublabel: string;
  value: string;
  rawValue: number;
  change: number;
  changePeriod: string;
  trend: Trend;
  severity: Severity;
  hero: boolean;
  icon: string;
  footnote: string;
  badge?: string;
}

const iconMap: Record<string, React.ReactNode> = {
  price: <DollarSign size={18} />,
  weekly: <Calendar size={18} />,
  monthly: <CalendarDays size={18} />,
  yearly: <CalendarRange size={18} />,
  new: <PackagePlus size={18} />,
  chains: <Store size={18} />,
};

const severityStyles: Record<
  Severity,
  { bg: string; icon: string; value: string; change: string }
> = {
  danger: {
    bg: 'bg-danger/5 border-danger/20',
    icon: 'bg-danger/10 text-danger',
    value: 'text-danger',
    change: 'text-danger',
  },
  warning: {
    bg: 'bg-warning/5 border-warning/20',
    icon: 'bg-warning/10 text-warning',
    value: 'text-foreground',
    change: 'text-warning',
  },
  success: {
    bg: 'bg-success/5 border-success/20',
    icon: 'bg-success/10 text-success',
    value: 'text-foreground',
    change: 'text-success',
  },
  neutral: {
    bg: 'bg-card border-border',
    icon: 'bg-muted text-muted-foreground',
    value: 'text-foreground',
    change: 'text-muted-foreground',
  },
};

export default function KPICard({
  label,
  sublabel,
  value,
  change,
  changePeriod,
  trend,
  severity,
  hero,
  icon,
  footnote,
  badge,
}: KPICardProps) {
  const styles = severityStyles[severity];
  const absChange = Math.abs(change);

  return (
    <div
      className={`rounded-xl border p-4 flex flex-col gap-3 shadow-card transition-shadow duration-150 hover:shadow-elevated ${styles.bg} ${
        hero ? 'col-span-2 xl:col-span-2' : 'col-span-1'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="metric-label">{label}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{sublabel}</p>
        </div>
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${styles.icon}`}
        >
          {iconMap[icon]}
        </div>
      </div>

      <div>
        {badge && (
          <span className="inline-block mb-1.5 px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/20 text-[10px] font-semibold uppercase tracking-wide">
            {badge}
          </span>
        )}
        <p
          className={`tabular-nums font-bold leading-none ${
            value.startsWith('Sem dados') || value.startsWith('Histórico')
              ? 'text-base leading-snug'
              : hero
                ? 'text-4xl'
                : 'text-2xl'
          } ${styles.value}`}
        >
          {value}
        </p>
      </div>

      <div className="flex items-center gap-1.5">
        {trend === 'up' ? (
          <TrendingUp size={13} className={styles.change} />
        ) : (
          <TrendingDown size={13} className={styles.change} />
        )}
        <span className={`text-xs font-semibold tabular-nums ${styles.change}`}>
          {trend === 'up' ? '+' : ''}
          {absChange > 0 ? (change > 0 ? '+' : '') : ''}
          {change}
        </span>
        <span className="text-xs text-muted-foreground truncate">{changePeriod}</span>
      </div>

      <p className="text-xs text-muted-foreground border-t border-border/60 pt-2 leading-relaxed">
        {footnote}
      </p>
    </div>
  );
}

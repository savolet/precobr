'use client';

import React from 'react';
import { AlertCircle, CheckCircle2, XCircle, Zap, BarChart2 } from 'lucide-react';

interface Props {
  pendingCount: number;
  mergedCount: number;
  dismissedCount: number;
  highConfidenceCount: number;
  totalGroups: number;
}

export default function DuplicateKPIStrip({ pendingCount, mergedCount, dismissedCount, highConfidenceCount, totalGroups }: Props) {
  const resolutionRate = totalGroups > 0 ? Math.round(((mergedCount + dismissedCount) / totalGroups) * 100) : 0;

  const kpis = [
    {
      label: 'Pendentes',
      value: pendingCount,
      icon: <AlertCircle size={18} className="text-amber-500" />,
      bg: 'bg-amber-500/8 border-amber-500/20',
      valueClass: 'text-amber-500',
    },
    {
      label: 'Alta Confiança',
      value: highConfidenceCount,
      icon: <Zap size={18} className="text-rose-500" />,
      bg: 'bg-rose-500/8 border-rose-500/20',
      valueClass: 'text-rose-500',
      sub: '≥ 85% match',
    },
    {
      label: 'Unificados',
      value: mergedCount,
      icon: <CheckCircle2 size={18} className="text-emerald-500" />,
      bg: 'bg-emerald-500/8 border-emerald-500/20',
      valueClass: 'text-emerald-500',
    },
    {
      label: 'Descartados',
      value: dismissedCount,
      icon: <XCircle size={18} className="text-slate-400" />,
      bg: 'bg-slate-500/8 border-slate-500/20',
      valueClass: 'text-slate-400',
    },
    {
      label: 'Taxa de Resolução',
      value: `${resolutionRate}%`,
      icon: <BarChart2 size={18} className="text-blue-500" />,
      bg: 'bg-blue-500/8 border-blue-500/20',
      valueClass: 'text-blue-500',
      sub: `${totalGroups} grupos total`,
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {kpis.map((kpi) => (
        <div
          key={kpi.label}
          className={`rounded-xl border p-4 flex flex-col gap-2 ${kpi.bg}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground font-medium">{kpi.label}</span>
            {kpi.icon}
          </div>
          <div className={`text-2xl font-bold ${kpi.valueClass}`}>{kpi.value}</div>
          {kpi.sub && <div className="text-xs text-muted-foreground">{kpi.sub}</div>}
        </div>
      ))}
    </div>
  );
}

'use client';

import React from 'react';
import { Activity, RefreshCw } from 'lucide-react';

interface OpsHeaderProps {
  timeRange: '7d' | '30d' | '90d';
  onTimeRangeChange: (r: '7d' | '30d' | '90d') => void;
}

const RANGES: { value: '7d' | '30d' | '90d'; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
];

export default function OpsHeader({ timeRange, onTimeRangeChange }: OpsHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5 mb-1">
          <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
            <Activity size={18} className="text-primary" />
          </div>
          <h1 className="text-xl font-bold text-foreground tracking-tight">
            Operações de Scraping
          </h1>
        </div>
        <p className="text-sm text-muted-foreground pl-11">
          Taxas de sucesso, padrões de falha, frescor de dados e lacunas de cobertura por rede
        </p>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <div className="flex items-center bg-muted rounded-lg p-0.5 border border-border">
          {RANGES.map((r) => (
            <button
              key={r.value}
              onClick={() => onTimeRangeChange(r.value)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                timeRange === r.value
                  ? 'bg-background text-foreground shadow-sm border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => window.location.reload()}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
        >
          <RefreshCw size={13} />
          Atualizar
        </button>
      </div>
    </div>
  );
}

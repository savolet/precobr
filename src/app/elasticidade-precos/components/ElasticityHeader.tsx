'use client';

import React from 'react';
import { BarChart2, RefreshCw } from 'lucide-react';

interface Props {
  timeRange: '30d' | '60d' | '90d';
  onTimeRangeChange: (v: '30d' | '60d' | '90d') => void;
  onRefresh: () => void;
}

const RANGES: { label: string; value: '30d' | '60d' | '90d' }[] = [
  { label: '30 dias', value: '30d' },
  { label: '60 dias', value: '60d' },
  { label: '90 dias', value: '90d' },
];

export default function ElasticityHeader({ timeRange, onTimeRangeChange, onRefresh }: Props) {
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <BarChart2 size={22} className="text-primary" />
          <h1 className="page-title">Volatilidade de Preços</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Amplitude do preço do mesmo item na mesma rede ao longo do período, e disponibilidade
          (dias com preço coletado)
        </p>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex items-center bg-muted rounded-lg p-1 gap-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              onClick={() => onTimeRangeChange(r.value)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-150 ${
                timeRange === r.value
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button
          onClick={onRefresh}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-muted-foreground hover:text-foreground text-xs font-medium transition-colors duration-150"
        >
          <RefreshCw size={13} />
          Atualizar
        </button>
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { Search, Filter } from 'lucide-react';

interface Props {
  filterStatus: 'all' | 'pending' | 'merged' | 'dismissed';
  filterConfidence: 'all' | 'high' | 'medium' | 'low';
  searchQuery: string;
  onStatusChange: (v: 'all' | 'pending' | 'merged' | 'dismissed') => void;
  onConfidenceChange: (v: 'all' | 'high' | 'medium' | 'low') => void;
  onSearchChange: (v: string) => void;
  resultCount: number;
}

const statusOptions: { value: 'all' | 'pending' | 'merged' | 'dismissed'; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'pending', label: 'Pendentes' },
  { value: 'merged', label: 'Unificados' },
  { value: 'dismissed', label: 'Descartados' },
];

const confidenceOptions: { value: 'all' | 'high' | 'medium' | 'low'; label: string }[] = [
  { value: 'all', label: 'Qualquer confiança' },
  { value: 'high', label: 'Alta (≥85%)' },
  { value: 'medium', label: 'Média (60–84%)' },
  { value: 'low', label: 'Baixa (<60%)' },
];

export default function DuplicateFilters({
  filterStatus,
  filterConfidence,
  searchQuery,
  onStatusChange,
  onConfidenceChange,
  onSearchChange,
  resultCount,
}: Props) {
  return (
    <div className="bg-card border border-border/60 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center">
      <div className="relative flex-1 min-w-0">
        <Search
          size={15}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          aria-label="Buscar produto"
          type="text"
          placeholder="Buscar produto..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full pl-9 pr-3 py-2 text-sm bg-background border border-border/60 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500/50 text-foreground placeholder:text-muted-foreground"
        />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Filter size={14} className="text-muted-foreground shrink-0" />
        <div className="flex gap-1 bg-muted/40 rounded-lg p-1">
          {statusOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => onStatusChange(opt.value)}
              className={`px-3 py-1 text-xs rounded-md font-medium transition-all ${
                filterStatus === opt.value
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filtrar por confiança"
          value={filterConfidence}
          onChange={(e) => onConfidenceChange(e.target.value as 'all' | 'high' | 'medium' | 'low')}
          className="text-xs bg-background border border-border/60 rounded-lg px-2 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-amber-500/50"
        >
          {confidenceOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <span className="text-xs text-muted-foreground shrink-0">
        {resultCount} grupo{resultCount !== 1 ? 's' : ''}
      </span>
    </div>
  );
}

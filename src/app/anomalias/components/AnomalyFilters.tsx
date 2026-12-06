'use client';

import React, { useEffect, useState } from 'react';
import { Filter } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { AnomalySeverity, AnomalyStatus } from '../page';

interface Chain {
  id: string;
  name: string;
  short_name: string;
}

interface AnomalyFiltersProps {
  severityFilter: AnomalySeverity | 'all';
  onSeverityChange: (v: AnomalySeverity | 'all') => void;
  statusFilter: AnomalyStatus | 'all';
  onStatusChange: (v: AnomalyStatus | 'all') => void;
  chainFilter: string | null;
  onChainChange: (v: string | null) => void;
}

const SEVERITIES: { value: AnomalySeverity | 'all'; label: string; color: string }[] = [
  { value: 'all', label: 'Todas', color: 'text-foreground' },
  { value: 'critical', label: 'Crítica', color: 'text-danger' },
  { value: 'high', label: 'Alta', color: 'text-orange-500' },
  { value: 'medium', label: 'Média', color: 'text-warning' },
  { value: 'low', label: 'Baixa', color: 'text-muted-foreground' },
];

const STATUSES: { value: AnomalyStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'open', label: 'Aberto' },
  { value: 'reviewed', label: 'Revisado' },
  { value: 'confirmed', label: 'Confirmado' },
  { value: 'dismissed', label: 'Descartado' },
];

export default function AnomalyFilters({
  severityFilter,
  onSeverityChange,
  statusFilter,
  onStatusChange,
  chainFilter,
  onChainChange,
}: AnomalyFiltersProps) {
  const supabase = createClient();
  const [chains, setChains] = useState<Chain[]>([]);

  useEffect(() => {
    supabase
      .from('supermarket_chains')
      .select('id, name, short_name')
      .eq('enabled', true)
      .order('name')
      .then(({ data, error }) => {
        if (error) console.error('[AnomalyFilters] failed to load chains:', error.message);
        setChains(data ?? []);
      });
  }, [supabase]);

  return (
    <div className="card p-5 space-y-5">
      <div className="flex items-center gap-2">
        <Filter size={15} className="text-muted-foreground" />
        <h3 className="font-semibold text-foreground text-sm">Filtros</h3>
      </div>

      {/* Severity */}
      <div>
        <p className="metric-label mb-2">Severidade</p>
        <div className="flex flex-col gap-1">
          {SEVERITIES.map((s) => (
            <button
              key={s.value}
              onClick={() => onSeverityChange(s.value)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-left transition-all duration-150 ${
                severityFilter === s.value
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full flex-shrink-0 ${
                  s.value === 'critical'
                    ? 'bg-danger'
                    : s.value === 'high'
                      ? 'bg-orange-500'
                      : s.value === 'medium'
                        ? 'bg-warning'
                        : s.value === 'low'
                          ? 'bg-muted-foreground'
                          : 'bg-foreground'
                }`}
              />
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status */}
      <div>
        <p className="metric-label mb-2">Status</p>
        <div className="flex flex-col gap-1">
          {STATUSES.map((s) => (
            <button
              key={s.value}
              onClick={() => onStatusChange(s.value)}
              className={`px-3 py-2 rounded-lg text-sm font-medium text-left transition-all duration-150 ${
                statusFilter === s.value
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chain */}
      <div>
        <p className="metric-label mb-2">Rede</p>
        <select
          aria-label="Rede"
          value={chainFilter ?? ''}
          onChange={(e) => onChainChange(e.target.value || null)}
          className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">Todas as redes</option>
          {chains.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

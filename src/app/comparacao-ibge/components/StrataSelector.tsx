'use client';

import React from 'react';
import { EconomicStrata } from './ibgeData';
import { Users } from 'lucide-react';

interface StrataSelectorProps {
  strata: EconomicStrata[];
  selected: string;
  onChange: (id: string) => void;
}

export default function StrataSelector({ strata, selected, onChange }: StrataSelectorProps) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <Users size={14} className="text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Estratificação IBGE — Selecione o estrato
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <button
          onClick={() => onChange('all')}
          className={`flex flex-col items-center gap-1 px-3 py-3 rounded-lg border-2 transition-all ${
            selected === 'all'
              ? 'border-primary bg-primary/10'
              : 'border-border bg-muted/30 hover:border-primary/40'
          }`}
        >
          <span className="text-sm font-bold text-foreground">Todos</span>
          <span className="text-xs text-muted-foreground">100% pop.</span>
        </button>
        {strata?.map((s) => (
          <button
            key={s.id}
            onClick={() => onChange(s.id)}
            className={`flex flex-col items-center gap-1 px-3 py-3 rounded-lg border-2 transition-all ${
              selected === s.id
                ? 'border-2 bg-opacity-10'
                : 'border-border bg-muted/30 hover:border-opacity-40'
            }`}
            style={{
              borderColor: selected === s.id ? s.color : undefined,
              backgroundColor: selected === s.id ? `${s.color}15` : undefined,
            }}
          >
            <span className="text-sm font-bold" style={{ color: s.color }}>
              {s.label}
            </span>
            <span className="text-xs text-muted-foreground text-center leading-tight">
              {s.description}
            </span>
            <span className="text-xs font-medium text-muted-foreground">{s.population}% pop.</span>
          </button>
        ))}
      </div>
    </div>
  );
}

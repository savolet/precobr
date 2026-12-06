'use client';

import React, { useState } from 'react';
import { parseBrNumber } from '@/lib/parseBrNumber';
import { Wallet, ArrowRight, RotateCcw, DollarSign } from 'lucide-react';
import { SALARIO_MINIMO } from '@/lib/constants';

const QUICK_OPTIONS = [
  {
    label: '1 SM',
    value: SALARIO_MINIMO * 1,
    color: 'text-danger',
    bg: 'bg-danger/10',
    border: 'border-danger/30',
  },
  {
    label: '2 SM',
    value: SALARIO_MINIMO * 2,
    color: 'text-warning',
    bg: 'bg-warning/10',
    border: 'border-warning/30',
  },
  {
    label: '3 SM',
    value: SALARIO_MINIMO * 3,
    color: 'text-info',
    bg: 'bg-info/10',
    border: 'border-info/30',
  },
  {
    label: '5 SM',
    value: SALARIO_MINIMO * 5,
    color: 'text-accent',
    bg: 'bg-accent/10',
    border: 'border-accent/30',
  },
  {
    label: 'R$ 3.000',
    value: 3000,
    color: 'text-success',
    bg: 'bg-success/10',
    border: 'border-success/30',
  },
  {
    label: 'R$ 5.000',
    value: 5000,
    color: 'text-primary',
    bg: 'bg-primary/10',
    border: 'border-primary/30',
  },
];

interface Props {
  onSubmit: (value: number) => void;
  onReset: () => void;
  submitted: boolean;
  budget: number;
}

export default function BudgetInput({ onSubmit, onReset, submitted, budget }: Props) {
  const [inputValue, setInputValue] = useState('');
  const [error, setError] = useState('');

  function handleQuickSelect(value: number) {
    setInputValue(value.toFixed(2).replace('.', ','));
    setError('');
  }

  function parseInput(raw: string): number {
    return parseBrNumber(raw);
  }

  function handleSubmit() {
    const parsed = parseInput(inputValue);
    if (isNaN(parsed) || parsed <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }
    if (parsed < 100) {
      setError('O orçamento mínimo é R$ 100,00.');
      return;
    }
    if (parsed > 100000) {
      setError('O orçamento máximo é R$ 100.000,00.');
      return;
    }
    setError('');
    onSubmit(parsed);
  }

  function handleReset() {
    setInputValue('');
    setError('');
    onReset();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') handleSubmit();
  }

  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 mb-4">
        <DollarSign size={15} className="text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Orçamento Mensal para Compras
        </span>
      </div>

      {/* Quick options */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-4">
        {QUICK_OPTIONS.map((opt) => {
          const isActive = submitted && Math.abs(budget - opt.value) < 0.01;
          return (
            <button
              key={opt.label}
              onClick={() => handleQuickSelect(opt.value)}
              disabled={submitted}
              className={`rounded-xl p-2.5 text-center transition-all duration-150 border ${
                isActive
                  ? `${opt.bg} ${opt.border} ${opt.color}`
                  : 'bg-muted/30 border-border text-muted-foreground hover:bg-muted/60 disabled:opacity-50 disabled:cursor-not-allowed'
              }`}
            >
              <div className={`text-sm font-bold ${isActive ? opt.color : ''}`}>{opt.label}</div>
              {!opt.label.startsWith('R$') && (
                <div className="text-xs mt-0.5 tabular-nums text-muted-foreground">
                  R$ {opt.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Manual input */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
              R$
            </span>
            <input
              aria-label="Valor do orçamento"
              type="text"
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                setError('');
              }}
              onKeyDown={handleKeyDown}
              disabled={submitted}
              placeholder="0,00"
              className={`w-full pl-10 pr-4 py-3 rounded-xl border bg-background text-foreground text-base font-semibold tabular-nums placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-accent/40 transition-all ${
                error ? 'border-danger' : 'border-border'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            />
          </div>
          {error && <p className="text-xs text-danger mt-1.5">{error}</p>}
        </div>

        {!submitted ? (
          <button
            onClick={handleSubmit}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-accent text-white font-semibold text-sm hover:bg-accent/90 transition-colors shrink-0"
          >
            <Wallet size={15} />
            Otimizar Compras
            <ArrowRight size={14} />
          </button>
        ) : (
          <button
            onClick={handleReset}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-muted text-foreground font-semibold text-sm hover:bg-muted/80 transition-colors shrink-0"
          >
            <RotateCcw size={14} />
            Novo Orçamento
          </button>
        )}
      </div>

      {submitted && (
        <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-accent/5 border border-accent/20">
          <Wallet size={13} className="text-accent" />
          <span className="text-xs text-accent font-medium">
            Analisando orçamento de{' '}
            <strong>R$ {budget.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong> entre
            as redes disponíveis
          </span>
        </div>
      )}
    </div>
  );
}

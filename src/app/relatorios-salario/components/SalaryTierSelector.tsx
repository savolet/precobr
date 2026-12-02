import React from 'react';
import { Wallet } from 'lucide-react';
import { SALARIO_MINIMO } from '@/lib/constants';

const TIERS = [
  {
    value: 1,
    label: '1 SM',
    salary: SALARIO_MINIMO * 1,
    color: 'text-danger',
    bg: 'bg-danger/10',
    border: 'border-danger/30',
  },
  {
    value: 2,
    label: '2 SM',
    salary: SALARIO_MINIMO * 2,
    color: 'text-warning',
    bg: 'bg-warning/10',
    border: 'border-warning/30',
  },
  {
    value: 3,
    label: '3 SM',
    salary: SALARIO_MINIMO * 3,
    color: 'text-info',
    bg: 'bg-info/10',
    border: 'border-info/30',
  },
  {
    value: 4,
    label: '4 SM',
    salary: SALARIO_MINIMO * 4,
    color: 'text-accent',
    bg: 'bg-accent/10',
    border: 'border-accent/30',
  },
  {
    value: 5,
    label: '5 SM',
    salary: SALARIO_MINIMO * 5,
    color: 'text-success',
    bg: 'bg-success/10',
    border: 'border-success/30',
  },
];

interface Props {
  selected: number;
  onChange: (tier: number) => void;
}

export default function SalaryTierSelector({ selected, onChange }: Props) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <Wallet size={15} className="text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Faixa Salarial
        </span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {TIERS.map((tier) => {
          const isSelected = selected === tier.value;
          return (
            <button
              key={tier.value}
              onClick={() => onChange(tier.value)}
              className={`rounded-xl p-3 text-center transition-all duration-150 border ${
                isSelected
                  ? `${tier.bg} ${tier.border} ${tier.color}`
                  : 'bg-muted/30 border-border text-muted-foreground hover:bg-muted/60'
              }`}
            >
              <div className={`text-base font-bold tabular-nums ${isSelected ? tier.color : ''}`}>
                {tier.label}
              </div>
              <div className="text-xs mt-0.5 font-medium tabular-nums">
                R$ {tier.salary.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

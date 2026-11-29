import React from 'react';
import { ShoppingBasket } from 'lucide-react';

const BASKET_TYPES = [
  { value: 'cesta',    label: 'Cesta',    ext: 0,  desc: 'Padrão DIEESE' },
  { value: 'cesta-10', label: 'Cesta+10', ext: 10, desc: '+10% nas quantidades' },
  { value: 'cesta-20', label: 'Cesta+20', ext: 20, desc: '+20% nas quantidades' },
  { value: 'cesta-30', label: 'Cesta+30', ext: 30, desc: '+30% nas quantidades' },
  { value: 'cesta-40', label: 'Cesta+40', ext: 40, desc: '+40% nas quantidades' },
  { value: 'cesta-50', label: 'Cesta+50', ext: 50, desc: '+50% nas quantidades' },
];

interface Props {
  selected: string;
  onChange: (basket: string) => void;
}

export default function BasketTypeSelector({ selected, onChange }: Props) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <ShoppingBasket size={15} className="text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Tipo de Cesta
        </span>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {BASKET_TYPES.map((bt) => {
          const isSelected = selected === bt.value;
          return (
            <button
              key={bt.value}
              onClick={() => onChange(bt.value)}
              className={`rounded-xl p-3 text-center transition-all duration-150 border ${
                isSelected
                  ? 'bg-accent/10 border-accent/30 text-accent' :'bg-muted/30 border-border text-muted-foreground hover:bg-muted/60'
              }`}
            >
              <div className={`text-sm font-bold ${isSelected ? 'text-accent' : ''}`}>
                {bt.label}
              </div>
              {bt.ext > 0 && (
                <div className="text-xs mt-0.5 font-medium text-muted-foreground">
                  +{bt.ext}%
                </div>
              )}
              {bt.ext === 0 && (
                <div className="text-xs mt-0.5 text-muted-foreground">Base</div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { Wallet, Sparkles } from 'lucide-react';

export default function BudgetPlannerHeader() {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
          <Wallet size={20} className="text-accent" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground tracking-tight">
            Planejador de Orçamento
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Informe seu orçamento mensal e descubra como maximizar seu poder de compra entre as
            redes
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/10 border border-accent/20 self-start sm:self-auto">
        <Sparkles size={12} className="text-accent" />
        <span className="text-xs font-semibold text-accent">Otimização Inteligente</span>
      </div>
    </div>
  );
}

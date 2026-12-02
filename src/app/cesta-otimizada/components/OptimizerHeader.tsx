'use client';

import React from 'react';
import { ShoppingCart, Zap, TrendingDown } from 'lucide-react';

export default function OptimizerHeader() {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5 mb-1.5">
          <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
            <ShoppingCart size={16} className="text-accent" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Montador de Cesta Mais Barata</h1>
        </div>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Selecione os itens da sua lista de compras e descubra qual rede — ou combinação de redes —
          minimiza seu gasto total, com detalhamento passo a passo das economias.
        </p>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-success/10 border border-success/20">
          <TrendingDown size={13} className="text-success" />
          <span className="text-xs font-semibold text-success">Otimização Multi-Rede</span>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent/10 border border-accent/20">
          <Zap size={13} className="text-accent" />
          <span className="text-xs font-semibold text-accent">Preços da última varredura</span>
        </div>
      </div>
    </div>
  );
}

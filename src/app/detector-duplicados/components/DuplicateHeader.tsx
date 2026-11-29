'use client';

import React from 'react';
import { Copy, Layers } from 'lucide-react';

export default function DuplicateHeader() {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
          <Copy size={22} className="text-amber-500" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">
            Detector de Duplicados
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Identifique e unifique entradas duplicadas no catálogo de produtos entre todas as redes
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/40 border border-border/50 rounded-lg px-3 py-2">
        <Layers size={14} className="text-amber-500" />
        <span>Análise por similaridade de nome, EAN e categoria</span>
      </div>
    </div>
  );
}

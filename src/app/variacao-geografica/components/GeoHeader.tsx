'use client';

import React from 'react';
import { MapPin, RefreshCw, Download } from 'lucide-react';

interface GeoHeaderProps {
  onRefresh: () => void;
}

export default function GeoHeader({ onRefresh }: GeoHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
          <MapPin size={20} className="text-primary" />
        </div>
        <div>
          <h1 className="page-title">Variação Geográfica de Preços</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Comparativo de preços por região, estado e cidade nas redes monitoradas
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={onRefresh}
          className="btn-ghost"
          title="Atualizar dados"
        >
          <RefreshCw size={15} />
          <span className="hidden sm:inline">Atualizar</span>
        </button>
        <button className="btn-secondary">
          <Download size={15} />
          <span className="hidden sm:inline">Exportar</span>
        </button>
      </div>
    </div>
  );
}

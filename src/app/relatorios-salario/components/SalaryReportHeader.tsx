import React from 'react';
import { FileBarChart2, Info } from 'lucide-react';

export default function SalaryReportHeader() {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center flex-shrink-0 mt-0.5">
          <FileBarChart2 size={20} className="text-accent" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground">Relatórios por Faixa Salarial</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Composição e custo da cesta básica por múltiplo do salário mínimo — com extensões de 10%
            a 50%
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-info/10 border border-info/20 text-xs text-info max-w-xs">
        <Info size={13} className="flex-shrink-0" />
        <span>
          Cesta padrão DIEESE com 13 produtos. Extensões ampliam as quantidades proporcionalmente.
        </span>
      </div>
    </div>
  );
}

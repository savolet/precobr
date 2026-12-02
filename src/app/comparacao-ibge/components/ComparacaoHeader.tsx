'use client';

import React, { useState, useCallback } from 'react';
import { Scale, Calendar, Info, Download, FileText } from 'lucide-react';
import { EconomicStrata, StrataBasket } from './ibgeData';
import { exportIbgeCSV, exportIbgePDF } from '@/lib/exportData';

interface ComparacaoHeaderProps {
  selectedQuarter: string;
  onQuarterChange: (q: string) => void;
  selectedStrata?: string;
  quarters: string[];
  strata: EconomicStrata[];
  baskets: StrataBasket[];
}

const METHODOLOGY = [
  {
    dimension: 'Fonte de preços',
    precobr: 'Varredura automatizada dos sites das redes varejistas (cesta básica DIEESE)',
    ibge: 'Pesquisa de campo mensal em estabelecimentos selecionados (IPCA)',
    impact: 'alto',
  },
  {
    dimension: 'Frequência de coleta',
    precobr: 'Semanal (varredura automatizada)',
    ibge: 'Mensal (coleta manual em pontos fixos)',
    impact: 'alto',
  },
  {
    dimension: 'Cobertura geográfica',
    precobr: 'Redes com presença nacional + regionais',
    ibge: '13 regiões metropolitanas + municípios selecionados',
    impact: 'médio',
  },
  {
    dimension: 'Composição da cesta',
    precobr: 'Baseada nos 13 itens DIEESE + extensões por estrato de renda',
    ibge: 'POF 2017-2018 — ponderação por gasto familiar observado',
    impact: 'alto',
  },
  {
    dimension: 'Estratificação',
    precobr: 'Classes A–E por faixa de renda (múltiplos do salário mínimo)',
    ibge: 'Decis de renda domiciliar per capita (POF)',
    impact: 'médio',
  },
  {
    dimension: 'Tratamento de qualidade',
    precobr: 'Preço nominal sem ajuste hedônico',
    ibge: 'Ajuste hedônico para variações de qualidade (ex.: eletrônicos)',
    impact: 'médio',
  },
  {
    dimension: 'Sazonalidade',
    precobr: 'Captura variação semanal real (ex.: tomate, frutas)',
    ibge: 'Suavização mensal — pode subestimar picos sazonais',
    impact: 'alto',
  },
  {
    dimension: 'Produtos fora de estoque',
    precobr: 'Marcado como indisponível — exclui do total',
    ibge: 'Substitui por produto equivalente na mesma categoria',
    impact: 'baixo',
  },
  {
    dimension: 'Atualização da cesta',
    precobr: 'Dinâmica — novos produtos adicionados a cada varredura',
    ibge: 'Revisão a cada 5–10 anos (última POF: 2017-2018)',
    impact: 'alto',
  },
];

export default function ComparacaoHeader({
  selectedQuarter,
  onQuarterChange,
  selectedStrata = 'all',
  quarters,
  strata,
  baskets,
}: ComparacaoHeaderProps) {
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  const buildExportData = useCallback(() => {
    const toExport =
      selectedStrata === 'all' ? baskets : baskets.filter((b) => b.strataId === selectedStrata);

    const strataBaskets = toExport.map((basket) => {
      const info = strata.find((s) => s.id === basket.strataId);
      return {
        strataId: basket.strataId,
        strataLabel: info?.label ?? basket.strataId,
        quarter: selectedQuarter,
        totalPrecobr: basket.totalPrecobr,
        totalIbge: basket.totalIbge,
        // null (no IBGE reference for this quarter/strata) stays null: the export prints a label, not 0%.
        divergencePct: basket.divergencePct,
        divergenceR$: basket.divergenceR$,
        items: basket.items
          .filter((i) => i.ibgePrice !== null && i.divergencePct !== null)
          .map((i) => ({
            name: i.name,
            category: i.category,
            unit: i.unit,
            ibgeWeight: i.ibgeWeight,
            precobrPrice: i.precobrPrice,
            ibgePrice: i.ibgePrice as number,
            divergencePct: i.divergencePct as number,
          })),
      };
    });

    return {
      selectedQuarter,
      selectedStrata,
      strataBaskets,
      methodology: METHODOLOGY,
      generatedAt: new Date().toLocaleString('pt-BR'),
    };
  }, [selectedQuarter, selectedStrata, baskets, strata]);

  const handleCSV = useCallback(async () => {
    if (exporting) return;
    setExporting('csv');
    try {
      exportIbgeCSV(buildExportData());
    } finally {
      setExporting(null);
    }
  }, [exporting, buildExportData]);

  const handlePDF = useCallback(async () => {
    if (exporting) return;
    setExporting('pdf');
    try {
      exportIbgePDF(buildExportData());
    } finally {
      setExporting(null);
    }
  }, [exporting, buildExportData]);

  const noData = baskets.every((b) => b.divergencePct === null);

  return (
    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5 mb-1">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Scale size={16} className="text-primary" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Comparação PrecoBR × IBGE</h1>
        </div>
        <p className="text-sm text-muted-foreground ml-10.5">
          Divergência trimestral entre a cesta PrecoBR e a cesta IPCA/POF do IBGE por estrato
          econômico
        </p>
        <div className="flex items-start gap-2 mt-2 ml-10.5 p-2.5 bg-accent/5 border border-accent/20 rounded-lg max-w-xl">
          <Info size={13} className="text-accent mt-0.5 flex-shrink-0" />
          <p className="text-xs text-muted-foreground leading-relaxed">
            O IBGE estratifica a população em classes A–E com base na Pesquisa de Orçamentos
            Familiares (POF). A cesta PrecoBR usa a média dos preços coletados nas varreduras das
            redes; a cesta IBGE usa os preços de referência IPCA cadastrados por um administrador.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 flex-shrink-0">
        <div className="flex items-center gap-2">
          <button
            onClick={handleCSV}
            disabled={exporting !== null || noData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title="Exportar CSV"
          >
            <Download size={13} />
            {exporting === 'csv' ? 'Exportando…' : 'CSV'}
          </button>
          <button
            onClick={handlePDF}
            disabled={exporting !== null || noData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title="Exportar PDF"
          >
            <FileText size={13} />
            {exporting === 'pdf' ? 'Gerando…' : 'PDF'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-muted-foreground" />
          <span className="text-xs text-muted-foreground">Trimestre:</span>
          <div className="flex gap-1 flex-wrap">
            {quarters.map((q) => (
              <button
                key={q}
                onClick={() => onQuarterChange(q)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  selectedQuarter === q
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

interface MethodologyItem {
  dimension: string;
  precobr: string;
  ibge: string;
  impact: 'alto' | 'médio' | 'baixo';
}

const METHODOLOGY: MethodologyItem[] = [
  {
    dimension: 'Fonte de preços',
    precobr: 'Varredura automatizada dos sites das redes varejistas (cesta básica DIEESE)',
    ibge: 'Pesquisa de campo mensal em estabelecimentos selecionados (IPCA)',
    impact: 'alto',
  },
  {
    dimension: 'Preço em R$ de referência',
    precobr: 'Média entre redes do menor preço do item em cada rede (coleta da cesta básica)',
    ibge: 'O IPCA publica variações percentuais e pesos, não preços em R$; a referência em R$ é digitada por um administrador e exige fonte',
    impact: 'alto',
  },
  {
    dimension: 'Frequência de coleta',
    precobr: 'Diária (varredura automatizada; a cesta básica tem coleta própria)',
    ibge: 'Mensal (coleta manual em pontos fixos)',
    impact: 'alto',
  },
  {
    dimension: 'Cobertura geográfica',
    precobr: 'Redes com presença nacional + regionais (Nordeste foco)',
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
    dimension: 'Impostos e margens',
    precobr: 'Preço final ao consumidor (com ICMS, PIS/COFINS)',
    ibge: 'Preço ao consumidor final (inclui tributos)',
    impact: 'baixo',
  },
];

const IMPACT_COLORS: Record<string, string> = {
  alto: 'text-danger bg-danger/10',
  médio: 'text-warning bg-warning/10',
  baixo: 'text-success bg-success/10',
};

export default function MethodologyPanel() {
  const [expanded, setExpanded] = useState(false);

  const visibleItems = expanded ? METHODOLOGY : METHODOLOGY.slice(0, 5);

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BookOpen size={15} className="text-primary" />
          <div>
            <h2 className="section-header">Diferenças Metodológicas</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Por que PrecoBR e IBGE divergem — impacto em cada dimensão
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-danger inline-block" /> Alto impacto
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-warning inline-block" /> Médio
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-success inline-block" /> Baixo
            </span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th
                scope="col"
                className="text-left px-5 py-3 font-medium text-muted-foreground whitespace-nowrap w-40"
              >
                Dimensão
              </th>
              <th
                scope="col"
                className="text-left px-3 py-3 font-medium text-primary whitespace-nowrap"
              >
                PrecoBR
              </th>
              <th
                scope="col"
                className="text-left px-3 py-3 font-medium text-muted-foreground whitespace-nowrap"
              >
                IBGE / IPCA
              </th>
              <th
                scope="col"
                className="text-center px-5 py-3 font-medium text-muted-foreground whitespace-nowrap w-28"
              >
                Impacto
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleItems.map((item, idx) => (
              <tr
                key={item.dimension}
                className={`border-b border-border/50 ${idx % 2 === 0 ? '' : 'bg-muted/20'} hover:bg-muted/40 transition-colors`}
              >
                <td className="px-5 py-3">
                  <span className="font-semibold text-foreground text-xs">{item.dimension}</span>
                </td>
                <td className="px-3 py-3 text-xs text-foreground max-w-xs">{item.precobr}</td>
                <td className="px-3 py-3 text-xs text-muted-foreground max-w-xs">{item.ibge}</td>
                <td className="px-5 py-3 text-center">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${IMPACT_COLORS[item.impact]}`}
                  >
                    {item.impact}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-5 py-3 border-t border-border">
        <button
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
        >
          {expanded ? (
            <>
              <ChevronUp size={13} /> Mostrar menos
            </>
          ) : (
            <>
              <ChevronDown size={13} /> Ver todas as {METHODOLOGY.length} dimensões
            </>
          )}
        </button>
      </div>

      {/* Summary note */}
      <div className="px-5 py-4 bg-muted/20 border-t border-border">
        <p className="text-xs text-muted-foreground leading-relaxed">
          <strong className="text-foreground">Nota metodológica:</strong> A diferença entre o
          PrecoBR e o IBGE/IPCA varia conforme o período, o estrato e a categoria; os valores
          medidos estão na tabela e no gráfico desta página. As causas mais comuns são a frequência
          de coleta (diária/semanal no PrecoBR, mensal no IBGE), a cesta de produtos e as redes
          cobertas, os pesos de cada item e a ausência de ajuste de qualidade (hedônico) no PrecoBR.
        </p>
      </div>
    </div>
  );
}

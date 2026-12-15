'use client';

import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface GeoRegionMapProps {
  selectedState: string;
  onStateSelect: (state: string) => void;
  refreshKey: number;
}

interface RpcRow {
  chain_id: string;
  nome: string;
  cor: string | null;
  itens: number;
  indice: number | null;
  variacao_7d: number | null;
}

interface ChainData {
  id: string;
  name: string;
  shortName: string;
  itemsCompared: number;
  priceIndex: number | null;
  weeklyChange: number | null;
  color: string;
}

function getIndexColor(index: number): string {
  if (index >= 1.15) return 'text-danger';
  if (index >= 1.05) return 'text-warning';
  if (index <= 0.9) return 'text-success';
  return 'text-foreground';
}

function getIndexBar(index: number): string {
  if (index >= 1.15) return 'bg-danger';
  if (index >= 1.05) return 'bg-warning';
  if (index <= 0.9) return 'bg-success';
  return 'bg-primary';
}

export default function GeoRegionMap({
  selectedState,
  onStateSelect,
  refreshKey,
}: GeoRegionMapProps) {
  const [chains, setChains] = useState<ChainData[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setFailed(false);
      const supabase = createClient();
      // Nível de preço relativo: razão preço / mediana entre redes do MESMO item (EAN), média geométrica por rede.
      const { data, error } = await supabase.rpc('get_chain_price_level', { p_max_age_days: 3 });
      if (error) {
        console.info('GeoRegionMap error:', error.message);
        setFailed(true);
        setLoading(false);
        return;
      }
      const rows = ((data as { redes?: RpcRow[] } | null)?.redes ?? []).map((r) => ({
        id: r.chain_id,
        name: r.nome,
        shortName: r.nome,
        color: r.cor || '#6B7280',
        itemsCompared: Number(r.itens ?? 0),
        priceIndex: r.indice === null || r.indice === undefined ? null : Number(r.indice),
        weeklyChange:
          r.variacao_7d === null || r.variacao_7d === undefined ? null : Number(r.variacao_7d),
      }));
      setChains(rows);
      setLoading(false);
    }
    load();
  }, [refreshKey]);

  const filtered =
    selectedState === 'all'
      ? chains
      : chains.filter(
          (c) =>
            c.id === selectedState || c.name.toLowerCase().includes(selectedState.toLowerCase())
        );

  // sem fallback: estado/rede sem dado próprio mostra vazio, nunca a lista geral emprestada
  const displayed = filtered;

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-5 h-full flex flex-col"
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="h-4 bg-muted rounded w-40 animate-pulse" />
            <div className="h-3 bg-muted rounded w-28 mt-1 animate-pulse" />
          </div>
        </div>
        <div className="flex-1 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-16 bg-muted rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="card p-5 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="section-header">Índice de Preço por Rede</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Mesmos produtos em várias redes · base 1,00 = mediana entre redes
          </p>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto scrollbar-thin pr-1">
        {displayed.map((chain) => {
          const isSelected = selectedState === chain.id;
          const idx = chain.priceIndex;
          const barWidth =
            idx === null ? 0 : Math.min(100, Math.max(10, ((idx - 0.7) / 0.7) * 100));
          return (
            <button
              key={chain.id}
              onClick={() => onStateSelect(isSelected ? 'all' : chain.id)}
              className={`w-full text-left p-3 rounded-lg border transition-all duration-150 ${
                isSelected
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/30 hover:bg-muted/50'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: chain.color }}
                  />
                  <span className="text-sm font-bold text-foreground truncate max-w-[120px]">
                    {chain.shortName}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-sm font-bold tabular-nums ${idx === null ? 'text-muted-foreground' : getIndexColor(idx)}`}
                  >
                    {idx === null ? '—' : idx.toFixed(2).replace('.', ',')}
                  </span>
                  <ChevronRight size={13} className="text-muted-foreground" />
                </div>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${idx === null ? 'bg-muted' : getIndexBar(idx)}`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <span className="text-xs text-muted-foreground">
                  {idx === null
                    ? `${chain.itemsCompared} itens comparáveis (mínimo 30)`
                    : `${chain.itemsCompared} itens comparados`}
                </span>
                <span
                  className={`text-xs font-medium tabular-nums ${chain.weeklyChange === null ? 'text-muted-foreground' : chain.weeklyChange >= 0 ? 'text-danger' : 'text-success'}`}
                >
                  {chain.weeklyChange === null
                    ? 'sem variação'
                    : `${chain.weeklyChange >= 0 ? '+' : ''}${chain.weeklyChange.toFixed(2).replace('.', ',')}% sem.`}
                </span>
              </div>
            </button>
          );
        })}
        {displayed.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">
            {failed
              ? 'Não foi possível carregar o índice agora.'
              : 'Sem dados próprios para este filtro.'}
          </p>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-danger inline-block" /> Caro (&gt;1,15)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-warning inline-block" /> Acima (&gt;1,05)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-success inline-block" /> Barato (&lt;0,90)
          </span>
        </div>
      </div>
    </div>
  );
}

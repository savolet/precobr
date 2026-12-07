'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Package, RefreshCw } from 'lucide-react';

interface BasketItem {
  item_id: string;
  quantity_multiplier: number;
  sort_order: number;
  cesta_basica_items: {
    name: string;
    category: string;
    unit: string;
    quantity: number;
    description: string | null;
  };
}

interface ChainPrice {
  item_id: string;
  price: number;
}

interface Props {
  basketId: string;
  salaryTier: number;
  basketType: string;
}

const CATEGORY_COLORS: Record<string, string> = {
  Proteínas: 'bg-red-500/10 text-red-600',
  Laticínios: 'bg-blue-500/10 text-blue-600',
  'Grãos e Cereais': 'bg-yellow-500/10 text-yellow-700',
  'Farinhas e Misturas': 'bg-amber-500/10 text-amber-700',
  Hortifruti: 'bg-green-500/10 text-green-700',
  Panificação: 'bg-orange-500/10 text-orange-700',
  Bebidas: 'bg-purple-500/10 text-purple-700',
  'Açúcar e Adoçantes': 'bg-pink-500/10 text-pink-700',
  'Óleos e Gorduras': 'bg-teal-500/10 text-teal-700',
  Cereais: 'bg-yellow-500/10 text-yellow-700',
  Leguminosas: 'bg-lime-500/10 text-lime-700',
  Condimentos: 'bg-rose-500/10 text-rose-700',
};

export default function BasketProductList({ basketId, salaryTier, basketType }: Props) {
  const [items, setItems] = useState<BasketItem[]>([]);
  const [avgPrices, setAvgPrices] = useState<ChainPrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      const supabase = createClient();
      try {
        const [itemsRes, pricesRes] = await Promise.all([
          supabase
            .from('salary_basket_items')
            .select(
              'item_id, quantity_multiplier, sort_order, cesta_basica_items(name, category, unit, quantity, description)'
            )
            .eq('basket_id', basketId)
            .order('sort_order'),
          supabase.from('cesta_basica_chain_prices').select('item_id, price'),
        ]);

        if (itemsRes.error) throw new Error(itemsRes.error.message);
        if (pricesRes.error) throw new Error(pricesRes.error.message);

        setItems((itemsRes.data ?? []) as unknown as BasketItem[]);

        // Compute avg price per item across chains
        const priceMap: Record<string, number[]> = {};
        for (const p of pricesRes.data ?? []) {
          if (!priceMap[p.item_id]) priceMap[p.item_id] = [];
          priceMap[p.item_id].push(p.price);
        }
        const avgList: ChainPrice[] = Object.entries(priceMap).map(([item_id, prices]) => ({
          item_id,
          price: prices.reduce((a, b) => a + b, 0) / prices.length,
        }));
        setAvgPrices(avgList);
      } catch (e: unknown) {
        // Mensagem técnica do banco só no console; o usuário vê texto em português.
        console.error('[BasketProductList]', e);
        setError('Não foi possível carregar os dados agora. Tente atualizar a página.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [basketId]);

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-6 animate-pulse"
      >
        <div className="h-5 bg-muted rounded w-1/3 mb-4" />
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-12 bg-muted rounded" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="card p-6 flex items-center gap-3 text-danger">
        <RefreshCw size={16} />
        <span className="text-sm">Erro ao carregar produtos. {error}</span>
      </div>
    );
  }

  const extLabel = basketType === 'cesta' ? 'Padrão' : `+${basketType.replace('cesta-', '')}%`;

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center">
            <Package size={15} className="text-accent" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Composição da Cesta — {salaryTier} SM
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {items.length} produtos · Extensão: {extLabel}
            </p>
          </div>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-full bg-accent/10 text-accent font-semibold">
          {basketType === 'cesta' ? 'Cesta Básica' : `Cesta ${basketType.replace('cesta-', '+')}%`}
        </span>
      </div>

      <div className="divide-y divide-border">
        {items.map((item) => {
          const info = item.cesta_basica_items;
          const avgPrice = avgPrices.find((p) => p.item_id === item.item_id)?.price ?? 0;
          const adjustedQty = info.quantity * item.quantity_multiplier;
          const lineTotal = avgPrice * item.quantity_multiplier;
          const catColor = CATEGORY_COLORS[info.category] ?? 'bg-muted text-muted-foreground';

          return (
            <div
              key={item.item_id}
              className="px-5 py-3 flex items-center gap-3 hover:bg-muted/20 transition-colors"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-foreground truncate">{info.name}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded-md font-medium ${catColor}`}>
                    {info.category}
                  </span>
                </div>
                {info.description && (
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">
                    {info.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-4 flex-shrink-0">
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">Qtd.</div>
                  <div className="text-sm font-semibold tabular-nums text-foreground">
                    {adjustedQty % 1 === 0 ? adjustedQty.toFixed(0) : adjustedQty.toFixed(1)}{' '}
                    {info.unit}
                  </div>
                </div>
                <div className="text-right min-w-[72px]">
                  <div className="text-xs text-muted-foreground">Preço médio</div>
                  <div className="text-sm font-bold tabular-nums text-foreground">
                    R$ {lineTotal > 0 ? lineTotal.toFixed(2) : '—'}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {items.length === 0 && (
        <div className="p-8 text-center text-muted-foreground text-sm">
          Nenhum produto encontrado para esta cesta.
        </div>
      )}
    </div>
  );
}

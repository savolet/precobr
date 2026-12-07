'use client';

import React, { useEffect, useState } from 'react';
import { Filter } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface GeoFiltersProps {
  selectedState: string;
  onStateChange: (v: string) => void;
  selectedChain: string;
  onChainChange: (v: string) => void;
  selectedCategory: string;
  onCategoryChange: (v: string) => void;
}

interface ChainOption {
  value: string;
  label: string;
}

interface CategoryOption {
  value: string;
  label: string;
}

const DEFAULT_CATEGORIES: CategoryOption[] = [{ value: 'all', label: 'Todas as categorias' }];

export default function GeoFilters({
  selectedState,
  onStateChange,
  selectedChain,
  onChainChange,
  selectedCategory,
  onCategoryChange,
}: GeoFiltersProps) {
  const [chains, setChains] = useState<ChainOption[]>([{ value: 'all', label: 'Todas as redes' }]);
  const [categories, setCategories] = useState<CategoryOption[]>(DEFAULT_CATEGORIES);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const supabase = createClient();

      const [chainsRes, categoriesRes] = await Promise.all([
        supabase
          .from('supermarket_chains')
          .select('id, name, short_name')
          .eq('enabled', true)
          .order('name', { ascending: true }),
        supabase
          .from('products')
          .select('category')
          .not('category', 'is', null)
          .neq('product_status', 'archived')
          .range(0, 4999),
      ]);

      if (chainsRes.error || categoriesRes.error) {
        setLoadError(
          chainsRes.error?.message ?? categoriesRes.error?.message ?? 'Erro ao carregar filtros'
        );
      }

      if (chainsRes.data) {
        const chainOpts: ChainOption[] = [
          { value: 'all', label: 'Todas as redes' },
          ...chainsRes.data.map((c) => ({
            value: c.id,
            label: c.short_name || c.name,
          })),
        ];
        setChains(chainOpts);
      }

      if (categoriesRes.data) {
        const uniqueCats: string[] = Array.from(
          new Set<string>(
            categoriesRes.data
              .map((p) => (p.category as string | null)?.trim())
              .filter((c): c is string => !!c)
          )
        ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        const catOpts: CategoryOption[] = [
          { value: 'all', label: 'Todas as categorias' },
          ...uniqueCats.map((cat) => ({ value: cat, label: cat })),
        ];
        setCategories(catOpts);
      }
    }
    load();
  }, []);

  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <Filter size={15} className="text-muted-foreground" />
        <span className="text-sm font-semibold text-foreground">Filtros</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="geo-filtro-rede" className="metric-label mb-1 block">
            Rede Supermercadista
          </label>
          <select
            id="geo-filtro-rede"
            value={selectedChain}
            onChange={(e) => onChainChange(e.target.value)}
            className="input-base"
          >
            {chains.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="geo-filtro-categoria" className="metric-label mb-1 block">
            Categoria de Produto
          </label>
          <select
            id="geo-filtro-categoria"
            value={selectedCategory}
            onChange={(e) => onCategoryChange(e.target.value)}
            className="input-base"
          >
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="components-visualizacao" className="metric-label mb-1 block">
            Visualização
          </label>
          <select
            id="components-visualizacao"
            value={selectedState}
            onChange={(e) => onStateChange(e.target.value)}
            className="input-base"
          >
            <option value="all">Todas as redes</option>
          </select>
        </div>
      </div>
      {loadError && (
        <p role="alert" className="text-xs text-danger mt-2">
          Não foi possível carregar todos os filtros: {loadError}
        </p>
      )}
    </div>
  );
}

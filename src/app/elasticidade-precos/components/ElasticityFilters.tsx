'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

interface Props {
  selectedCategory: string;
  onCategoryChange: (v: string) => void;
  selectedChain: string;
  onChainChange: (v: string) => void;
}

export default function ElasticityFilters({
  selectedCategory,
  onCategoryChange,
  selectedChain,
  onChainChange,
}: Props) {
  const supabase = createClient();
  const [categories, setCategories] = useState<string[]>([]);
  const [chains, setChains] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    async function load() {
      const [catRes, chainRes] = await Promise.all([
        supabase.from('products').select('category').not('category', 'is', null).limit(500),
        supabase.from('supermarket_chains').select('id, name').eq('enabled', true).order('name'),
      ]);
      const cats = Array.from(
        new Set((catRes.data ?? []).map((r) => r.category).filter(Boolean))
      ) as string[];
      setCategories(cats.sort());
      setChains(chainRes.data ?? []);
    }
    load();
  }, [supabase]);

  return (
    <div className="card p-4 flex items-center gap-4 flex-wrap">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
          Categoria:
        </span>
        <select
          aria-label="Categoria"
          value={selectedCategory}
          onChange={(e) => onCategoryChange(e.target.value)}
          className="text-xs bg-muted border-0 rounded-lg px-3 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="all">Todas</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">Rede:</span>
        <select
          aria-label="Rede"
          value={selectedChain}
          onChange={(e) => onChainChange(e.target.value)}
          className="text-xs bg-muted border-0 rounded-lg px-3 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="all">Todas</option>
          {chains.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

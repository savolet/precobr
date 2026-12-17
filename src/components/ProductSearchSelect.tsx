'use client';

import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export interface PickedProduct {
  id: string;
  name: string;
}

interface Props {
  /** produto escolhido (null = nenhum) */
  value: PickedProduct | null;
  onChange: (p: PickedProduct | null) => void;
  label?: string;
  id?: string;
}

/**
 * Escolha de produto por busca no catálogo inteiro (função search_products: todas as palavras,
 * sem acento, por relevância). Substitui os <select> com os 200 primeiros produtos em ordem alfabética.
 */
export default function ProductSearchSelect({ value, onChange, label = 'Produto', id }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickedProduct[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      setSearching(true);
      const supabase = createClient();
      const { data } = await supabase.rpc('search_products', {
        p_query: q,
        p_limit: 10,
        p_with_ean: false,
      });
      if (!alive) return;
      setResults((data ?? []) as PickedProduct[]);
      setSearching(false);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm bg-background border border-border rounded-lg">
        <span className="truncate text-foreground">{value.name}</span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-muted-foreground hover:text-foreground shrink-0"
          aria-label={`Trocar ${label.toLowerCase()}`}
        >
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search
        size={14}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        id={id}
        type="text"
        aria-label={`Buscar ${label.toLowerCase()}`}
        placeholder="Digite parte do nome (mín. 2 letras)..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full pl-9 pr-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
      />
      {query.trim().length >= 2 && (
        <div className="mt-1 rounded-lg border border-border bg-background divide-y divide-border max-h-56 overflow-auto">
          {searching && <p className="px-3 py-2 text-xs text-muted-foreground">Buscando…</p>}
          {!searching && results.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">Nenhum produto encontrado.</p>
          )}
          {results.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => {
                onChange({ id: p.id, name: p.name });
                setQuery('');
                setResults([]);
              }}
              className="block w-full text-left px-3 py-2 text-sm hover:bg-muted/40"
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

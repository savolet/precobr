'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Plus, Trash2, ShoppingCart, ArrowRight, RotateCcw, Search, Package } from 'lucide-react';
import { ShoppingListItem } from '../page';

interface CatalogItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
}

interface Props {
  onOptimize: (list: ShoppingListItem[]) => void;
  onReset: () => void;
  submitted: boolean;
  currentList: ShoppingListItem[];
}

const CATEGORY_COLORS: Record<string, string> = {
  Carnes: 'bg-red-500/10 text-red-600 border-red-200',
  Laticínios: 'bg-yellow-500/10 text-yellow-600 border-yellow-200',
  Grãos: 'bg-amber-500/10 text-amber-600 border-amber-200',
  Óleos: 'bg-orange-500/10 text-orange-600 border-orange-200',
  Legumes: 'bg-green-500/10 text-green-600 border-green-200',
  Frutas: 'bg-pink-500/10 text-pink-600 border-pink-200',
  Padaria: 'bg-stone-500/10 text-stone-600 border-stone-200',
  Bebidas: 'bg-blue-500/10 text-blue-600 border-blue-200',
};

function getCategoryStyle(cat: string) {
  return CATEGORY_COLORS[cat] ?? 'bg-muted text-muted-foreground border-border';
}

export default function ShoppingListInput({ onOptimize, onReset, submitted, currentList }: Props) {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [list, setList] = useState<ShoppingListItem[]>(currentList);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadCatalog() {
      const supabase = createClient();
      const { data } = await supabase
        .from('cesta_basica_items')
        .select('id, name, category, unit, quantity')
        .order('category')
        .order('name');
      setCatalog(data ?? []);
      setLoadingCatalog(false);
    }
    loadCatalog();
  }, []);

  const filteredCatalog = catalog.filter((item) => {
    const q = searchQuery.toLowerCase();
    return item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
  });

  const isInList = useCallback((itemId: string) => list.some((l) => l.itemId === itemId), [list]);

  function addItem(item: CatalogItem) {
    if (isInList(item.id)) return;
    setList((prev) => [
      ...prev,
      {
        itemId: item.id,
        name: item.name,
        category: item.category,
        unit: item.unit,
        quantity: item.quantity ?? 1,
      },
    ]);
    setError('');
  }

  function removeItem(itemId: string) {
    setList((prev) => prev.filter((l) => l.itemId !== itemId));
  }

  function updateQty(itemId: string, delta: number) {
    setList((prev) =>
      prev.map((l) =>
        l.itemId === itemId
          ? { ...l, quantity: Math.max(0.5, Math.round((l.quantity + delta) * 2) / 2) }
          : l
      )
    );
  }

  function handleOptimize() {
    if (list.length === 0) {
      setError('Adicione pelo menos 1 item à lista antes de otimizar.');
      return;
    }
    setError('');
    onOptimize(list);
  }

  function handleReset() {
    setList([]);
    setError('');
    onReset();
  }

  const categories = Array.from(new Set(catalog.map((c) => c.category))).sort();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Left: catalog picker */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2">
          <Package size={15} className="text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Catálogo de Itens</h2>
          <span className="ml-auto text-xs text-muted-foreground">
            {catalog.length} itens disponíveis
          </span>
        </div>

        <div className="p-4">
          {/* Search */}
          <div className="relative mb-3">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar item ou categoria..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>

          {loadingCatalog ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-10 bg-muted rounded-lg animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {categories
                .filter((cat) => filteredCatalog.some((i) => i.category === cat))
                .map((cat) => (
                  <div key={cat}>
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 px-1">
                      {cat}
                    </div>
                    <div className="space-y-1">
                      {filteredCatalog
                        .filter((i) => i.category === cat)
                        .map((item) => {
                          const inList = isInList(item.id);
                          return (
                            <button
                              key={item.id}
                              onClick={() => addItem(item)}
                              disabled={inList || submitted}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-all ${
                                inList
                                  ? 'bg-success/10 border border-success/30 cursor-default'
                                  : submitted
                                    ? 'bg-muted/30 border border-border opacity-50 cursor-not-allowed'
                                    : 'bg-muted/20 border border-border hover:bg-muted/50 hover:border-accent/40'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-medium text-foreground truncate">
                                  {item.name}
                                </span>
                                <span
                                  className={`text-xs px-1.5 py-0.5 rounded-full border shrink-0 ${getCategoryStyle(item.category)}`}
                                >
                                  {item.unit}
                                </span>
                              </div>
                              {inList ? (
                                <span className="text-xs text-success font-semibold shrink-0">
                                  ✓ Adicionado
                                </span>
                              ) : (
                                <Plus size={14} className="text-accent shrink-0" />
                              )}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                ))}
              {filteredCatalog.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-6">
                  Nenhum item encontrado.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: current list */}
      <div className="card overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2">
          <ShoppingCart size={15} className="text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Minha Lista de Compras</h2>
          <span className="ml-auto text-xs text-muted-foreground">
            {list.length} {list.length === 1 ? 'item' : 'itens'}
          </span>
        </div>

        <div className="flex-1 p-4 flex flex-col">
          {list.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
                <ShoppingCart size={20} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground mb-1">Lista vazia</p>
              <p className="text-xs text-muted-foreground">
                Selecione itens do catálogo ao lado para começar
              </p>
            </div>
          ) : (
            <div className="flex-1 space-y-2 max-h-72 overflow-y-auto pr-1 mb-4">
              {list.map((item) => (
                <div
                  key={item.itemId}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-muted/20 border border-border"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-foreground truncate">{item.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.category} · {item.unit}
                    </div>
                  </div>

                  {/* Quantity controls */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => updateQty(item.itemId, -0.5)}
                      disabled={submitted}
                      className="w-6 h-6 rounded-md bg-muted hover:bg-muted/80 flex items-center justify-center text-foreground font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      −
                    </button>
                    <span className="text-sm font-semibold tabular-nums w-8 text-center text-foreground">
                      {item.quantity % 1 === 0 ? item.quantity : item.quantity.toFixed(1)}
                    </span>
                    <button
                      onClick={() => updateQty(item.itemId, 0.5)}
                      disabled={submitted}
                      className="w-6 h-6 rounded-md bg-muted hover:bg-muted/80 flex items-center justify-center text-foreground font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      +
                    </button>
                  </div>

                  <button
                    onClick={() => removeItem(item.itemId)}
                    disabled={submitted}
                    className="w-7 h-7 rounded-lg hover:bg-danger/10 flex items-center justify-center text-muted-foreground hover:text-danger transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {error && <p className="text-xs text-danger mb-3 px-1">{error}</p>}

          <div className="flex gap-2 mt-auto">
            {!submitted ? (
              <button
                onClick={handleOptimize}
                disabled={list.length === 0}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-accent text-white font-semibold text-sm hover:bg-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Zap size={14} />
                Encontrar Melhor Preço
                <ArrowRight size={13} />
              </button>
            ) : (
              <button
                onClick={handleReset}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-muted text-foreground font-semibold text-sm hover:bg-muted/80 transition-colors"
              >
                <RotateCcw size={14} />
                Nova Lista
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Zap({ size, className }: { size: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

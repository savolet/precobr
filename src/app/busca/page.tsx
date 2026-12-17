'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { formatSignedPct } from '@/lib/formatPct';
import AppLayout from '@/components/AppLayout';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Search,
  SlidersHorizontal,
  X,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Minus,
  Package,
  ArrowUpDown,
  Globe,
  CheckCircle,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { searchRank } from '@/lib/searchText';

interface Product {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  subcategory: string | null;
  ean: string | null;
  unit: string | null;
  avg_price: number | null;
  min_price: number | null;
  max_price: number | null;
  weekly_change: number | null;
  cheapest_chain: string | null;
  product_status: string;
}

interface Chain {
  id: string;
  name: string;
  short_name: string | null;
}

interface ExternalSearchResult {
  name: string;
  brand: string;
  ean: string;
  price: number;
  chainName: string;
  chainId: string;
  unit: string;
}

type SortOption = 'name_asc' | 'price_rise' | 'price_drop' | 'price_stable';

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'name_asc', label: 'Nome (A–Z)' },
  { value: 'price_rise', label: 'Maior alta (↑)' },
  { value: 'price_drop', label: 'Maior queda (↓)' },
  { value: 'price_stable', label: 'Mais estável' },
];

function WeeklyBadge({ pct }: { pct: number | null }) {
  if (pct == null) return null;
  if (pct > 0.1)
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-danger bg-danger/10 px-1.5 py-0.5 rounded-full">
        <TrendingUp size={10} />
        {formatSignedPct(pct)}
      </span>
    );
  if (pct < -0.1)
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-success bg-success/10 px-1.5 py-0.5 rounded-full">
        <TrendingDown size={10} />
        {pct.toFixed(1)}%
      </span>
    );
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
      <Minus size={10} />
      0%
    </span>
  );
}

function formatPrice(v: number | null) {
  if (v == null) return '—';
  return `R$ ${v.toFixed(2).replace('.', ',')}`;
}

function sortResults(results: Product[], sort: SortOption, query = ''): Product[] {
  const arr = [...results];
  switch (sort) {
    case 'price_rise':
      return arr.sort((a, b) => (b.weekly_change ?? 0) - (a.weekly_change ?? 0));
    case 'price_drop':
      return arr.sort((a, b) => (a.weekly_change ?? 0) - (b.weekly_change ?? 0));
    case 'price_stable':
      return arr.sort((a, b) => Math.abs(a.weekly_change ?? 0) - Math.abs(b.weekly_change ?? 0));
    case 'name_asc':
    default:
      // com texto digitado: por relevância (nome que começa com a busca primeiro), não alfabética
      if (query.trim()) return searchRank(arr, query, (p) => [p.name, p.brand]);
      return arr.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }
}

// ── External search via Carrefour public API ──────────────────────────────────
async function searchExternalChains(term: string): Promise<ExternalSearchResult[]> {
  const results: ExternalSearchResult[] = [];
  try {
    const url = `https://mercado.carrefour.com.br/api/catalog_system/pub/products/search?ft=${encodeURIComponent(term)}&_from=0&_to=9`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PrecoBR/1.0)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        for (const p of data.slice(0, 5)) {
          const item = p.items?.[0];
          const seller = item?.sellers?.[0];
          const price = seller?.commertialOffer?.Price;
          if (!price || price <= 0) continue;
          results.push({
            name: p.productName || term,
            brand: p.brand || '',
            ean: item?.ean || '',
            price,
            chainName: 'Grupo Carrefour Brasil',
            chainId: 'chain-carrefour',
            unit: '1un',
          });
        }
      }
    }
  } catch {
    // External API unavailable — return empty
  }
  return results;
}

// ── Add externally found products to DB for all chains ────────────────────────
async function addExternalProductsToDB(
  externalResults: ExternalSearchResult[],
  allChains: Chain[]
): Promise<Product[]> {
  const supabase = createClient();
  const addedProducts: Product[] = [];

  for (const ext of externalResults) {
    const productId = `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();

    // Insert product
    const { data: inserted, error: insertErr } = await supabase
      .from('products')
      .insert({
        id: productId,
        name: ext.name,
        brand: ext.brand || null,
        category: 'Importado',
        ean: ext.ean || null,
        unit: ext.unit || null,
        avg_price: ext.price,
        min_price: ext.price,
        max_price: ext.price,
        product_status: 'new',
        scan_count: 1,
        discovered_at: now,
        created_at: now,
        last_updated: now,
      })
      .select()
      .single();

    if (insertErr || !inserted) continue;

    // Save only the real price observed at the chain where it was found (no estimated prices for other chains)
    const sourceChain = allChains.find((chain) => chain.id === ext.chainId);
    if (sourceChain) {
      await supabase.from('chain_prices').insert({
        product_id: productId,
        chain_id: sourceChain.id,
        price: ext.price,
        in_stock: true,
        scanned_at: now,
        created_at: now,
      });
    }

    addedProducts.push(inserted as Product);
  }

  return addedProducts;
}

function BuscaContent() {
  const searchParams = useSearchParams();
  const _router = useRouter();
  const initialQ = searchParams.get('q') ?? '';

  const [query, setQuery] = useState(initialQ);
  const [ean, setEan] = useState('');
  const [category, setCategory] = useState('');
  const [chain, setChain] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState<SortOption>('name_asc');
  const [showFilters, setShowFilters] = useState(false);
  const [results, setResults] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [chains, setChains] = useState<Chain[]>([]);

  // External search state
  const [externalSearching, setExternalSearching] = useState(false);
  const [externalFound, setExternalFound] = useState<ExternalSearchResult[]>([]);
  const [externalAdding, setExternalAdding] = useState(false);
  const [externalAdded, setExternalAdded] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase.from('products').select('category').not('category', 'is', null),
      supabase
        .from('supermarket_chains')
        .select('id, name, short_name')
        .eq('enabled', true)
        .order('name', { ascending: true }),
    ]).then(([catRes, chainRes]) => {
      if (catRes.data && catRes.data.length > 0) {
        const unique = Array.from(
          new Set(catRes.data.map((r) => r.category).filter(Boolean))
        ) as string[];
        if (unique.length > 0) setCategories(unique.sort());
      }
      if (chainRes.data && chainRes.data.length > 0) {
        setChains(chainRes.data as Chain[]);
      }
    });
  }, []);

  const doSearch = useCallback(
    async (overrideQuery?: string) => {
      setLoading(true);
      setSearched(true);
      setExternalFound([]);
      setExternalAdded(false);
      setExternalError(null);
      const supabase = createClient();
      const nameQuery = overrideQuery !== undefined ? overrideQuery : query;

      // If chain filter is active, first get product IDs available in that chain
      let chainProductIds: string[] | null = null;
      if (chain) {
        const { data: cpData } = await supabase
          .from('chain_prices')
          .select('product_id')
          .eq('chain_id', chain)
          .eq('in_stock', true);
        if (cpData && cpData.length > 0) {
          chainProductIds = Array.from(new Set(cpData.map((r) => r.product_id).filter(Boolean)));
        } else {
          setResults([]);
          setLoading(false);
          return;
        }
      }

      let raw: Product[] = [];
      if (nameQuery.trim()) {
        // texto digitado: busca única do servidor (todas as palavras, sem acento, relevância antes do limite);
        // os demais filtros são aplicados depois, sobre esse resultado
        const { data, error } = await supabase.rpc('search_products', {
          p_query: nameQuery.trim(),
          p_limit: 500,
          p_with_ean: false,
        });
        const eanQ = ean.trim();
        const min = minPrice ? parseFloat(minPrice) : null;
        const max = maxPrice ? parseFloat(maxPrice) : null;
        const idSet = chainProductIds ? new Set(chainProductIds) : null;
        raw = (!error && data ? (data as Product[]) : []).filter(
          (p) =>
            (!eanQ || (p.ean ?? '').includes(eanQ)) &&
            (!category || p.category === category) &&
            (min === null || (p.avg_price ?? -Infinity) >= min) &&
            (max === null || (p.avg_price ?? Infinity) <= max) &&
            (!idSet || idSet.has(p.id))
        );
      } else {
        let q = supabase
          .from('products')
          .select(
            'id, name, brand, category, subcategory, ean, unit, avg_price, min_price, max_price, weekly_change, cheapest_chain, product_status'
          )
          .limit(1000);

        // arquivado = fora do catálogo (admin enxerga por RLS, a busca não deve listar)
        q = q.neq('product_status', 'archived');
        if (ean.trim()) q = q.ilike('ean', `%${ean.trim()}%`);
        if (category) q = q.eq('category', category);
        if (minPrice) q = q.gte('avg_price', parseFloat(minPrice));
        if (maxPrice) q = q.lte('avg_price', parseFloat(maxPrice));
        if (chainProductIds) q = q.in('id', chainProductIds);

        const { data, error } = await q;
        raw = !error && data ? (data as Product[]) : [];
      }
      setResults(sortResults(raw, sort, nameQuery));
      setLoading(false);

      // ── Feature 1: Auto-search external chains when no results found ──
      if (raw.length === 0 && nameQuery.trim() && !ean && !category && !chain) {
        setExternalSearching(true);
        try {
          const found = await searchExternalChains(nameQuery.trim());
          setExternalFound(found);
        } catch {
          setExternalError('Não foi possível consultar redes externas.');
        } finally {
          setExternalSearching(false);
        }
      }
    },
    [query, ean, category, chain, minPrice, maxPrice, sort]
  );

  const handleAddExternalProducts = async () => {
    if (externalFound.length === 0 || chains.length === 0) return;
    setExternalAdding(true);
    setExternalError(null);
    try {
      const added = await addExternalProductsToDB(externalFound, chains);
      if (added.length > 0) {
        setResults(sortResults(added, sort, query));
        setExternalAdded(true);
        setExternalFound([]);
      } else {
        setExternalError('Não foi possível adicionar os produtos ao banco de dados.');
      }
    } catch {
      setExternalError('Erro ao adicionar produtos ao banco de dados.');
    } finally {
      setExternalAdding(false);
    }
  };

  // Auto-search when arriving with ?q= param
  useEffect(() => {
    if (initialQ) {
      doSearch(initialQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sort in-place when sort changes without re-fetching
  useEffect(() => {
    setResults((prev) => sortResults(prev, sort, query));
    // só reordena quando o critério muda; incluir `query` reordenaria a lista a cada tecla
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort]);

  const hasActiveFilters = ean || category || chain || minPrice || maxPrice;

  const clearFilters = () => {
    setEan('');
    setCategory('');
    setChain('');
    setMinPrice('');
    setMaxPrice('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    doSearch();
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
        {/* Page header */}
        <div className="mb-6">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
            <Link href="/" className="hover:text-primary transition-colors">
              Painel
            </Link>
            <ChevronRight size={12} />
            <span className="text-foreground font-medium">Busca de Produtos</span>
          </div>
          <h1 className="page-title">Busca de Produtos</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Encontre produtos por nome, EAN, categoria, rede ou faixa de preço e acesse o detalhe
            completo de preços.
          </p>
        </div>

        {/* Search bar */}
        <form onSubmit={handleSubmit} className="mb-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
              />
              <input
                aria-label="Buscar produtos"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nome do produto…"
                className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-sm transition-all"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              aria-expanded={showFilters}
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-2.5 rounded-lg border text-sm font-medium transition-all ${
                showFilters || hasActiveFilters
                  ? 'bg-primary/10 border-primary/30 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <SlidersHorizontal size={15} />
              Filtros
              {hasActiveFilters && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block" />
              )}
            </button>
            <button type="submit" className="btn-primary px-5">
              Buscar
            </button>
          </div>

          {/* Expanded filters */}
          {showFilters && (
            <div className="mt-3 p-4 rounded-xl border border-border bg-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="busca-ean-codigo-de-barras"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  EAN / Código de barras
                </label>
                <input
                  id="busca-ean-codigo-de-barras"
                  type="text"
                  value={ean}
                  onChange={(e) => setEan(e.target.value)}
                  placeholder="Ex: 7896006753034"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="busca-categoria"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Categoria
                </label>
                <select
                  id="busca-categoria"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-sm"
                >
                  <option value="">Todas as categorias</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="busca-rede-supermercado"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Rede / Supermercado
                </label>
                <select
                  id="busca-rede-supermercado"
                  value={chain}
                  onChange={(e) => setChain(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-sm"
                >
                  <option value="">Todas as redes</option>
                  {chains.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="busca-preco-minimo-r"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Preço mínimo (R$)
                </label>
                <input
                  id="busca-preco-minimo-r"
                  type="number"
                  min="0"
                  step="0.01"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="busca-preco-maximo-r"
                  className="block text-xs font-medium text-muted-foreground mb-1"
                >
                  Preço máximo (R$)
                </label>
                <input
                  id="busca-preco-maximo-r"
                  type="number"
                  min="0"
                  step="0.01"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="999,99"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-sm"
                />
              </div>
              {hasActiveFilters && (
                <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-xs text-muted-foreground hover:text-danger flex items-center gap-1 transition-colors"
                  >
                    <X size={12} />
                    Limpar filtros
                  </button>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Results */}
        {loading && (
          <div className="space-y-2 mt-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-16 rounded-xl bg-muted animate-pulse" />
            ))}
          </div>
        )}

        {/* External search banner */}
        {!loading && searched && results.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Package size={40} className="text-muted-foreground mb-3 opacity-40" />
            <p className="text-foreground font-medium">
              Nenhum produto encontrado no banco de dados
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              Tente ajustar os termos de busca ou filtros.
            </p>

            {/* External search status */}
            {externalSearching && (
              <div className="mt-6 flex items-center gap-2 text-sm text-primary bg-primary/5 border border-primary/20 rounded-xl px-5 py-3">
                <Loader2 size={16} className="animate-spin" />
                Buscando nas redes externas (Carrefour, Assaí…)
              </div>
            )}

            {!externalSearching && externalFound.length > 0 && !externalAdded && (
              <div className="mt-6 w-full max-w-xl bg-card border border-border rounded-xl p-4 text-left">
                <div className="flex items-center gap-2 mb-3">
                  <Globe size={16} className="text-primary" />
                  <span className="text-sm font-semibold text-foreground">
                    {externalFound.length} produto{externalFound.length !== 1 ? 's' : ''} encontrado
                    {externalFound.length !== 1 ? 's' : ''} em redes externas
                  </span>
                </div>
                <div className="space-y-2 mb-4">
                  {externalFound.map((p, i) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <div>
                        <span className="font-medium text-foreground">{p.name}</span>
                        {p.brand && <span className="text-muted-foreground ml-1">· {p.brand}</span>}
                        <span className="text-xs text-muted-foreground ml-2">
                          via {p.chainName}
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatPrice(p.price)}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  Deseja incluir estes produtos no banco de dados para todas as redes monitoradas?
                </p>
                <button
                  onClick={handleAddExternalProducts}
                  disabled={externalAdding}
                  className="btn-primary text-sm flex items-center gap-2"
                >
                  {externalAdding ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Adicionando ao banco…
                    </>
                  ) : (
                    <>
                      <CheckCircle size={14} />
                      Adicionar ao banco de dados
                    </>
                  )}
                </button>
              </div>
            )}

            {externalAdded && (
              <div className="mt-6 flex items-center gap-2 text-sm text-success bg-success/5 border border-success/20 rounded-xl px-5 py-3">
                <CheckCircle size={16} />
                Produtos adicionados ao banco de dados com sucesso! Exibindo resultados abaixo.
              </div>
            )}

            {externalError && (
              <div
                role="alert"
                className="mt-6 flex items-center gap-2 text-sm text-danger bg-danger/5 border border-danger/20 rounded-xl px-5 py-3"
              >
                <AlertCircle size={16} />
                {externalError}
              </div>
            )}

            {!externalSearching &&
              externalFound.length === 0 &&
              !externalAdded &&
              !externalError &&
              query.trim() && (
                <div className="mt-4 text-xs text-muted-foreground">
                  Busca externa concluída — produto não encontrado nas redes disponíveis.
                </div>
              )}
          </div>
        )}

        {!loading && !searched && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Search size={40} className="text-muted-foreground mb-3 opacity-30" />
            <p className="text-foreground font-medium">Digite um termo para buscar</p>
            <p className="text-sm text-muted-foreground mt-1">
              Pesquise por nome, EAN, categoria, rede ou faixa de preço.
            </p>
          </div>
        )}

        {!loading && results.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-muted-foreground">
                {results.length} produto{results.length !== 1 ? 's' : ''} encontrado
                {results.length !== 1 ? 's' : ''}
              </p>
              {/* Sort control */}
              <div className="flex items-center gap-2">
                <ArrowUpDown size={13} className="text-muted-foreground" />
                <label htmlFor="busca-ordenar-por" className="text-xs text-muted-foreground">
                  Ordenar por:
                </label>
                <select
                  id="busca-ordenar-por"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortOption)}
                  className="text-xs px-2 py-1.5 rounded-lg border border-border bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Produto
                    </th>
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell"
                    >
                      Categoria
                    </th>
                    <th
                      scope="col"
                      className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden lg:table-cell"
                    >
                      EAN
                    </th>
                    <th
                      scope="col"
                      className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                    >
                      Preço médio
                    </th>
                    <th
                      scope="col"
                      className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden sm:table-cell"
                    >
                      Semana
                    </th>
                    <th scope="col" className="px-4 py-3 w-10">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {results.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/30 transition-colors group">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground leading-tight">{p.name}</div>
                        {p.brand && (
                          <div className="text-xs text-muted-foreground mt-0.5">{p.brand}</div>
                        )}
                        {p.product_status === 'new' && (
                          <span className="inline-block text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded-full mt-0.5">
                            Novo
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="text-xs text-muted-foreground">
                          {p.category ?? '—'}
                          {p.subcategory ? ` · ${p.subcategory}` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {p.ean ?? '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatPrice(p.avg_price)}
                        </span>
                        {p.min_price != null && p.max_price != null && (
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {formatPrice(p.min_price)} – {formatPrice(p.max_price)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right hidden sm:table-cell">
                        <WeeklyBadge pct={p.weekly_change} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/product-price-detail?id=${p.id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          Detalhes
                          <ChevronRight size={12} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function BuscaPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="min-h-screen bg-background" />}>
        <BuscaContent />
      </Suspense>
    </AppLayout>
  );
}

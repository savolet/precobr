'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Database, RefreshCw, Barcode, Store, Clock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// Meta de itens ativos no catálogo real (EAN válido GS1) antes de trocar o dashboard.
const CATALOG_TARGET = 2000;

const GROUP_LABELS: Record<string, string> = {
  mercearia: 'Mercearia',
  laticinios_frios: 'Laticínios e frios',
  bebidas: 'Bebidas',
  limpeza: 'Limpeza',
};

interface DiscoveryRun {
  id: number;
  started_at: string;
  finished_at: string | null;
  chain_id: string | null;
  category: string | null;
  items_seen: number;
  items_with_valid_ean: number;
  status: string | null;
}

interface CatalogStats {
  total: number;
  active: number;
  pricedItems: number;
  priceRows: number;
  lastPriceAt: string | null;
  byGroup: { key: string; count: number }[];
  runs: DiscoveryRun[];
}

function fmtNum(n: number): string {
  return n.toLocaleString('pt-BR');
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function CatalogoRealSection() {
  const [stats, setStats] = useState<CatalogStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const groupKeys = Object.keys(GROUP_LABELS);

      const [totalQ, activeQ, pricedQ, priceRowsQ, lastPriceQ, runsQ, ...groupQs] =
        await Promise.all([
          supabase.from('catalog_items').select('id', { count: 'exact', head: true }),
          supabase
            .from('catalog_items')
            .select('id', { count: 'exact', head: true })
            .eq('active', true),
          supabase
            .from('v_tracked_products')
            .select('id', { count: 'exact', head: true })
            .not('avg_price', 'is', null),
          supabase.from('catalog_prices').select('catalog_item_id', { count: 'exact', head: true }),
          supabase
            .from('catalog_prices')
            .select('scanned_at')
            .order('scanned_at', { ascending: false })
            .limit(1),
          supabase
            .from('catalog_discovery_runs')
            .select(
              'id, started_at, finished_at, chain_id, category, items_seen, items_with_valid_ean, status'
            )
            .order('started_at', { ascending: false })
            .limit(6),
          ...groupKeys.map((g) =>
            supabase
              .from('catalog_items')
              .select('id', { count: 'exact', head: true })
              .eq('active', true)
              .eq('category_group', g)
          ),
        ]);

      const firstError = [totalQ, activeQ, pricedQ, priceRowsQ, lastPriceQ, runsQ, ...groupQs].find(
        (q) => q.error
      )?.error;
      if (firstError) throw new Error(firstError.message);

      setStats({
        total: totalQ.count ?? 0,
        active: activeQ.count ?? 0,
        pricedItems: pricedQ.count ?? 0,
        priceRows: priceRowsQ.count ?? 0,
        lastPriceAt:
          (lastPriceQ.data?.[0] as { scanned_at?: string } | undefined)?.scanned_at ?? null,
        byGroup: groupKeys.map((key, i) => ({ key, count: groupQs[i].count ?? 0 })),
        runs: (runsQ.data as DiscoveryRun[] | null) ?? [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao carregar o catálogo real.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const progress = stats ? Math.min(100, Math.round((stats.active / CATALOG_TARGET) * 100)) : 0;

  return (
    <section
      className="mt-6 rounded-xl border border-border bg-card p-5"
      aria-labelledby="catalogo-real-title"
    >
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
            <Database size={18} className="text-primary" />
          </div>
          <div>
            <h2 id="catalogo-real-title" className="text-base font-bold text-foreground">
              Catálogo real
            </h2>
            <p className="text-xs text-muted-foreground">
              Produtos com EAN válido coletados nas redes · o dashboard ainda usa a tabela products
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Atualizar
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-danger">
          Não foi possível carregar o catálogo: {error}
        </p>
      )}

      {!error && !stats && loading && <p className="text-xs text-muted-foreground">Carregando…</p>}

      {stats && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Barcode size={13} /> Itens ativos
              </div>
              <p className="text-lg font-bold text-foreground tabular-nums">
                {fmtNum(stats.active)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                de {fmtNum(stats.total)} descobertos
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Store size={13} /> Com preço (7 dias)
              </div>
              <p className="text-lg font-bold text-foreground tabular-nums">
                {fmtNum(stats.pricedItems)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {fmtNum(stats.priceRows)} preços item × rede
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock size={13} /> Último preço
              </div>
              <p className="text-lg font-bold text-foreground tabular-nums">
                {fmtDateTime(stats.lastPriceAt)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {stats.lastPriceAt ? 'preço mais recente coletado' : 'nenhum preço coletado ainda'}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <div className="text-xs text-muted-foreground">Meta para trocar o dashboard</div>
              <p className="text-lg font-bold text-foreground tabular-nums">{progress}%</p>
              <div className="h-1.5 rounded-full bg-muted mt-1" aria-hidden="true">
                <div className="h-1.5 rounded-full bg-primary" style={{ width: `${progress}%` }} />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                {fmtNum(stats.active)} / {fmtNum(CATALOG_TARGET)} itens
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div>
              <h3 className="text-xs font-semibold text-foreground mb-2">Itens ativos por grupo</h3>
              <ul className="space-y-1.5">
                {stats.byGroup.map((g) => (
                  <li key={g.key} className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{GROUP_LABELS[g.key]}</span>
                    <span className="font-bold text-foreground tabular-nums">
                      {fmtNum(g.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-foreground mb-2">Últimas descobertas</h3>
              {stats.runs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhuma execução de descoberta registrada.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {stats.runs.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground truncate">
                        {fmtDateTime(r.started_at)} · {r.chain_id ?? 'todas'}
                        {r.category ? ` · ${r.category}` : ''}
                      </span>
                      <span className="font-medium text-foreground tabular-nums whitespace-nowrap">
                        {fmtNum(r.items_with_valid_ean)}/{fmtNum(r.items_seen)} EAN ·{' '}
                        {r.status ?? '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <p className="mt-4 text-[11px] text-muted-foreground">
            Trocar o dashboard para o catálogo real é decisão manual: use a view{' '}
            <code>v_tracked_products</code>. Reversão:
            <code> DROP VIEW IF EXISTS public.v_tracked_products;</code>
          </p>
        </>
      )}
    </section>
  );
}

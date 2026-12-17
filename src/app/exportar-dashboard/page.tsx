'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Download,
  FileText,
  BarChart3,
  TrendingUp,
  Package,
  RefreshCw,
  CheckCircle2,
  Loader2,
  FileDown,
  Calendar,
  Building2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { logAuditEvent } from '@/lib/auditLogger';
import { csvCell } from '@/lib/csv';

// ── Types ─────────────────────────────────────────────────────
interface ExportSection {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  rows?: number;
}

interface _KPISnapshot {
  avgPrice: number;
  weeklyInflation: number;
  monthlyInflation: number;
  annualInflation: number;
  totalProducts: number;
  newProductsThisWeek: number;
  activeChains: number;
  totalChains: number;
}

interface InflationRow {
  week_date: string;
  week_label: string | null;
  inflacao: number;
  ipca: number | null;
}

interface TopMoverRow {
  name: string;
  brand: string | null;
  category: string | null;
  ean: string | null;
  avg_price: number | null;
  min_price: number | null;
  max_price: number | null;
  weekly_change: number | null;
  monthly_change: number | null;
  yearly_change: number | null;
  price_spread: number | null;
  product_status: string | null;
}

interface ScanRow {
  run_date: string;
  run_time: string | null;
  products_found: number | null;
  new_products: number | null;
  price_changes: number | null;
  avg_inflation: number | null;
  run_status: string | null;
  chains_scanned: number | null;
}

// ── Helpers ───────────────────────────────────────────────────
function fmtBRL(v: number | null | undefined) {
  if (v == null) return '';
  return v.toFixed(2).replace('.', ',');
}

function fmtPct(v: number | null | undefined) {
  if (v == null) return '';
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
}

function _rowsToCSV(rows: Record<string, string>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const headerLine = headers.map((h) => `"${h}"`).join(';');
  const dataLines = rows.map((row) => headers.map((h) => csvCell(row[h] ?? '')).join(';'));
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

function downloadCSV(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getToday() {
  return new Date().toISOString().slice(0, 10);
}

// ── Section Card ──────────────────────────────────────────────
function SectionCard({
  section,
  selected,
  onToggle,
}: {
  section: ExportSection;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className={`w-full text-left p-4 rounded-xl border transition-all duration-150 ${
        selected
          ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
          : 'border-border bg-card hover:border-primary/30'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
            selected ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
          }`}
        >
          {section.icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-foreground">{section.label}</p>
            {selected && <CheckCircle2 size={13} className="text-primary flex-shrink-0" />}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{section.description}</p>
          {section.rows != null && (
            <p className="text-xs text-primary font-medium mt-1">
              {section.rows} registros disponíveis
            </p>
          )}
        </div>
      </div>
    </button>
  );
}

// ── Main Page ─────────────────────────────────────────────────
export default function ExportarDashboardPage() {
  const [selectedSections, setSelectedSections] = useState<Set<string>>(
    new Set(['kpis', 'inflation', 'top-movers', 'scan-history'])
  );
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(getToday);
  const [exporting, setExporting] = useState(false);
  const [lastExported, setLastExported] = useState<string | null>(null);

  // Row counts for display
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase.from('inflation_metrics').select('id', { count: 'exact', head: true }),
      supabase.from('products').select('id', { count: 'exact', head: true }),
      supabase.from('scan_runs').select('id', { count: 'exact', head: true }),
    ]).then(([inf, prod, scans]) => {
      setCounts({
        inflation: inf.count ?? 0,
        'top-movers': prod.count ?? 0,
        'scan-history': scans.count ?? 0,
      });
    });
  }, []);

  const sections: ExportSection[] = [
    {
      id: 'kpis',
      label: 'KPIs do Painel',
      description:
        'Indicadores principais: preço médio, inflação semanal/mensal/anual, produtos e redes',
      icon: <BarChart3 size={16} />,
    },
    {
      id: 'inflation',
      label: 'Tendência de Inflação',
      description: 'Série histórica semanal de inflação PrecoBR vs IPCA',
      icon: <TrendingUp size={16} />,
      rows: counts['inflation'],
    },
    {
      id: 'top-movers',
      label: 'Maiores Variações',
      description: 'Produtos com maiores variações de preço no período selecionado',
      icon: <Package size={16} />,
      rows: counts['top-movers'],
    },
    {
      id: 'scan-history',
      label: 'Histórico de Varreduras',
      description: 'Linha do tempo completa de todas as varreduras realizadas',
      icon: <RefreshCw size={16} />,
      rows: counts['scan-history'],
    },
  ];

  function toggleSection(id: string) {
    setSelectedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleExport() {
    if (selectedSections.size === 0) return;
    setExporting(true);

    try {
      const supabase = createClient();
      const lines: string[] = ['\uFEFF'];
      const timestamp = getToday();

      // KPIs
      if (selectedSections.has('kpis')) {
        const [pricesRes, inflRes, productsRes, chainsRes] = await Promise.all([
          supabase.from('chain_prices').select('price').eq('in_stock', true),
          supabase
            .from('inflation_metrics')
            .select('inflacao, ipca')
            .order('week_date', { ascending: false })
            .limit(52),
          supabase.from('products').select('id, weekly_change, product_status').limit(5000),
          supabase.from('supermarket_chains').select('id, enabled, scan_status'),
        ]);

        const prices = pricesRes.data ?? [];
        const inflRows = inflRes.data ?? [];
        const products = productsRes.data ?? [];
        const chains = chainsRes.data ?? [];

        const avgPrice =
          prices.length > 0 ? prices.reduce((s, p) => s + Number(p.price), 0) / prices.length : 0;
        // Weekly rates compound; the old code averaged them and labelled the result "% a.m." / "% a.a.".
        const compound = (rows: { inflacao: number }[]) =>
          (rows.reduce((acc, r) => acc * (1 + Number(r.inflacao) / 100), 1) - 1) * 100;
        const weeklyInfl = inflRows[0]?.inflacao ?? 0;
        const monthlyText =
          inflRows.length >= 4
            ? fmtPct(compound(inflRows.slice(0, 4)))
            : `Histórico insuficiente (${inflRows.length} semanas)`;
        const annualText =
          inflRows.length >= 52
            ? fmtPct(compound(inflRows.slice(0, 52)))
            : `Histórico insuficiente (${inflRows.length} de 52 semanas)`;
        const enabledChains = chains.filter((c) => c.enabled);
        const activeChains = enabledChains.filter((c) => c.scan_status !== 'error').length;

        lines.push('"=== KPIs DO PAINEL ==="');
        lines.push('"Indicador";"Valor";"Unidade"');
        lines.push(`"Preço Médio Nacional";"${fmtBRL(avgPrice)}";"R$"`);
        lines.push(`"Inflação Semanal";"${fmtPct(weeklyInfl)}";"% a.s."`);
        lines.push(`"Inflação Mensal (4 semanas compostas)";"${monthlyText}";"% a.m."`);
        lines.push(`"Inflação Anual (52 semanas compostas)";"${annualText}";"% a.a."`);
        lines.push(`"Total de Produtos";"${products.length}";"unidades"`);
        lines.push(`"Redes Ativas";"${activeChains} / ${enabledChains.length}";"redes"`);
        lines.push('');
      }

      // Inflation trend
      if (selectedSections.has('inflation')) {
        const { data } = await supabase
          .from('inflation_metrics')
          .select('week_date, week_label, inflacao, ipca')
          .gte('week_date', dateFrom)
          .lte('week_date', dateTo)
          .order('week_date', { ascending: true });

        const rows = (data ?? []) as InflationRow[];
        lines.push('"=== TENDÊNCIA DE INFLAÇÃO ==="');
        lines.push('"Semana";"Rótulo";"PrecoBR (%)";"IPCA (%)";"Diferença (pp)"');
        rows.forEach((r) => {
          const diff = r.ipca === null || r.ipca === undefined ? null : r.inflacao - r.ipca;
          lines.push(
            `"${r.week_date}";"${r.week_label ?? ''}";"${fmtPct(r.inflacao)}";"${r.ipca === null || r.ipca === undefined ? '' : fmtPct(r.ipca)}";"${diff === null ? '' : fmtPct(diff)}"`
          );
        });
        lines.push('');
      }

      // Top movers
      if (selectedSections.has('top-movers')) {
        const { data } = await supabase
          .from('products')
          .select(
            'name, brand, category, ean, avg_price, min_price, max_price, weekly_change, monthly_change, yearly_change, price_spread, product_status'
          )
          .neq('product_status', 'archived')
          .not('weekly_change', 'is', null)
          .order('weekly_change', { ascending: false })
          .limit(200);

        const rows = (data ?? []) as TopMoverRow[];
        lines.push('"=== MAIORES VARIAÇÕES DE PREÇO ==="');
        lines.push(
          '"Produto";"Marca";"Categoria";"EAN";"Preço Médio (R$)";"Preço Mín (R$)";"Preço Máx (R$)";"Var. Semanal (%)";"Var. Mensal (%)";"Var. Anual (%)";"Spread (%)";"Status"'
        );
        rows.forEach((p) => {
          lines.push(
            `"${p.name}";"${p.brand ?? ''}";"${p.category ?? ''}";"${p.ean ?? ''}";"${fmtBRL(p.avg_price)}";"${fmtBRL(p.min_price)}";"${fmtBRL(p.max_price)}";"${fmtPct(p.weekly_change)}";"${fmtPct(p.monthly_change)}";"${fmtPct(p.yearly_change)}";"${fmtPct(p.price_spread)}";"${p.product_status ?? ''}"`
          );
        });
        lines.push('');
      }

      // Scan history
      if (selectedSections.has('scan-history')) {
        const { data } = await supabase
          .from('scan_runs')
          .select(
            'run_date, run_time, chains_scanned, products_found, new_products, price_changes, avg_inflation, run_status'
          )
          .gte('run_date', dateFrom)
          .lte('run_date', dateTo)
          .order('run_date', { ascending: false });

        const rows = (data ?? []) as ScanRow[];
        lines.push('"=== HISTÓRICO DE VARREDURAS ==="');
        lines.push(
          '"Data";"Hora";"Redes";"Produtos";"Novos";"Mudanças de Preço";"Inflação Média (%)";"Status"'
        );
        rows.forEach((r) => {
          lines.push(
            `"${r.run_date}";"${r.run_time ?? ''}";"${r.chains_scanned ?? ''}";"${r.products_found ?? ''}";"${r.new_products ?? ''}";"${r.price_changes ?? ''}";"${fmtPct(r.avg_inflation)}";"${r.run_status ?? ''}"`
          );
        });
        lines.push('');
      }

      const csv = lines.join('\r\n');
      downloadCSV(csv, `precobr_dashboard_${timestamp}.csv`);
      setLastExported(new Date().toLocaleString('pt-BR'));

      await logAuditEvent({
        action: 'report_exported',
        entity_type: 'dashboard_export',
        details: { sections: Array.from(selectedSections), dateFrom, dateTo },
      });
    } catch (err) {
      console.error('Export error:', err);
    } finally {
      setExporting(false);
    }
  }

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="px-6 lg:px-8 xl:px-10 py-6 max-w-screen-lg mx-auto">
          {/* Header */}
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <FileDown size={16} className="text-primary" />
              </div>
              <h1 className="text-xl font-bold text-foreground">Exportar Dashboard</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Exporte dados do painel em CSV para análise externa. Selecione as seções e o período
              desejado.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: sections + date filter */}
            <div className="lg:col-span-2 flex flex-col gap-5">
              {/* Date range */}
              <div className="card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Calendar size={14} className="text-muted-foreground" />
                  <h2 className="text-sm font-semibold text-foreground">Período</h2>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="exportar-dashboard-de"
                      className="text-xs text-muted-foreground block mb-1"
                    >
                      De
                    </label>
                    <input
                      id="exportar-dashboard-de"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="exportar-dashboard-ate"
                      className="text-xs text-muted-foreground block mb-1"
                    >
                      Até
                    </label>
                    <input
                      id="exportar-dashboard-ate"
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                </div>
              </div>

              {/* Sections */}
              <div className="card p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">Seções a exportar</h2>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setSelectedSections(new Set(sections.map((s) => s.id)))}
                      className="text-xs text-primary hover:underline"
                    >
                      Todas
                    </button>
                    <span className="text-xs text-muted-foreground">·</span>
                    <button
                      onClick={() => setSelectedSections(new Set())}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      Nenhuma
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {sections.map((section) => (
                    <SectionCard
                      key={section.id}
                      section={section}
                      selected={selectedSections.has(section.id)}
                      onToggle={() => toggleSection(section.id)}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Right: export summary + button */}
            <div className="flex flex-col gap-4">
              <div className="card p-4 sticky top-6">
                <div className="flex items-center gap-2 mb-4">
                  <Download size={14} className="text-muted-foreground" />
                  <h2 className="text-sm font-semibold text-foreground">Resumo da exportação</h2>
                </div>

                <div className="flex flex-col gap-2 mb-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Formato</span>
                    <span className="font-semibold text-foreground">CSV (UTF-8)</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Separador</span>
                    <span className="font-semibold text-foreground">Ponto e vírgula (;)</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Seções</span>
                    <span className="font-semibold text-foreground">
                      {selectedSections.size} de {sections.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Período</span>
                    <span className="font-semibold text-foreground text-right">
                      {new Date(dateFrom).toLocaleDateString('pt-BR')} –{' '}
                      {new Date(dateTo).toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                </div>

                <div className="border-t border-border pt-3 mb-4">
                  <p className="text-xs text-muted-foreground">Seções selecionadas:</p>
                  <div className="flex flex-col gap-1 mt-2">
                    {sections.map((s) => (
                      <div key={s.id} className="flex items-center gap-2 text-xs">
                        <div
                          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${selectedSections.has(s.id) ? 'bg-primary' : 'bg-muted-foreground/30'}`}
                        />
                        <span
                          className={
                            selectedSections.has(s.id)
                              ? 'text-foreground'
                              : 'text-muted-foreground/50 line-through'
                          }
                        >
                          {s.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  onClick={handleExport}
                  disabled={exporting || selectedSections.size === 0}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {exporting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Exportando…
                    </>
                  ) : (
                    <>
                      <Download size={15} />
                      Exportar CSV
                    </>
                  )}
                </button>

                {lastExported && (
                  <div className="mt-3 flex items-center gap-1.5 text-xs text-success">
                    <CheckCircle2 size={12} />
                    <span>Exportado em {lastExported}</span>
                  </div>
                )}

                <p className="text-xs text-muted-foreground mt-3 text-center">
                  Compatível com Excel e Google Sheets
                </p>
              </div>

              {/* Info card */}
              <div className="card p-4 bg-primary/5 border-primary/20">
                <div className="flex items-start gap-2">
                  <Building2 size={14} className="text-primary mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-primary mb-1">Dados em tempo real</p>
                    <p className="text-xs text-muted-foreground">
                      Os dados são consultados diretamente do banco de dados no momento da
                      exportação, garantindo informações atualizadas.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}

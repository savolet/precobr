'use client';

import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import {
  FileDown,
  FileText,
  Filter,
  TrendingUp,
  BarChart3,
  ArrowUpDown,
  Calendar,
  Building2,
  Tag,
  CheckCircle2,
  Loader2,
  ChevronDown,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRowsResult } from '@/lib/fetchAllRows';
import { logAuditEvent } from '@/lib/auditLogger';
import { trackEngagement } from '@/lib/featureEngagement';
import { escapeHtml } from '@/lib/escapeHtml';
import { fetchAllRows } from '@/lib/fetchAllRows';

// ── Types ─────────────────────────────────────────────────────
interface FilterState {
  dateFrom: string;
  dateTo: string;
  chains: string[];
  categories: string[];
}

interface TopMoverRow {
  id: string;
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

interface InflationRow {
  week_date: string;
  week_label: string | null;
  inflacao: number;
  ipca: number | null;
}

interface ChainCompRow {
  chain_id: string;
  chain_name: string;
  avg_price: number;
  product_count: number;
  price_index: number | null;
}

interface ScanHistoryRow {
  id: string;
  chain_name: string;
  status: string | null;
  products_found: number | null;
  price_changes: number | null;
  coverage_rate: number | null;
  duration_ms: number | null;
  finished_at: string | null;
  created_at: string | null;
}

type ReportSection = 'top-movers' | 'inflation' | 'chain-comparison' | 'scan-history';

// ── Helpers ───────────────────────────────────────────────────
function fmtBRL(v: number | null | undefined) {
  if (v == null) return '—';
  return `R$ ${v.toFixed(2).replace('.', ',')}`;
}

function fmtPct(v: number | null | undefined) {
  if (v == null) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

function _rowsToCSV(rows: Record<string, string>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const headerLine = headers.map((h) => `"${h}"`).join(';');
  const dataLines = rows.map((row) => headers.map((h) => `"${row[h] ?? ''}"`).join(';'));
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getDefaultDates() {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 30);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

function fmtScanDate(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function fmtDurationMs(ms: number | null | undefined) {
  if (ms == null) return '—';
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  return `${Math.floor(sec / 60)}min ${Math.round(sec % 60)}s`;
}

// ── Multi-select dropdown ─────────────────────────────────────
function MultiSelect({
  label,
  icon,
  options,
  selected,
  onChange,
}: {
  label: string;
  icon: React.ReactNode;
  options: string[];
  selected: string[];
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);

  const toggle = (opt: string) => {
    onChange(selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt]);
  };

  const displayLabel =
    selected.length === 0
      ? `Todos`
      : selected.length === 1
        ? selected[0]
        : `${selected.length} selecionados`;

  return (
    <div className="relative">
      <button
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground hover:border-primary/50 transition-colors duration-150 min-w-[160px] justify-between"
      >
        <span className="flex items-center gap-2 text-muted-foreground">
          {icon}
          <span className="text-xs font-medium">{label}</span>
        </span>
        <span className="flex items-center gap-1">
          <span className="text-foreground font-medium truncate max-w-[100px]">{displayLabel}</span>
          <ChevronDown
            size={12}
            className={`text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      {open && (
        <>
          <div
            role="presentation"
            aria-hidden="true"
            className="fixed inset-0 z-10"
            onClick={() => setOpen(false)}
          />
          <div className="absolute top-full left-0 mt-1 z-20 bg-card border border-border rounded-xl shadow-elevated min-w-[200px] max-h-60 overflow-y-auto scrollbar-thin">
            <div className="p-1">
              <button
                onClick={() => {
                  onChange([]);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-muted-foreground hover:bg-muted rounded-lg transition-colors"
              >
                Limpar seleção
              </button>
              {options.map((opt) => (
                <button
                  key={opt}
                  onClick={() => toggle(opt)}
                  className="w-full text-left px-3 py-2 text-sm flex items-center gap-2 hover:bg-muted rounded-lg transition-colors"
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${selected.includes(opt) ? 'bg-primary border-primary' : 'border-border'}`}
                  >
                    {selected.includes(opt) && (
                      <CheckCircle2 size={10} className="text-primary-foreground" />
                    )}
                  </span>
                  <span className="truncate">{opt}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Section toggle pill ───────────────────────────────────────
function SectionPill({
  id,
  label,
  icon,
  active,
  onClick,
}: {
  id: ReportSection;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: (id: ReportSection) => void;
}) {
  return (
    <button
      onClick={() => onClick(id)}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-150 border ${
        active
          ? 'bg-primary/10 text-primary border-primary/30'
          : 'bg-card text-muted-foreground border-border hover:border-primary/30 hover:text-foreground'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

// ── Main Page ─────────────────────────────────────────────────
export default function ExportarRelatoriosPage() {
  const defaults = getDefaultDates();
  const [filters, setFilters] = useState<FilterState>({
    dateFrom: defaults.from,
    dateTo: defaults.to,
    chains: [],
    categories: [],
  });

  const [sections, setSections] = useState<Set<ReportSection>>(
    new Set(['top-movers', 'inflation', 'chain-comparison', 'scan-history'])
  );

  const [availableChains, setAvailableChains] = useState<string[]>([]);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);

  const [topMovers, setTopMovers] = useState<TopMoverRow[]>([]);
  const [inflationData, setInflationData] = useState<InflationRow[]>([]);
  const [chainData, setChainData] = useState<ChainCompRow[]>([]);
  const [scanHistory, setScanHistory] = useState<ScanHistoryRow[]>([]);

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [lastFetched, setLastFetched] = useState<string | null>(null);

  // Load filter options
  useEffect(() => {
    const supabase = createClient();
    supabase
      .from('supermarket_chains')
      .select('name')
      .eq('enabled', true)
      .then(({ data }) => {
        if (data) setAvailableChains(data.map((c) => c.name).sort());
      });
    // paginado: sem isso, com mais de 1.000 produtos as últimas categorias sumiriam do filtro
    fetchAllRowsResult<{ category: string | null }>((from, to) =>
      supabase
        .from('products')
        .select('category')
        .not('category', 'is', null)
        .order('id')
        .range(from, to)
    ).then(({ data }) => {
      if (data) {
        const cats: string[] = Array.from(
          new Set<string>(data.map((p) => p.category as string))
        ).sort();
        setAvailableCategories(cats);
      }
    });
  }, []);

  const toggleSection = (id: ReportSection) => {
    setSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();

    // Top Movers
    if (sections.has('top-movers')) {
      let q = supabase
        .from('products')
        .select(
          'id, name, brand, category, ean, avg_price, min_price, max_price, weekly_change, monthly_change, yearly_change, price_spread, product_status'
        )
        .neq('product_status', 'archived')
        .not('weekly_change', 'is', null)
        .order('weekly_change', { ascending: false })
        .limit(50);
      if (filters.categories.length > 0) q = q.in('category', filters.categories);
      const { data } = await q;
      setTopMovers((data as TopMoverRow[]) ?? []);
    }

    // Inflation Trends
    if (sections.has('inflation')) {
      const { data } = await supabase
        .from('inflation_metrics')
        .select('week_date, week_label, inflacao, ipca')
        .gte('week_date', filters.dateFrom)
        .lte('week_date', filters.dateTo)
        .order('week_date', { ascending: true });
      setInflationData((data as InflationRow[]) ?? []);
    }

    // Chain Comparison — aggregate from chain_prices
    if (sections.has('chain-comparison')) {
      // chain_prices has no chain_name column (the old query failed and the section stayed empty): the name comes from
      // the supermarket_chains join, and the rows are paged because one response is capped at ~1000.
      const priceRows = await fetchAllRows<{
        chain_id: string;
        price: number;
        product_id: string;
        supermarket_chains:
          | { name: string; short_name: string | null }
          | { name: string; short_name: string | null }[]
          | null;
      }>((from, to) =>
        supabase
          .from('chain_prices')
          .select('chain_id, price, product_id, supermarket_chains(name, short_name)')
          .gte('scanned_at', filters.dateFrom)
          .lte('scanned_at', filters.dateTo + 'T23:59:59')
          .order('id', { ascending: true })
          .range(from, to)
      ).catch((e) => {
        console.error('[exportar-relatorios] chain comparison load failed:', e);
        return [];
      });
      const data = priceRows
        .map((r) => {
          const ch = Array.isArray(r.supermarket_chains)
            ? r.supermarket_chains[0]
            : r.supermarket_chains;
          return {
            chain_id: r.chain_id,
            chain_name: ch?.short_name || ch?.name || r.chain_id,
            price: r.price,
            product_id: r.product_id,
          };
        })
        .filter((r) => filters.chains.length === 0 || filters.chains.includes(r.chain_name));

      if (data && data.length > 0) {
        const byChain: Record<string, { name: string; prices: number[]; products: Set<string> }> =
          {};
        data.forEach(
          (r: { chain_id: string; chain_name: string; price: number; product_id: string }) => {
            if (!byChain[r.chain_id])
              byChain[r.chain_id] = { name: r.chain_name, prices: [], products: new Set() };
            byChain[r.chain_id].prices.push(Number(r.price));
            byChain[r.chain_id].products.add(r.product_id);
          }
        );
        const allAvgs = Object.values(byChain).map(
          (c) => c.prices.reduce((a, b) => a + b, 0) / c.prices.length
        );
        const globalAvg = allAvgs.reduce((a, b) => a + b, 0) / (allAvgs.length || 1);
        const rows: ChainCompRow[] = Object.entries(byChain)
          .map(([id, c]) => {
            const avg = c.prices.reduce((a, b) => a + b, 0) / c.prices.length;
            return {
              chain_id: id,
              chain_name: c.name,
              avg_price: avg,
              product_count: c.products.size,
              price_index: globalAvg > 0 ? (avg / globalAvg) * 100 : null,
            };
          })
          .sort((a, b) => a.avg_price - b.avg_price);
        setChainData(rows);
      } else {
        // Fallback: load from supermarket_chains table
        const { data: chains } = await supabase
          .from('supermarket_chains')
          .select('id, name, coverage_rate')
          .eq('enabled', true)
          .order('stores', { ascending: false });
        if (chains) {
          setChainData(
            chains.map((c, _i) => ({
              chain_id: c.id,
              chain_name: c.name,
              avg_price: 0,
              product_count: 0,
              price_index: null,
            }))
          );
        }
      }
    }

    // Scan History
    if (sections.has('scan-history')) {
      let q = supabase
        .from('scan_chain_results')
        .select(
          'id, chain_name, status:result_status, products_found, price_changes, coverage_rate, duration_ms, finished_at, created_at'
        )
        .gte('finished_at', filters.dateFrom)
        .lte('finished_at', filters.dateTo + 'T23:59:59')
        .order('finished_at', { ascending: false })
        .limit(1000);
      if (filters.chains.length > 0) q = q.in('chain_name', filters.chains);
      const { data } = await q;
      setScanHistory((data as ScanHistoryRow[]) ?? []);
    }

    setLastFetched(new Date().toLocaleTimeString('pt-BR'));
    setLoading(false);
  }, [filters, sections]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── CSV Export ────────────────────────────────────────────────
  const handleExportCSV = async () => {
    setExporting('csv');
    const ts = new Date().toISOString().slice(0, 10);
    const lines: string[] = ['\uFEFF'];

    if (sections.has('top-movers') && topMovers.length > 0) {
      lines.push('"=== MAIORES VARIAÇÕES DE PREÇO ==="');
      lines.push(
        '"Produto";"Marca";"Categoria";"EAN";"Preço Médio";"Preço Mín";"Preço Máx";"Var. Semanal";"Var. Mensal";"Var. Anual";"Spread";"Status"'
      );
      topMovers.forEach((p) => {
        lines.push(
          `"${p.name}";"${p.brand ?? ''}";"${p.category ?? ''}";"${p.ean ?? ''}";"${(p.avg_price ?? 0).toFixed(2)}";"${(p.min_price ?? 0).toFixed(2)}";"${(p.max_price ?? 0).toFixed(2)}";"${(p.weekly_change ?? 0).toFixed(1)}%";"${fmtPct(p.monthly_change)}";"${fmtPct(p.yearly_change)}";"${(p.price_spread ?? 0).toFixed(1)}%";"${p.product_status ?? ''}"`
        );
      });
      lines.push('');
    }

    if (sections.has('inflation') && inflationData.length > 0) {
      lines.push('"=== TENDÊNCIA DE INFLAÇÃO ==="');
      lines.push('"Semana";"PrecoBR (%)";"IPCA (%)";"Diferença (pp)"');
      inflationData.forEach((r) => {
        const hasIpca = r.ipca !== null && r.ipca !== undefined;
        const diff = hasIpca ? (Number(r.inflacao) - Number(r.ipca)).toFixed(2) : '';
        lines.push(
          `"${r.week_label ?? r.week_date}";"${Number(r.inflacao).toFixed(2)}";"${hasIpca ? Number(r.ipca).toFixed(2) : ''}";"${diff}"`
        );
      });
      lines.push('');
    }

    if (sections.has('chain-comparison') && chainData.length > 0) {
      lines.push('"=== COMPARAÇÃO ENTRE REDES ==="');
      lines.push('"Rede";"Preço Médio (R$)";"Produtos Monitorados";"Índice de Preço"');
      chainData.forEach((c) => {
        lines.push(
          `"${c.chain_name}";"${c.avg_price.toFixed(2)}";"${c.product_count}";"${c.price_index != null ? c.price_index.toFixed(1) : '—'}"`
        );
      });
      lines.push('');
    }

    if (sections.has('scan-history') && scanHistory.length > 0) {
      lines.push('"=== HISTÓRICO DE VARREDURAS ==="');
      lines.push(
        '"Data/Hora";"Rede";"Status";"Produtos Encontrados";"Alterações de Preço";"Cobertura (%)";"Duração"'
      );
      scanHistory.forEach((s) => {
        lines.push(
          `"${fmtScanDate(s.finished_at || s.created_at)}";"${s.chain_name}";"${s.status ?? ''}";"${s.products_found ?? 0}";"${s.price_changes ?? 0}";"${s.coverage_rate != null ? Number(s.coverage_rate).toFixed(1) : ''}";"${fmtDurationMs(s.duration_ms)}"`
        );
      });
    }

    downloadFile(lines.join('\r\n'), `precobr_relatorio_${ts}.csv`, 'text/csv;charset=utf-8;');

    await logAuditEvent({
      action: 'report_exported',
      entity_type: 'report',
      entity_id: null,
      details: {
        format: 'CSV',
        sections: Array.from(sections).join(', '),
        date_from: filters.dateFrom,
        date_to: filters.dateTo,
        chains: filters.chains.join(', ') || 'Todas',
        categories: filters.categories.join(', ') || 'Todas',
        total_rows:
          (sections.has('top-movers') ? topMovers.length : 0) +
          (sections.has('inflation') ? inflationData.length : 0) +
          (sections.has('chain-comparison') ? chainData.length : 0) +
          (sections.has('scan-history') ? scanHistory.length : 0),
      },
    });

    trackEngagement('/exportar-relatorios', 'export', 'report_export_csv', {
      sections: Array.from(sections).join(','),
      total_rows:
        (sections.has('top-movers') ? topMovers.length : 0) +
        (sections.has('inflation') ? inflationData.length : 0) +
        (sections.has('chain-comparison') ? chainData.length : 0) +
        (sections.has('scan-history') ? scanHistory.length : 0),
    });

    setTimeout(() => setExporting(null), 1200);
  };

  // ── PDF Export ────────────────────────────────────────────────
  const handleExportPDF = async () => {
    setExporting('pdf');
    const _ts = new Date().toLocaleDateString('pt-BR');
    const generatedAt = new Date().toLocaleString('pt-BR');

    const topMoversHTML =
      sections.has('top-movers') && topMovers.length > 0
        ? `
      <h2 style="color:#1e3a5f;font-size:16px;margin:24px 0 10px;border-bottom:2px solid #e5e7eb;padding-bottom:6px;">📊 Maiores Variações de Preço</h2>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead><tr style="background:#1e3a5f;color:#fff;">
          <th scope="col" style="padding:6px 8px;text-align:left;">Produto</th>
          <th scope="col" style="padding:6px 8px;text-align:left;">Categoria</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Preço Médio</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Semanal</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Mensal</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Anual</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Spread</th>
        </tr></thead>
        <tbody>
          ${topMovers
            .slice(0, 30)
            .map(
              (p, i) => `
            <tr style="background:${i % 2 === 0 ? '#f9fafb' : '#fff'};">
              <td style="padding:5px 8px;"><strong>${escapeHtml(p.name)}</strong><br><small style="color:#6b7280">${escapeHtml(p.brand ?? '')}</small></td>
              <td style="padding:5px 8px;color:#6b7280">${escapeHtml(p.category ?? '—')}</td>
              <td style="padding:5px 8px;text-align:right;font-weight:600;">R$ ${escapeHtml((p.avg_price ?? 0).toFixed(2))}</td>
              <td style="padding:5px 8px;text-align:right;color:${(p.weekly_change ?? 0) > 0 ? '#dc2626' : '#16a34a'};font-weight:600;">${escapeHtml(fmtPct(p.weekly_change))}</td>
              <td style="padding:5px 8px;text-align:right;color:${(p.monthly_change ?? 0) > 0 ? '#dc2626' : '#16a34a'}">${escapeHtml(fmtPct(p.monthly_change))}</td>
              <td style="padding:5px 8px;text-align:right;color:${(p.yearly_change ?? 0) > 0 ? '#dc2626' : '#16a34a'}">${escapeHtml(fmtPct(p.yearly_change))}</td>
              <td style="padding:5px 8px;text-align:right;color:#6b7280">${(p.price_spread ?? 0).toFixed(1)}%</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
        : '';

    const inflationHTML =
      sections.has('inflation') && inflationData.length > 0
        ? `
      <h2 style="color:#1e3a5f;font-size:16px;margin:24px 0 10px;border-bottom:2px solid #e5e7eb;padding-bottom:6px;">📈 Tendência de Inflação</h2>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead><tr style="background:#1e3a5f;color:#fff;">
          <th scope="col" style="padding:6px 8px;text-align:left;">Semana</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">PrecoBR (%)</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">IPCA (%)</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Diferença (pp)</th>
        </tr></thead>
        <tbody>
          ${inflationData
            .map((r, i) => {
              const hasIpca = r.ipca !== null && r.ipca !== undefined;
              const diff = hasIpca ? Number(r.inflacao) - Number(r.ipca) : 0;
              return `<tr style="background:${i % 2 === 0 ? '#f9fafb' : '#fff'};">
              <td style="padding:5px 8px;">${escapeHtml(r.week_label ?? r.week_date)}</td>
              <td style="padding:5px 8px;text-align:right;font-weight:600;color:#1e40af">${Number(r.inflacao).toFixed(2)}%</td>
              <td style="padding:5px 8px;text-align:right;color:#d97706">${escapeHtml(hasIpca ? Number(r.ipca).toFixed(2) + '%' : '—')}</td>
              <td style="padding:5px 8px;text-align:right;font-weight:600;color:${diff > 0 ? '#dc2626' : '#16a34a'}">${escapeHtml(hasIpca ? (diff >= 0 ? '+' : '') + diff.toFixed(2) + ' pp' : '—')}</td>
            </tr>`;
            })
            .join('')}
        </tbody>
      </table>`
        : '';

    const chainHTML =
      sections.has('chain-comparison') && chainData.length > 0
        ? `
      <h2 style="color:#1e3a5f;font-size:16px;margin:24px 0 10px;border-bottom:2px solid #e5e7eb;padding-bottom:6px;">🏪 Comparação entre Redes</h2>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead><tr style="background:#1e3a5f;color:#fff;">
          <th scope="col" style="padding:6px 8px;text-align:left;">Rede</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Preço Médio</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Produtos</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Índice</th>
        </tr></thead>
        <tbody>
          ${chainData
            .map(
              (c, i) => `
            <tr style="background:${i % 2 === 0 ? '#f9fafb' : '#fff'};">
              <td style="padding:5px 8px;font-weight:600;">${escapeHtml(c.chain_name)}</td>
              <td style="padding:5px 8px;text-align:right;">${c.avg_price > 0 ? `R$ ${c.avg_price.toFixed(2)}` : '—'}</td>
              <td style="padding:5px 8px;text-align:right;">${escapeHtml(c.product_count > 0 ? c.product_count : '—')}</td>
              <td style="padding:5px 8px;text-align:right;">${escapeHtml(c.price_index != null ? c.price_index.toFixed(1) : '—')}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
        : '';

    const scanHistoryHTML =
      sections.has('scan-history') && scanHistory.length > 0
        ? `
      <h2 style="color:#1e3a5f;font-size:16px;margin:24px 0 10px;border-bottom:2px solid #e5e7eb;padding-bottom:6px;">🕒 Histórico de Varreduras</h2>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead><tr style="background:#1e3a5f;color:#fff;">
          <th scope="col" style="padding:6px 8px;text-align:left;">Data/Hora</th>
          <th scope="col" style="padding:6px 8px;text-align:left;">Rede</th>
          <th scope="col" style="padding:6px 8px;text-align:left;">Status</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Produtos</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Alt. Preço</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Cobertura</th>
          <th scope="col" style="padding:6px 8px;text-align:right;">Duração</th>
        </tr></thead>
        <tbody>
          ${scanHistory
            .slice(0, 200)
            .map(
              (s, i) => `
            <tr style="background:${i % 2 === 0 ? '#f9fafb' : '#fff'};">
              <td style="padding:5px 8px;">${escapeHtml(fmtScanDate(s.finished_at || s.created_at))}</td>
              <td style="padding:5px 8px;font-weight:600;">${escapeHtml(s.chain_name)}</td>
              <td style="padding:5px 8px;color:#6b7280">${escapeHtml(s.status ?? '—')}</td>
              <td style="padding:5px 8px;text-align:right;">${escapeHtml(s.products_found ?? 0)}</td>
              <td style="padding:5px 8px;text-align:right;">${escapeHtml(s.price_changes ?? 0)}</td>
              <td style="padding:5px 8px;text-align:right;">${s.coverage_rate != null ? `${Number(s.coverage_rate).toFixed(1)}%` : '—'}</td>
              <td style="padding:5px 8px;text-align:right;">${escapeHtml(fmtDurationMs(s.duration_ms))}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
        : '';

    const filterSummary = [
      `Período: ${escapeHtml(filters.dateFrom)} → ${escapeHtml(filters.dateTo)}`,
      filters.chains.length > 0
        ? `Redes: ${escapeHtml(filters.chains.join(', '))}`
        : 'Redes: Todas',
      filters.categories.length > 0
        ? `Categorias: ${escapeHtml(filters.categories.join(', '))}`
        : 'Categorias: Todas',
    ].join(' &nbsp;|&nbsp; ');

    const html = `
<html><head><meta charset="UTF-8">
<style>
  body { font-family: Arial, sans-serif; margin: 32px; color: #111827; }
  h1 { color: #1e3a5f; font-size: 22px; margin-bottom: 4px; }
  .meta { color: #6b7280; font-size: 11px; margin-bottom: 20px; }
  .filter-bar { background: #f3f4f6; border-radius: 8px; padding: 10px 14px; font-size: 11px; color: #374151; margin-bottom: 20px; }
  @media print { body { margin: 16px; } }
</style>
</head><body>
  <h1>📋 Relatório de Inteligência de Preços — PrecoBR</h1>
  <p class="meta">Gerado em: ${escapeHtml(generatedAt)}</p>
  <div class="filter-bar">${filterSummary}</div>
  ${topMoversHTML}
  ${inflationHTML}
  ${chainHTML}
  ${scanHistoryHTML}
</body></html>`;

    const win = window.open('', '_blank');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => {
        win.print();
      }, 500);
    }

    await logAuditEvent({
      action: 'report_exported',
      entity_type: 'report',
      entity_id: null,
      details: {
        format: 'PDF',
        sections: Array.from(sections).join(', '),
        date_from: filters.dateFrom,
        date_to: filters.dateTo,
        chains: filters.chains.join(', ') || 'Todas',
        categories: filters.categories.join(', ') || 'Todas',
        total_rows:
          (sections.has('top-movers') ? topMovers.length : 0) +
          (sections.has('inflation') ? inflationData.length : 0) +
          (sections.has('chain-comparison') ? chainData.length : 0) +
          (sections.has('scan-history') ? scanHistory.length : 0),
      },
    });

    trackEngagement('/exportar-relatorios', 'export', 'report_export_pdf', {
      sections: Array.from(sections).join(','),
      total_rows:
        (sections.has('top-movers') ? topMovers.length : 0) +
        (sections.has('inflation') ? inflationData.length : 0) +
        (sections.has('chain-comparison') ? chainData.length : 0) +
        (sections.has('scan-history') ? scanHistory.length : 0),
    });

    setTimeout(() => setExporting(null), 1500);
  };

  const totalRows =
    (sections.has('top-movers') ? topMovers.length : 0) +
    (sections.has('inflation') ? inflationData.length : 0) +
    (sections.has('chain-comparison') ? chainData.length : 0) +
    (sections.has('scan-history') ? scanHistory.length : 0);

  return (
    <AppLayout>
      <div className="flex flex-col gap-6 p-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              Exportar Relatórios
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Filtre por período, rede e categoria — exporte como PDF ou CSV
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              disabled={exporting !== null || loading || totalRows === 0}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150"
            >
              {exporting === 'csv' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <FileDown size={15} />
              )}
              Exportar CSV
            </button>
            <button
              onClick={handleExportPDF}
              disabled={exporting !== null || loading || totalRows === 0}
              className="flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-card text-foreground text-sm font-semibold hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150"
            >
              {exporting === 'pdf' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <FileText size={15} />
              )}
              Exportar PDF
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3">
            <Filter size={14} className="text-muted-foreground" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Filtros
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {/* Date range */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card">
              <Calendar size={14} className="text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">De</span>
              <input
                aria-label="Data inicial"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                className="bg-transparent text-sm text-foreground outline-none"
              />
              <span className="text-xs text-muted-foreground">até</span>
              <input
                aria-label="Data final"
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                className="bg-transparent text-sm text-foreground outline-none"
              />
            </div>

            <MultiSelect
              label="Rede"
              icon={<Building2 size={13} />}
              options={availableChains}
              selected={filters.chains}
              onChange={(v) => setFilters((f) => ({ ...f, chains: v }))}
            />

            <MultiSelect
              label="Categoria"
              icon={<Tag size={13} />}
              options={availableCategories}
              selected={filters.categories}
              onChange={(v) => setFilters((f) => ({ ...f, categories: v }))}
            />

            {/* Active filter chips */}
            {filters.chains.map((c) => (
              <span
                key={c}
                className="flex items-center gap-1 px-2 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium"
              >
                {c}
                <button
                  onClick={() =>
                    setFilters((f) => ({ ...f, chains: f.chains.filter((x) => x !== c) }))
                  }
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            {filters.categories.map((c) => (
              <span
                key={c}
                className="flex items-center gap-1 px-2 py-1 rounded-full bg-accent/10 text-accent text-xs font-medium"
              >
                {c}
                <button
                  onClick={() =>
                    setFilters((f) => ({ ...f, categories: f.categories.filter((x) => x !== c) }))
                  }
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Section toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mr-1">
            Seções:
          </span>
          <SectionPill
            id="top-movers"
            label="Top Movers"
            icon={<ArrowUpDown size={14} />}
            active={sections.has('top-movers')}
            onClick={toggleSection}
          />
          <SectionPill
            id="inflation"
            label="Tendência de Inflação"
            icon={<TrendingUp size={14} />}
            active={sections.has('inflation')}
            onClick={toggleSection}
          />
          <SectionPill
            id="chain-comparison"
            label="Comparação de Redes"
            icon={<BarChart3 size={14} />}
            active={sections.has('chain-comparison')}
            onClick={toggleSection}
          />
          <SectionPill
            id="scan-history"
            label="Histórico de Varreduras"
            icon={<Calendar size={14} />}
            active={sections.has('scan-history')}
            onClick={toggleSection}
          />
        </div>

        {/* Status bar */}
        {lastFetched && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2 size={12} className="text-success" />
            {loading
              ? 'Atualizando dados...'
              : `${totalRows} registros carregados · atualizado às ${lastFetched}`}
            {loading && <Loader2 size={12} className="animate-spin ml-1" />}
          </div>
        )}

        {/* Preview Tables */}
        <div className="flex flex-col gap-5">
          {/* Top Movers */}
          {sections.has('top-movers') && (
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-4 border-b border-border">
                <ArrowUpDown size={15} className="text-primary" />
                <h2 className="section-header">Maiores Variações de Preço</h2>
                <span className="ml-auto text-xs text-muted-foreground">
                  {topMovers.length} produtos
                </span>
              </div>
              <div className="overflow-x-auto scrollbar-thin">
                {loading ? (
                  <div className="p-6 flex flex-col gap-2">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="h-9 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : topMovers.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    Nenhum produto encontrado para os filtros selecionados.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        {[
                          'Produto',
                          'Categoria',
                          'Preço Médio',
                          'Semanal',
                          'Mensal',
                          'Anual',
                          'Spread',
                        ].map((h) => (
                          <th
                            scope="col"
                            key={h}
                            className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {topMovers.slice(0, 20).map((p) => (
                        <tr
                          key={p.id}
                          className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-foreground truncate max-w-[180px]">
                              {p.name}
                            </p>
                            <p className="text-xs text-muted-foreground">{p.brand ?? '—'}</p>
                          </td>
                          <td className="px-4 py-3 text-sm text-muted-foreground">
                            {p.category ?? '—'}
                          </td>
                          <td className="px-4 py-3 font-bold tabular-nums">
                            {fmtBRL(p.avg_price)}
                          </td>
                          <td
                            className={`px-4 py-3 font-semibold tabular-nums text-sm ${(p.weekly_change ?? 0) > 0 ? 'text-danger' : (p.weekly_change ?? 0) < 0 ? 'text-success' : 'text-muted-foreground'}`}
                          >
                            {fmtPct(p.weekly_change)}
                          </td>
                          <td
                            className={`px-4 py-3 tabular-nums text-sm ${(p.monthly_change ?? 0) > 0 ? 'text-danger' : (p.monthly_change ?? 0) < 0 ? 'text-success' : 'text-muted-foreground'}`}
                          >
                            {fmtPct(p.monthly_change)}
                          </td>
                          <td
                            className={`px-4 py-3 tabular-nums text-sm ${(p.yearly_change ?? 0) > 0 ? 'text-danger' : (p.yearly_change ?? 0) < 0 ? 'text-success' : 'text-muted-foreground'}`}
                          >
                            {fmtPct(p.yearly_change)}
                          </td>
                          <td className="px-4 py-3 text-sm text-muted-foreground tabular-nums">
                            {(p.price_spread ?? 0).toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Inflation Trends */}
          {sections.has('inflation') && (
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-4 border-b border-border">
                <TrendingUp size={15} className="text-primary" />
                <h2 className="section-header">Tendência de Inflação</h2>
                <span className="ml-auto text-xs text-muted-foreground">
                  {inflationData.length} semanas
                </span>
              </div>
              <div className="overflow-x-auto scrollbar-thin">
                {loading ? (
                  <div className="p-6 flex flex-col gap-2">
                    {[...Array(4)].map((_, i) => (
                      <div key={i} className="h-9 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : inflationData.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    Nenhum dado de inflação no período selecionado.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        {['Semana', 'PrecoBR (%)', 'IPCA (%)', 'Diferença (pp)'].map((h) => (
                          <th
                            scope="col"
                            key={h}
                            className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {inflationData.map((r, i) => {
                        const hasIpca = r.ipca !== null && r.ipca !== undefined;
                        const diff = hasIpca ? Number(r.inflacao) - Number(r.ipca) : 0;
                        return (
                          <tr
                            key={i}
                            className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                          >
                            <td className="px-4 py-3 font-medium">{r.week_label ?? r.week_date}</td>
                            <td className="px-4 py-3 font-bold tabular-nums text-primary">
                              {Number(r.inflacao).toFixed(2)}%
                            </td>
                            <td className="px-4 py-3 tabular-nums text-amber-500">
                              {hasIpca ? `${Number(r.ipca).toFixed(2)}%` : '—'}
                            </td>
                            <td
                              className={`px-4 py-3 font-semibold tabular-nums ${diff > 0 ? 'text-danger' : 'text-success'}`}
                            >
                              {hasIpca ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} pp` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Chain Comparison */}
          {sections.has('chain-comparison') && (
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-4 border-b border-border">
                <BarChart3 size={15} className="text-primary" />
                <h2 className="section-header">Comparação entre Redes</h2>
                <span className="ml-auto text-xs text-muted-foreground">
                  {chainData.length} redes
                </span>
              </div>
              <div className="overflow-x-auto scrollbar-thin">
                {loading ? (
                  <div className="p-6 flex flex-col gap-2">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="h-9 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : chainData.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    Nenhum dado de rede disponível para o período.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        {[
                          'Rede',
                          'Preço Médio',
                          'Produtos Monitorados',
                          'Índice de Preço',
                          'Posição',
                        ].map((h) => (
                          <th
                            scope="col"
                            key={h}
                            className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {chainData.map((c, i) => (
                        <tr
                          key={c.chain_id}
                          className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                        >
                          <td className="px-4 py-3 font-semibold text-foreground">
                            {c.chain_name}
                          </td>
                          <td className="px-4 py-3 font-bold tabular-nums">
                            {c.avg_price > 0 ? fmtBRL(c.avg_price) : '—'}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-muted-foreground">
                            {c.product_count > 0 ? c.product_count : '—'}
                          </td>
                          <td className="px-4 py-3">
                            {c.price_index != null ? (
                              <span
                                className={`text-sm font-semibold tabular-nums ${c.price_index < 95 ? 'text-success' : c.price_index > 105 ? 'text-danger' : 'text-muted-foreground'}`}
                              >
                                {c.price_index.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded-full ${i === 0 ? 'bg-success/10 text-success' : i === chainData.length - 1 ? 'bg-danger/10 text-danger' : 'bg-muted text-muted-foreground'}`}
                            >
                              {i === 0 && c.avg_price > 0
                                ? '🏆 Mais Barato'
                                : i === chainData.length - 1 && c.avg_price > 0
                                  ? '⚠ Mais Caro'
                                  : `#${i + 1}`}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Scan History */}
          {sections.has('scan-history') && (
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-4 border-b border-border">
                <Calendar size={15} className="text-primary" />
                <h2 className="section-header">Histórico de Varreduras</h2>
                <span className="ml-auto text-xs text-muted-foreground">
                  {scanHistory.length} registros
                </span>
              </div>
              <div className="overflow-x-auto scrollbar-thin">
                {loading ? (
                  <div className="p-6 flex flex-col gap-2">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="h-9 bg-muted animate-pulse rounded-lg" />
                    ))}
                  </div>
                ) : scanHistory.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    Nenhuma varredura registrada no período selecionado.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        {[
                          'Data/Hora',
                          'Rede',
                          'Status',
                          'Produtos',
                          'Alt. Preço',
                          'Cobertura',
                          'Duração',
                        ].map((h) => (
                          <th
                            scope="col"
                            key={h}
                            className="text-left px-4 py-3 text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {scanHistory.slice(0, 20).map((s) => (
                        <tr
                          key={s.id}
                          className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                        >
                          <td className="px-4 py-3 text-sm whitespace-nowrap">
                            {fmtScanDate(s.finished_at || s.created_at)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-foreground">
                            {s.chain_name}
                          </td>
                          <td className="px-4 py-3 text-sm text-muted-foreground">
                            {s.status ?? '—'}
                          </td>
                          <td className="px-4 py-3 tabular-nums">{s.products_found ?? 0}</td>
                          <td className="px-4 py-3 tabular-nums">{s.price_changes ?? 0}</td>
                          <td className="px-4 py-3 tabular-nums">
                            {s.coverage_rate != null
                              ? `${Number(s.coverage_rate).toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-muted-foreground">
                            {fmtDurationMs(s.duration_ms)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}

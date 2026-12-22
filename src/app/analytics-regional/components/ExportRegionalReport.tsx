'use client';

import React, { useState } from 'react';
import { csvCell } from '@/lib/csv';
import {
  FileDown,
  FileText,
  Loader2,
  CheckCircle2,
  MapPin,
  BarChart2,
  TrendingUp,
  Store,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { chainStatesIn, stateOrReachFilter } from '@/lib/chainStates';
import { logAuditEvent } from '@/lib/auditLogger';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { escapeHtml } from '@/lib/escapeHtml';

interface ExportRegionalReportProps {
  selectedStates: string[];
}

type ExportSection = 'kpis' | 'chains' | 'price-report' | 'yoy';

const SECTIONS: { id: ExportSection; label: string; icon: React.ReactNode }[] = [
  { id: 'kpis', label: 'KPIs Regionais', icon: <BarChart2 size={13} /> },
  { id: 'chains', label: 'Redes por Estado', icon: <Store size={13} /> },
  { id: 'price-report', label: 'Relatório de Preços', icon: <FileText size={13} /> },
  { id: 'yoy', label: 'Tendências YoY', icon: <TrendingUp size={13} /> },
];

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

function fmtBRL(v: number) {
  return `R$ ${v.toFixed(2).replace('.', ',')}`;
}

export default function ExportRegionalReport({ selectedStates }: ExportRegionalReportProps) {
  const [activeSections, setActiveSections] = useState<Set<ExportSection>>(
    new Set(['kpis', 'chains', 'price-report'])
  );
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [done, setDone] = useState<'csv' | 'pdf' | null>(null);

  function toggleSection(id: ExportSection) {
    setActiveSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function fetchData() {
    const supabase = createClient();
    const results: {
      chains: { name: string; state: string; stores: number }[];
      prices: {
        chain_name: string;
        price: number;
        product_name: string;
        category: string;
        state: string;
      }[];
    } = { chains: [], prices: [] };

    if (selectedStates.length === 0) return results;

    const [chainsRes, rawPrices] = await Promise.all([
      supabase
        .from('supermarket_chains')
        .select('name, state, reach_states, stores')
        .eq('enabled', true)
        .or(stateOrReachFilter(selectedStates))
        .order('name'),
      fetchAllRows<Record<string, unknown>>(
        (from, to) =>
          supabase
            .from('chain_prices')
            .select(
              'price, products(name, category), supermarket_chains!inner(name, state, reach_states)'
            )
            .eq('in_stock', true)
            .or(stateOrReachFilter(selectedStates), { referencedTable: 'supermarket_chains' })
            .order('id')
            .range(from, to) as unknown as PromiseLike<{
            data: Record<string, unknown>[] | null;
            error: { message: string } | null;
          }>
      ),
    ]);

    results.chains = (chainsRes.data ?? []).map((c) => ({
      name: c.name,
      state: chainStatesIn(c, selectedStates).join('/') || (c.state ?? ''),
      stores: c.stores ?? 0,
    })) as typeof results.chains;

    const prices: {
      chain_name: string;
      price: number;
      product_name: string;
      category: string;
      state: string;
    }[] = [];
    for (let i = 0; i < rawPrices.length; i++) {
      const r = rawPrices[i];
      prices.push({
        chain_name: ((r.supermarket_chains as Record<string, unknown>)?.name as string) ?? '',
        price: Number(r.price),
        product_name: ((r.products as Record<string, unknown>)?.name as string) ?? '',
        category: ((r.products as Record<string, unknown>)?.category as string) ?? '',
        state:
          chainStatesIn(
            (r.supermarket_chains ?? {}) as {
              state?: string | null;
              reach_states?: string[] | null;
            },
            selectedStates
          ).join('/') ||
          (((r.supermarket_chains as Record<string, unknown>)?.state as string) ?? ''),
      });
    }
    results.prices = prices;

    return results;
  }

  async function handleExportCSV() {
    if (selectedStates.length === 0) return;
    setExporting('csv');
    try {
      const { chains, prices } = await fetchData();
      const ts = new Date().toISOString().slice(0, 10);
      const statesStr = selectedStates.join(', ');
      const lines: string[] = ['\uFEFF'];

      lines.push(`"=== RELATÓRIO REGIONAL PRECOBR ==="`);
      lines.push(`"Estados:${statesStr}";"Gerado em:${new Date().toLocaleString('pt-BR')}"`);
      lines.push('');

      if (activeSections.has('kpis') && chains.length > 0) {
        const totalStores = chains.reduce((s, c) => s + (c.stores ?? 0), 0);
        const avgPrice =
          prices.length > 0 ? prices.reduce((s, p) => s + p.price, 0) / prices.length : 0;
        lines.push('"=== KPIs REGIONAIS ==="');
        lines.push('"Métrica";"Valor"');
        lines.push(`"Redes Monitoradas";${csvCell(chains.length)}`);
        lines.push(`"Lojas Totais";${csvCell(totalStores)}`);
        lines.push(`"Preço Médio Regional";${csvCell(avgPrice > 0 ? fmtBRL(avgPrice) : '—')}`);
        lines.push(`"Estados Selecionados";${csvCell(selectedStates.length)}`);
        lines.push('');
      }

      if (activeSections.has('chains') && chains.length > 0) {
        lines.push('"=== REDES POR ESTADO ==="');
        lines.push('"Rede";"Estado";"Lojas"');
        chains.forEach((c) => {
          lines.push(`${csvCell(c.name)};${csvCell(c.state)};${csvCell(c.stores ?? 0)}`);
        });
        lines.push('');
      }

      if (activeSections.has('price-report') && prices.length > 0) {
        lines.push('"=== RELATÓRIO DE PREÇOS ==="');
        lines.push('"Produto";"Categoria";"Rede";"Estado";"Preço (R$)"');
        prices.slice(0, 500).forEach((p) => {
          lines.push(
            `"${p.product_name}";"${p.category}";"${p.chain_name}";"${p.state}";"${p.price.toFixed(2)}"`
          );
        });
        lines.push('');
      }

      downloadFile(
        lines.join('\r\n'),
        `precobr_regional_${statesStr.replace(/,\s*/g, '-')}_${ts}.csv`,
        'text/csv;charset=utf-8;'
      );

      await logAuditEvent({
        action: 'regional_report_exported',
        entity_type: 'report',
        entity_id: null,
        details: {
          format: 'CSV',
          states: statesStr,
          sections: Array.from(activeSections).join(', '),
        },
      });

      setDone('csv');
      setTimeout(() => setDone(null), 2500);
    } catch {
      // silent
    } finally {
      setExporting(null);
    }
  }

  async function handleExportPDF() {
    if (selectedStates.length === 0) return;
    setExporting('pdf');
    try {
      const { chains, prices } = await fetchData();
      const generatedAt = new Date().toLocaleString('pt-BR');
      const statesStr = selectedStates.join(', ');
      const totalStores = chains.reduce((s, c) => s + (c.stores ?? 0), 0);
      const avgPrice =
        prices.length > 0 ? prices.reduce((s, p) => s + p.price, 0) / prices.length : 0;

      const kpisHTML = activeSections.has('kpis')
        ? `
        <h2 style="color:#1e3a5f;font-size:15px;margin:20px 0 8px;border-bottom:2px solid #e5e7eb;padding-bottom:5px;">📊 KPIs Regionais</h2>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead><tr style="background:#1e3a5f;color:#fff;">
            <th scope="col" style="padding:6px 10px;text-align:left;">Métrica</th>
            <th scope="col" style="padding:6px 10px;text-align:right;">Valor</th>
          </tr></thead>
          <tbody>
            <tr style="background:#f9fafb;"><td style="padding:5px 10px;">Redes Monitoradas</td><td style="padding:5px 10px;text-align:right;font-weight:600;">${escapeHtml(chains.length)}</td></tr>
            <tr><td style="padding:5px 10px;">Lojas Totais</td><td style="padding:5px 10px;text-align:right;font-weight:600;">${escapeHtml(totalStores.toLocaleString('pt-BR'))}</td></tr>
            <tr style="background:#f9fafb;"><td style="padding:5px 10px;">Preço Médio Regional</td><td style="padding:5px 10px;text-align:right;font-weight:600;">${escapeHtml(avgPrice > 0 ? fmtBRL(avgPrice) : '—')}</td></tr>
            <tr><td style="padding:5px 10px;">Estados Selecionados</td><td style="padding:5px 10px;text-align:right;font-weight:600;">${escapeHtml(selectedStates.length)}</td></tr>
          </tbody>
        </table>`
        : '';

      const chainsHTML =
        activeSections.has('chains') && chains.length > 0
          ? `
        <h2 style="color:#1e3a5f;font-size:15px;margin:20px 0 8px;border-bottom:2px solid #e5e7eb;padding-bottom:5px;">🏪 Redes por Estado</h2>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead><tr style="background:#1e3a5f;color:#fff;">
            <th scope="col" style="padding:6px 10px;text-align:left;">Rede</th>
            <th scope="col" style="padding:6px 10px;text-align:left;">Estado</th>
            <th scope="col" style="padding:6px 10px;text-align:right;">Lojas</th>
          </tr></thead>
          <tbody>
            ${chains
              .map(
                (c, i) => `<tr style="background:${i % 2 === 0 ? '#f9fafb' : '#fff'};">
              <td style="padding:5px 10px;font-weight:600;">${escapeHtml(c.name)}</td>
              <td style="padding:5px 10px;font-family:monospace;color:#6b7280;">${escapeHtml(c.state)}</td>
              <td style="padding:5px 10px;text-align:right;">${escapeHtml(c.stores ?? 0)}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>`
          : '';

      const priceHTML =
        activeSections.has('price-report') && prices.length > 0
          ? `
        <h2 style="color:#1e3a5f;font-size:15px;margin:20px 0 8px;border-bottom:2px solid #e5e7eb;padding-bottom:5px;">💰 Relatório de Preços (top 100)</h2>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead><tr style="background:#1e3a5f;color:#fff;">
            <th scope="col" style="padding:6px 10px;text-align:left;">Produto</th>
            <th scope="col" style="padding:6px 10px;text-align:left;">Categoria</th>
            <th scope="col" style="padding:6px 10px;text-align:left;">Rede</th>
            <th scope="col" style="padding:6px 10px;text-align:left;">Estado</th>
            <th scope="col" style="padding:6px 10px;text-align:right;">Preço</th>
          </tr></thead>
          <tbody>
            ${prices
              .slice(0, 100)
              .map(
                (p, i) => `<tr style="background:${i % 2 === 0 ? '#f9fafb' : '#fff'};">
              <td style="padding:5px 10px;">${escapeHtml(p.product_name || '—')}</td>
              <td style="padding:5px 10px;color:#6b7280;">${escapeHtml(p.category || '—')}</td>
              <td style="padding:5px 10px;">${escapeHtml(p.chain_name)}</td>
              <td style="padding:5px 10px;font-family:monospace;color:#6b7280;">${escapeHtml(p.state)}</td>
              <td style="padding:5px 10px;text-align:right;font-weight:600;">R$ ${escapeHtml(p.price.toFixed(2))}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>`
          : '';

      const html = `<html><head><meta charset="UTF-8">
<style>
  body { font-family: Arial, sans-serif; margin: 32px; color: #111827; }
  h1 { color: #1e3a5f; font-size: 20px; margin-bottom: 4px; }
  .meta { color: #6b7280; font-size: 11px; margin-bottom: 16px; }
  .states-bar { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 8px 14px; font-size: 11px; color: #1e40af; margin-bottom: 16px; }
  @media print { body { margin: 16px; } }
</style>
</head><body>
  <h1>📋 Relatório Regional — PrecoBR</h1>
  <p class="meta">Gerado em: ${escapeHtml(generatedAt)}</p>
  <div class="states-bar">📍 Estados: ${escapeHtml(statesStr)}</div>
  ${kpisHTML}
  ${chainsHTML}
  ${priceHTML}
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
        action: 'regional_report_exported',
        entity_type: 'report',
        entity_id: null,
        details: {
          format: 'PDF',
          states: statesStr,
          sections: Array.from(activeSections).join(', '),
        },
      });

      setDone('pdf');
      setTimeout(() => setDone(null), 2500);
    } catch {
      // silent
    } finally {
      setExporting(null);
    }
  }

  const isDisabled = selectedStates.length === 0;

  return (
    <div className="card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-info/10 text-info">
          <FileDown size={16} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-foreground">Exportar Relatório Regional</h3>
          <p className="text-xs text-muted-foreground">
            {isDisabled
              ? 'Selecione estados para exportar'
              : `${selectedStates.length} estado${selectedStates.length > 1 ? 's' : ''} selecionado${selectedStates.length > 1 ? 's' : ''}`}
          </p>
        </div>
      </div>

      {/* States preview */}
      {!isDisabled && (
        <div className="flex flex-wrap gap-1.5">
          {selectedStates.map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-primary text-xs font-mono font-medium"
            >
              <MapPin size={9} /> {s}
            </span>
          ))}
        </div>
      )}

      {/* Section toggles */}
      <div>
        <p className="text-xs text-muted-foreground mb-2">Seções a incluir:</p>
        <div className="grid grid-cols-2 gap-2">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleSection(s.id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${activeSections.has(s.id) ? 'bg-primary/10 text-primary border-primary/30' : 'bg-card text-muted-foreground border-border hover:border-primary/30'}`}
            >
              {s.icon}
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Export buttons */}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={handleExportCSV}
          disabled={isDisabled || exporting !== null || activeSections.size === 0}
          className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {exporting === 'csv' ? (
            <Loader2 size={14} className="animate-spin" />
          ) : done === 'csv' ? (
            <CheckCircle2 size={14} className="text-success" />
          ) : (
            <FileText size={14} className="text-muted-foreground" />
          )}
          {done === 'csv' ? 'Exportado!' : 'CSV'}
        </button>
        <button
          type="button"
          onClick={handleExportPDF}
          disabled={isDisabled || exporting !== null || activeSections.size === 0}
          className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {exporting === 'pdf' ? (
            <Loader2 size={14} className="animate-spin" />
          ) : done === 'pdf' ? (
            <CheckCircle2 size={14} />
          ) : (
            <FileDown size={14} />
          )}
          {done === 'pdf' ? 'Exportado!' : 'PDF'}
        </button>
      </div>
    </div>
  );
}

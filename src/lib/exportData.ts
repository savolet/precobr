'use client';

import type { DashboardKPIs } from './services/dbService';
import { csvCell } from '@/lib/csv';
import { salarioMinimoLabel } from '@/lib/constants';
import { escapeHtml } from '@/lib/escapeHtml';
import { csvChange, fmtChange } from '@/lib/formatChange';

export type ExportFormat = 'csv' | 'excel';

interface ExportRow {
  Produto: string;
  Marca: string;
  Categoria: string;
  EAN: string;
  Unidade: string;
  Status: string;
  'Preço Médio (R$)': string;
  'Preço Mín (R$)': string;
  'Preço Máx (R$)': string;
  'Carrefour (R$)': string;
  'Assaí (R$)': string;
  'Mateus (R$)': string;
  'Sup. BH (R$)': string;
  'GPA (R$)': string;
  'Muffato (R$)': string;
  'Pereira (R$)': string;
  'Mart Minas (R$)': string;
  'Cencosud (R$)': string;
  'Koch (R$)': string;
  'Inflação Semanal (%)': string;
  'Inflação Mensal (%)': string;
  'Inflação Anual (%)': string;
  'Rede Mais Barata': string;
  'Rede Mais Cara': string;
  'Spread de Preço (%)': string;
  'Última Varredura': string;
  'Descoberto Em': string;
  'Nº Varreduras': string;
}

// Chain price lookup by product — using live chain price index to scale product avg price
function deriveChainPriceFromIndex(
  avgPrice: number,
  minPrice: number,
  maxPrice: number,
  chainIndex: number
): string {
  const scaled = (avgPrice * chainIndex) / 100;
  const clamped = Math.min(maxPrice, Math.max(minPrice, scaled));
  return clamped.toFixed(2);
}

export interface LiveProductRow {
  name: string;
  brand?: string | null;
  category?: string | null;
  ean?: string | null;
  unit?: string | null;
  product_status?: string | null;
  avg_price?: number | null;
  min_price?: number | null;
  max_price?: number | null;
  weekly_change?: number | null;
  monthly_change?: number | null;
  yearly_change?: number | null;
  price_spread?: number | null;
  cheapest_chain?: string | null;
  most_expensive_chain?: string | null;
  last_updated?: string | null;
  discovered_at?: string | null;
  scan_count?: number | null;
}

export interface LiveChainIndexRow {
  shortName: string;
  index: number;
}

export function buildExportRowsFromLive(
  products: LiveProductRow[],
  chainIndex: LiveChainIndexRow[]
): ExportRow[] {
  const CHAIN_NAMES = [
    'Carrefour',
    'Assaí',
    'Mateus',
    'Sup. BH',
    'GPA',
    'Muffato',
    'Pereira',
    'Mart Minas',
    'Cencosud',
    'Koch',
  ];
  return products.map((product) => {
    const avg = product.avg_price ?? 0;
    const min = product.min_price ?? 0;
    const max = product.max_price ?? 0;
    const chainCols: Record<string, string> = {};
    for (const cn of CHAIN_NAMES) {
      const ci = chainIndex.find((c) => c.shortName === cn);
      chainCols[`${cn} (R$)`] = ci ? deriveChainPriceFromIndex(avg, min, max, ci.index) : '-';
    }
    const lastUpdated = product.last_updated
      ? new Date(product.last_updated).toLocaleDateString('pt-BR')
      : '—';
    const discoveredAt = product.discovered_at
      ? new Date(product.discovered_at).toLocaleDateString('pt-BR')
      : '—';
    return {
      Produto: product.name,
      Marca: product.brand ?? '',
      Categoria: product.category ?? '',
      EAN: product.ean ?? '',
      Unidade: product.unit ?? '',
      Status:
        product.product_status === 'flagged'
          ? 'Alerta'
          : product.product_status === 'new'
            ? 'Novo'
            : product.product_status === 'archived'
              ? 'Arquivado'
              : 'Monitorado',
      'Preço Médio (R$)': avg.toFixed(2),
      'Preço Mín (R$)': min.toFixed(2),
      'Preço Máx (R$)': max.toFixed(2),
      'Carrefour (R$)': chainCols['Carrefour (R$)'],
      'Assaí (R$)': chainCols['Assaí (R$)'],
      'Mateus (R$)': chainCols['Mateus (R$)'],
      'Sup. BH (R$)': chainCols['Sup. BH (R$)'],
      'GPA (R$)': chainCols['GPA (R$)'],
      'Muffato (R$)': chainCols['Muffato (R$)'],
      'Pereira (R$)': chainCols['Pereira (R$)'],
      'Mart Minas (R$)': chainCols['Mart Minas (R$)'],
      'Cencosud (R$)': chainCols['Cencosud (R$)'],
      'Koch (R$)': chainCols['Koch (R$)'],
      'Inflação Semanal (%)': (product.weekly_change ?? 0).toFixed(1),
      'Inflação Mensal (%)': (product.monthly_change ?? 0).toFixed(1),
      'Inflação Anual (%)': (product.yearly_change ?? 0).toFixed(1),
      'Rede Mais Barata': product.cheapest_chain ?? '-',
      'Rede Mais Cara': product.most_expensive_chain ?? '-',
      'Spread de Preço (%)': (product.price_spread ?? 0).toFixed(1),
      'Última Varredura': lastUpdated,
      'Descoberto Em': discoveredAt,
      'Nº Varreduras': String(product.scan_count ?? 0),
    };
  });
}

function rowsToCSV(rows: Record<string, string>[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const headerLine = headers.map((h) => `${csvCell(h)}`).join(';');
  const dataLines = rows.map((row) => headers.map((h) => `${csvCell(row[h] ?? '')}`).join(';'));
  // Add BOM for Excel UTF-8 compatibility
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportPriceDataset(
  format: ExportFormat = 'csv',
  products?: LiveProductRow[],
  chainIndex?: LiveChainIndexRow[]
) {
  const rows = buildExportRowsFromLive(products ?? [], chainIndex ?? []);
  const timestamp = new Date().toISOString().slice(0, 10);
  const filename = `precobr_precos_${timestamp}`;

  if (format === 'csv') {
    const csv = rowsToCSV(rows as unknown as Record<string, string>[]);
    downloadFile(csv, `${filename}.csv`, 'text/csv;charset=utf-8;');
    return;
  }

  // Excel: generate a simple HTML table that Excel can open natively
  const headers = Object.keys(rows[0] ?? {}) as (keyof ExportRow)[];
  const headerCells = headers
    .map(
      (h) =>
        `<th style="background:#1e3a5f;color:#fff;font-weight:bold;border:1px solid #ccc;padding:6px 10px;">${escapeHtml(h)}</th>`
    )
    .join('');
  const dataRows = rows
    .map((row, i) => {
      const bg = i % 2 === 0 ? '#f9fafb' : '#ffffff';
      const cells = headers
        .map(
          (h) =>
            `<td style="border:1px solid #ddd;padding:5px 10px;background:${bg};">${escapeHtml(row[h])}</td>`
        )
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8">
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
&lt;x:Name&gt;PrecoBR Preços&lt;/x:Name&gt;
&lt;x:WorksheetOptions&gt;&lt;x:DisplayGridlines/&gt;&lt;/x:WorksheetOptions&gt;
</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body>
<table>
  <thead><tr>${headerCells}</tr></thead>
  <tbody>${dataRows}</tbody>
</table>
</body>
</html>`;

  downloadFile('\uFEFF' + html, `${filename}.xls`, 'application/vnd.ms-excel;charset=utf-8;');
}

// ── Dashboard Export (KPIs + Inflation Trends + Top Movers) ──────────────────

export interface InflationTrendRow {
  week: string;
  PrecoBR: number;
  IPCA: number | null;
}

export interface TopMoverExportRow {
  name: string;
  brand: string;
  category: string;
  ean: string;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  weeklyChange: number;
  monthlyChange: number | null;
  yearlyChange: number | null;
  priceSpread: number;
  cheapestChain: string;
  mostExpensiveChain: string;
  status: string;
}

export function exportDashboardCSV(
  kpis: DashboardKPIs,
  inflationTrends: InflationTrendRow[],
  topMoversData: TopMoverExportRow[]
) {
  const timestamp = new Date().toISOString().slice(0, 10);
  const lines: string[] = ['\uFEFF'];

  // Section 1: KPIs
  lines.push('"=== KPIs DO PAINEL ==="');
  lines.push('"Indicador";"Valor";"Status";"Dias de histórico";"Pares"');
  lines.push(
    `"Custo da Cesta Básica (R$)";${csvCell(kpis.avgPrice > 0 ? kpis.avgPrice.toFixed(2) : '—')};"";"";""`
  );
  const csvPct = (v: number | null) => (v === null ? 'Sem dados suficientes' : v.toFixed(2));
  const csvStatus = (v: number | null, partial: boolean, insufficient = false) =>
    insufficient
      ? 'Histórico insuficiente'
      : v === null
        ? 'Sem dados suficientes'
        : partial
          ? 'Parcial'
          : 'Normal';
  const csvSpan = (s: number | null) => (s === null ? '' : String(s));
  const annualCsvValue = kpis.annualInsufficient
    ? `Histórico insuficiente (${kpis.annualSpanDays ?? 0} dias)`
    : csvPct(kpis.annualInflation);
  lines.push(
    `"Inflação Semanal (%)";${csvCell(csvPct(kpis.weeklyInflation))};${csvCell(csvStatus(kpis.weeklyInflation, kpis.weeklyPartial))};${csvCell(csvSpan(kpis.weeklySpanDays))};${csvCell(kpis.weeklySamples)}`
  );
  lines.push(
    `"Inflação Mensal (%)";${csvCell(csvPct(kpis.monthlyInflation))};${csvCell(csvStatus(kpis.monthlyInflation, kpis.monthlyPartial))};${csvCell(csvSpan(kpis.monthlySpanDays))};${csvCell(kpis.monthlySamples)}`
  );
  lines.push(
    `"Inflação Anual (%)";${csvCell(annualCsvValue)};${csvCell(csvStatus(kpis.annualInflation, kpis.annualPartial, kpis.annualInsufficient))};${csvCell(csvSpan(kpis.annualSpanDays))};${csvCell(kpis.annualSamples)}`
  );
  lines.push(`"Novos Produtos (semana)";${csvCell(kpis.newProductsThisWeek)};"";"";""`);
  lines.push(`"Total de Produtos";${csvCell(kpis.totalProducts)};"";"";""`);
  lines.push(`"Cadeias Ativas";${csvCell(kpis.activeChains)};"";"";""`);
  lines.push(`"Total de Cadeias";${csvCell(kpis.totalChains)};"";"";""`);
  lines.push('');

  // Section 2: Inflation Trends
  lines.push('"=== TENDÊNCIA DE INFLAÇÃO SEMANAL ==="');
  lines.push('"Semana";"PrecoBR (%)";"IPCA (%)";"Diferença (pp)"');
  inflationTrends.forEach((row) => {
    const diff = row.IPCA === null ? '' : (row.PrecoBR - row.IPCA).toFixed(2);
    lines.push(
      `"${row.week}";"${row.PrecoBR.toFixed(2)}";"${row.IPCA === null ? '' : row.IPCA.toFixed(2)}";"${diff}"`
    );
  });
  lines.push('');

  // Section 3: Top Movers
  lines.push('"=== MAIORES VARIAÇÕES DE PREÇO ==="');
  lines.push(
    '"Produto";"Marca";"Categoria";"EAN";"Preço Médio (R$)";"Preço Mín (R$)";"Preço Máx (R$)";"Inflação Semanal (%)";"Inflação Mensal (%)";"Inflação Anual (%)";"Spread (%)";"Rede Mais Barata";"Rede Mais Cara";"Status"'
  );
  topMoversData.forEach((p) => {
    lines.push(
      `"${p.name}";"${p.brand}";"${p.category}";"${p.ean}";"${p.avgPrice.toFixed(2)}";"${p.minPrice.toFixed(2)}";"${p.maxPrice.toFixed(2)}";"${p.weeklyChange.toFixed(1)}";"${csvChange(p.monthlyChange, 1)}";"${csvChange(p.yearlyChange, 1)}";"${p.priceSpread.toFixed(1)}";"${p.cheapestChain}";"${p.mostExpensiveChain}";"${p.status}"`
    );
  });

  const csv = lines.join('\r\n');
  downloadFile(csv, `precobr_dashboard_${timestamp}.csv`, 'text/csv;charset=utf-8;');
}

export function exportDashboardPDF(
  kpis: DashboardKPIs,
  inflationTrends: InflationTrendRow[],
  topMoversData: TopMoverExportRow[]
) {
  const timestamp = new Date().toLocaleDateString('pt-BR');
  const generatedAt = new Date().toLocaleString('pt-BR');

  const fmtPct = (v: number | null) =>
    v === null ? 'Sem dados suficientes' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  const fmtBRL = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
  const spanNote = (span: number | null, samples: number, partial: boolean) =>
    `${partial ? `Parcial · ${span ?? 0} dias de histórico` : span === null ? '' : `${span} dias de histórico`}${samples > 0 ? ` · ${samples} pares` : ''}`.replace(
      /^ · /,
      ''
    );
  const annualPdfValue = kpis.annualInsufficient
    ? `Histórico insuficiente (${kpis.annualSpanDays ?? 0} dias)`
    : fmtPct(kpis.annualInflation);

  const kpiRows = [
    ['Custo da Cesta Básica', kpis.avgPrice > 0 ? fmtBRL(kpis.avgPrice) : '—', ''],
    [
      'Inflação Semanal',
      fmtPct(kpis.weeklyInflation),
      kpis.weeklyInflation === null
        ? '—'
        : spanNote(kpis.weeklySpanDays, kpis.weeklySamples, kpis.weeklyPartial),
    ],
    [
      'Inflação Mensal',
      fmtPct(kpis.monthlyInflation),
      kpis.monthlyInflation === null
        ? '—'
        : spanNote(kpis.monthlySpanDays, kpis.monthlySamples, kpis.monthlyPartial),
    ],
    [
      'Inflação Anual',
      annualPdfValue,
      kpis.annualInflation === null
        ? spanNote(kpis.annualSpanDays, kpis.annualSamples, false)
        : spanNote(kpis.annualSpanDays, kpis.annualSamples, kpis.annualPartial),
    ],
    ['Novos Produtos', String(kpis.newProductsThisWeek), 'esta semana'],
    ['Total de Produtos', kpis.totalProducts.toLocaleString('pt-BR'), 'monitorados'],
    [
      'Cadeias Ativas',
      `${kpis.activeChains} / ${kpis.totalChains}`,
      kpis.failedChain ? `${kpis.failedChain} com erro` : 'Todas OK',
    ],
  ];

  const inflationTableRows = inflationTrends
    .slice(-12)
    .map((row) => {
      const diff = row.IPCA === null ? null : row.PrecoBR - row.IPCA;
      const diffColor = diff !== null && diff > 0 ? '#dc2626' : '#16a34a';
      return `
      <tr>
        <td>${escapeHtml(row.week)}</td>
        <td style="text-align:right;font-weight:600;color:#1e40af">${row.PrecoBR.toFixed(2)}%</td>
        <td style="text-align:right;color:#d97706">${escapeHtml(row.IPCA === null ? '—' : row.IPCA.toFixed(2) + '%')}</td>
        <td style="text-align:right;font-weight:600;color:${diffColor}">${escapeHtml(diff === null ? '—' : (diff >= 0 ? '+' : '') + diff.toFixed(2) + ' pp')}</td>
      </tr>`;
    })
    .join('');

  const topMoversTableRows = topMoversData
    .slice(0, 20)
    .map((p, i) => {
      const wColor = p.weeklyChange > 0 ? '#dc2626' : p.weeklyChange < 0 ? '#16a34a' : '#6b7280';
      const bg = i % 2 === 0 ? '#f9fafb' : '#ffffff';
      return `
      <tr style="background:${bg}">
        <td><strong>${escapeHtml(p.name)}</strong><br><small style="color:#6b7280">${escapeHtml(p.brand)}</small></td>
        <td>${escapeHtml(p.category)}</td>
        <td style="text-align:right;font-family:monospace">${escapeHtml(p.ean)}</td>
        <td style="text-align:right;font-weight:600">${escapeHtml(fmtBRL(p.avgPrice))}</td>
        <td style="text-align:right;font-weight:700;color:${wColor}">${p.weeklyChange >= 0 ? '+' : ''}${p.weeklyChange.toFixed(1)}%</td>
        <td style="text-align:right">${fmtChange(p.monthlyChange)}</td>
        <td style="text-align:right">${fmtChange(p.yearlyChange)}</td>
        <td style="text-align:right">${p.priceSpread.toFixed(1)}%</td>
      </tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>PrecoBR — Relatório de Inteligência de Preços ${timestamp}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111827; background: #fff; padding: 24px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1e3a5f; padding-bottom: 16px; margin-bottom: 24px; }
  .header-left h1 { font-size: 22px; font-weight: 800; color: #1e3a5f; }
  .header-left p { font-size: 12px; color: #6b7280; margin-top: 4px; }
  .header-right { text-align: right; font-size: 11px; color: #6b7280; }
  .header-right strong { display: block; font-size: 13px; color: #111827; }
  .section { margin-bottom: 28px; }
  .section-title { font-size: 13px; font-weight: 700; color: #1e3a5f; text-transform: uppercase; letter-spacing: 0.05em; border-left: 4px solid #1e3a5f; padding-left: 10px; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #1e3a5f; color: #fff; font-weight: 600; padding: 7px 10px; text-align: left; }
  td { padding: 6px 10px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 4px; }
  .kpi-card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; }
  .kpi-card .label { font-size: 10px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; }
  .kpi-card .value { font-size: 18px; font-weight: 800; color: #1e3a5f; margin-top: 4px; }
  .kpi-card .note { font-size: 10px; color: #9ca3af; margin-top: 2px; }
  .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e5e7eb; font-size: 10px; color: #9ca3af; display: flex; justify-content: space-between; }
  @media print {
    body { padding: 12px; }
    .no-print { display: none; }
    @page { margin: 1.5cm; size: A4 landscape; }
  }
</style>
</head>
<body>
<div class="header">
  <div class="header-left">
    <h1>PrecoBR — Inteligência de Preços</h1>
    <p>Relatório de KPIs, Tendências de Inflação e Maiores Variações</p>
  </div>
  <div class="header-right">
    <strong>Gerado em</strong>
    ${generatedAt}
  </div>
</div>

<div class="section">
  <div class="section-title">KPIs do Painel</div>
  <div class="kpi-grid">
    ${kpiRows
      .map(
        ([label, value, note]) => `
    <div class="kpi-card">
      <div class="label">${escapeHtml(label)}</div>
      <div class="value">${escapeHtml(value)}</div>
      ${note ? `<div class="note">${escapeHtml(note)}</div>` : ''}
    </div>`
      )
      .join('')}
  </div>
</div>

<div class="section">
  <div class="section-title">Tendência de Inflação Semanal (últimas 12 semanas)</div>
  <table>
    <thead>
      <tr>
        <th>Semana</th>
        <th style="text-align:right">PrecoBR (%)</th>
        <th style="text-align:right">IPCA (%)</th>
        <th style="text-align:right">Diferença (pp)</th>
      </tr>
    </thead>
    <tbody>
      ${inflationTableRows || '<tr><td colspan="4" style="text-align:center;color:#9ca3af;padding:16px">Nenhum dado de inflação disponível</td></tr>'}
    </tbody>
  </table>
</div>

<div class="section">
  <div class="section-title">Maiores Variações de Preço (top 20)</div>
  <table>
    <thead>
      <tr>
        <th>Produto / Marca</th>
        <th>Categoria</th>
        <th>EAN</th>
        <th style="text-align:right">Preço Médio</th>
        <th style="text-align:right">Semanal</th>
        <th style="text-align:right">Mensal</th>
        <th style="text-align:right">Anual</th>
        <th style="text-align:right">Spread</th>
      </tr>
    </thead>
    <tbody>
      ${topMoversTableRows || '<tr><td colspan="8" style="text-align:center;color:#9ca3af;padding:16px">Nenhum dado disponível</td></tr>'}
    </tbody>
  </table>
</div>

<div class="footer">
  <span>PrecoBR — Sistema de Inteligência de Preços · Dados: varreduras de redes varejistas</span>
  <span>Relatório gerado em ${escapeHtml(generatedAt)}</span>
</div>

<script>window.onload = function() { window.print(); }</script>
</body>
</html>`;

  const printWindow = window.open('', '_blank', 'width=1200,height=800');
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
  }
}

// ── Cesta Básica Export ──────────────────────────────────────────────────────

export interface CestaBasicaExportItem {
  name: string;
  category: string;
  unit: string;
  quantity: number;
  chainPrices: Record<string, number | null>; // chainName -> price
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
}

export interface CestaBasicaExportData {
  items: CestaBasicaExportItem[];
  chains: string[];
  salaryRows: Array<{
    label: string;
    salary: number;
    basketCost: number;
    pct: number;
    remaining: number;
    status: string;
  }>;
  avgBasketCost: number;
  cheapestChain: string;
  cheapestTotal: number;
  generatedAt: string;
}

export function exportCestaBasicaCSV(data: CestaBasicaExportData) {
  const timestamp = new Date().toISOString().slice(0, 10);
  const lines: string[] = ['\uFEFF'];

  // Section 1: Basket prices per chain
  lines.push('"=== PREÇOS DA CESTA BÁSICA POR REDE ==="');
  const chainHeaders = data.chains.map((c) => `${csvCell(c)}`).join(';');
  lines.push(
    `"Produto";"Categoria";"Unidade";"Qtd";"Preço Médio (R$)";"Preço Mín (R$)";"Preço Máx (R$)";${chainHeaders}`
  );
  data.items.forEach((item) => {
    const chainCols = data.chains
      .map((c) => {
        const p = item.chainPrices[c];
        return p != null ? `"${p.toFixed(2)}"` : '"-"';
      })
      .join(';');
    lines.push(
      `"${item.name}";"${item.category}";"${item.unit}";"${item.quantity}";"${item.avgPrice.toFixed(2)}";"${item.minPrice.toFixed(2)}";"${item.maxPrice.toFixed(2)}";${chainCols}`
    );
  });
  lines.push('');

  // Section 2: Salary impact
  lines.push('"=== IMPACTO SALARIAL DA CESTA BÁSICA ==="');
  lines.push(`"Custo Médio da Cesta (R$)";${csvCell(data.avgBasketCost.toFixed(2))}`);
  lines.push(`"Rede Mais Barata";"${data.cheapestChain} — R$ ${data.cheapestTotal.toFixed(2)}"`);
  lines.push('');
  lines.push(
    '"Faixa Salarial";"Salário (R$)";"Custo Cesta (R$)";"% do Salário";"Saldo Restante (R$)";"Status"'
  );
  data.salaryRows.forEach((row) => {
    lines.push(
      `"${row.label}";"${row.salary.toFixed(2)}";"${row.basketCost.toFixed(2)}";"${row.pct.toFixed(1)}%";"${row.remaining.toFixed(2)}";"${row.status}"`
    );
  });
  lines.push('');
  lines.push(`"Gerado em";${csvCell(data.generatedAt)}`);

  downloadFile(
    lines.join('\r\n'),
    `precobr_cesta_basica_${timestamp}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportCestaBasicaPDF(data: CestaBasicaExportData) {
  const generatedAt = data.generatedAt;
  const _timestamp = new Date().toISOString().slice(0, 10);

  const chainHeaders = data.chains.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const itemRows = data.items
    .map((item, i) => {
      const bg = i % 2 === 0 ? '#f9fafb' : '#ffffff';
      const chainCells = data.chains
        .map((c) => {
          const p = item.chainPrices[c];
          return `<td style="text-align:right">${p != null ? `R$ ${p.toFixed(2)}` : '—'}</td>`;
        })
        .join('');
      return `<tr style="background:${bg}">
      <td><strong>${escapeHtml(item.name)}</strong></td>
      <td>${escapeHtml(item.category)}</td>
      <td>${escapeHtml(item.unit)}</td>
      <td style="text-align:right">R$ ${escapeHtml(item.avgPrice.toFixed(2))}</td>
      <td style="text-align:right">R$ ${escapeHtml(item.minPrice.toFixed(2))}</td>
      <td style="text-align:right">R$ ${escapeHtml(item.maxPrice.toFixed(2))}</td>
      ${chainCells}
    </tr>`;
    })
    .join('');

  const salaryRows = data.salaryRows
    .map((row, i) => {
      const bg = i % 2 === 0 ? '#f9fafb' : '#ffffff';
      const statusColor =
        row.status === 'Crítico'
          ? '#dc2626'
          : row.status === 'Elevado'
            ? '#d97706'
            : row.status === 'Moderado'
              ? '#0369a1'
              : '#059669';
      return `<tr style="background:${bg}">
      <td><strong>${escapeHtml(row.label)}</strong></td>
      <td style="text-align:right">R$ ${escapeHtml(row.salary.toFixed(2))}</td>
      <td style="text-align:right">R$ ${escapeHtml(row.basketCost.toFixed(2))}</td>
      <td style="text-align:right;font-weight:600">${row.pct.toFixed(1)}%</td>
      <td style="text-align:right">R$ ${escapeHtml(row.remaining.toFixed(2))}</td>
      <td style="color:${statusColor};font-weight:600">${escapeHtml(row.status)}</td>
    </tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Cesta Básica — PrecoBR</title>
<style>
  body { font-family: Arial, sans-serif; font-size: 11px; color: #111; margin: 20px; }
  h1 { color: #1e3a5f; font-size: 18px; margin-bottom: 4px; }
  h2 { color: #1e3a5f; font-size: 13px; margin: 20px 0 8px; border-bottom: 2px solid #1e3a5f; padding-bottom: 4px; }
  .meta { color: #6b7280; font-size: 10px; margin-bottom: 16px; }
  .kpi-grid { display: flex; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
  .kpi { background: #f0f4ff; border: 1px solid #c7d2fe; border-radius: 8px; padding: 10px 16px; min-width: 160px; }
  .kpi-label { font-size: 10px; color: #6b7280; }
  .kpi-value { font-size: 16px; font-weight: 700; color: #1e3a5f; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  th { background: #1e3a5f; color: #fff; padding: 6px 8px; text-align: left; }
  td { padding: 5px 8px; border-bottom: 1px solid #e5e7eb; }
  @media print { body { margin: 10px; } }
</style>
</head>
<body>
<h1>🛒 Cesta Básica — PrecoBR</h1>
<p class="meta">Relatório gerado em ${generatedAt} · 13 itens DIEESE · Salário mínimo: ${escapeHtml(salarioMinimoLabel())}</p>

<div class="kpi-grid">
  <div class="kpi"><div class="kpi-label">Custo Médio da Cesta</div><div class="kpi-value">R$ ${escapeHtml(data.avgBasketCost.toFixed(2))}</div></div>
  <div class="kpi"><div class="kpi-label">Rede Mais Barata</div><div class="kpi-value">${escapeHtml(data.cheapestChain)}</div></div>
  <div class="kpi"><div class="kpi-label">Menor Total</div><div class="kpi-value">R$ ${escapeHtml(data.cheapestTotal.toFixed(2))}</div></div>
</div>

<h2>Preços por Produto e Rede</h2>
<table>
  <thead><tr><th>Produto</th><th>Categoria</th><th>Unidade</th><th>Preço Médio</th><th>Mín</th><th>Máx</th>${chainHeaders}</tr></thead>
  <tbody>${itemRows}</tbody>
</table>

<h2>Análise de Impacto Salarial</h2>
<table>
  <thead><tr><th>Faixa Salarial</th><th>Salário (R$)</th><th>Custo Cesta (R$)</th><th>% do Salário</th><th>Saldo Restante (R$)</th><th>Status</th></tr></thead>
  <tbody>${salaryRows}</tbody>
</table>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (win) {
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 500);
  }
}

// ── Comparação IBGE Export ───────────────────────────────────────────────────

export interface IbgeExportBasketItem {
  name: string;
  category: string;
  unit: string;
  ibgeWeight: number;
  precobrPrice: number;
  ibgePrice: number;
  divergencePct: number;
}

export interface IbgeExportStrata {
  strataId: string;
  strataLabel: string;
  quarter: string;
  totalPrecobr: number;
  totalIbge: number;
  /** null = no IBGE reference prices for this strata/quarter (shown as "sem referência", never as 0%) */
  divergencePct: number | null;
  divergenceR$: number | null;
  items: IbgeExportBasketItem[];
}

export interface IbgeMethodologyItem {
  dimension: string;
  precobr: string;
  ibge: string;
  impact: string;
}

export interface IbgeExportData {
  selectedQuarter: string;
  selectedStrata: string;
  strataBaskets: IbgeExportStrata[];
  methodology: IbgeMethodologyItem[];
  generatedAt: string;
}

export function exportIbgeCSV(data: IbgeExportData) {
  const timestamp = new Date().toISOString().slice(0, 10);
  const lines: string[] = ['\uFEFF'];

  // Section 1: Summary by strata
  lines.push(`"=== COMPARAÇÃO PRECOBR × IBGE — ${data.selectedQuarter} ==="`);
  lines.push(
    '"Estrato";"Total PrecoBR (R$)";"Total IBGE (R$)";"Divergência (R$)";"Divergência (%)"'
  );
  data.strataBaskets.forEach((s) => {
    lines.push(
      `"${s.strataLabel}";"${s.totalPrecobr.toFixed(2)}";"${s.divergencePct === null ? 'sem referência' : s.totalIbge.toFixed(2)}";"${s['divergenceR$'] === null ? 'sem referência' : s['divergenceR$'].toFixed(2)}";"${s.divergencePct === null ? 'sem referência' : s.divergencePct.toFixed(2) + '%'}"`
    );
  });
  lines.push('');

  // Section 2: Item-level detail per strata
  data.strataBaskets.forEach((s) => {
    lines.push(`"=== ITENS DA CESTA — ${s.strataLabel} (${s.quarter}) ==="`);
    lines.push(
      '"Produto";"Categoria";"Unidade";"Peso IBGE (%)";"Preço PrecoBR (R$)";"Preço IBGE (R$)";"Divergência (%)"'
    );
    s.items.forEach((item) => {
      lines.push(
        `"${item.name}";"${item.category}";"${item.unit}";"${item.ibgeWeight.toFixed(1)}";"${item.precobrPrice.toFixed(2)}";"${item.ibgePrice.toFixed(2)}";"${item.divergencePct.toFixed(2)}%"`
      );
    });
    lines.push('');
  });

  // Section 3: Methodology
  lines.push('"=== DIVERGÊNCIAS METODOLÓGICAS ==="');
  lines.push('"Dimensão";"PrecoBR";"IBGE/IPCA";"Impacto"');
  data.methodology.forEach((m) => {
    lines.push(
      `${csvCell(m.dimension)};${csvCell(m.precobr)};${csvCell(m.ibge)};${csvCell(m.impact)}`
    );
  });
  lines.push('');
  lines.push(`"Gerado em";${csvCell(data.generatedAt)}`);

  downloadFile(
    lines.join('\r\n'),
    `precobr_comparacao_ibge_${timestamp}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportIbgePDF(data: IbgeExportData) {
  const generatedAt = data.generatedAt;
  const _timestamp = new Date().toISOString().slice(0, 10);

  const summaryRows = data.strataBaskets
    .map((s, i) => {
      const bg = i % 2 === 0 ? '#f9fafb' : '#ffffff';
      const divColor =
        s.divergencePct === null
          ? '#6b7280'
          : s.divergencePct > 10
            ? '#dc2626'
            : s.divergencePct > 7
              ? '#d97706'
              : '#059669';
      return `<tr style="background:${bg}">
      <td><strong>${escapeHtml(s.strataLabel)}</strong></td>
      <td style="text-align:right">R$ ${escapeHtml(s.totalPrecobr.toFixed(2))}</td>
      <td style="text-align:right">${s.divergencePct === null ? 'sem referência' : 'R$ ' + escapeHtml(s.totalIbge.toFixed(2))}</td>
      <td style="text-align:right;font-weight:600;color:${divColor}">${s['divergenceR$'] === null ? 'sem referência' : 'R$ ' + escapeHtml(s['divergenceR$'].toFixed(2))}</td>
      <td style="text-align:right;font-weight:600;color:${divColor}">${s.divergencePct === null ? 'sem referência' : s.divergencePct.toFixed(2) + '%'}</td>
    </tr>`;
    })
    .join('');

  const detailSections = data.strataBaskets
    .map((s) => {
      const itemRows = s.items
        .map((item, i) => {
          const bg = i % 2 === 0 ? '#f9fafb' : '#ffffff';
          const divColor =
            item.divergencePct > 12 ? '#dc2626' : item.divergencePct > 8 ? '#d97706' : '#059669';
          return `<tr style="background:${bg}">
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.category)}</td>
        <td>${escapeHtml(item.unit)}</td>
        <td style="text-align:right">${item.ibgeWeight.toFixed(1)}%</td>
        <td style="text-align:right">R$ ${escapeHtml(item.precobrPrice.toFixed(2))}</td>
        <td style="text-align:right">R$ ${escapeHtml(item.ibgePrice.toFixed(2))}</td>
        <td style="text-align:right;font-weight:600;color:${divColor}">${item.divergencePct.toFixed(2)}%</td>
      </tr>`;
        })
        .join('');
      return `<h2>${escapeHtml(s.strataLabel)} — ${escapeHtml(s.quarter)}</h2>
    <table>
      <thead><tr><th>Produto</th><th>Categoria</th><th>Unidade</th><th>Peso IBGE</th><th>PrecoBR</th><th>IBGE</th><th>Divergência</th></tr></thead>
      <tbody>${itemRows}</tbody>
    </table>`;
    })
    .join('');

  const methodologyRows = data.methodology
    .map((m, i) => {
      const bg = i % 2 === 0 ? '#f9fafb' : '#ffffff';
      const impactColor =
        m.impact === 'alto' ? '#dc2626' : m.impact === 'médio' ? '#d97706' : '#059669';
      return `<tr style="background:${bg}">
      <td><strong>${escapeHtml(m.dimension)}</strong></td>
      <td>${escapeHtml(m.precobr)}</td>
      <td>${escapeHtml(m.ibge)}</td>
      <td style="color:${impactColor};font-weight:600;text-transform:capitalize">${escapeHtml(m.impact)}</td>
    </tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Comparação PrecoBR × IBGE</title>
<style>
  body { font-family: Arial, sans-serif; font-size: 11px; color: #111; margin: 20px; }
  h1 { color: #1e3a5f; font-size: 18px; margin-bottom: 4px; }
  h2 { color: #1e3a5f; font-size: 13px; margin: 20px 0 8px; border-bottom: 2px solid #1e3a5f; padding-bottom: 4px; }
  .meta { color: #6b7280; font-size: 10px; margin-bottom: 16px; }
  .info-box { background: #fef3c7; border: 1px solid #fcd34d; border-radius: 6px; padding: 8px 12px; font-size: 10px; color: #92400e; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 8px; }
  th { background: #1e3a5f; color: #fff; padding: 6px 8px; text-align: left; }
  td { padding: 5px 8px; border-bottom: 1px solid #e5e7eb; }
  @media print { body { margin: 10px; } h2 { page-break-before: auto; } }
</style>
</head>
<body>
<h1>⚖️ Comparação PrecoBR × IBGE — ${escapeHtml(data.selectedQuarter)}</h1>
<p class="meta">Relatório gerado em ${generatedAt} · Estrato: ${escapeHtml(data.selectedStrata === 'all' ? 'Todos os estratos' : data.selectedStrata)}</p>
<div class="info-box">
  O IBGE estratifica a população em classes A–E com base na POF. A cesta PrecoBR usa a média dos preços coletados nas varreduras das redes; a cesta IBGE usa os preços de referência IPCA cadastrados.
</div>

<h2>Resumo por Estrato Econômico</h2>
<table>
  <thead><tr><th>Estrato</th><th>Total PrecoBR (R$)</th><th>Total IBGE (R$)</th><th>Divergência (R$)</th><th>Divergência (%)</th></tr></thead>
  <tbody>${summaryRows}</tbody>
</table>

${detailSections}

<h2>Divergências Metodológicas</h2>
<table>
  <thead><tr><th>Dimensão</th><th>PrecoBR</th><th>IBGE/IPCA</th><th>Impacto</th></tr></thead>
  <tbody>${methodologyRows}</tbody>
</table>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (win) {
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 500);
  }
}

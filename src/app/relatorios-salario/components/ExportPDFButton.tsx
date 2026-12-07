'use client';

import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { trackEngagement } from '@/lib/featureEngagement';
import { SALARIO_MINIMO } from '@/lib/constants';

interface Props {
  basketId: string;
  salaryTier: number;
  basketType: string;
}

interface BasketItem {
  item_id: string;
  quantity_multiplier: number;
  sort_order: number;
  cesta_basica_items: {
    name: string;
    category: string;
    unit: string;
    quantity: number;
  };
}

interface Snapshot {
  snapshot_month: string;
  avg_total_cost: number;
  min_total_cost: number;
  max_total_cost: number;
  pct_of_salary: number;
  salary_value: number;
}

interface ChainPrice {
  item_id: string;
  price: number;
}

function getBasketLabel(basketType: string): string {
  if (basketType === 'cesta') return 'Cesta Básica (Padrão DIEESE)';
  const pct = basketType.replace('cesta-', '');
  return `Cesta Básica +${pct}% (Extensão)`;
}

function getStatusLabel(pct: number): string {
  if (pct >= 60) return 'Crítico';
  if (pct >= 40) return 'Elevado';
  if (pct >= 25) return 'Moderado';
  return 'Confortável';
}

function formatMonth(isoMonth: string): string {
  const d = new Date(isoMonth + 'T12:00:00');
  return d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
}

export default function ExportPDFButton({ basketId, salaryTier, basketType }: Props) {
  const [loading, setLoading] = useState(false);

  async function handleExport() {
    setLoading(true);
    try {
      const { default: jsPDF } = await import('jspdf');
      const supabase = createClient();

      // Fetch all data in parallel
      const [itemsRes, pricesRes, snapshotsRes, summaryRes] = await Promise.all([
        supabase
          .from('salary_basket_items')
          .select(
            'item_id, quantity_multiplier, sort_order, cesta_basica_items(name, category, unit, quantity)'
          )
          .eq('basket_id', basketId)
          .order('sort_order'),
        supabase.from('cesta_basica_chain_prices').select('item_id, price'),
        supabase
          .from('salary_basket_monthly_snapshots')
          .select(
            'snapshot_month, avg_total_cost, min_total_cost, max_total_cost, pct_of_salary, salary_value'
          )
          .eq('basket_id', basketId)
          // Newest 6 months (ascending + limit returned the OLDEST 6); reversed below to oldest -> newest.
          .order('snapshot_month', { ascending: false })
          .limit(6),
        supabase
          .from('salary_basket_monthly_snapshots')
          .select('avg_total_cost, min_total_cost, max_total_cost, pct_of_salary, salary_value')
          .eq('basket_id', basketId)
          .order('snapshot_month', { ascending: false })
          .limit(1)
          .single(),
      ]);

      const items = (itemsRes.data ?? []) as unknown as BasketItem[];
      const snapshots: Snapshot[] = [...(snapshotsRes.data ?? [])].reverse();
      const latestSnapshot = summaryRes.data;

      // Compute avg prices
      const priceMap: Record<string, number[]> = {};
      for (const p of pricesRes.data ?? []) {
        if (!priceMap[(p as ChainPrice).item_id]) priceMap[(p as ChainPrice).item_id] = [];
        priceMap[(p as ChainPrice).item_id].push((p as ChainPrice).price);
      }
      const avgPriceMap: Record<string, number> = {};
      for (const [id, prices] of Object.entries(priceMap)) {
        avgPriceMap[id] = prices.reduce((a, b) => a + b, 0) / prices.length;
      }

      const salary = SALARIO_MINIMO * salaryTier;
      const avgCost = latestSnapshot?.avg_total_cost ?? 0;
      const minCost = latestSnapshot?.min_total_cost ?? 0;
      const maxCost = latestSnapshot?.max_total_cost ?? 0;
      const pctSalary = latestSnapshot?.pct_of_salary ?? 0;
      const remaining = salary - avgCost;

      // ─── Build PDF ───────────────────────────────────────────────────────────
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const pageH = 297;
      const marginL = 15;
      const marginR = 15;
      const contentW = pageW - marginL - marginR;
      let y = 0;

      // ── Header bar ──────────────────────────────────────────────────────────
      doc.setFillColor(30, 64, 175); // blue-800
      doc.rect(0, 0, pageW, 22, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(13);
      doc.setFont('helvetica', 'bold');
      doc.text('PrecoBR — Relatório Salarial', marginL, 10);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      const now = new Date().toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
      doc.text(`Gerado em ${now}`, marginL, 17);
      y = 30;

      // ── Basket type title ────────────────────────────────────────────────────
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(getBasketLabel(basketType), marginL, y);
      y += 6;
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Faixa salarial: ${salaryTier} salário(s) mínimo(s) · R$ ${salary.toFixed(2)}/mês`,
        marginL,
        y
      );
      y += 10;

      // ── Cost summary box ─────────────────────────────────────────────────────
      const statusLabel = getStatusLabel(pctSalary);
      const statusColors: Record<string, [number, number, number]> = {
        Crítico: [220, 38, 38],
        Elevado: [217, 119, 6],
        Moderado: [3, 105, 161],
        Confortável: [5, 150, 105],
      };
      const [sr, sg, sb] = statusColors[statusLabel] ?? [30, 64, 175];

      doc.setFillColor(248, 250, 252);
      doc.roundedRect(marginL, y, contentW, 38, 3, 3, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(marginL, y, contentW, 38, 3, 3, 'S');

      // Status badge
      doc.setFillColor(sr, sg, sb);
      doc.roundedRect(marginL + 4, y + 4, 28, 7, 2, 2, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.text(statusLabel, marginL + 18, y + 9, { align: 'center' });

      // Main cost
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text(avgCost > 0 ? `R$ ${avgCost.toFixed(2)}` : '—', marginL + 4, y + 22);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text('custo médio da cesta', marginL + 4, y + 28);

      // Right side stats
      const col2 = marginL + contentW / 2 + 4;
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('Salário:', col2, y + 12);
      doc.text('Comprometido:', col2, y + 19);
      doc.text('Sobra estimada:', col2, y + 26);
      doc.text('Faixa (min–max):', col2, y + 33);

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text(`R$ ${salary.toFixed(2)}`, col2 + 35, y + 12);
      doc.setTextColor(sr, sg, sb);
      doc.text(pctSalary > 0 ? `${pctSalary.toFixed(1)}%` : '—', col2 + 35, y + 19);
      doc.setTextColor(
        remaining >= 0 ? 5 : 220,
        remaining >= 0 ? 150 : 38,
        remaining >= 0 ? 105 : 38
      );
      doc.text(avgCost > 0 ? `R$ ${remaining.toFixed(2)}` : '—', col2 + 35, y + 26);
      doc.setTextColor(15, 23, 42);
      doc.text(
        minCost > 0 ? `R$ ${minCost.toFixed(2)} – R$ ${maxCost.toFixed(2)}` : '—',
        col2 + 35,
        y + 33
      );
      y += 46;

      // ── Section: Product list ────────────────────────────────────────────────
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text('Composição da Cesta', marginL, y);
      y += 5;

      // Table header
      const _colWidths = [65, 28, 22, 22, 23];
      const colX = [marginL, marginL + 65, marginL + 93, marginL + 115, marginL + 137];
      const headers = ['Produto', 'Categoria', 'Qtd.', 'Preço Unit.', 'Total'];

      doc.setFillColor(30, 64, 175);
      doc.rect(marginL, y, contentW, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      headers.forEach((h, i) => {
        doc.text(h, colX[i] + 2, y + 5);
      });
      y += 7;

      // Table rows
      doc.setFont('helvetica', 'normal');
      let rowIndex = 0;
      for (const item of items) {
        const info = item.cesta_basica_items;
        const avgPrice = avgPriceMap[item.item_id] ?? 0;
        const adjustedQty = info.quantity * item.quantity_multiplier;
        const lineTotal = avgPrice * item.quantity_multiplier;

        if (y > pageH - 20) {
          doc.addPage();
          y = 15;
        }

        // Alternating row background
        if (rowIndex % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(marginL, y, contentW, 6.5, 'F');
        }

        doc.setTextColor(15, 23, 42);
        doc.setFontSize(7.5);

        // Product name (truncate if needed)
        const nameStr = info.name.length > 28 ? info.name.substring(0, 26) + '…' : info.name;
        doc.text(nameStr, colX[0] + 2, y + 4.5);

        const catStr =
          info.category.length > 16 ? info.category.substring(0, 14) + '…' : info.category;
        doc.setTextColor(100, 116, 139);
        doc.text(catStr, colX[1] + 2, y + 4.5);

        doc.setTextColor(15, 23, 42);
        const qtyStr = `${adjustedQty % 1 === 0 ? adjustedQty.toFixed(0) : adjustedQty.toFixed(1)} ${info.unit}`;
        doc.text(qtyStr, colX[2] + 2, y + 4.5);

        doc.text(avgPrice > 0 ? `R$ ${avgPrice.toFixed(2)}` : '—', colX[3] + 2, y + 4.5);

        doc.setFont('helvetica', 'bold');
        doc.text(lineTotal > 0 ? `R$ ${lineTotal.toFixed(2)}` : '—', colX[4] + 2, y + 4.5);
        doc.setFont('helvetica', 'normal');

        // Row border
        doc.setDrawColor(226, 232, 240);
        doc.line(marginL, y + 6.5, marginL + contentW, y + 6.5);

        y += 6.5;
        rowIndex++;
      }

      // Total row
      const totalCost = items.reduce((sum, item) => {
        const avgPrice = avgPriceMap[item.item_id] ?? 0;
        return sum + avgPrice * item.quantity_multiplier;
      }, 0);

      doc.setFillColor(30, 64, 175);
      doc.rect(marginL, y, contentW, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.text('TOTAL ESTIMADO', colX[0] + 2, y + 5);
      doc.text(totalCost > 0 ? `R$ ${totalCost.toFixed(2)}` : '—', colX[4] + 2, y + 5);
      y += 14;

      // ── Section: 6-month price trend chart ──────────────────────────────────
      if (snapshots.length > 0) {
        if (y > pageH - 80) {
          doc.addPage();
          y = 15;
        }

        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text('Tendência de Preço — Últimos 6 Meses', marginL, y);
        y += 6;

        // Draw chart area background
        const chartH = 55;
        const chartW = contentW;
        const chartX = marginL;
        const chartY = y;

        doc.setFillColor(248, 250, 252);
        doc.roundedRect(chartX, chartY, chartW, chartH, 3, 3, 'F');
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(chartX, chartY, chartW, chartH, 3, 3, 'S');

        // Compute scale
        const costs = snapshots.map((s) => s.avg_total_cost).filter((v) => v > 0);
        const minVal = costs.length > 0 ? Math.min(...costs) * 0.95 : 0;
        const maxVal = costs.length > 0 ? Math.max(...costs) * 1.05 : 100;
        const range = maxVal - minVal || 1;

        const padL = 18;
        const padR = 8;
        const padT = 8;
        const padB = 14;
        const plotW = chartW - padL - padR;
        const plotH = chartH - padT - padB;

        // Y-axis gridlines & labels (3 lines)
        doc.setFontSize(6);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(148, 163, 184);
        for (let i = 0; i <= 2; i++) {
          const val = minVal + (range * i) / 2;
          const gy = chartY + padT + plotH - (plotH * i) / 2;
          doc.setDrawColor(226, 232, 240);
          doc.line(chartX + padL, gy, chartX + padL + plotW, gy);
          doc.text(`R$${val.toFixed(0)}`, chartX + padL - 2, gy + 1.5, { align: 'right' });
        }

        // Plot lines
        if (snapshots.length >= 2) {
          const stepX = plotW / (snapshots.length - 1);

          // Min line (dashed green)
          doc.setDrawColor(5, 150, 105);
          doc.setLineWidth(0.4);
          for (let i = 0; i < snapshots.length - 1; i++) {
            const x1 = chartX + padL + i * stepX;
            const x2 = chartX + padL + (i + 1) * stepX;
            const y1 =
              chartY + padT + plotH - ((snapshots[i].min_total_cost - minVal) / range) * plotH;
            const y2 =
              chartY + padT + plotH - ((snapshots[i + 1].min_total_cost - minVal) / range) * plotH;
            doc.setLineDashPattern([1, 1], 0);
            doc.line(x1, y1, x2, y2);
          }

          // Max line (dashed red)
          doc.setDrawColor(220, 38, 38);
          for (let i = 0; i < snapshots.length - 1; i++) {
            const x1 = chartX + padL + i * stepX;
            const x2 = chartX + padL + (i + 1) * stepX;
            const y1 =
              chartY + padT + plotH - ((snapshots[i].max_total_cost - minVal) / range) * plotH;
            const y2 =
              chartY + padT + plotH - ((snapshots[i + 1].max_total_cost - minVal) / range) * plotH;
            doc.line(x1, y1, x2, y2);
          }

          // Avg line (solid blue)
          doc.setDrawColor(30, 64, 175);
          doc.setLineWidth(1);
          doc.setLineDashPattern([], 0);
          for (let i = 0; i < snapshots.length - 1; i++) {
            const x1 = chartX + padL + i * stepX;
            const x2 = chartX + padL + (i + 1) * stepX;
            const y1 =
              chartY + padT + plotH - ((snapshots[i].avg_total_cost - minVal) / range) * plotH;
            const y2 =
              chartY + padT + plotH - ((snapshots[i + 1].avg_total_cost - minVal) / range) * plotH;
            doc.line(x1, y1, x2, y2);
          }

          // Dots + month labels
          doc.setFontSize(6);
          doc.setFont('helvetica', 'normal');
          snapshots.forEach((s, i) => {
            const px = chartX + padL + i * stepX;
            const py = chartY + padT + plotH - ((s.avg_total_cost - minVal) / range) * plotH;
            doc.setFillColor(30, 64, 175);
            doc.circle(px, py, 1.2, 'F');
            doc.setTextColor(100, 116, 139);
            doc.text(formatMonth(s.snapshot_month), px, chartY + chartH - 2, { align: 'center' });
          });
        } else if (snapshots.length === 1) {
          const px = chartX + padL + plotW / 2;
          const py = chartY + padT + plotH / 2;
          doc.setFillColor(30, 64, 175);
          doc.circle(px, py, 1.5, 'F');
          doc.setFontSize(6);
          doc.setTextColor(100, 116, 139);
          doc.text(formatMonth(snapshots[0].snapshot_month), px, chartY + chartH - 2, {
            align: 'center',
          });
        }

        // Legend
        y = chartY + chartH + 5;
        const legendItems = [
          { label: 'Custo Médio', r: 30, g: 64, b: 175, dash: false },
          { label: 'Mínimo', r: 5, g: 150, b: 105, dash: true },
          { label: 'Máximo', r: 220, g: 38, b: 38, dash: true },
        ];
        let lx = marginL;
        legendItems.forEach(({ label, r, g, b }) => {
          doc.setFillColor(r, g, b);
          doc.rect(lx, y - 2.5, 8, 2, 'F');
          doc.setTextColor(100, 116, 139);
          doc.setFontSize(7);
          doc.text(label, lx + 10, y);
          lx += 38;
        });

        // Trend note
        if (snapshots.length >= 2 && snapshots[0].avg_total_cost > 0) {
          const trend =
            ((snapshots[snapshots.length - 1].avg_total_cost - snapshots[0].avg_total_cost) /
              snapshots[0].avg_total_cost) *
            100;
          y += 6;
          doc.setFontSize(7.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(100, 116, 139);
          doc.text(
            `Variação no período: ${trend > 0 ? '+' : ''}${trend.toFixed(1)}% (${formatMonth(snapshots[0].snapshot_month)} → ${formatMonth(snapshots[snapshots.length - 1].snapshot_month)})`,
            marginL,
            y
          );
        }
      }

      // ── Footer ───────────────────────────────────────────────────────────────
      const totalPages = (
        doc as unknown as { internal: { getNumberOfPages: () => number } }
      ).internal.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFillColor(248, 250, 252);
        doc.rect(0, pageH - 10, pageW, 10, 'F');
        doc.setDrawColor(226, 232, 240);
        doc.line(0, pageH - 10, pageW, pageH - 10);
        doc.setFontSize(7);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(148, 163, 184);
        doc.text('PrecoBR · Dados de preços coletados automaticamente', marginL, pageH - 4);
        doc.text(`Página ${p} de ${totalPages}`, pageW - marginR, pageH - 4, { align: 'right' });
      }

      // ── Save ─────────────────────────────────────────────────────────────────
      const tierLabel = `${salaryTier}sm`;
      const basketSlug = basketType.replace('cesta-', 'cesta+').replace('cesta', 'cesta-basica');
      const dateStr = new Date().toISOString().slice(0, 10);
      doc.save(`relatorio-salarial-${tierLabel}-${basketSlug}-${dateStr}.pdf`);
      trackEngagement('/relatorios-salario', 'export', 'pdf_download', {
        salary_tier: salaryTier,
        basket_type: basketType,
        basket_id: basketId,
      });
    } catch (err) {
      console.error('PDF export error:', err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      onClick={handleExport}
      disabled={loading}
      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent/90 active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
    >
      {loading ? (
        <>
          <Loader2 size={15} className="animate-spin" />
          <span>Gerando PDF…</span>
        </>
      ) : (
        <>
          <Download size={15} />
          <span>Exportar PDF</span>
        </>
      )}
    </button>
  );
}

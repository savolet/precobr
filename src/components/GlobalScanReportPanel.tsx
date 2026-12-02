'use client';

import React from 'react';
import { CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { FAILURE_KIND_LABELS, type GlobalScanSummary } from '@/lib/services/globalScan';
import Icon from '@/components/ui/AppIcon';
import ChainDetailTable from '@/components/ChainDetailTable';

interface GlobalScanReportPanelProps {
  summary: GlobalScanSummary | null;
}

/**
 * Result of a "Varredura Global": prices saved, chains with data, chains that failed (and why)
 * and how many products already have >= 2 observations (usable for inflation).
 */
export default function GlobalScanReportPanel({ summary }: GlobalScanReportPanelProps) {
  if (!summary || !summary.report) return null;
  const r = summary.report;
  const failed = !summary.ok && !summary.cancelled;
  const Icon = failed ? XCircle : r.chainsFailed > 0 ? AlertTriangle : CheckCircle2;
  const tone = failed
    ? 'border-danger/30 bg-danger/5 text-danger'
    : r.chainsFailed > 0
      ? 'border-warning/30 bg-warning/5 text-warning'
      : 'border-success/30 bg-success/5 text-success';

  const stats: Array<{ label: string; value: string }> = [
    { label: 'Preços gravados', value: r.pricesSaved.toLocaleString('pt-BR') },
    { label: 'Redes com dados', value: String(r.chainsWithData) },
    { label: 'Redes com falha', value: String(r.chainsFailed) },
    {
      label: 'Produtos com ≥ 2 observações',
      value: r.productsWithHistory === null ? '—' : r.productsWithHistory.toLocaleString('pt-BR'),
    },
  ];

  return (
    <div className={`rounded-xl border p-4 mt-3 ${tone}`}>
      <div className="flex items-center gap-2 mb-3">
        <Icon size={16} />
        <p className="text-sm font-semibold">
          {failed ? 'Varredura marcada como falha' : 'Resultado da varredura global'}
        </p>
      </div>
      {failed && summary.errorMessage && (
        <p className="text-xs mb-3 text-foreground/80">{summary.errorMessage}</p>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg bg-card border border-border p-3">
            <p className="text-lg font-bold tabular-nums text-foreground">{s.value}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>
      {r.productsWithHistory !== null && r.productsWithHistory === 0 && (
        <p className="text-xs mt-3 text-foreground/80">
          Nenhum produto tem duas observações ainda: a inflação aparece como &quot;Sem dados
          suficientes&quot; até a próxima varredura (com pelo menos 24 h de intervalo).
        </p>
      )}
      {r.regionsTotal !== undefined && r.regionsTotal > 0 && (
        <p className="text-xs mt-3 text-foreground/80">
          Cache de KPIs recalculado por região: {r.regionsRefreshed ?? 0} de {r.regionsTotal}.
        </p>
      )}
      {r.metricsError && (
        <p className="text-xs mt-3 text-danger">
          Não foi possível atualizar a série semanal de inflação: {r.metricsError}
        </p>
      )}
      {r.chainDetails && r.chainDetails.length > 0 && <ChainDetailTable rows={r.chainDetails} />}
      {r.failures.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-foreground mb-1.5">Redes sem preços e motivo</p>
          <ul className="flex flex-col gap-1 max-h-48 overflow-y-auto">
            {r.failures.map((f) => (
              <li key={f.chainId} className="text-xs text-foreground/80 flex gap-2">
                <span className="font-medium">{f.chainName}</span>
                <span className="text-muted-foreground">
                  —{' '}
                  {FAILURE_KIND_LABELS[f.failureKind ?? 'unknown'] ??
                    f.failureKind ??
                    'Sem detalhe'}
                  {f.message ? `: ${f.message}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

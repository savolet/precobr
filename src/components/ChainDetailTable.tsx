'use client';

import React from 'react';
import { FAILURE_KIND_LABELS } from '@/lib/services/globalScan';

export interface ChainDetailRow {
  chainId: string;
  chainName: string;
  pricesSaved: number;
  productsAttempted: number;
  durationMs: number;
  failureKind: string | null;
  message: string | null;
}

function fmtDur(ms: number): string {
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

// Reason shown per chain. A chain with zero saved prices is NEVER shown as "ok".
function reasonFor(row: ChainDetailRow): { label: string; tone: 'ok' | 'warn' | 'bad' } {
  if (row.pricesSaved > 0 && row.failureKind === 'budget') {
    return { label: 'Parcial · tempo limite do lote', tone: 'warn' };
  }
  if (row.pricesSaved > 0) return { label: 'Preços gravados', tone: 'ok' };
  const kind = row.failureKind ?? 'no_match';
  return { label: FAILURE_KIND_LABELS[kind] ?? kind, tone: 'bad' };
}

export default function ChainDetailTable({ rows }: { rows: ChainDetailRow[] }) {
  if (!rows || rows.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold text-foreground mb-1.5">Transparência por rede</p>
      <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-lg border border-border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th scope="col" className="text-left px-2 py-1.5 font-semibold">
                Rede
              </th>
              <th scope="col" className="text-right px-2 py-1.5 font-semibold">
                Preços gravados
              </th>
              <th scope="col" className="text-right px-2 py-1.5 font-semibold">
                Produtos tentados
              </th>
              <th scope="col" className="text-left px-2 py-1.5 font-semibold">
                Situação / motivo
              </th>
              <th scope="col" className="text-right px-2 py-1.5 font-semibold">
                Tempo
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const reason = reasonFor(row);
              const tone =
                reason.tone === 'ok'
                  ? 'text-success'
                  : reason.tone === 'warn'
                    ? 'text-warning'
                    : 'text-danger';
              return (
                <tr key={row.chainId} className="border-t border-border/60">
                  <td className="px-2 py-1.5 font-medium text-foreground">{row.chainName}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {row.pricesSaved.toLocaleString('pt-BR')}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {row.productsAttempted.toLocaleString('pt-BR')}
                  </td>
                  <td className="px-2 py-1.5">
                    <span className={`font-semibold ${tone}`}>{reason.label}</span>
                    {row.message && reason.tone !== 'ok' ? (
                      <span className="text-muted-foreground"> — {row.message}</span>
                    ) : null}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{fmtDur(row.durationMs)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

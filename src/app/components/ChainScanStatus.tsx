'use client';

import React, { useEffect, useState } from 'react';
import { formatSignedPct } from '@/lib/formatPct';
import { CheckCircle2, AlertTriangle, XCircle, Clock } from 'lucide-react';
import { fetchChains, fetchScanHistory } from '@/lib/services/dbService';

interface Chain {
  id: string;
  name: string;
  short_name?: string | null;
  scan_status?: string | null;
  last_scan?: string | null;
  last_scan_at?: string | null;
  coverage_rate?: number | null;
}

interface ScanRun {
  id: string;
  run_date: string;
  run_time?: string | null;
  products_found?: number | null;
  new_products?: number | null;
  price_changes?: number | null;
  avg_inflation?: number | null;
  run_status?: string | null;
}

function StatusIcon({ status }: { status: string | null | undefined }) {
  if (status === 'success' || status === 'completed')
    return <CheckCircle2 size={14} className="text-success flex-shrink-0" />;
  if (status === 'warning' || status === 'partial')
    return <AlertTriangle size={14} className="text-warning flex-shrink-0" />;
  if (status === 'error') return <XCircle size={14} className="text-danger flex-shrink-0" />;
  return <CheckCircle2 size={14} className="text-success flex-shrink-0" />;
}

function CoverageBar({ rate }: { rate: number }) {
  const color = rate >= 95 ? 'bg-success' : rate >= 80 ? 'bg-warning' : 'bg-danger';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${color}`}
          style={{ width: `${rate}%` }}
        />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground w-10 text-right">{rate}%</span>
    </div>
  );
}

export default function ChainScanStatus({ refreshKey }: { refreshKey?: number }) {
  const [chains, setChains] = useState<Chain[]>([]);
  const [scanRuns, setScanRuns] = useState<ScanRun[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchChains(), fetchScanHistory(5)])
      .then(([chainsData, runsData]) => {
        setChains((chainsData as Chain[]) ?? []);
        setScanRuns((runsData as ScanRun[]) ?? []);
        setLoading(false);
      })
      .catch(() => {
        setChains([]);
        setScanRuns([]);
        setLoading(false);
      });
  }, [refreshKey]);

  const latestScan = scanRuns[0];

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="card p-5 flex flex-col gap-4"
      >
        <div className="h-5 w-40 bg-muted animate-pulse rounded" />
        <div className="h-24 bg-muted animate-pulse rounded-xl" />
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 bg-muted animate-pulse rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="card p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="section-header">Status das Varreduras</h2>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success/10 border border-success/20">
          <div className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
          <span className="text-xs font-semibold text-success">Ao vivo</span>
        </div>
      </div>

      {/* Last scan summary */}
      {latestScan ? (
        <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-muted/50 border border-border">
          <div>
            <p className="metric-label text-xs">Última varredura</p>
            <p className="text-sm font-bold text-foreground mt-0.5">{latestScan.run_date}</p>
            <p className="text-xs text-muted-foreground">{latestScan.run_time ?? ''}</p>
          </div>
          <div>
            <p className="metric-label text-xs">Produtos encontrados</p>
            <p className="text-sm font-bold text-foreground mt-0.5 tabular-nums">
              {(latestScan.products_found ?? 0).toLocaleString('pt-BR')}
            </p>
            <p className="text-xs text-success">+{latestScan.new_products ?? 0} novos</p>
          </div>
          <div>
            <p className="metric-label text-xs">Mudanças de preço</p>
            <p className="text-sm font-bold text-foreground mt-0.5 tabular-nums">
              {(latestScan.price_changes ?? 0).toLocaleString('pt-BR')}
            </p>
          </div>
          <div>
            <p className="metric-label text-xs">Inflação média</p>
            <p className="text-sm font-bold text-danger mt-0.5 tabular-nums">
              {formatSignedPct(latestScan.avg_inflation ?? 0, 2)}
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3 rounded-xl bg-muted/50 border border-border text-xs text-muted-foreground text-center">
          Nenhuma varredura registrada ainda
        </div>
      )}

      {/* Próxima varredura */}
      <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-primary/5 border border-primary/15">
        <Clock size={14} className="text-primary flex-shrink-0" />
        <div>
          <p className="text-xs font-semibold text-primary">Próxima varredura automática</p>
          <p className="text-xs text-muted-foreground">Sábado às 02:00 (agendamento semanal)</p>
        </div>
      </div>

      {/* Chain list */}
      {chains.length > 0 && (
        <div className="flex flex-col gap-2">
          {chains.map((chain) => (
            <div
              key={chain.id}
              className="flex flex-col gap-1.5 p-2.5 rounded-lg hover:bg-muted/50 transition-colors duration-100"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <StatusIcon status={chain.scan_status} />
                  <span className="text-sm font-medium text-foreground truncate">
                    {chain.short_name ?? chain.name}
                  </span>
                </div>
                {chain.last_scan_at && (
                  <span className="text-xs text-muted-foreground flex-shrink-0 tabular-nums">
                    {new Date(chain.last_scan_at).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
              <CoverageBar rate={chain.coverage_rate ?? 100} />
            </div>
          ))}
        </div>
      )}

      {/* Scan history mini */}
      {scanRuns.length > 0 && (
        <div className="border-t border-border pt-3">
          <p className="metric-label text-xs mb-2">Histórico recente</p>
          <div className="flex flex-col gap-1.5">
            {scanRuns.map((scan) => (
              <div key={scan.id} className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground tabular-nums">{scan.run_date}</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {(scan.products_found ?? 0).toLocaleString('pt-BR')} produtos
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    scan.run_status === 'completed' ? 'text-success' : 'text-warning'
                  }`}
                >
                  {scan.run_status === 'completed' ? '✓ Completo' : '⚠ Parcial'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

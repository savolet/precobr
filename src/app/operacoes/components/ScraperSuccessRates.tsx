'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRows } from '@/lib/fetchAllRows';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

interface ChainRate {
  chain: string;
  chainId: string;
  success: number;
  partial: number;
  failed: number;
  total: number;
  rate: number;
}

interface ScraperSuccessRatesProps {
  timeRange: '7d' | '30d' | '90d';
  selectedChain: string | null;
  onChainSelect: (chain: string | null) => void;
}

const RANGE_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };

function getBarColor(rate: number) {
  if (rate >= 85) return 'var(--color-success, #22c55e)';
  if (rate >= 65) return 'var(--color-warning, #f59e0b)';
  return 'var(--color-danger, #ef4444)';
}

export default function ScraperSuccessRates({
  timeRange,
  selectedChain,
  onChainSelect,
}: ScraperSuccessRatesProps) {
  const [data, setData] = useState<ChainRate[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const days = RANGE_DAYS[timeRange];
      const since = new Date(Date.now() - days * 86400000).toISOString();

      // Real per-chain outcomes: scan_chain_results has one row per chain per scan.
      const { data: chains } = await supabase
        .from('supermarket_chains')
        .select('id, name, short_name')
        .eq('enabled', true)
        .order('stores', { ascending: false });

      if (!chains || chains.length === 0) {
        setData([]);
        setLoading(false);
        return;
      }

      const chainIds = chains.map((c) => c.id);
      let rows: { chain_id: string; result_status: string }[] = [];
      try {
        rows = await fetchAllRows<{ chain_id: string; result_status: string }>((from, to) =>
          supabase
            .from('scan_chain_results')
            .select('chain_id, result_status')
            .in('chain_id', chainIds)
            .gte('created_at', since)
            .order('id', { ascending: true })
            .range(from, to)
        );
      } catch (err) {
        console.error('[ScraperSuccessRates] failed to load scan_chain_results:', err);
      }

      const tally = new Map<string, { success: number; partial: number; failed: number }>();
      for (const r of rows) {
        const t = tally.get(r.chain_id) ?? { success: 0, partial: 0, failed: 0 };
        if (r.result_status === 'success') t.success++;
        else if (r.result_status === 'warning') t.partial++;
        else t.failed++;
        tally.set(r.chain_id, t);
      }

      // Chains without any scan in the period are omitted instead of being shown with an invented rate.
      const result: ChainRate[] = chains
        .filter((c) => tally.has(c.id))
        .map((c) => {
          const t = tally.get(c.id)!;
          const total = t.success + t.partial + t.failed;
          return {
            chain: c.short_name || c.name,
            chainId: c.id,
            success: t.success,
            partial: t.partial,
            failed: t.failed,
            total,
            rate: total > 0 ? Math.round((t.success / total) * 100) : 0,
          };
        });

      setData(result.sort((a, b) => b.rate - a.rate));
      setLoading(false);
    }
    load();
  }, [timeRange]);

  const chartData = data.map((d) => ({
    name: d.chain.length > 10 ? d.chain.slice(0, 10) + '…' : d.chain,
    fullName: d.chain,
    'Taxa (%)': d.rate,
    rate: d.rate,
  }));

  return (
    <div className="card p-5 h-full">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-bold text-foreground">Taxa de Sucesso por Rede</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            % de varreduras concluídas com sucesso
          </p>
        </div>
        {selectedChain && (
          <button
            onClick={() => onChainSelect(null)}
            className="text-xs text-primary hover:underline flex items-center gap-1"
          >
            Limpar filtro
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-52 flex items-center justify-center">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : data.length === 0 ? (
        <div className="h-52 flex items-center justify-center text-sm text-muted-foreground">
          Nenhuma rede ativa encontrada.
        </div>
      ) : (
        <>
          <div className="h-52 mb-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                accessibilityLayer
                data={chartData}
                margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border, #e5e7eb)"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: 'var(--color-muted-foreground, #6b7280)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: 'var(--color-muted-foreground, #6b7280)' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  formatter={(v: number) => [`${v}%`, 'Taxa de Sucesso']}
                  labelFormatter={(l) => chartData.find((d) => d.name === l)?.fullName ?? l}
                  contentStyle={{
                    background: 'var(--color-card, #fff)',
                    border: '1px solid var(--color-border, #e5e7eb)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="Taxa (%)" radius={[4, 4, 0, 0]} maxBarSize={36}>
                  {chartData.map((entry, i) => (
                    <Cell
                      key={i}
                      fill={getBarColor(entry.rate)}
                      opacity={selectedChain && selectedChain !== entry.fullName ? 0.35 : 1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="text-left py-2 text-muted-foreground font-medium">
                    Rede
                  </th>
                  <th scope="col" className="text-right py-2 text-muted-foreground font-medium">
                    Sucesso
                  </th>
                  <th scope="col" className="text-right py-2 text-muted-foreground font-medium">
                    Parcial
                  </th>
                  <th scope="col" className="text-right py-2 text-muted-foreground font-medium">
                    Erro
                  </th>
                  <th scope="col" className="text-right py-2 text-muted-foreground font-medium">
                    Taxa
                  </th>
                  <th scope="col" className="w-6">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr
                    key={row.chainId}
                    onClick={() => onChainSelect(selectedChain === row.chain ? null : row.chain)}
                    className={`border-b border-border/50 cursor-pointer transition-colors hover:bg-muted/40 ${
                      selectedChain === row.chain ? 'bg-primary/5' : ''
                    }`}
                  >
                    <td className="py-2 font-medium text-foreground">{row.chain}</td>
                    <td className="py-2 text-right tabular-nums">
                      <span className="flex items-center justify-end gap-1 text-success">
                        <CheckCircle2 size={10} />
                        {row.success}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <span className="flex items-center justify-end gap-1 text-warning">
                        <AlertTriangle size={10} />
                        {row.partial}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <span className="flex items-center justify-end gap-1 text-danger">
                        <XCircle size={10} />
                        {row.failed}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <span
                        className={`font-bold ${
                          row.rate >= 85
                            ? 'text-success'
                            : row.rate >= 65
                              ? 'text-warning'
                              : 'text-danger'
                        }`}
                      >
                        {row.rate}%
                      </span>
                    </td>
                    <td className="py-2 text-right">
                      <ChevronRight size={12} className="text-muted-foreground" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

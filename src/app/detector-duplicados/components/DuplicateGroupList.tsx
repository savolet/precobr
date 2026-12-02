'use client';

import React from 'react';
import { DuplicateGroup } from './duplicateData';
import { AlertCircle, CheckCircle2, XCircle, ChevronRight } from 'lucide-react';

interface Props {
  groups: DuplicateGroup[];
  selectedGroupId: string | null;
  onSelect: (group: DuplicateGroup) => void;
}

function ConfidenceBadge({ value }: { value: number }) {
  const color =
    value >= 85
      ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
      : value >= 60
        ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
        : 'bg-slate-500/15 text-slate-400 border-slate-500/30';
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${color}`}>
      {value}%
    </span>
  );
}

function StatusIcon({ status }: { status: DuplicateGroup['status'] }) {
  if (status === 'merged') return <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />;
  if (status === 'dismissed') return <XCircle size={14} className="text-slate-400 shrink-0" />;
  return <AlertCircle size={14} className="text-amber-500 shrink-0" />;
}

export default function DuplicateGroupList({ groups, selectedGroupId, onSelect }: Props) {
  if (groups.length === 0) {
    return (
      <div className="bg-card border border-border/60 rounded-xl p-10 flex flex-col items-center justify-center gap-3 text-center">
        <CheckCircle2 size={36} className="text-emerald-500/50" />
        <p className="text-sm text-muted-foreground">
          Nenhum grupo encontrado com os filtros aplicados.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border/60 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Grupos de Duplicatas</h2>
        <span className="text-xs text-muted-foreground">{groups.length} grupos</span>
      </div>
      <div className="divide-y divide-border/40 max-h-[600px] overflow-y-auto">
        {groups.map((group) => (
          <button
            key={group.id}
            onClick={() => onSelect(group)}
            className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors hover:bg-muted/30 ${
              selectedGroupId === group.id ? 'bg-amber-500/8 border-l-2 border-l-amber-500' : ''
            }`}
          >
            <StatusIcon status={group.status} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-foreground truncate">
                  {group.productName}
                </span>
                <ConfidenceBadge value={group.confidence} />
              </div>
              <div className="flex items-center gap-3 mt-1 flex-wrap">
                <span className="text-xs text-muted-foreground">{group.category}</span>
                <span className="text-xs text-muted-foreground">•</span>
                <span className="text-xs text-muted-foreground">
                  {group.products.length} variantes
                </span>
                <span className="text-xs text-muted-foreground">•</span>
                <span className="text-xs text-muted-foreground">
                  {
                    group.products.flatMap((p) => p.chains).filter((v, i, a) => a.indexOf(v) === i)
                      .length
                  }{' '}
                  redes
                </span>
              </div>
              <div className="flex gap-1 mt-1.5 flex-wrap">
                {group.matchReasons.map((r) => (
                  <span
                    key={r}
                    className="text-[10px] bg-muted/60 text-muted-foreground px-1.5 py-0.5 rounded"
                  >
                    {r}
                  </span>
                ))}
              </div>
            </div>
            <ChevronRight size={14} className="text-muted-foreground shrink-0 mt-1" />
          </button>
        ))}
      </div>
    </div>
  );
}

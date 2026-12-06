'use client';

import React, { useState } from 'react';
import { DuplicateGroup, DuplicateProduct } from './duplicateData';
import {
  CheckCircle2,
  XCircle,
  Merge,
  Star,
  ShoppingCart,
  Package,
  Hash,
  AlertTriangle,
  Loader2,
} from 'lucide-react';

interface Props {
  group: DuplicateGroup | null;
  onMerge: (groupId: string, canonicalId: string) => void;
  onDismiss: (groupId: string) => void;
  isSaving?: boolean;
}

function ConfidenceBar({ value }: { value: number }) {
  const color = value >= 85 ? 'bg-rose-500' : value >= 60 ? 'bg-amber-500' : 'bg-slate-400';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${value}%` }}
        />
      </div>
      <span
        className={`text-xs font-bold ${
          value >= 85 ? 'text-rose-500' : value >= 60 ? 'text-amber-500' : 'text-slate-400'
        }`}
      >
        {value}%
      </span>
    </div>
  );
}

function ProductCard({
  product,
  isCanonical,
  isSelected,
  onSelect,
  disabled,
}: {
  product: DuplicateProduct;
  isCanonical: boolean;
  isSelected: boolean;
  onSelect: () => void;
  disabled: boolean;
}) {
  return (
    <button
      onClick={onSelect}
      disabled={disabled}
      className={`w-full text-left rounded-xl border p-3.5 transition-all ${
        isSelected
          ? 'border-amber-500 bg-amber-500/8 ring-1 ring-amber-500/30'
          : 'border-border/60 bg-background hover:border-amber-500/40 hover:bg-muted/20'
      } ${disabled ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-medium text-foreground">{product.name}</span>
            {isSelected && !disabled && (
              <span className="text-[10px] bg-amber-500 text-white px-1.5 py-0.5 rounded font-semibold">
                CANÔNICO
              </span>
            )}
            {isCanonical && disabled && (
              <span className="text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded font-semibold flex items-center gap-0.5">
                <Star size={8} /> UNIFICADO
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Package size={11} /> {product.brand}
            </span>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Hash size={11} /> {product.ean}
            </span>
            <span className="text-xs text-muted-foreground">{product.unit}</span>
          </div>
          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
            {product.chains.map((c) => (
              <span
                key={c}
                className="flex items-center gap-0.5 text-[10px] bg-muted/60 text-muted-foreground px-1.5 py-0.5 rounded"
              >
                <ShoppingCart size={9} /> {c}
              </span>
            ))}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-semibold text-foreground">
            R$ {product.avgPrice.toFixed(2).replace('.', ',')}
          </div>
          <div className="text-[10px] text-muted-foreground">preço médio</div>
        </div>
      </div>
    </button>
  );
}

type ConfirmMode = 'merge' | 'dismiss' | null;

interface ConfirmDialogProps {
  mode: ConfirmMode;
  group: DuplicateGroup;
  canonicalId: string | null;
  isSaving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmDialog({
  mode,
  group,
  canonicalId,
  isSaving,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const canonical = group.products.find((p) => p.id === canonicalId);
  const isMerge = mode === 'merge';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        role="presentation"
        aria-hidden="true"
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={!isSaving ? onCancel : undefined}
      />

      {/* Dialog */}
      <div className="relative bg-card border border-border/60 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
        {/* Icon + Title */}
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isMerge ? 'bg-amber-500/15' : 'bg-slate-500/15'
            }`}
          >
            {isMerge ? (
              <Merge size={20} className="text-amber-500" />
            ) : (
              <XCircle size={20} className="text-slate-400" />
            )}
          </div>
          <div>
            <h3 className="text-base font-semibold text-foreground">
              {isMerge ? 'Confirmar Unificação' : 'Confirmar Descarte'}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isMerge
                ? 'Esta ação funde as variantes no produto canônico: preços, alertas e listas passam para ele e os duplicados são arquivados.'
                : 'Este grupo será marcado como descartado e não aparecerá nas pendências.'}
            </p>
          </div>
        </div>

        {/* Details */}
        <div className="bg-muted/30 rounded-xl p-3 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">Grupo</span>
            <span className="font-medium text-foreground truncate max-w-[60%] text-right">
              {group.productName}
            </span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">Variantes</span>
            <span className="font-medium text-foreground">{group.products.length} produtos</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">Confiança</span>
            <span
              className={`font-semibold ${
                group.confidence >= 85
                  ? 'text-rose-500'
                  : group.confidence >= 60
                    ? 'text-amber-500'
                    : 'text-slate-400'
              }`}
            >
              {group.confidence}%
            </span>
          </div>
          {isMerge && canonical && (
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Produto canônico</span>
              <span className="font-medium text-foreground truncate max-w-[60%] text-right">
                {canonical.name}
              </span>
            </div>
          )}
        </div>

        {/* Warning */}
        <div
          className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${
            isMerge
              ? 'bg-amber-500/8 border-amber-500/20 text-amber-700'
              : 'bg-slate-500/8 border-slate-500/20 text-slate-500'
          }`}
        >
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          <span>
            {isMerge
              ? 'As variantes duplicadas serão vinculadas ao produto canônico. Esta decisão será registrada no histórico.'
              : 'O grupo será ignorado nas análises futuras. Esta decisão será registrada no histórico.'}
          </span>
        </div>

        {/* Actions */}
        <div className="flex gap-2 pt-1">
          <button
            onClick={onCancel}
            disabled={isSaving}
            className="flex-1 py-2.5 rounded-xl text-sm font-medium text-muted-foreground border border-border/60 hover:bg-muted/30 transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            disabled={isSaving}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-70 ${
              isMerge
                ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm'
                : 'bg-slate-600 hover:bg-slate-700 text-white shadow-sm'
            }`}
          >
            {isSaving ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Salvando…
              </>
            ) : isMerge ? (
              <>
                <Merge size={14} />
                Confirmar Unificação
              </>
            ) : (
              <>
                <XCircle size={14} />
                Confirmar Descarte
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MergePanel({ group, onMerge, onDismiss, isSaving = false }: Props) {
  const [selectedCanonical, setSelectedCanonical] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);

  React.useEffect(() => {
    setSelectedCanonical(null);
    setConfirmMode(null);
  }, [group?.id]);

  if (!group) {
    return (
      <div className="bg-card border border-border/60 rounded-xl p-10 flex flex-col items-center justify-center gap-3 text-center h-full min-h-[300px]">
        <Merge size={36} className="text-muted-foreground/30" />
        <p className="text-sm text-muted-foreground">Selecione um grupo para revisar e unificar</p>
      </div>
    );
  }

  const isPending = group.status === 'pending';
  const isMerged = group.status === 'merged';

  const handleConfirm = () => {
    if (confirmMode === 'merge' && selectedCanonical) {
      onMerge(group.id, selectedCanonical);
    } else if (confirmMode === 'dismiss') {
      onDismiss(group.id);
    }
    setConfirmMode(null);
  };

  return (
    <>
      {confirmMode && (
        <ConfirmDialog
          mode={confirmMode}
          group={group}
          canonicalId={selectedCanonical}
          isSaving={isSaving}
          onConfirm={handleConfirm}
          onCancel={() => setConfirmMode(null)}
        />
      )}

      <div className="bg-card border border-border/60 rounded-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-border/60">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground truncate">{group.productName}</h2>
            {isMerged && (
              <span className="text-xs bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 px-2 py-0.5 rounded-full font-medium shrink-0">
                Unificado
              </span>
            )}
            {group.status === 'dismissed' && (
              <span className="text-xs bg-slate-500/15 text-slate-400 border border-slate-500/30 px-2 py-0.5 rounded-full font-medium shrink-0">
                Descartado
              </span>
            )}
          </div>
          <div className="mt-2">
            <div className="text-xs text-muted-foreground mb-1">Confiança de correspondência</div>
            <ConfidenceBar value={group.confidence} />
          </div>
        </div>

        <div className="p-4 flex-1 overflow-y-auto">
          <div className="mb-3">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-xs font-medium text-foreground">Razões de correspondência</span>
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {group.matchReasons.map((r) => (
                <span
                  key={r}
                  className="text-xs bg-amber-500/10 text-amber-600 border border-amber-500/20 px-2 py-0.5 rounded-full"
                >
                  {r}
                </span>
              ))}
            </div>
          </div>

          <div className="mb-3">
            <p className="text-xs text-muted-foreground mb-2">
              {isPending
                ? 'Selecione o produto canônico (versão unificada) que será mantida no catálogo:'
                : 'Variantes identificadas neste grupo:'}
            </p>
            <div className="space-y-2">
              {group.products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isCanonical={product.id === group.canonicalProductId}
                  isSelected={selectedCanonical === product.id}
                  onSelect={() => isPending && setSelectedCanonical(product.id)}
                  disabled={!isPending}
                />
              ))}
            </div>
          </div>

          {isPending && (
            <div className="flex gap-2 pt-2 border-t border-border/40">
              <button
                onClick={() => selectedCanonical && setConfirmMode('merge')}
                disabled={!selectedCanonical}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  selectedCanonical
                    ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm'
                    : 'bg-muted text-muted-foreground cursor-not-allowed'
                }`}
              >
                <Merge size={15} />
                Unificar Produto
              </button>
              <button
                onClick={() => setConfirmMode('dismiss')}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium text-muted-foreground border border-border/60 hover:bg-muted/30 transition-colors"
              >
                <XCircle size={15} />
                Descartar
              </button>
            </div>
          )}

          {isMerged && (
            <div className="flex items-center gap-2 p-3 bg-emerald-500/8 border border-emerald-500/20 rounded-xl">
              <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
              <p className="text-xs text-emerald-600">
                Produto unificado com sucesso. O produto canônico foi mantido no catálogo.
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

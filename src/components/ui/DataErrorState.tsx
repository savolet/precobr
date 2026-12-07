'use client';

import React from 'react';
import { AlertTriangle, RefreshCw, WifiOff, Database, Inbox } from 'lucide-react';
import type { SupabaseErrorKind } from '@/lib/supabaseValidation';
import { errorMessage } from '@/lib/supabaseValidation';

interface DataErrorStateProps {
  kind?: SupabaseErrorKind | null;
  message?: string | null;
  onRetry?: () => void;
  /** Render a compact inline banner instead of the full centred panel */
  compact?: boolean;
  className?: string;
  /** Minimum height for the full panel variant */
  minHeight?: string;
}

function KindIcon({ kind, className }: { kind?: SupabaseErrorKind | null; className?: string }) {
  if (kind === 'network') return <WifiOff size={20} className={className} />;
  if (kind === 'schema') return <Database size={20} className={className} />;
  if (kind === 'empty') return <Inbox size={20} className={className} />;
  return <AlertTriangle size={20} className={className} />;
}

function iconColor(kind?: SupabaseErrorKind | null): string {
  if (kind === 'network') return 'text-warning';
  if (kind === 'schema') return 'text-muted-foreground';
  if (kind === 'empty') return 'text-muted-foreground';
  return 'text-danger';
}

function titleFor(kind?: SupabaseErrorKind | null): string {
  if (kind === 'network') return 'Sem conexão';
  if (kind === 'schema') return 'Banco de dados indisponível';
  if (kind === 'empty') return 'Sem dados';
  if (kind === 'incomplete') return 'Dados incompletos';
  if (kind === 'auth') return 'Sem permissão';
  return 'Erro ao carregar dados';
}

/**
 * Reusable recovery UI for failed or empty Supabase responses.
 *
 * Usage:
 *   <DataErrorState kind="network" onRetry={reload} />
 *   <DataErrorState kind="empty" message="Nenhum produto encontrado." compact />
 */
export default function DataErrorState({
  kind,
  message,
  onRetry,
  compact = false,
  className = '',
  minHeight = 'min-h-[200px]',
}: DataErrorStateProps) {
  const msg = message ?? errorMessage(kind ?? 'unknown');
  // "Vazio" não é erro: anuncia com calma (status); os demais interrompem (alert).
  const role = kind === 'empty' ? 'status' : 'alert';

  if (compact) {
    return (
      <div
        role={role}
        className={`flex items-center gap-2 px-3 py-2.5 rounded-lg bg-muted/60 border border-border text-sm ${className}`}
      >
        <KindIcon kind={kind} className={`shrink-0 ${iconColor(kind)}`} />
        <span className="text-muted-foreground flex-1 text-xs leading-snug">{msg}</span>
        {onRetry && (
          <button
            onClick={onRetry}
            className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline shrink-0 ml-1"
          >
            <RefreshCw size={11} />
            Tentar novamente
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role={role}
      className={`flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 text-center px-6 py-10 ${minHeight} ${className}`}
    >
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
        <KindIcon kind={kind} className={iconColor(kind)} />
      </div>
      <div>
        <p className="text-sm font-semibold text-foreground mb-1">{titleFor(kind)}</p>
        <p className="text-xs text-muted-foreground max-w-[280px] leading-relaxed">{msg}</p>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity mt-1"
        >
          <RefreshCw size={13} />
          Tentar novamente
        </button>
      )}
    </div>
  );
}

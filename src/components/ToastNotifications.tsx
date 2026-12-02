'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

type ToastType = 'threshold' | 'scan' | 'export' | 'info';

interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message: string;
  timestamp: Date;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useRealtimeToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const counterRef = useRef(0);

  const addToast = useCallback((type: ToastType, title: string, message: string) => {
    const id = `toast-${Date.now()}-${counterRef.current++}`;
    setToasts((prev) => [...prev.slice(-4), { id, type, title, message, timestamp: new Date() }]);
    // Auto-dismiss after 6 s
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`realtime-toast-notifications-${Math.random().toString(36).slice(2, 8)}`)
      // Threshold breach — alertas_disparados INSERT
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'alertas_disparados' },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const product = (row.product_name as string) || (row.produto as string) || 'Produto';
          const chain = (row.chain_name as string) || (row.rede as string) || '';
          addToast(
            'threshold',
            '⚠️ Limiar de Preço Disparado',
            chain ? `${product} — ${chain}` : product
          );
        }
      )
      // Scan completed — scan_runs UPDATE to completed/partial
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'scan_runs' },
        (payload) => {
          const newRow = payload.new as Record<string, unknown>;
          const status = newRow.run_status as string;
          if (status === 'completed') {
            addToast(
              'scan',
              '✅ Varredura Concluída',
              'A varredura semanal de preços foi finalizada.'
            );
          } else if (status === 'partial') {
            addToast(
              'scan',
              '⚡ Varredura Parcial',
              'Varredura concluída com resultados parciais.'
            );
          }
        }
      )
      // Scan started — scan_runs INSERT
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scan_runs' }, () => {
        addToast('scan', '🔍 Varredura Iniciada', 'Uma nova varredura de preços foi iniciada.');
      })
      // Report export — export_logs INSERT (if table exists)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'export_logs' },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const format = (row.format as string)?.toUpperCase() || 'Relatório';
          addToast('export', '📄 Exportação Concluída', `Arquivo ${format} pronto para download.`);
        }
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [addToast]);

  return { toasts, dismiss };
}

// ─── Icon helpers ─────────────────────────────────────────────────────────────

function toastStyles(type: ToastType) {
  switch (type) {
    case 'threshold':
      return {
        bar: 'bg-amber-500',
        icon: (
          <svg
            className="w-5 h-5 text-amber-400 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
        ),
      };
    case 'scan':
      return {
        bar: 'bg-blue-500',
        icon: (
          <svg
            className="w-5 h-5 text-blue-400 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
            />
          </svg>
        ),
      };
    case 'export':
      return {
        bar: 'bg-green-500',
        icon: (
          <svg
            className="w-5 h-5 text-green-400 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
            />
          </svg>
        ),
      };
    default:
      return {
        bar: 'bg-indigo-500',
        icon: (
          <svg
            className="w-5 h-5 text-indigo-400 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        ),
      };
  }
}

// ─── Single Toast Item ────────────────────────────────────────────────────────

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const [visible, setVisible] = useState(false);
  const { bar, icon } = toastStyles(toast.type);

  useEffect(() => {
    // Trigger enter animation
    const t = setTimeout(() => setVisible(true), 10);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      className={`relative flex items-start gap-3 w-80 rounded-lg border border-border bg-card shadow-lg overflow-hidden transition-all duration-300 ${
        visible ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-8'
      }`}
    >
      {/* Colored left bar */}
      <div className={`absolute left-0 top-0 bottom-0 w-1 ${bar}`} />

      <div className="flex items-start gap-3 pl-4 pr-3 py-3 w-full">
        {icon}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground leading-tight">{toast.title}</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-snug truncate">
            {toast.message}
          </p>
        </div>
        <button
          onClick={() => onDismiss(toast.id)}
          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors mt-0.5"
          aria-label="Fechar notificação"
        >
          <svg
            className="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Progress bar */}
      <div className={`absolute bottom-0 left-0 h-0.5 ${bar} opacity-40 animate-toast-progress`} />
    </div>
  );
}

// ─── Toast Container ──────────────────────────────────────────────────────────

export default function ToastNotifications() {
  const { toasts, dismiss } = useRealtimeToasts();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 items-end"
      aria-live="polite"
      aria-label="Notificações em tempo real"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
      ))}
    </div>
  );
}

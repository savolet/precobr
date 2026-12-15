'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface Warning {
  id: string;
  nivel: 'erro' | 'aviso';
  titulo: string;
  detalhe: string;
}

/** Avisos operacionais da ponte do catálogo real (ponte parada, 0 preços copiados, catálogo sem leitura nova). */
export default function OperationalWarnings() {
  const [warnings, setWarnings] = useState<Warning[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('get_operational_warnings');
      if (cancelled) return;
      if (error) {
        setFailed(true);
        return;
      }
      setWarnings((data as Warning[]) ?? []);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) {
    return (
      <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
        Não foi possível verificar os avisos operacionais agora.
      </div>
    );
  }
  if (warnings === null) return null;
  if (warnings.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
        <CheckCircle2 size={16} className="text-success" />
        Ponte do catálogo em dia: rodou nas últimas 30 horas e o catálogo recebeu leituras novas.
      </div>
    );
  }
  return (
    <div className="space-y-2" role="alert">
      {warnings.map((w) => (
        <div
          key={w.id}
          className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
            w.nivel === 'erro' ? 'border-danger/40 bg-danger/10' : 'border-warning/40 bg-warning/10'
          }`}
        >
          <AlertTriangle
            size={16}
            className={w.nivel === 'erro' ? 'text-danger mt-0.5' : 'text-warning mt-0.5'}
          />
          <div>
            <p className="font-semibold">{w.titulo}</p>
            <p className="text-muted-foreground">{w.detalhe}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { parseBrNumber } from '@/lib/parseBrNumber';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRole } from '@/hooks/useRole';
import { StrataBasket } from './ibgeData';
import { Database, Save, ChevronDown, ChevronUp } from 'lucide-react';

interface IbgeReferenceEditorProps {
  quarter: string;
  baskets: StrataBasket[];
  onSaved: () => void;
}

interface RefItem {
  itemId: string;
  name: string;
  unit: string;
}

export default function IbgeReferenceEditor({
  quarter,
  baskets,
  onSaved,
}: IbgeReferenceEditorProps) {
  const { user } = useAuth();
  const { hasRole } = useRole();
  const isAdmin = hasRole('admin');

  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [ipca, setIpca] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Unique items across all strata, with the reference price currently stored (per unit, factor 1).
  const items = useMemo<RefItem[]>(() => {
    const map = new Map<string, RefItem>();
    baskets.forEach((b) =>
      b.items.forEach((i) => {
        if (!map.has(i.itemId)) map.set(i.itemId, { itemId: i.itemId, name: i.name, unit: i.unit });
      })
    );
    return Array.from(map.values());
  }, [baskets]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function load() {
      const supabase = createClient();
      const [refs, q] = await Promise.all([
        supabase
          .from('ibge_reference_prices')
          .select('item_id, ibge_price, source_note')
          .eq('quarter', quarter),
        supabase
          .from('ibge_quarterly_ipca')
          .select('ipca_pct, source_note')
          .eq('quarter', quarter)
          .maybeSingle(),
      ]);
      if (!active) return;
      const next: Record<string, string> = {};
      (refs.data ?? []).forEach((r: { item_id: string; ibge_price: number | string }) => {
        next[r.item_id] = String(r.ibge_price);
      });
      setValues(next);
      setNote(((refs.data ?? [])[0] as { source_note?: string } | undefined)?.source_note ?? '');
      setIpca(q.data ? String((q.data as { ipca_pct: number | string }).ipca_pct) : '');
    }
    load();
    return () => {
      active = false;
    };
  }, [quarter, isAdmin]);

  if (!isAdmin) return null;

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth?.user) throw new Error('Não autenticado');

      const hasPrices = Object.values(values).some(
        (v) => v.trim() !== '' && Number.isFinite(parseBrNumber(v)) && parseBrNumber(v) > 0
      );
      if (hasPrices && note.trim().length < 5) {
        throw new Error(
          'Informe a fonte dos preços de referência (campo Fonte / observação): sem fonte o preço não é rastreável.'
        );
      }

      const rows = Object.entries(values)
        .filter(
          ([, v]) => v.trim() !== '' && Number.isFinite(parseBrNumber(v)) && parseBrNumber(v) > 0
        )
        .map(([itemId, v]) => ({
          quarter,
          item_id: itemId,
          ibge_price: parseBrNumber(v),
          source_note: note.trim() || null,
          updated_by: auth.user.id,
          updated_at: new Date().toISOString(),
        }));

      if (rows.length > 0) {
        const { error } = await supabase
          .from('ibge_reference_prices')
          .upsert(rows, { onConflict: 'quarter,item_id' });
        if (error) throw new Error(error.message);
      }

      const emptyIds = Object.entries(values)
        .filter(([, v]) => v.trim() === '')
        .map(([id]) => id);
      if (emptyIds.length > 0) {
        const { error } = await supabase
          .from('ibge_reference_prices')
          .delete()
          .eq('quarter', quarter)
          .in('item_id', emptyIds);
        if (error) throw new Error(error.message);
      }

      if (ipca.trim() !== '' && Number.isFinite(parseBrNumber(ipca.replace(/^-/, '')))) {
        const { error } = await supabase.from('ibge_quarterly_ipca').upsert(
          {
            quarter,
            ipca_pct: ipca.trim().startsWith('-')
              ? -parseBrNumber(ipca.replace(/^-/, ''))
              : parseBrNumber(ipca),
            source_note: note.trim() || null,
            updated_by: auth.user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'quarter' }
        );
        if (error) throw new Error(error.message);
      }

      setMessage({ type: 'ok', text: `Referências de ${quarter} salvas.` });
      onSaved();
    } catch (e) {
      setMessage({ type: 'error', text: e instanceof Error ? e.message : 'Erro ao salvar' });
    } finally {
      setSaving(false);
    }
  }

  const filled = items.filter((i) => (values[i.itemId] ?? '').trim() !== '').length;

  return (
    <div className="card overflow-hidden">
      <button
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <Database size={15} className="text-primary" />
          <div>
            <h2 className="section-header">Referências IBGE/IPCA — {quarter}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Preço de referência por item (mesma unidade da cesta) · {filled}/{items.length}{' '}
              preenchidos · apenas administradores
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp size={16} className="text-muted-foreground" />
        ) : (
          <ChevronDown size={16} className="text-muted-foreground" />
        )}
      </button>

      {open && (
        <div className="px-5 pb-5 border-t border-border">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
            {items.map((i) => (
              <label key={i.itemId} className="flex flex-col gap-1">
                <span className="text-xs font-medium text-foreground">
                  {i.name} <span className="text-muted-foreground font-normal">({i.unit})</span>
                </span>
                <input
                  aria-label="Valor de referência do item"
                  type="text"
                  inputMode="decimal"
                  value={values[i.itemId] ?? ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [i.itemId]: e.target.value }))}
                  placeholder="R$ 0,00"
                  className="input-base"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-foreground">
                IPCA do trimestre (%) — opcional
              </span>
              <input
                aria-label="IPCA do período"
                type="text"
                inputMode="decimal"
                value={ipca}
                onChange={(e) => setIpca(e.target.value)}
                placeholder="Ex.: 1,25"
                className="input-base"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-foreground">
                Fonte / observação (obrigatória ao salvar preços)
              </span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: pesquisa própria de 12/2026 em 5 lojas (obrigatória para preços)"
                className="input-base"
              />
            </label>
          </div>

          <div className="flex items-center gap-3 mt-4">
            <button
              onClick={handleSave}
              disabled={saving || !user}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <Save size={13} />
              {saving ? 'Salvando…' : 'Salvar referências'}
            </button>
            {message && (
              <span className={`text-xs ${message.type === 'ok' ? 'text-success' : 'text-danger'}`}>
                {message.text}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

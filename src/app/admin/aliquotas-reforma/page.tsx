'use client';

import React, { useCallback, useEffect, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import DataNotice from '@/components/DataNotice';
import { toast } from 'sonner';
import { Landmark, Plus, Trash2, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { REFORMA_INICIO } from '@/lib/fiscal/reforma';

interface RateRow {
  id: string;
  tax: 'CBS' | 'IBS' | 'IS';
  rate_pct: number;
  valid_from: string;
  valid_to: string | null;
  source: string;
  note: string | null;
  created_at: string;
}

const TAX_LABEL: Record<RateRow['tax'], string> = {
  CBS: 'CBS (federal)',
  IBS: 'IBS (estados e municípios)',
  IS: 'Imposto Seletivo',
};

const fmtDate = (d: string | null) =>
  d ? new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR') : 'sem fim';

/** Two validity ranges of the same tax overlap when each starts before the other ends. */
function overlaps(a: { from: string; to: string | null }, b: { from: string; to: string | null }) {
  return (a.to === null || a.to >= b.from) && (b.to === null || b.to >= a.from);
}

export default function AliquotasReformaPage() {
  const supabase = createClient();
  const [rows, setRows] = useState<RateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tax, setTax] = useState<RateRow['tax']>('CBS');
  const [rate, setRate] = useState('');
  const [validFrom, setValidFrom] = useState(REFORMA_INICIO);
  const [validTo, setValidTo] = useState('');
  const [source, setSource] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('tax_reform_rates')
      .select('id, tax, rate_pct, valid_from, valid_to, source, note, created_at')
      .order('tax')
      .order('valid_from', { ascending: false });
    if (error) toast.error(`Não foi possível carregar as alíquotas: ${error.message}`);
    setRows((data ?? []) as RateRow[]);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pct = Number(rate.replace(',', '.'));
    if (rate.trim() === '' || !Number.isFinite(pct) || pct < 0 || pct > 100) {
      toast.error('Informe a alíquota em % entre 0 e 100 (ex.: 8,8).');
      return;
    }
    if (validFrom < REFORMA_INICIO) {
      toast.error(`A vigência começa em ${fmtDate(REFORMA_INICIO)} ou depois.`);
      return;
    }
    if (validTo && validTo < validFrom) {
      toast.error('A data final não pode ser anterior à inicial.');
      return;
    }
    if (source.trim().length < 5) {
      toast.error('Informe a fonte oficial (lei, resolução ou portaria) que fixa esta alíquota.');
      return;
    }
    const clash = rows.find(
      (r) =>
        r.tax === tax &&
        overlaps({ from: validFrom, to: validTo || null }, { from: r.valid_from, to: r.valid_to })
    );
    if (clash) {
      toast.error(
        `Já existe uma alíquota de ${tax} que vale em parte desse período (${fmtDate(clash.valid_from)} a ${fmtDate(clash.valid_to)}). Encerre-a antes ou ajuste as datas.`
      );
      return;
    }
    setSaving(true);
    const { error } = await supabase.from('tax_reform_rates').insert({
      tax,
      rate_pct: pct,
      valid_from: validFrom,
      valid_to: validTo || null,
      source: source.trim(),
      note: note.trim() || null,
    });
    setSaving(false);
    if (error) {
      toast.error(`Não foi possível salvar: ${error.message}`);
      return;
    }
    toast.success('Alíquota cadastrada.');
    setRate('');
    setValidTo('');
    setSource('');
    setNote('');
    void load();
  };

  const remove = async (r: RateRow) => {
    if (
      !window.confirm(
        `Remover a alíquota de ${r.tax} (${r.rate_pct}%) vigente desde ${fmtDate(r.valid_from)}?\n\nNotas já importadas não mudam; só as próximas estimativas deixam de usá-la.`
      )
    )
      return;
    const { error } = await supabase.from('tax_reform_rates').delete().eq('id', r.id);
    if (error) {
      toast.error(`Não foi possível remover: ${error.message}`);
      return;
    }
    toast.success('Alíquota removida.');
    void load();
  };

  const inputCls =
    'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <RoleGuard minRole="master_admin">
      <AppLayout>
        <div className="p-6 max-w-5xl mx-auto space-y-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Landmark size={22} className="text-primary" />
              <h1 className="page-title">Alíquotas da Reforma Tributária</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Usadas para ESTIMAR CBS, IBS e Imposto Seletivo das notas importadas emitidas a partir
              de {fmtDate(REFORMA_INICIO)} que não trazem esses valores no XML. Quando a nota
              informa os valores, eles têm prioridade e esta tabela não é usada.
            </p>
          </div>

          <DataNotice tone="partial" title="Nenhuma alíquota vem pré-cadastrada">
            As alíquotas dependem de lei complementar e de resolução do Senado. Cadastre apenas
            valores que você conferiu na fonte oficial e cite essa fonte (campo obrigatório). Sem
            alíquota cadastrada, a nota sem os campos da reforma mostra “não foi possível calcular”
            em vez de um número inventado.
          </DataNotice>

          <form onSubmit={submit} className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-foreground">Nova alíquota</h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <label className="text-xs text-muted-foreground space-y-1">
                Imposto
                <select
                  value={tax}
                  onChange={(e) => setTax(e.target.value as RateRow['tax'])}
                  className={inputCls}
                >
                  {(Object.keys(TAX_LABEL) as RateRow['tax'][]).map((t) => (
                    <option key={t} value={t}>
                      {TAX_LABEL[t]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-muted-foreground space-y-1">
                Alíquota (%)
                <input
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  inputMode="decimal"
                  placeholder="ex.: 8,8"
                  className={inputCls}
                />
              </label>
              <label className="text-xs text-muted-foreground space-y-1">
                Vale a partir de
                <input
                  type="date"
                  min={REFORMA_INICIO}
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="text-xs text-muted-foreground space-y-1">
                Vale até (opcional)
                <input
                  type="date"
                  min={validFrom}
                  value={validTo}
                  onChange={(e) => setValidTo(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
            <label className="text-xs text-muted-foreground space-y-1 block">
              Fonte oficial (obrigatória)
              <input
                value={source}
                onChange={(e) => setSource(e.target.value)}
                maxLength={300}
                placeholder="lei, resolução ou portaria que fixa esta alíquota"
                className={inputCls}
              />
            </label>
            <label className="text-xs text-muted-foreground space-y-1 block">
              Observação (opcional)
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                className={inputCls}
              />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Cadastrar
            </button>
          </form>

          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-border text-sm font-semibold text-foreground">
              Alíquotas cadastradas ({rows.length})
            </div>
            {loading ? (
              <div className="p-6 text-sm text-muted-foreground">Carregando…</div>
            ) : rows.length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">Nenhuma alíquota cadastrada.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th scope="col" className="py-2 px-4">
                        Imposto
                      </th>
                      <th scope="col" className="py-2 px-4 text-right">
                        Alíquota
                      </th>
                      <th scope="col" className="py-2 px-4">
                        Vigência
                      </th>
                      <th scope="col" className="py-2 px-4">
                        Fonte
                      </th>
                      <th scope="col" className="py-2 px-4">
                        <span className="sr-only">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-b border-border/60">
                        <td className="py-2 px-4 font-medium text-foreground">{r.tax}</td>
                        <td className="py-2 px-4 text-right tabular-nums">
                          {Number(r.rate_pct).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                          %
                        </td>
                        <td className="py-2 px-4 text-muted-foreground">
                          {fmtDate(r.valid_from)} a {fmtDate(r.valid_to)}
                        </td>
                        <td
                          className="py-2 px-4 text-muted-foreground max-w-[280px] truncate"
                          title={r.source}
                        >
                          {r.source}
                        </td>
                        <td className="py-2 px-4 text-right">
                          <button
                            onClick={() => void remove(r)}
                            aria-label={`Remover alíquota de ${r.tax}`}
                            className="p-1.5 rounded-lg text-danger hover:bg-danger/10"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </AppLayout>
    </RoleGuard>
  );
}

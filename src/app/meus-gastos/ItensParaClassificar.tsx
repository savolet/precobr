'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatBRL } from '@/lib/formatBRL';
import { cleanCategoryName, findExistingCategory } from '@/lib/spendingCategory';

interface PendingItem {
  name_key: string;
  exemplo: string;
  n_itens: number;
  gasto: number | string;
}

const NOVA = '__nova__';

interface Props {
  year: number;
  segmento: string;
  /** chamado depois de gravar uma escolha, para a tela recalcular categorias e inflação */
  onChanged: () => void;
}

/** O "perguntar": itens que nenhuma regra reconheceu. A escolha vale para todas as notas atuais e futuras. */
export default function ItensParaClassificar({ year, segmento, onChanged }: Props) {
  const [items, setItems] = useState<PendingItem[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [novo, setNovo] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [all, setAll] = useState(false);
  const [allPick, setAllPick] = useState('');
  const [allNovo, setAllNovo] = useState('');
  const [allBusy, setAllBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const supabase = createClient();
      const [a, b] = await Promise.all([
        supabase.rpc('my_unclassified_items', { p_year: year, p_segmento: segmento, p_limit: 60 }),
        supabase.rpc('my_categories', { p_segmento: segmento }),
      ]);
      const err = a.error ?? b.error;
      if (err) throw new Error(err.message);
      setItems((a.data ?? []) as PendingItem[]);
      setCats(((b.data ?? []) as { category: string }[]).map((r) => r.category));
    } catch (e) {
      setItems([]);
      setError(e instanceof Error ? e.message : 'Falha ao carregar os itens sem categoria');
    }
    setLoaded(true);
  }, [year, segmento]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (it: PendingItem) => {
    const choice = pick[it.name_key];
    let category: string | null = null;
    if (choice === NOVA) {
      const clean = cleanCategoryName(novo[it.name_key] ?? '');
      if (!clean) {
        setError('Escreva um nome de categoria com 2 a 60 caracteres (e diferente de "Outros").');
        return;
      }
      category = findExistingCategory(clean, cats) ?? clean;
    } else if (choice) {
      category = choice;
    }
    if (!category) {
      setError('Escolha uma categoria para este item.');
      return;
    }
    setBusy(it.name_key);
    setError(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.rpc('set_item_category', {
        p_name_key: it.name_key,
        p_category: category,
      });
      if (err) throw new Error(err.message);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao gravar a categoria');
    }
    setBusy(null);
  };

  const saveAll = async () => {
    let category: string | null = null;
    if (allPick === NOVA) {
      const clean = cleanCategoryName(allNovo);
      if (!clean) {
        setError('Escreva um nome de categoria com 2 a 60 caracteres (e diferente de "Outros").');
        return;
      }
      category = findExistingCategory(clean, cats) ?? clean;
    } else if (allPick) {
      category = allPick;
    }
    if (!category) {
      setError('Escolha a categoria que vale para todos os itens.');
      return;
    }
    setAllBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      for (const it of items) {
        const { error: err } = await supabase.rpc('set_item_category', {
          p_name_key: it.name_key,
          p_category: category,
        });
        if (err) throw new Error(err.message);
      }
      setAll(false);
      setAllPick('');
      setAllNovo('');
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao gravar a categoria');
      await load();
    }
    setAllBusy(false);
  };

  if (!loaded) return null;
  if (!error && items.length === 0) return null;

  return (
    <section className="card p-5" aria-labelledby="classificar-titulo">
      <div className="flex items-start gap-2 mb-3">
        <HelpCircle size={16} className="mt-0.5 text-amber-500" aria-hidden="true" />
        <div>
          <h2 id="classificar-titulo" className="section-header">
            Itens para classificar
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Não consegui decidir a categoria destes itens. Escolha uma existente ou crie uma nova:
            vale para todas as suas notas, as de agora e as futuras. Até lá eles ficam em
            &quot;Outros&quot;.
          </p>
        </div>
      </div>
      {error && (
        <div
          role="alert"
          className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-600"
        >
          {error}
        </div>
      )}
      <div className="mb-3 rounded-lg border border-border p-3 space-y-2">
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => setAll(e.target.checked)}
            aria-label="Atribuir a mesma categoria a todos os itens"
          />
          Atribuir a mesma categoria a todos os itens desta lista ({items.length})
        </label>
        {all && (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="cat-todos" className="metric-label mb-1 block">
                Categoria para todos
              </label>
              <select
                id="cat-todos"
                value={allPick}
                onChange={(e) => setAllPick(e.target.value)}
                className="input-base"
              >
                <option value="">Escolher…</option>
                {cats.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={NOVA}>➕ Nova categoria…</option>
              </select>
            </div>
            {allPick === NOVA && (
              <div>
                <label htmlFor="nova-todos" className="metric-label mb-1 block">
                  Nome da nova categoria
                </label>
                <input
                  id="nova-todos"
                  type="text"
                  maxLength={60}
                  value={allNovo}
                  onChange={(e) => setAllNovo(e.target.value)}
                  className="input-base"
                  placeholder="Ex.: Comida japonesa"
                />
              </div>
            )}
            <button
              type="button"
              className="btn-primary text-sm"
              disabled={allBusy || !allPick}
              onClick={() => void saveAll()}
            >
              {allBusy ? 'Salvando…' : `Salvar para os ${items.length} itens`}
            </button>
          </div>
        )}
        {all && items.length >= 60 && (
          <p className="text-xs text-muted-foreground">
            A lista mostra até 60 itens por vez; se sobrarem, repita depois de salvar.
          </p>
        )}
      </div>
      <ul className="divide-y divide-border">
        {items.map((it) => {
          const choice = pick[it.name_key] ?? '';
          return (
            <li key={it.name_key} className="py-3 flex flex-wrap items-end gap-3">
              <div className="min-w-[14rem] flex-1">
                <p className="text-sm font-medium text-foreground break-words">{it.exemplo}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {it.n_itens} {it.n_itens === 1 ? 'compra' : 'compras'} ·{' '}
                  {formatBRL(Number(it.gasto))}
                </p>
              </div>
              <div>
                <label htmlFor={`cat-${it.name_key}`} className="metric-label mb-1 block">
                  Categoria
                </label>
                <select
                  id={`cat-${it.name_key}`}
                  value={choice}
                  onChange={(e) => setPick((p) => ({ ...p, [it.name_key]: e.target.value }))}
                  className="input-base"
                >
                  <option value="">Escolher…</option>
                  {cats.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value={NOVA}>➕ Nova categoria…</option>
                </select>
              </div>
              {choice === NOVA && (
                <div>
                  <label htmlFor={`nova-${it.name_key}`} className="metric-label mb-1 block">
                    Nome da nova categoria
                  </label>
                  <input
                    id={`nova-${it.name_key}`}
                    type="text"
                    maxLength={60}
                    value={novo[it.name_key] ?? ''}
                    onChange={(e) => setNovo((p) => ({ ...p, [it.name_key]: e.target.value }))}
                    className="input-base"
                    placeholder="Ex.: Comida japonesa"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={() => void save(it)}
                disabled={busy === it.name_key || !choice}
                className="btn-primary text-sm"
              >
                {busy === it.name_key ? 'Salvando…' : 'Salvar'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

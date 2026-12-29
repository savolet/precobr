'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FileUp, Wallet } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatBRL } from '@/lib/formatBRL';
import { parseBrNumber } from '@/lib/parseBrNumber';
import { cleanCategoryName, findExistingCategory } from '@/lib/spendingCategory';
import {
  parsePdfStatement,
  parseStatement,
  sanitizeDescription,
  type ParsedStatement,
  type StatementRow,
} from '@/lib/spending/statement';
import {
  findDuplicates,
  windowRange,
  type Candidate,
  type DupMatch,
  type PoolItem,
} from '@/lib/spending/duplicates';

type Metodo = 'pix' | 'dinheiro' | 'outro';
interface Lancamento {
  id: string;
  data_gasto: string;
  valor: number | string;
  descricao: string;
  metodo: Metodo;
  categoria: string | null;
  fonte: 'manual' | 'extrato';
  status: 'aceito' | 'duplicata';
}
interface ReviewRow extends StatementRow {
  key: string;
  include: boolean;
  categoria: string;
  matches: DupMatch[];
  decisao: '' | 'outro' | 'dup';
}

const NOVA = '__nova__';

// Categorias para gastos que NÃO são de supermercado (Pix/dinheiro). Misturam-se às do supermercado na lista.
const SERVICE_CATS = [
  'Serviços diversos',
  'Transferências para pessoas',
  'Delivery e restaurantes',
  'Transporte e combustível',
  'Moradia e manutenção',
  'Contas da casa (luz, água, internet)',
  'Saúde e consultas',
  'Educação',
  'Lazer e cultura',
  'Vestuário e calçados',
  'Compras online',
  'Impostos, taxas e tarifas',
  'Doações',
];
const sortPt = (a: string[]) => [...new Set(a)].sort((x, y) => x.localeCompare(y, 'pt-BR'));

/** Palavras óbvias no texto do extrato; o resto fica para você escolher. */
function suggestFromText(desc: string): string {
  const t = desc
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/\b(ifood|rappi|uber ?eats)\b/.test(t)) return 'Delivery e restaurantes';
  if (/\b(uber|99 ?pop|posto|combustivel)\b/.test(t)) return 'Transporte e combustível';
  if (/\bpix transf\b/.test(t)) return 'Transferências para pessoas';
  return '';
}
const fmtDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const METODO_LABEL: Record<Metodo, string> = { pix: 'Pix', dinheiro: 'Dinheiro', outro: 'Outro' };

async function readFileText(f: File): Promise<string> {
  const buf = await f.arrayBuffer();
  const head = new TextDecoder('latin1').decode(buf.slice(0, 600));
  if (/CHARSET:\s*1252|ENCODING:\s*(USASCII|WINDOWS)/i.test(head))
    return new TextDecoder('windows-1252').decode(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

type Grupo = 'supermercado' | 'farmacia' | 'outras';
type Groups = Record<Grupo, string[]>;
const GRUPO_LABEL: Record<Grupo, string> = {
  supermercado: 'Supermercado',
  farmacia: 'Farmácia',
  outras: 'Outras categorias',
};
const ADD = '__add__';
const allCats = (g: Groups) => [...g.supermercado, ...g.farmacia, ...g.outras];

/** Seleção em 2 passos: grupo (Supermercado, Farmácia, Outras categorias, Adicionar) e, dentro dele, a categoria. */
function CategoryPicker({
  id,
  value,
  groups,
  onChange,
  onAdd,
}: {
  id: string;
  value: string;
  groups: Groups;
  onChange: (v: string) => void;
  onAdd: (grupo: Grupo, nome: string) => Promise<string>;
}) {
  const fromValue =
    (Object.keys(GRUPO_LABEL) as Grupo[]).find((g) => groups[g].includes(value)) ?? '';
  const [pick, setPick] = useState<Grupo | typeof ADD | ''>('');
  const [addTo, setAddTo] = useState<Grupo>('outras');
  const [txt, setTxt] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const mode = pick || fromValue;
  const clean = cleanCategoryName(txt);

  return (
    <div className="flex flex-col gap-1">
      <select
        id={id}
        aria-label="Tipo de categoria"
        value={mode}
        onChange={(e) => {
          const v = e.target.value as Grupo | typeof ADD | '';
          setPick(v);
          setErr(null);
          if (v !== '' && v !== ADD && !groups[v].includes(value)) onChange('');
        }}
        className="input-base"
      >
        <option value="">Escolher…</option>
        <option value="supermercado">Supermercado</option>
        <option value="farmacia">Farmácia</option>
        <option value="outras">Outras categorias</option>
        <option value={ADD}>➕ Adicionar categoria</option>
      </select>
      {value && !fromValue && mode !== ADD && (
        <span className="text-xs text-muted-foreground">Categoria atual: {value}</span>
      )}
      {mode !== '' && mode !== ADD && (
        <select
          aria-label={`Categoria de ${GRUPO_LABEL[mode]}`}
          value={groups[mode].includes(value) ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className="input-base"
        >
          <option value="">Escolher categoria…</option>
          {groups[mode].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}
      {mode === ADD && (
        <div className="flex flex-col gap-1 rounded border border-border p-2">
          <select
            aria-label="Adicionar em"
            value={addTo}
            onChange={(e) => setAddTo(e.target.value as Grupo)}
            className="input-base"
          >
            <option value="supermercado">em Supermercado</option>
            <option value="farmacia">em Farmácia</option>
            <option value="outras">em Outras categorias</option>
          </select>
          <input
            type="text"
            aria-label="Nome da nova categoria"
            maxLength={60}
            value={txt}
            placeholder="Ex.: Pet shop"
            onChange={(e) => setTxt(e.target.value)}
            className="input-base"
          />
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={!clean}
            onClick={() => {
              setErr(null);
              void onAdd(addTo, clean ?? '')
                .then((nome) => {
                  onChange(nome);
                  setTxt('');
                  setPick('');
                })
                .catch((e: unknown) =>
                  setErr(e instanceof Error ? e.message : 'Falha ao adicionar')
                );
            }}
          >
            Adicionar e usar
          </button>
          {err && <span className="text-xs text-red-600">{err}</span>}
        </div>
      )}
    </div>
  );
}

function MatchList({ matches }: { matches: DupMatch[] }) {
  return (
    <ul className="mt-1 space-y-0.5 text-xs">
      {matches.slice(0, 3).map((m) => (
        <li key={m.item.id + m.item.origem}>
          <strong>
            {m.level === 'provavel' ? 'Provável duplicata' : 'Mesmo valor, nome diferente'}
          </strong>
          {': '}
          {m.item.origem === 'nota' ? 'nota fiscal' : 'lançamento'} “{m.item.nome}” de{' '}
          {fmtDate(m.item.data)} ({formatBRL(m.item.valor)}
          {m.dias > 0 ? `, ${m.dias} ${m.dias === 1 ? 'dia' : 'dias'} de diferença` : ', mesmo dia'}
          )
        </li>
      ))}
      {matches.length > 3 && <li>…e mais {matches.length - 3}.</li>}
    </ul>
  );
}

async function fetchPool(dates: string[]): Promise<PoolItem[]> {
  const w = windowRange(dates);
  if (!w) return [];
  const supabase = createClient();
  const { data, error } = await supabase.rpc('my_dup_pool', { p_from: w.from, p_to: w.to });
  if (error) throw new Error(error.message);
  return (
    (data ?? []) as {
      id: string;
      data: string;
      valor: number | string;
      nome: string;
      origem: PoolItem['origem'];
    }[]
  ).map((r) => ({
    id: r.id,
    data: r.data,
    valor: Number(r.valor),
    nome: r.nome,
    origem: r.origem,
  }));
}

export default function LancamentosPixDinheiro({
  year,
  onChanged,
}: {
  year: number;
  onChanged?: () => void;
}) {
  const [groups, setGroups] = useState<Groups>({
    supermercado: [],
    farmacia: [],
    outras: [...SERVICE_CATS],
  });
  const [list, setList] = useState<Lancamento[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // manual
  const [data, setData] = useState(todayIso());
  const [valor, setValor] = useState('');
  const [desc, setDesc] = useState('');
  const [metodo, setMetodo] = useState<Metodo>('pix');
  const [cat, setCat] = useState('');
  const [pending, setPending] = useState<{ row: Candidate; matches: DupMatch[] } | null>(null);
  // extrato
  const [review, setReview] = useState<ReviewRow[] | null>(null);
  const [resumo, setResumo] = useState<string>('');
  const [bulk, setBulk] = useState('');
  const [showList, setShowList] = useState(false);

  const load = useCallback(async () => {
    try {
      const supabase = createClient();
      const [a, b] = await Promise.all([
        supabase
          .from('manual_spendings')
          .select('id, data_gasto, valor, descricao, metodo, categoria, fonte, status')
          .gte('data_gasto', `${year}-01-01`)
          .lte('data_gasto', `${year}-12-31`)
          .order('data_gasto', { ascending: false })
          .limit(500),
        supabase.rpc('my_category_groups'),
      ]);
      const err = a.error ?? b.error;
      if (err) throw new Error(err.message);
      setList((a.data ?? []) as Lancamento[]);
      const g: Groups = { supermercado: [], farmacia: [], outras: [...SERVICE_CATS] };
      for (const r of (b.data ?? []) as { grupo: Grupo; category: string }[]) {
        if (r.grupo in g) g[r.grupo].push(r.category);
      }
      setGroups({
        supermercado: sortPt(g.supermercado),
        farmacia: sortPt(g.farmacia),
        outras: sortPt(g.outras),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao carregar os lançamentos');
    }
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  const addCategory = async (grupo: Grupo, nome: string): Promise<string> => {
    const existing = findExistingCategory(nome, allCats(groups));
    if (existing) return existing;
    const supabase = createClient();
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) throw new Error('Faça login para adicionar categorias.');
    const { error: err } = await supabase
      .from('user_custom_categories')
      .insert({ user_id: u.user.id, grupo, nome });
    if (err && err.code !== '23505') throw new Error(err.message);
    setGroups((g) => ({ ...g, [grupo]: sortPt([...g[grupo], nome]) }));
    return nome;
  };

  const insertManual = async (cand: Candidate) => {
    const supabase = createClient();
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) throw new Error('Faça login para lançar gastos.');
    const { error: err } = await supabase.from('manual_spendings').insert({
      user_id: u.user.id,
      data_gasto: cand.data,
      valor: cand.valor,
      descricao: cand.nome,
      metodo,
      categoria: cat || null,
      fonte: 'manual',
      status: 'aceito',
    });
    if (err) throw new Error(err.message);
    setValor('');
    setDesc('');
    setCat('');
    setPending(null);
    setInfo('Gasto lançado.');
    await load();
    onChanged?.();
  };

  const submitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const v = parseBrNumber(valor);
    const nome = sanitizeDescription(desc);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return setError('Informe a data do gasto.');
    if (!Number.isFinite(v) || v <= 0)
      return setError('Informe um valor maior que zero (ex.: 45,90).');
    if (nome.length < 2) return setError('Descreva o gasto (ex.: Padaria, feira, diarista).');
    const cand: Candidate = { key: 'manual', data, valor: Math.round(v * 100) / 100, nome };
    setBusy(true);
    try {
      const matches = findDuplicates([cand], await fetchPool([data])).get('manual') ?? [];
      if (matches.length > 0) setPending({ row: cand, matches });
      else await insertManual(cand);
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'Falha ao lançar o gasto');
    }
    setBusy(false);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setInfo(null);
    setReview(null);
    setBusy(true);
    try {
      let parsed: ParsedStatement;
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        // o PDF é lido AQUI no navegador (pdf.js); o arquivo não é enviado a lugar nenhum
        const { extractPdfLines } = await import('@/lib/fiscal/pdfText');
        const lines = await extractPdfLines(f);
        if (lines.join('').trim().length < 20)
          throw new Error(
            'Este PDF não tem texto (parece uma imagem escaneada ou está protegido). Baixe o extrato pelo app do banco em PDF original, ou em OFX/CSV.'
          );
        parsed = parsePdfStatement(lines);
      } else {
        parsed = parseStatement(await readFileText(f));
      }
      if (parsed.rows.length === 0) {
        throw new Error(
          `Não encontrei saídas que eu consiga ler com segurança neste arquivo${parsed.unreadable ? ` (${parsed.unreadable} linhas ambíguas: sem sinal de débito ou com saldo na mesma linha)` : ''}. Tente o extrato em OFX ou CSV.`
        );
      }
      const supabase = createClient();
      // já lançados antes (mesmo extrato importado de novo)
      const refs = parsed.rows.map((r) => r.ref);
      const known = new Set<string>();
      for (let i = 0; i < refs.length; i += 150) {
        const { data: ex, error: err } = await supabase
          .from('manual_spendings')
          .select('ref_externa')
          .in('ref_externa', refs.slice(i, i + 150));
        if (err) throw new Error(err.message);
        (ex ?? []).forEach(
          (x: { ref_externa: string | null }) => x.ref_externa && known.add(x.ref_externa)
        );
      }
      const fresh = parsed.rows.filter((r) => !known.has(r.ref));
      const pool = await fetchPool(fresh.map((r) => r.data));
      const cands: Candidate[] = fresh.map((r) => ({
        key: r.ref,
        data: r.data,
        valor: r.valor,
        nome: r.descricao,
      }));
      const dups = findDuplicates(cands, pool);
      const sugg = new Map<string, string>();
      const nomes = [...new Set(fresh.map((r) => r.descricao))];
      for (let i = 0; i < nomes.length; i += 300) {
        const { data: s } = await supabase.rpc('suggest_spending_categories', {
          p_nomes: nomes.slice(i, i + 300),
        });
        ((s ?? []) as { nome: string; categoria: string }[]).forEach((x) =>
          sugg.set(x.nome, x.categoria)
        );
      }
      setReview(
        fresh.map((r) => {
          const sg = sugg.get(r.descricao);
          return {
            ...r,
            key: r.ref,
            include: r.tipo !== 'saque',
            categoria: sg && sg !== 'Outros' ? sg : suggestFromText(r.descricao),
            matches: dups.get(r.ref) ?? [],
            decisao: '',
          };
        })
      );
      setResumo(
        `${fresh.length} saídas para revisar` +
          (known.size ? ` · ${known.size} já lançadas antes (puladas)` : '') +
          (parsed.ignoredCredits
            ? ` · ${parsed.ignoredCredits} entradas ignoradas (não são gasto)`
            : '') +
          (parsed.unreadable
            ? ` · ${parsed.unreadable} linhas que não consegui ler com segurança (confira o PDF; nada foi adivinhado)`
            : '')
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao ler o extrato');
    }
    setBusy(false);
  };

  const upd = (key: string, patch: Partial<ReviewRow>) =>
    setReview((rs) => (rs ? rs.map((r) => (r.key === key ? { ...r, ...patch } : r)) : rs));

  const blockers = useMemo(() => {
    if (!review) return { semDecisao: 0, semCategoria: 0, n: 0 };
    const inc = review.filter((r) => r.include);
    return {
      n: inc.length,
      semDecisao: inc.filter((r) => r.matches.length > 0 && !r.decisao).length,
      semCategoria: inc.filter(
        (r) => !(r.matches.length > 0 && r.decisao === 'dup') && !r.categoria
      ).length,
    };
  }, [review]);

  const confirmImport = async () => {
    if (!review) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error('Faça login para lançar gastos.');
      const rows = review
        .filter((r) => r.include)
        .map((r) => {
          const dup = r.matches.length > 0 && r.decisao === 'dup';
          return {
            user_id: u.user!.id,
            data_gasto: r.data,
            valor: r.valor,
            descricao: r.descricao,
            metodo: r.tipo === 'pix' ? 'pix' : 'outro',
            categoria: dup ? null : r.categoria || null,
            fonte: 'extrato',
            ref_externa: r.ref,
            status: dup ? 'duplicata' : 'aceito',
            par_com: dup ? r.matches[0].item.nome.slice(0, 120) : null,
          };
        });
      for (let i = 0; i < rows.length; i += 200) {
        const { error: err } = await supabase
          .from('manual_spendings')
          .insert(rows.slice(i, i + 200));
        if (err) throw new Error(err.message);
      }
      const aceitos = rows.filter((r) => r.status === 'aceito').length;
      setInfo(
        `${aceitos} gastos lançados e ${rows.length - aceitos} marcados como duplicata (não entram nos totais).`
      );
      setReview(null);
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao gravar o extrato');
    }
    setBusy(false);
  };

  const setStatus = async (id: string, status: 'aceito' | 'duplicata') => {
    const supabase = createClient();
    const { error: err } = await supabase.from('manual_spendings').update({ status }).eq('id', id);
    if (err) setError(err.message);
    else await load();
    onChanged?.();
  };
  const remove = async (id: string) => {
    const supabase = createClient();
    const { error: err } = await supabase.from('manual_spendings').delete().eq('id', id);
    if (err) setError(err.message);
    else await load();
    onChanged?.();
  };

  const total = list.filter((l) => l.status === 'aceito').reduce((s, l) => s + Number(l.valor), 0);

  return (
    <section className="card p-5 space-y-5" aria-labelledby="pix-titulo">
      <div className="flex items-start gap-2">
        <Wallet size={16} className="mt-0.5 text-primary" aria-hidden="true" />
        <div>
          <h2 id="pix-titulo" className="section-header">
            Pix e dinheiro
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Lance um gasto à mão ou importe o extrato do banco (PDF, OFX ou CSV). O arquivo é lido
            no seu navegador e <strong>não é enviado</strong>: só as linhas que você aceitar são
            gravadas, sem CPF, CNPJ, telefone ou e-mail. Antes de aceitar, comparo com o mês do
            gasto, o anterior e o posterior; se achar valor igual e nome parecido, aviso e{' '}
            <strong>você decide</strong>. Estes lançamentos ainda não entram nos totais acima;
            entram no mapa apurado (próxima etapa).
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-600"
        >
          {error}
        </div>
      )}
      {info && (
        <div
          role="status"
          className="rounded-lg border border-green-500/30 bg-green-500/10 p-2 text-sm text-green-700"
        >
          {info}
        </div>
      )}

      <form onSubmit={(e) => void submitManual(e)} className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="l-data" className="metric-label mb-1 block">
            Data
          </label>
          <input
            id="l-data"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="input-base"
          />
        </div>
        <div>
          <label htmlFor="l-valor" className="metric-label mb-1 block">
            Valor (R$)
          </label>
          <input
            id="l-valor"
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="45,90"
            className="input-base w-28"
          />
        </div>
        <div className="min-w-[12rem] flex-1">
          <label htmlFor="l-desc" className="metric-label mb-1 block">
            Descrição
          </label>
          <input
            id="l-desc"
            maxLength={120}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Ex.: Padaria Estrela"
            className="input-base w-full"
          />
        </div>
        <div>
          <label htmlFor="l-metodo" className="metric-label mb-1 block">
            Forma
          </label>
          <select
            id="l-metodo"
            value={metodo}
            onChange={(e) => setMetodo(e.target.value as Metodo)}
            className="input-base"
          >
            <option value="pix">Pix</option>
            <option value="dinheiro">Dinheiro</option>
            <option value="outro">Outro</option>
          </select>
        </div>
        <div>
          <span className="metric-label mb-1 block">Categoria (opcional)</span>
          <CategoryPicker
            id="l-cat"
            value={cat}
            groups={groups}
            onAdd={addCategory}
            onChange={setCat}
          />
        </div>
        <button type="submit" disabled={busy} className="btn-primary text-sm">
          Verificar e lançar
        </button>
        <label className="btn-secondary inline-flex items-center gap-2 text-sm cursor-pointer">
          <FileUp size={14} aria-hidden="true" />
          Importar extrato
          <input
            type="file"
            accept=".pdf,.ofx,.csv,.txt"
            className="sr-only"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </form>

      {pending && (
        <div
          role="alertdialog"
          aria-label="Possível duplicidade"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle size={14} aria-hidden="true" /> Isto pode já estar lançado:{' '}
            {formatBRL(pending.row.valor)} em {fmtDate(pending.row.data)} (“{pending.row.nome}”)
          </p>
          <MatchList matches={pending.matches} />
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="btn-primary text-sm"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void insertManual(pending.row)
                  .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Falha'))
                  .finally(() => setBusy(false));
              }}
            >
              É outro gasto, lançar
            </button>
            <button
              type="button"
              className="btn-secondary text-sm"
              onClick={() => {
                setPending(null);
                setInfo('Não lançado (duplicata).');
              }}
            >
              É duplicata, não lançar
            </button>
          </div>
        </div>
      )}

      {review && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {resumo}. Saques ficam desmarcados: saque não é gasto, o gasto é quando você paga com o
            dinheiro.
          </p>
          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-3">
            <div>
              <span className="metric-label mb-1 block">
                Mesma categoria para todas as linhas ainda sem categoria
              </span>
              <CategoryPicker
                id="bulk-cat"
                value={bulk}
                groups={groups}
                onAdd={addCategory}
                onChange={setBulk}
              />
            </div>
            <button
              type="button"
              className="btn-secondary text-sm"
              disabled={!bulk}
              onClick={() =>
                setReview((rs) =>
                  rs
                    ? rs.map((r) => (r.include && !r.categoria ? { ...r, categoria: bulk } : r))
                    : rs
                )
              }
            >
              Aplicar às linhas sem categoria
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-2">Incluir</th>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Descrição</th>
                  <th className="py-2 pr-3 text-right">Valor</th>
                  <th className="py-2 pr-3">Categoria</th>
                  <th className="py-2">Verificação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {review.map((r) => (
                  <tr key={r.key} className={r.include ? '' : 'opacity-50'}>
                    <td className="py-2 pr-2 align-top">
                      <input
                        type="checkbox"
                        aria-label={`Incluir ${r.descricao}`}
                        checked={r.include}
                        onChange={(e) => upd(r.key, { include: e.target.checked })}
                      />
                    </td>
                    <td className="py-2 pr-3 align-top tabular-nums">{fmtDate(r.data)}</td>
                    <td className="py-2 pr-3 align-top">
                      {r.descricao}
                      {r.tipo === 'saque' && (
                        <span className="ml-2 text-xs text-amber-600">saque</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 align-top text-right tabular-nums">
                      {formatBRL(r.valor)}
                    </td>
                    <td className="py-2 pr-3 align-top">
                      <CategoryPicker
                        id={`c-${r.key}`}
                        value={r.categoria}
                        groups={groups}
                        onAdd={addCategory}
                        onChange={(v) => upd(r.key, { categoria: v })}
                      />
                    </td>
                    <td className="py-2 align-top">
                      {r.matches.length === 0 ? (
                        <span className="text-xs text-green-700">sem indício de duplicidade</span>
                      ) : (
                        <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2">
                          <MatchList matches={r.matches} />
                          <div className="mt-1 flex gap-3 text-xs">
                            <label className="inline-flex items-center gap-1">
                              <input
                                type="radio"
                                name={`d-${r.key}`}
                                checked={r.decisao === 'outro'}
                                onChange={() => upd(r.key, { decisao: 'outro' })}
                              />{' '}
                              Outro gasto
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <input
                                type="radio"
                                name={`d-${r.key}`}
                                checked={r.decisao === 'dup'}
                                onChange={() => upd(r.key, { decisao: 'dup' })}
                              />{' '}
                              Duplicata
                            </label>
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary text-sm"
              disabled={busy || blockers.n === 0 || blockers.semDecisao > 0}
              onClick={() => void confirmImport()}
            >
              Lançar {blockers.n} {blockers.n === 1 ? 'linha' : 'linhas'}
            </button>
            <button type="button" className="btn-secondary text-sm" onClick={() => setReview(null)}>
              Cancelar
            </button>
            {blockers.semDecisao > 0 && (
              <span className="text-xs text-amber-700">
                Falta decidir {blockers.semDecisao} possível(is) duplicata(s).
              </span>
            )}
            {blockers.semCategoria > 0 && (
              <span className="text-xs text-amber-700">
                {blockers.semCategoria} linha(s) ficarão “sem categoria” (você classifica depois).
              </span>
            )}
          </div>
        </div>
      )}

      {list.length > 0 && (
        <div>
          <p className="text-xs text-muted-foreground mb-2">
            {list.length} lançamentos em {year}; contam como gasto {formatBRL(total)} (duplicatas
            não entram).{' '}
            <button
              type="button"
              aria-expanded={showList}
              className="text-primary underline"
              onClick={() => setShowList((v) => !v)}
            >
              {showList ? 'Ocultar lançamentos' : 'Ver lançamentos'}
            </button>
          </p>
          <div className={showList ? 'overflow-x-auto' : 'hidden'}>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border">
                {list.map((l) => (
                  <tr key={l.id} className={l.status === 'duplicata' ? 'opacity-50' : ''}>
                    <td className="py-1.5 pr-3 tabular-nums">{fmtDate(l.data_gasto)}</td>
                    <td className="py-1.5 pr-3">
                      {l.descricao}
                      {l.status === 'duplicata' && (
                        <span className="ml-2 text-xs text-amber-600">duplicata</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-xs text-muted-foreground">
                      {METODO_LABEL[l.metodo]} · {l.categoria ?? 'sem categoria'}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">
                      {formatBRL(Number(l.valor))}
                    </td>
                    <td className="py-1.5 text-right whitespace-nowrap">
                      {l.status === 'duplicata' && (
                        <button
                          type="button"
                          className="text-xs text-primary underline mr-3"
                          onClick={() => void setStatus(l.id, 'aceito')}
                        >
                          É gasto
                        </button>
                      )}
                      <button
                        type="button"
                        className="text-xs text-red-600 underline"
                        onClick={() => void remove(l.id)}
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

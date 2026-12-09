'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { parseFiscalXml } from '@/lib/fiscal/parseXml';
import { parsePdfText } from '@/lib/fiscal/parsePdfText';
import type { FiscalDoc, FiscalItem, ParseResult } from '@/lib/fiscal/types';
import {
  REFORMA_INICIO,
  computeReformaItem,
  isReformaVigente,
  sumReforma,
  type RateEntry,
  type ReformaResult,
} from '@/lib/fiscal/reforma';
import {
  FileText,
  Upload,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Trash2,
  Eye,
  EyeOff,
  Info,
  Loader2,
} from 'lucide-react';

import { clickOnKey } from '@/lib/a11y';
import { segmentLabel, sortSegments, type Segment } from '@/lib/segments';
// ── Types ──────────────────────────────────────────────────────────────────────
interface ImportResult {
  fileName: string;
  status: 'success' | 'error' | 'partial';
  doc?: FiscalDoc;
  /** tax-reform result per item (same order as doc.itens) */
  reforma?: ReformaResult[];
  alreadyImported?: boolean;
  importedCount?: number;
  errorMessage?: string;
  /** id of the saved note and its final segment (set after a successful import) */
  importId?: string;
  segmento?: string;
}

interface HouseholdPerson {
  id: string;
  apelido: string;
}

interface SavedImport {
  id: string;
  chave_nfe: string;
  numero_nf: string;
  data_emissao: string;
  emitente_cnpj: string;
  emitente_nome: string;
  emitente_uf: string;
  emitente_municipio: string;
  valor_total: number;
  produtos_importados: number;
  status: string;
  created_at: string;
  modelo?: string | null;
  origem?: string | null;
  reforma_vigente?: boolean | null;
  total_cbs?: number | null;
  total_ibs?: number | null;
  total_is?: number | null;
  segmento?: string | null;
}

const MODEL_LABEL: Record<string, string> = { '55': 'NF-e', '65': 'NFC-e', '59': 'CF-e SAT' };

// ── Formatters ────────────────────────────────────────────────────────────────
function formatCNPJ(cnpj: string): string {
  const d = cnpj.replace(/\D/g, '');
  if (d.length !== 14) return cnpj;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function formatDate(dateStr: string): string {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleDateString('pt-BR');
  } catch {
    return dateStr.slice(0, 10);
  }
}

function formatCurrency(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ── Product Row ───────────────────────────────────────────────────────────────
function ProductRow({
  p,
  reforma,
  showReforma,
  selected,
  onToggle,
}: {
  p: FiscalItem;
  reforma?: ReformaResult;
  showReforma: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const money = (v: number | null | undefined) =>
    v === null || v === undefined ? '—' : formatCurrency(v);
  return (
    <tr
      className={`border-b border-white/5 transition-colors ${selected ? 'bg-emerald-500/5' : 'hover:bg-white/3'}`}
    >
      <td className="py-2 px-3">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          className="rounded border-white/20 bg-white/5 text-emerald-500 focus:ring-emerald-500/30"
        />
      </td>
      <td className="py-2 px-3 text-xs text-muted-foreground font-mono">{p.codigo}</td>
      <td className="py-2 px-3 text-sm text-foreground max-w-[200px] truncate" title={p.nome}>
        {p.nome}
      </td>
      <td className="py-2 px-3 text-xs text-muted-foreground font-mono">{p.ean || '—'}</td>
      <td className="py-2 px-3 text-xs text-muted-foreground">{p.ncm || '—'}</td>
      <td className="py-2 px-3 text-xs text-right text-muted-foreground">
        {p.quantidade.toLocaleString('pt-BR')} {p.unidade}
      </td>
      <td
        className="py-2 px-3 text-sm text-right font-medium text-emerald-400"
        title={
          p.desconto > 0
            ? `Preço comercial ${formatCurrency(p.precoUnitario)}, com desconto de ${formatCurrency(p.desconto)}`
            : undefined
        }
      >
        {formatCurrency(p.precoUnitarioLiquido)}
      </td>
      <td className="py-2 px-3 text-sm text-right text-foreground">
        {formatCurrency(p.valorTotal)}
      </td>
      {showReforma && (
        <>
          <td className="py-2 px-3 text-xs text-right text-muted-foreground tabular-nums">
            {money(reforma?.vCbs)}
          </td>
          <td className="py-2 px-3 text-xs text-right text-muted-foreground tabular-nums">
            {money(reforma?.vIbs)}
          </td>
          <td className="py-2 px-3 text-xs text-right text-muted-foreground tabular-nums">
            {money(reforma?.vIs)}
          </td>
        </>
      )}
    </tr>
  );
}

// ── Reform panel (only for notes issued on/after 2027-01-01) ──────────────────────────────────────────────────
const REFORMA_STATUS_TEXT: Record<string, string> = {
  declarado: 'valores informados pelo emitente na nota',
  estimado: 'estimado com as alíquotas cadastradas',
  sem_campos: 'a nota não traz os campos IBS/CBS e não há alíquotas cadastradas',
  sem_aliquota: 'não há alíquota cadastrada para a data desta nota',
  fora_vigencia: 'emitida antes da vigência',
};

function ReformaPanel({ doc, results }: { doc: FiscalDoc; results: ReformaResult[] }) {
  const vigente = isReformaVigente(doc.emissaoDia);
  const reformaDate = new Date(`${REFORMA_INICIO}T12:00:00`).toLocaleDateString('pt-BR');
  if (!vigente) {
    return (
      <div className="px-4 py-2 border-b border-white/5 text-xs text-muted-foreground">
        Reforma tributária: esta nota foi emitida antes de {reformaDate}, por isso os novos impostos
        (CBS, IBS e Imposto Seletivo) não são calculados.
      </div>
    );
  }
  const totals = sumReforma(results);
  const statuses = Array.from(new Set(results.map((r) => r.status)));
  return (
    <div className="px-4 py-3 border-b border-white/5 bg-blue-500/5">
      <p className="text-xs font-semibold text-foreground mb-1">
        Reforma tributária (nota emitida após {reformaDate})
      </p>
      {totals.computedItems === 0 ? (
        <p className="text-xs text-muted-foreground">
          Não foi possível calcular: {statuses.map((s) => REFORMA_STATUS_TEXT[s] ?? s).join('; ')}.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-muted-foreground">CBS</p>
              <p className="font-semibold text-foreground tabular-nums">
                {formatCurrency(totals.vCbs)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">IBS</p>
              <p className="font-semibold text-foreground tabular-nums">
                {formatCurrency(totals.vIbs)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Imposto Seletivo</p>
              <p className="font-semibold text-foreground tabular-nums">
                {formatCurrency(totals.vIs)}
              </p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-1.5">
            {totals.computedItems} de {totals.totalItems} item(ns) calculado(s) —{' '}
            {statuses.map((s) => REFORMA_STATUS_TEXT[s] ?? s).join('; ')}.
          </p>
        </>
      )}
    </div>
  );
}

// ── Note card ─────────────────────────────────────────────────────────────────
function NFeCard({
  result,
  selectedProducts,
  onToggleProduct,
  onSelectAll,
  onImport,
  importing,
  segments,
  onChangeSegment,
  people,
  personId,
  onPersonChange,
}: {
  result: ImportResult;
  selectedProducts: Set<number>;
  onToggleProduct: (i: number) => void;
  onSelectAll: () => void;
  onImport: () => void;
  importing: boolean;
  segments: Segment[];
  onChangeSegment: (segmento: string) => void;
  people: HouseholdPerson[];
  personId: string;
  onPersonChange: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);

  if (result.status === 'error' || !result.doc) {
    return (
      <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 flex items-start gap-3">
        <XCircle size={18} className="text-red-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium text-foreground">{result.fileName}</p>
          <p className="text-xs text-red-400 mt-1">{result.errorMessage}</p>
        </div>
      </div>
    );
  }

  const doc = result.doc;
  const results = result.reforma ?? [];
  const showReforma = isReformaVigente(doc.emissaoDia);
  const allSelected = selectedProducts.size === doc.itens.length;

  return (
    <div className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
            <FileText size={16} className="text-blue-400" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">{result.fileName}</p>
            <p className="text-xs text-muted-foreground">
              {MODEL_LABEL[doc.modelo] ?? 'Nota'} nº {doc.numero} ·{' '}
              {formatDate(doc.emissao || doc.emissaoDia)}
              {doc.origem === 'pdf' && (
                <span className="ml-2 px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-400">
                  PDF: conferir
                </span>
              )}
            </p>
          </div>
        </div>
        <button
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="p-1.5 rounded-lg hover:bg-white/5 text-muted-foreground transition-colors"
          aria-label={expanded ? 'Recolher nota' : 'Expandir nota'}
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {expanded && (
        <>
          {result.alreadyImported && (
            <div className="px-4 py-2 border-b border-white/5 bg-yellow-500/10 text-xs text-yellow-400">
              Esta nota já foi importada por você. Importá-la de novo duplicaria os preços, então a
              importação está bloqueada.
            </div>
          )}
          {doc.avisos.length > 0 && (
            <ul className="px-4 py-2 border-b border-white/5 text-xs text-yellow-400/90 list-disc list-inside space-y-0.5">
              {doc.avisos.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          )}

          {/* Emitter Info */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 border-b border-white/5">
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Emitente</p>
              <p className="text-sm font-medium text-foreground truncate" title={doc.emitente.nome}>
                {doc.emitente.nome || '—'}
              </p>
              {doc.emitente.fantasia && (
                <p className="text-xs text-muted-foreground truncate">{doc.emitente.fantasia}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">CNPJ</p>
              <p className="text-sm font-mono text-foreground">{formatCNPJ(doc.emitente.cnpj)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Localização</p>
              <p className="text-sm text-foreground">
                {doc.emitente.municipio}
                {doc.emitente.uf ? ` / ${doc.emitente.uf}` : ''}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Valor Total</p>
              <p className="text-sm font-semibold text-emerald-400">
                {formatCurrency(doc.valorTotal)}
              </p>
            </div>
          </div>

          {/* Chave */}
          <div className="px-4 py-2 border-b border-white/5 bg-white/2">
            <p className="text-xs text-muted-foreground">Chave de Acesso</p>
            <p className="text-xs font-mono text-foreground/70 break-all">{doc.chave || '—'}</p>
          </div>

          <ReformaPanel doc={doc} results={results} />

          {/* Products Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/5 bg-white/2">
                  <th scope="col" className="py-2 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={onSelectAll}
                      aria-label="Selecionar todos os itens"
                      className="rounded border-white/20 bg-white/5 text-emerald-500 focus:ring-emerald-500/30"
                    />
                  </th>
                  <th scope="col" className="py-2 px-3 text-xs font-medium text-muted-foreground">
                    Cód.
                  </th>
                  <th scope="col" className="py-2 px-3 text-xs font-medium text-muted-foreground">
                    Produto
                  </th>
                  <th scope="col" className="py-2 px-3 text-xs font-medium text-muted-foreground">
                    EAN/GTIN
                  </th>
                  <th scope="col" className="py-2 px-3 text-xs font-medium text-muted-foreground">
                    NCM
                  </th>
                  <th
                    scope="col"
                    className="py-2 px-3 text-xs font-medium text-muted-foreground text-right"
                  >
                    Qtd.
                  </th>
                  <th
                    scope="col"
                    className="py-2 px-3 text-xs font-medium text-muted-foreground text-right"
                  >
                    Preço pago
                  </th>
                  <th
                    scope="col"
                    className="py-2 px-3 text-xs font-medium text-muted-foreground text-right"
                  >
                    Total
                  </th>
                  {showReforma && (
                    <>
                      <th
                        scope="col"
                        className="py-2 px-3 text-xs font-medium text-muted-foreground text-right"
                      >
                        CBS
                      </th>
                      <th
                        scope="col"
                        className="py-2 px-3 text-xs font-medium text-muted-foreground text-right"
                      >
                        IBS
                      </th>
                      <th
                        scope="col"
                        className="py-2 px-3 text-xs font-medium text-muted-foreground text-right"
                      >
                        IS
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {doc.itens.map((p, i) => (
                  <ProductRow
                    key={i}
                    p={p}
                    reforma={results[i]}
                    showReforma={showReforma}
                    selected={selectedProducts.has(i)}
                    onToggle={() => onToggleProduct(i)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between p-4 border-t border-white/5 bg-white/2">
            <p className="text-xs text-muted-foreground">
              {selectedProducts.size} de {doc.itens.length} produto(s) selecionado(s)
            </p>
            {result.status === 'success' ? (
              <div className="flex items-center gap-3 flex-wrap justify-end">
                <div className="flex items-center gap-2 text-emerald-400 text-sm">
                  <CheckCircle2 size={16} />
                  <span>{result.importedCount} produto(s) importado(s)</span>
                </div>
                {result.importId && result.segmento && (
                  <select
                    aria-label="Segmento da nota"
                    value={result.segmento}
                    onChange={(e) => onChangeSegment(e.target.value)}
                    className="rounded-lg border border-white/10 bg-background px-2 py-1.5 text-xs text-foreground"
                  >
                    {!segments.some((s) => s.id === result.segmento) && (
                      <option value={result.segmento}>{result.segmento}</option>
                    )}
                    {segments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-3 flex-wrap justify-end">
                {people.length > 0 && (
                  <select
                    aria-label="De quem é a compra"
                    value={personId}
                    onChange={(e) => onPersonChange(e.target.value)}
                    className="rounded-lg border border-white/10 bg-background px-2 py-1.5 text-xs text-foreground"
                  >
                    <option value="">Compra minha</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.apelido}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  onClick={onImport}
                  disabled={importing || selectedProducts.size === 0 || result.alreadyImported}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
                >
                  {importing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  {doc.origem === 'pdf' ? 'Confirmar e Importar' : 'Importar Preços'}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── History Row ──────────────────────────────────────────────────────────────
function HistoryRow({
  imp,
  segments,
  onChangeSegment,
}: {
  imp: SavedImport;
  segments: Segment[];
  onChangeSegment: (id: string, segmento: string) => void;
}) {
  const reformaTotal =
    imp.reforma_vigente && (imp.total_cbs != null || imp.total_ibs != null || imp.total_is != null)
      ? (imp.total_cbs ?? 0) + (imp.total_ibs ?? 0) + (imp.total_is ?? 0)
      : null;
  return (
    <tr className="border-b border-white/5 hover:bg-white/3 transition-colors">
      <td className="py-3 px-4 text-xs text-muted-foreground">
        {imp.modelo ? (MODEL_LABEL[imp.modelo] ?? imp.modelo) : 'NF-e'}
        {imp.origem === 'pdf' ? ' (PDF)' : ''}
      </td>
      <td className="py-3 px-4 text-sm text-foreground">{imp.emitente_nome}</td>
      <td className="py-3 px-4 text-xs font-mono text-muted-foreground">
        {formatCNPJ(imp.emitente_cnpj)}
      </td>
      <td className="py-3 px-4 text-sm text-muted-foreground">
        {imp.segmento ? (
          <select
            aria-label={`Segmento da nota de ${imp.emitente_nome}`}
            value={imp.segmento}
            onChange={(e) => onChangeSegment(imp.id, e.target.value)}
            className="rounded-lg border border-white/10 bg-background px-2 py-1 text-xs text-foreground"
          >
            {!segments.some((s) => s.id === imp.segmento) && (
              <option value={imp.segmento}>{segmentLabel(imp.segmento, segments)}</option>
            )}
            {segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        ) : (
          '—'
        )}
      </td>
      <td className="py-3 px-4 text-sm text-muted-foreground">
        {imp.emitente_municipio}/{imp.emitente_uf}
      </td>
      <td className="py-3 px-4 text-sm text-muted-foreground">{formatDate(imp.data_emissao)}</td>
      <td className="py-3 px-4 text-sm text-right text-emerald-400">
        {formatCurrency(imp.valor_total)}
      </td>
      <td className="py-3 px-4 text-sm text-right text-muted-foreground tabular-nums">
        {reformaTotal === null ? '—' : formatCurrency(reformaTotal)}
      </td>
      <td className="py-3 px-4 text-sm text-right text-foreground">{imp.produtos_importados}</td>
      <td className="py-3 px-4 text-xs text-muted-foreground">{formatDate(imp.created_at)}</td>
    </tr>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function ImportarNFePage() {
  const { user } = useAuth();
  const supabase = createClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [results, setResults] = useState<ImportResult[]>([]);
  const [selectedMap, setSelectedMap] = useState<Map<number, Set<number>>>(new Map());
  const [importing, setImporting] = useState<number | null>(null);
  const [history, setHistory] = useState<SavedImport[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [rates, setRates] = useState<RateEntry[]>([]);
  const [existingChaves, setExistingChaves] = useState<Set<string>>(new Set());
  const [segments, setSegments] = useState<Segment[]>([]);
  const [people, setPeople] = useState<HouseholdPerson[]>([]);
  const [personId, setPersonId] = useState('');

  // Registered tax-reform rates (public read) and the access keys this user already imported. Both are best-effort:
  // before the migration exists they simply stay empty and the page keeps working.
  useEffect(() => {
    if (!user) return;
    (async () => {
      const [ratesRes, chavesRes, segRes, peopleRes] = await Promise.all([
        supabase.from('tax_reform_rates').select('tax, rate_pct, valid_from, valid_to'),
        supabase.from('nfe_imports').select('chave_nfe').eq('user_id', user.id).limit(5000),
        supabase.from('market_segments').select('id, nome, ordem, sensivel').eq('ativo', true),
        supabase.from('household_people').select('id, apelido').eq('status', 'ativo'),
      ]);
      if (!segRes.error) setSegments(sortSegments((segRes.data ?? []) as Segment[]));
      // no household (the normal case) → no rows → the person select is not rendered
      if (!peopleRes.error) setPeople((peopleRes.data ?? []) as HouseholdPerson[]);
      if (!ratesRes.error) {
        setRates(
          (ratesRes.data ?? []).map(
            (r: {
              tax: string;
              rate_pct: number;
              valid_from: string;
              valid_to: string | null;
            }) => ({
              tax: r.tax as RateEntry['tax'],
              ratePct: Number(r.rate_pct),
              validFrom: r.valid_from,
              validTo: r.valid_to,
            })
          )
        );
      }
      if (!chavesRes.error) {
        setExistingChaves(
          new Set((chavesRes.data ?? []).map((r: { chave_nfe: string }) => r.chave_nfe))
        );
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 5000);
  };

  const processFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files).filter((f) => /\.(xml|pdf)$/i.test(f.name));
      if (fileArr.length === 0) {
        showToast(
          'error',
          'Nenhum arquivo .xml ou .pdf encontrado. Selecione o XML ou o PDF da nota.'
        );
        return;
      }

      const newResults: ImportResult[] = [];
      const newSelections: Set<number>[] = [];

      for (const file of fileArr) {
        try {
          let parsed: ParseResult;
          if (/\.pdf$/i.test(file.name)) {
            // the PDF is read in the browser; it is never uploaded
            const { extractPdfContent } = await import('@/lib/fiscal/pdfText');
            const pdf = await extractPdfContent(file);
            parsed = parsePdfText(pdf.lines, pdf.tokens);
          } else {
            parsed = parseFiscalXml(await file.text());
          }

          if (!parsed.ok) {
            newResults.push({ fileName: file.name, status: 'error', errorMessage: parsed.error });
            newSelections.push(new Set());
            continue;
          }
          const doc = parsed.doc;
          const reforma = doc.itens.map((i) =>
            computeReformaItem(
              doc.emissaoDia,
              {
                baseItem: i.valorTotal,
                declared: {
                  vCbs: i.reforma.vCbs,
                  vIbs: i.reforma.vIbs,
                  vIs: i.reforma.vIs,
                  hasFields: i.reforma.hasFields,
                },
              },
              rates
            )
          );
          const alreadyImported = !!doc.chave && existingChaves.has(doc.chave);
          newResults.push({
            fileName: file.name,
            status: 'partial',
            doc,
            reforma,
            alreadyImported,
          });
          newSelections.push(alreadyImported ? new Set() : new Set(doc.itens.map((_, i) => i)));
        } catch (e) {
          newResults.push({
            fileName: file.name,
            status: 'error',
            errorMessage: e instanceof Error ? e.message : 'Não foi possível ler o arquivo.',
          });
          newSelections.push(new Set());
        }
      }

      setPersonId('');
      setResults((prev) => [...prev, ...newResults]);
      setSelectedMap((prev) => {
        const next = new Map(prev);
        newSelections.forEach((sel, k) => next.set(results.length + k, sel));
        return next;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rates, existingChaves, results.length]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) processFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    processFiles(e.dataTransfer.files);
  };

  const toggleProduct = (resultIdx: number, productIdx: number) => {
    const set = new Set(selectedMap.get(resultIdx) ?? []);
    if (set.has(productIdx)) set.delete(productIdx);
    else set.add(productIdx);
    setSelectedMap(new Map(selectedMap.set(resultIdx, set)));
  };

  const toggleSelectAll = (resultIdx: number) => {
    const doc = results[resultIdx]?.doc;
    if (!doc || results[resultIdx]?.alreadyImported) return;
    const current = selectedMap.get(resultIdx) ?? new Set<number>();
    const allSelected = current.size === doc.itens.length;
    const newSet = allSelected ? new Set<number>() : new Set(doc.itens.map((_, i) => i));
    setSelectedMap(new Map(selectedMap.set(resultIdx, newSet)));
  };

  const handleImport = async (resultIdx: number) => {
    const result = results[resultIdx];
    if (!result?.doc || !user || result.alreadyImported) return;

    const selected = selectedMap.get(resultIdx) ?? new Set<number>();
    if (selected.size === 0) return;

    setImporting(resultIdx);
    try {
      const doc = result.doc;
      const reforma = result.reforma ?? [];
      const picked = doc.itens
        .map((item, i) => ({ item, ref: reforma[i] }))
        .filter((_, i) => selected.has(i));
      const emissaoIso =
        doc.emissao && !Number.isNaN(new Date(doc.emissao).getTime())
          ? new Date(doc.emissao).toISOString()
          : null;

      // totals only when the reform applies (issued on/after 2027-01-01) and at least one item was computed
      const vigente = isReformaVigente(doc.emissaoDia);
      const totals = sumReforma(picked.map((p) => p.ref).filter((r): r is ReformaResult => !!r));
      const hasTotals = vigente && totals.computedItems > 0;

      // Save the note record (privacy: only the issuer and the items — never the consumer's CPF/name)
      const { data: importRecord, error: importErr } = await supabase
        .from('nfe_imports')
        .insert({
          user_id: user.id,
          chave_nfe: doc.chave,
          numero_nf: doc.numero,
          modelo: doc.modelo,
          serie: doc.serie || null,
          origem: doc.origem,
          autorizada: doc.autorizada,
          data_emissao: emissaoIso,
          emitente_cnpj: doc.emitente.cnpj,
          emitente_nome: doc.emitente.nome || `CNPJ ${doc.emitente.cnpj}`,
          emitente_fantasia: doc.emitente.fantasia || null,
          emitente_uf: doc.emitente.uf,
          emitente_municipio: doc.emitente.municipio,
          valor_total: doc.valorTotal,
          produtos_importados: picked.length,
          reforma_vigente: vigente,
          total_cbs: hasTotals ? totals.vCbs : null,
          total_ibs: hasTotals ? totals.vIbs : null,
          total_is: hasTotals ? totals.vIs : null,
          status: 'imported',
          ...(people.length > 0 && personId ? { person_id: personId } : {}),
        })
        .select('id')
        .single();

      if (importErr) {
        if ((importErr as { code?: string }).code === '23505') {
          setResults((prev) =>
            prev.map((r, i) => (i === resultIdx ? { ...r, alreadyImported: true } : r))
          );
          throw new Error('Esta nota já foi importada por você.');
        }
        throw importErr;
      }

      const priceRows = picked.map(({ item, ref }) => ({
        nfe_import_id: importRecord.id,
        user_id: user.id,
        codigo_produto: item.codigo,
        nome_produto: item.nome,
        ean_gtin: item.ean || null,
        ncm: item.ncm || null,
        cfop: item.cfop || null,
        unidade: item.unidade,
        quantidade: item.quantidade,
        preco_unitario: item.precoUnitarioLiquido,
        valor_total_item: item.valorTotal,
        valor_desconto: item.desconto,
        class_trib: item.reforma.classTrib,
        cst_ibscbs: item.reforma.cstIbsCbs,
        v_cbs: vigente ? (ref?.vCbs ?? null) : null,
        v_ibs: vigente ? (ref?.vIbs ?? null) : null,
        v_is: vigente ? (ref?.vIs ?? null) : null,
        reforma_status: ref?.status ?? null,
        emitente_cnpj: doc.emitente.cnpj,
        emitente_nome: doc.emitente.nome || `CNPJ ${doc.emitente.cnpj}`,
        emitente_uf: doc.emitente.uf,
        emitente_municipio: doc.emitente.municipio,
        data_emissao: emissaoIso,
      }));

      const { error: pricesErr } = await supabase.from('nfe_product_prices').insert(priceRows);
      if (pricesErr) {
        // do not leave a note without its items: remove the record we just created
        await supabase.from('nfe_imports').delete().eq('id', importRecord.id);
        throw pricesErr;
      }

      // classify the note (best-effort: the insert trigger already set a segment)
      let segmento: string | undefined;
      const { data: segData, error: segErr } = await supabase.rpc('classify_nfe_segment', {
        p_import_id: importRecord.id,
      });
      if (!segErr && typeof segData === 'string') segmento = segData;

      setPersonId('');
      setExistingChaves((prev) => new Set(prev).add(doc.chave));
      setResults((prev) =>
        prev.map((r, i) =>
          i === resultIdx
            ? {
                ...r,
                status: 'success',
                importedCount: picked.length,
                importId: importRecord.id,
                segmento,
              }
            : r
        )
      );
      showToast(
        'success',
        `${picked.length} produto(s) importado(s)${segmento ? ` em ${segmentLabel(segmento, segments)}` : ''}.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao importar a nota';
      showToast('error', msg);
    } finally {
      setImporting(null);
    }
  };

  const applySegment = async (importId: string, segmento: string): Promise<boolean> => {
    const { error } = await supabase.rpc('set_my_nfe_segment', {
      p_import_id: importId,
      p_segmento: segmento,
    });
    if (error) {
      showToast('error', 'Não foi possível alterar o segmento da nota.');
      return false;
    }
    showToast('success', `Segmento alterado para ${segmentLabel(segmento, segments)}.`);
    return true;
  };

  const changeSegment = async (importId: string, segmento: string) => {
    if (!(await applySegment(importId, segmento))) return;
    setHistory((prev) => prev.map((h) => (h.id === importId ? { ...h, segmento } : h)));
    setResults((prev) => prev.map((r) => (r.importId === importId ? { ...r, segmento } : r)));
  };

  const loadHistory = async () => {
    if (!user) return;
    setLoadingHistory(true);
    try {
      // Só as notas do próprio usuário: para admin, a política de leitura de cabeçalhos devolveria as de todos.
      const { data, error } = await supabase
        .from('nfe_imports')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      setHistory(data ?? []);
      setShowHistory(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar histórico';
      showToast('error', msg);
    } finally {
      setLoadingHistory(false);
    }
  };

  const clearAll = () => {
    setResults([]);
    setSelectedMap(new Map());
  };

  const pendingCount = results.filter((r) => r.status === 'partial').length;
  const successCount = results.filter((r) => r.status === 'success').length;
  const errorCount = results.filter((r) => r.status === 'error').length;

  return (
    <RoleGuard minRole="viewer">
      <AppLayout>
        <div className="p-6 max-w-6xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center">
                  <FileText size={20} className="text-blue-400" />
                </div>
                <h1 className="text-2xl font-bold text-foreground">Importar Notas Fiscais</h1>
              </div>
              <p className="text-sm text-muted-foreground ml-12">
                Importe preços das suas compras: NF-e (modelo 55), NFC-e (65, inclusive a nota de
                consumidor de SP) e cupom CF-e SAT (59), em XML ou PDF.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {results.length > 0 && (
                <button
                  onClick={clearAll}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg border border-white/10 hover:bg-white/5 text-muted-foreground text-sm transition-colors"
                >
                  <Trash2 size={14} />
                  Limpar
                </button>
              )}
              <button
                onClick={loadHistory}
                disabled={loadingHistory}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-white/10 hover:bg-white/5 text-muted-foreground text-sm transition-colors"
              >
                {loadingHistory ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Eye size={14} />
                )}
                Histórico
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          {results.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              {[
                {
                  label: 'Aguardando Importação',
                  value: pendingCount,
                  color: 'text-yellow-400',
                  bg: 'bg-yellow-500/10',
                },
                {
                  label: 'Importados com Sucesso',
                  value: successCount,
                  color: 'text-emerald-400',
                  bg: 'bg-emerald-500/10',
                },
                {
                  label: 'Erros de Leitura',
                  value: errorCount,
                  color: 'text-red-400',
                  bg: 'bg-red-500/10',
                },
              ].map((kpi) => (
                <div key={kpi.label} className={`rounded-xl border border-white/10 ${kpi.bg} p-4`}>
                  <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
                  <p className="text-xs text-muted-foreground mt-1">{kpi.label}</p>
                </div>
              ))}
            </div>
          )}

          {/* Drop Zone */}
          <div
            role="button"
            tabIndex={0}
            onKeyDown={clickOnKey}
            aria-label="Selecionar arquivos XML ou PDF"
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`relative rounded-xl border-2 border-dashed transition-all cursor-pointer p-10 text-center
              ${
                dragOver
                  ? 'border-blue-400 bg-blue-500/10'
                  : 'border-white/15 hover:border-white/30 hover:bg-white/3'
              }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xml,.pdf"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-3">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-colors ${dragOver ? 'bg-blue-500/20' : 'bg-white/5'}`}
              >
                <Upload
                  size={28}
                  className={dragOver ? 'text-blue-400' : 'text-muted-foreground'}
                />
              </div>
              <div>
                <p className="text-base font-medium text-foreground">
                  {dragOver ? 'Solte os arquivos aqui' : 'Arraste o XML ou o PDF das notas'}
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  ou{' '}
                  <span className="text-blue-400 underline underline-offset-2">
                    clique para selecionar
                  </span>{' '}
                  — múltiplos arquivos suportados
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground bg-white/5 rounded-lg px-3 py-1.5">
                <Info size={12} />
                NF-e, NFC-e e CF-e SAT em .xml (recomendado) ou .pdf (texto selecionável)
              </div>
            </div>
          </div>

          {/* Results */}
          {results.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-foreground">
                {results.length} arquivo(s) carregado(s)
              </h2>
              {results.map((result, idx) => (
                <NFeCard
                  key={idx}
                  result={result}
                  selectedProducts={selectedMap.get(idx) ?? new Set()}
                  onToggleProduct={(pi) => toggleProduct(idx, pi)}
                  onSelectAll={() => toggleSelectAll(idx)}
                  onImport={() => handleImport(idx)}
                  importing={importing === idx}
                  segments={segments}
                  onChangeSegment={(seg) => result.importId && changeSegment(result.importId, seg)}
                  people={people}
                  personId={personId}
                  onPersonChange={setPersonId}
                />
              ))}
            </div>
          )}

          {/* History */}
          {showHistory && (
            <div className="rounded-xl border border-white/10 overflow-hidden">
              <div className="flex items-center justify-between p-4 border-b border-white/5">
                <h2 className="text-sm font-semibold text-foreground">Histórico de Importações</h2>
                <button
                  onClick={() => setShowHistory(false)}
                  className="p-1.5 rounded-lg hover:bg-white/5 text-muted-foreground transition-colors"
                >
                  <EyeOff size={14} />
                </button>
              </div>
              {history.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm">
                  Nenhuma importação encontrada.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-white/5 bg-white/2">
                        {[
                          'Tipo',
                          'Emitente',
                          'CNPJ',
                          'Segmento',
                          'Município/UF',
                          'Data Emissão',
                          'Valor Total',
                          'Novos impostos',
                          'Produtos',
                          'Importado em',
                        ].map((h) => (
                          <th
                            scope="col"
                            key={h}
                            className="py-2 px-4 text-xs font-medium text-muted-foreground"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((imp) => (
                        <HistoryRow
                          key={imp.id}
                          imp={imp}
                          segments={segments}
                          onChangeSegment={changeSegment}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Info Panel */}
          <div className="rounded-xl border border-white/10 bg-white/2 p-4">
            <div className="flex items-start gap-3">
              <Info size={16} className="text-blue-400 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  Como funciona a importação de notas
                </p>
                <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                  <li>
                    Baixe o XML da nota no portal da SEFAZ, no aplicativo Nota Fiscal Paulista /
                    Nota Fiscal do seu estado, ou peça ao estabelecimento. O PDF também funciona
                    quando o texto é selecionável (não vale foto ou PDF escaneado)
                  </li>
                  <li>
                    Itens lidos de PDF são reconhecidos por texto e sempre precisam da sua
                    conferência; o XML é exato
                  </li>
                  <li>
                    <details className="inline-block align-top">
                      <summary className="cursor-pointer text-blue-400">
                        Como obter o XML da NFC-e (cupom de consumidor)
                      </summary>
                      <ol className="mt-1 ml-4 list-decimal space-y-1">
                        <li>
                          Aponte a câmera para o QR Code impresso no cupom, ou digite a chave de
                          acesso (44 números) no site de consulta da SEFAZ do seu estado
                        </li>
                        <li>
                          Na página da nota, procure a opção de baixar o XML ou o arquivo da nota. A
                          disponibilidade e o nome do botão variam de estado para estado
                        </li>
                        <li>
                          Se não houver essa opção, peça o XML ao estabelecimento ou use o
                          aplicativo de nota fiscal do seu estado (ex.: Nota Fiscal Paulista)
                        </li>
                        <li>
                          Sem o XML, o PDF da nota com texto selecionável também funciona, mas exige
                          conferência dos itens
                        </li>
                      </ol>
                    </details>
                  </li>
                  <li>Notas canceladas, denegadas e arquivos de evento são recusados</li>
                  <li>Uma mesma nota não pode ser importada duas vezes</li>
                  <li>
                    O CPF e o nome do consumidor que constam na nota{' '}
                    <strong>não são lidos nem guardados</strong>: só o emitente (empresa) e os itens
                  </li>
                  <li>
                    A partir de 01/01/2027 são calculados os novos impostos (CBS, IBS e Imposto
                    Seletivo) das notas emitidas nessa data ou depois; antes disso, não
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Toast */}
        {toast && (
          <div
            className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl border text-sm font-medium transition-all
            ${
              toast.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                : 'bg-red-500/10 border-red-500/20 text-red-400'
            }`}
          >
            {toast.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
            {toast.msg}
          </div>
        )}
      </AppLayout>
    </RoleGuard>
  );
}

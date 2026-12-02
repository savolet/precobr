'use client';

import React, { useState, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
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

// ── Types ─────────────────────────────────────────────────────────────────────
interface NFeProduct {
  cProd: string;
  xProd: string;
  cEAN: string;
  uCom: string;
  qCom: number;
  vUnCom: number;
  vProd: number;
  cNCM?: string;
  cCFOP?: string;
}

interface NFeData {
  chNFe: string;
  nNF: string;
  dhEmi: string;
  emitCNPJ: string;
  emitXNome: string;
  emitXFant?: string;
  emitUF: string;
  emitMun: string;
  products: NFeProduct[];
  vNF: number;
}

interface ImportResult {
  fileName: string;
  status: 'success' | 'error' | 'partial';
  nfe?: NFeData;
  importedCount?: number;
  errorMessage?: string;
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
}

// ── XML Parser ────────────────────────────────────────────────────────────────
function parseNFeXML(xmlText: string): NFeData | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');

    const parseError = doc.querySelector('parsererror');
    if (parseError) return null;

    const getText = (parent: Element | Document, tag: string): string => {
      const el = parent.querySelector(tag);
      return el?.textContent?.trim() ?? '';
    };

    const getNum = (parent: Element | Document, tag: string): number => {
      const val = getText(parent, tag);
      return val ? parseFloat(val) : 0;
    };

    // Support both namespaced and non-namespaced NF-e XML
    const infNFe = doc.querySelector('infNFe');
    if (!infNFe) return null;

    const ide = doc.querySelector('ide');
    const emit = doc.querySelector('emit');
    const total = doc.querySelector('total ICMSTot') || doc.querySelector('ICMSTot');

    if (!ide || !emit) return null;

    const chNFe = infNFe.getAttribute('Id')?.replace('NFe', '') ?? getText(doc, 'chNFe');
    const nNF = getText(ide, 'nNF');
    const dhEmi = getText(ide, 'dhEmi') || getText(ide, 'dEmi');

    const emitCNPJ = getText(emit, 'CNPJ');
    const emitXNome = getText(emit, 'xNome');
    const emitXFant = getText(emit, 'xFant');

    const emitEnderEmit = emit.querySelector('enderEmit');
    const emitUF = emitEnderEmit ? getText(emitEnderEmit, 'UF') : '';
    const emitMun = emitEnderEmit ? getText(emitEnderEmit, 'xMun') : '';

    const vNF = total ? getNum(total, 'vNF') : 0;

    const detElements = doc.querySelectorAll('det');
    const products: NFeProduct[] = [];

    detElements.forEach((det) => {
      const prod = det.querySelector('prod');
      if (!prod) return;

      const cEAN = getText(prod, 'cEAN');
      products.push({
        cProd: getText(prod, 'cProd'),
        xProd: getText(prod, 'xProd'),
        cEAN: cEAN === 'SEM GTIN' ? '' : cEAN,
        uCom: getText(prod, 'uCom'),
        qCom: getNum(prod, 'qCom'),
        vUnCom: getNum(prod, 'vUnCom'),
        vProd: getNum(prod, 'vProd'),
        cNCM: getText(prod, 'NCM') || getText(prod, 'cNCM'),
        cCFOP: getText(prod, 'CFOP') || getText(prod, 'cCFOP'),
      });
    });

    if (products.length === 0) return null;

    return {
      chNFe,
      nNF,
      dhEmi,
      emitCNPJ,
      emitXNome,
      emitXFant: emitXFant || undefined,
      emitUF,
      emitMun,
      products,
      vNF,
    };
  } catch {
    return null;
  }
}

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
  selected,
  onToggle,
}: {
  p: NFeProduct;
  selected: boolean;
  onToggle: () => void;
}) {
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
      <td className="py-2 px-3 text-xs text-muted-foreground font-mono">{p.cProd}</td>
      <td className="py-2 px-3 text-sm text-foreground max-w-[200px] truncate" title={p.xProd}>
        {p.xProd}
      </td>
      <td className="py-2 px-3 text-xs text-muted-foreground font-mono">{p.cEAN || '—'}</td>
      <td className="py-2 px-3 text-xs text-muted-foreground">{p.cNCM || '—'}</td>
      <td className="py-2 px-3 text-xs text-right text-muted-foreground">
        {p.qCom.toLocaleString('pt-BR')} {p.uCom}
      </td>
      <td className="py-2 px-3 text-sm text-right font-medium text-emerald-400">
        {formatCurrency(p.vUnCom)}
      </td>
      <td className="py-2 px-3 text-sm text-right text-foreground">{formatCurrency(p.vProd)}</td>
    </tr>
  );
}

// ── NF-e Card ─────────────────────────────────────────────────────────────────
function NFeCard({
  result,
  selectedProducts,
  onToggleProduct,
  onSelectAll,
  onImport,
  importing,
}: {
  result: ImportResult;
  selectedProducts: Set<number>;
  onToggleProduct: (i: number) => void;
  onSelectAll: () => void;
  onImport: () => void;
  importing: boolean;
}) {
  const [expanded, setExpanded] = useState(true);

  if (result.status === 'error') {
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

  const nfe = result.nfe!;
  const allSelected = selectedProducts.size === nfe.products.length;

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
              NF-e nº {nfe.nNF} · {formatDate(nfe.dhEmi)}
            </p>
          </div>
        </div>
        <button
          onClick={() => setExpanded(!expanded)}
          className="p-1.5 rounded-lg hover:bg-white/5 text-muted-foreground transition-colors"
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {expanded && (
        <>
          {/* Emitter Info */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 border-b border-white/5">
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Emitente</p>
              <p className="text-sm font-medium text-foreground truncate" title={nfe.emitXNome}>
                {nfe.emitXNome}
              </p>
              {nfe.emitXFant && (
                <p className="text-xs text-muted-foreground truncate">{nfe.emitXFant}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">CNPJ</p>
              <p className="text-sm font-mono text-foreground">{formatCNPJ(nfe.emitCNPJ)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Localização</p>
              <p className="text-sm text-foreground">
                {nfe.emitMun}
                {nfe.emitUF ? ` / ${nfe.emitUF}` : ''}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Valor Total</p>
              <p className="text-sm font-semibold text-emerald-400">{formatCurrency(nfe.vNF)}</p>
            </div>
          </div>

          {/* Chave */}
          <div className="px-4 py-2 border-b border-white/5 bg-white/2">
            <p className="text-xs text-muted-foreground">Chave de Acesso</p>
            <p className="text-xs font-mono text-foreground/70 break-all">{nfe.chNFe || '—'}</p>
          </div>

          {/* Products Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/5 bg-white/2">
                  <th className="py-2 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={onSelectAll}
                      className="rounded border-white/20 bg-white/5 text-emerald-500 focus:ring-emerald-500/30"
                    />
                  </th>
                  <th className="py-2 px-3 text-xs font-medium text-muted-foreground">Cód.</th>
                  <th className="py-2 px-3 text-xs font-medium text-muted-foreground">Produto</th>
                  <th className="py-2 px-3 text-xs font-medium text-muted-foreground">EAN/GTIN</th>
                  <th className="py-2 px-3 text-xs font-medium text-muted-foreground">NCM</th>
                  <th className="py-2 px-3 text-xs font-medium text-muted-foreground text-right">
                    Qtd.
                  </th>
                  <th className="py-2 px-3 text-xs font-medium text-muted-foreground text-right">
                    Preço Unit.
                  </th>
                  <th className="py-2 px-3 text-xs font-medium text-muted-foreground text-right">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {nfe.products.map((p, i) => (
                  <ProductRow
                    key={i}
                    p={p}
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
              {selectedProducts.size} de {nfe.products.length} produto(s) selecionado(s)
            </p>
            {result.status === 'success' ? (
              <div className="flex items-center gap-2 text-emerald-400 text-sm">
                <CheckCircle2 size={16} />
                <span>{result.importedCount} produto(s) importado(s)</span>
              </div>
            ) : (
              <button
                onClick={onImport}
                disabled={importing || selectedProducts.size === 0}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
              >
                {importing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                Importar Preços
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── History Row ───────────────────────────────────────────────────────────────
function HistoryRow({ imp }: { imp: SavedImport }) {
  return (
    <tr className="border-b border-white/5 hover:bg-white/3 transition-colors">
      <td className="py-3 px-4 text-sm text-foreground">{imp.emitente_nome}</td>
      <td className="py-3 px-4 text-xs font-mono text-muted-foreground">
        {formatCNPJ(imp.emitente_cnpj)}
      </td>
      <td className="py-3 px-4 text-sm text-muted-foreground">
        {imp.emitente_municipio}/{imp.emitente_uf}
      </td>
      <td className="py-3 px-4 text-sm text-muted-foreground">{formatDate(imp.data_emissao)}</td>
      <td className="py-3 px-4 text-sm text-right text-emerald-400">
        {formatCurrency(imp.valor_total)}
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

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const processFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files).filter((f) => f.name.endsWith('.xml'));
      if (fileArr.length === 0) {
        showToast('error', 'Nenhum arquivo XML encontrado. Selecione arquivos .xml de NF-e.');
        return;
      }

      const newResults: ImportResult[] = [];
      const newSelectedMap = new Map<number, Set<number>>();

      for (const file of fileArr) {
        const text = await file.text();
        const nfe = parseNFeXML(text);

        if (!nfe) {
          newResults.push({
            fileName: file.name,
            status: 'error',
            errorMessage: 'Arquivo XML inválido ou não é uma NF-e válida.',
          });
        } else {
          const idx = newResults.length;
          newResults.push({ fileName: file.name, status: 'partial', nfe });
          // Select all products by default
          newSelectedMap.set(idx, new Set(nfe.products.map((_, i) => i)));
        }
      }

      setResults((prev) => {
        const startIdx = prev.length;
        newSelectedMap.forEach((v, k) => {
          selectedMap.set(startIdx + k, v);
        });
        setSelectedMap(new Map(selectedMap));
        return [...prev, ...newResults];
      });
    },
    [selectedMap]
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
    const nfe = results[resultIdx]?.nfe;
    if (!nfe) return;
    const current = selectedMap.get(resultIdx) ?? new Set();
    const allSelected = current.size === nfe.products.length;
    const newSet = allSelected ? new Set<number>() : new Set(nfe.products.map((_, i) => i));
    setSelectedMap(new Map(selectedMap.set(resultIdx, newSet)));
  };

  const handleImport = async (resultIdx: number) => {
    const result = results[resultIdx];
    if (!result?.nfe || !user) return;

    const selected = selectedMap.get(resultIdx) ?? new Set();
    if (selected.size === 0) return;

    setImporting(resultIdx);
    try {
      const nfe = result.nfe;
      const selectedProducts = nfe.products.filter((_, i) => selected.has(i));

      // Save NF-e import record
      const { data: importRecord, error: importErr } = await supabase
        .from('nfe_imports')
        .insert({
          user_id: user.id,
          chave_nfe: nfe.chNFe,
          numero_nf: nfe.nNF,
          data_emissao: nfe.dhEmi ? new Date(nfe.dhEmi).toISOString() : null,
          emitente_cnpj: nfe.emitCNPJ,
          emitente_nome: nfe.emitXNome,
          emitente_fantasia: nfe.emitXFant ?? null,
          emitente_uf: nfe.emitUF,
          emitente_municipio: nfe.emitMun,
          valor_total: nfe.vNF,
          produtos_importados: selectedProducts.length,
          status: 'imported',
        })
        .select('id')
        .single();

      if (importErr) throw importErr;

      // Save individual product prices
      const priceRows = selectedProducts.map((p) => ({
        nfe_import_id: importRecord.id,
        user_id: user.id,
        codigo_produto: p.cProd,
        nome_produto: p.xProd,
        ean_gtin: p.cEAN || null,
        ncm: p.cNCM || null,
        cfop: p.cCFOP || null,
        unidade: p.uCom,
        quantidade: p.qCom,
        preco_unitario: p.vUnCom,
        valor_total_item: p.vProd,
        emitente_cnpj: nfe.emitCNPJ,
        emitente_nome: nfe.emitXNome,
        emitente_uf: nfe.emitUF,
        emitente_municipio: nfe.emitMun,
        data_emissao: nfe.dhEmi ? new Date(nfe.dhEmi).toISOString() : null,
      }));

      const { error: pricesErr } = await supabase.from('nfe_product_prices').insert(priceRows);

      if (pricesErr) throw pricesErr;

      // Update result status
      setResults((prev) =>
        prev.map((r, i) =>
          i === resultIdx ? { ...r, status: 'success', importedCount: selectedProducts.length } : r
        )
      );

      showToast('success', `${selectedProducts.length} produto(s) importado(s) com sucesso!`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao importar NF-e';
      showToast('error', msg);
    } finally {
      setImporting(null);
    }
  };

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const { data, error } = await supabase
        .from('nfe_imports')
        .select('*')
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
                <h1 className="text-2xl font-bold text-foreground">Importar NF-e / SEFAZ</h1>
              </div>
              <p className="text-sm text-muted-foreground ml-12">
                Importe preços de produtos diretamente de Notas Fiscais Eletrônicas (XML) para
                enriquecer a base de dados.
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
              accept=".xml"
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
                  {dragOver ? 'Solte os arquivos aqui' : 'Arraste arquivos XML de NF-e'}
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
                Apenas arquivos .xml de NF-e emitidos via SEFAZ são suportados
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
                          'Emitente',
                          'CNPJ',
                          'Município/UF',
                          'Data Emissão',
                          'Valor Total',
                          'Produtos',
                          'Importado em',
                        ].map((h) => (
                          <th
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
                        <HistoryRow key={imp.id} imp={imp} />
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
                  Como funciona a importação NF-e
                </p>
                <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                  <li>
                    Faça o download do XML da NF-e no portal da SEFAZ do seu estado ou pelo e-mail
                    do fornecedor
                  </li>
                  <li>
                    Arraste ou selecione os arquivos XML — múltiplas notas podem ser importadas de
                    uma vez
                  </li>
                  <li>
                    Selecione os produtos cujos preços deseja importar e clique em &quot;Importar
                    Preços&quot;
                  </li>
                  <li>
                    Os preços são salvos com CNPJ, município e data de emissão para análise regional
                  </li>
                  <li>
                    Produtos com EAN/GTIN são automaticamente vinculados ao catálogo existente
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

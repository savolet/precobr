'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { fetchAllRowsResult } from '@/lib/fetchAllRows';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import DuplicateHeader from './components/DuplicateHeader';
import DuplicateKPIStrip from './components/DuplicateKPIStrip';
import DuplicateFilters from './components/DuplicateFilters';
import DuplicateGroupList from './components/DuplicateGroupList';
import MergePanel from './components/MergePanel';
import { DuplicateGroup, DuplicateProduct } from './components/duplicateData';
import { createClient } from '@/lib/supabase/client';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';

type ToastType = { message: string; kind: 'success' | 'error' } | null;

function Toast({ toast, onClose }: { toast: ToastType; onClose: () => void }) {
  if (!toast) return null;
  return (
    <div
      className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all ${
        toast.kind === 'success'
          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
          : 'bg-rose-500/10 border-rose-500/30 text-rose-600'
      }`}
    >
      {toast.kind === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
      {toast.message}
      <button onClick={onClose} className="ml-2 text-muted-foreground hover:text-foreground">
        ×
      </button>
    </div>
  );
}

// ── Duplicate detection helpers ──────────────────────────────────────────────

function normalizeProductName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents: açúcar -> acucar (the old [^\w] regex deleted the letters)
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameSimilarity(a: string, b: string): number {
  const na = normalizeProductName(a);
  const nb = normalizeProductName(b);
  if (na === nb) return 100;

  // Token overlap similarity
  const tokensA = new Set(na.split(' ').filter((t) => t.length > 2));
  const tokensB = new Set(nb.split(' ').filter((t) => t.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return Math.round((overlap / union) * 100);
}

interface RawProduct {
  id: string;
  name: string;
  brand: string | null;
  ean: string | null;
  unit: string | null;
  category: string | null;
  avg_price: number | null;
}

interface PastDecision {
  group_id: string;
  action: 'merged' | 'dismissed';
  canonical_product_id: string | null;
  confidence: number | null;
  match_reasons: string[] | null;
  product_name: string;
  decided_at: string;
}

function detectDuplicateGroups(
  products: RawProduct[],
  pastDecisions: PastDecision[],
  chainsByProduct: Map<string, string[]>
): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const usedIds = new Set<string>();

  // Build a map of past decisions keyed by group_id
  const decisionMap = new Map<string, PastDecision>();
  // Decisions come newest first: keep the first one seen per group (the old code let the OLDEST overwrite it).
  for (const d of pastDecisions) {
    if (!decisionMap.has(d.group_id)) decisionMap.set(d.group_id, d);
  }

  for (let i = 0; i < products.length; i++) {
    if (usedIds.has(products[i].id)) continue;

    const candidates: RawProduct[] = [products[i]];

    for (let j = i + 1; j < products.length; j++) {
      if (usedIds.has(products[j].id)) continue;

      const a = products[i];
      const b = products[j];

      const matchReasons: string[] = [];
      let confidence = 0;

      // EAN match (highest confidence)
      if (a.ean && b.ean && a.ean === b.ean) {
        matchReasons.push('EAN idêntico');
        confidence = Math.max(confidence, 95);
      }

      // Same brand + name similarity
      const similarity = nameSimilarity(a.name, b.name);
      if (similarity >= 60) {
        matchReasons.push(`Nome ${similarity}% similar`);
        confidence = Math.max(confidence, similarity);
      }

      // Same category
      if (a.category && b.category && a.category === b.category) {
        matchReasons.push('Mesma categoria');
        confidence = Math.min(100, confidence + 3);
      }

      // Same brand
      if (a.brand && b.brand && a.brand.toLowerCase() === b.brand.toLowerCase()) {
        matchReasons.push('Mesma marca');
        confidence = Math.min(100, confidence + 5);
      }

      if (confidence >= 60 && matchReasons.length > 0) {
        candidates.push(products[j]);
        usedIds.add(products[j].id);
      }
    }

    if (candidates.length < 2) continue;

    usedIds.add(products[i].id);

    const primary = candidates[0];
    const groupId = `dup-${primary.id}`;

    // Compute group confidence
    let groupConfidence = 0;
    const allReasons = new Set<string>();
    for (let k = 1; k < candidates.length; k++) {
      const a = primary;
      const b = candidates[k];
      if (a.ean && b.ean && a.ean === b.ean) {
        allReasons.add('EAN idêntico');
        groupConfidence = Math.max(groupConfidence, 95);
      }
      const sim = nameSimilarity(a.name, b.name);
      if (sim >= 60) {
        allReasons.add(`Nome ${sim}% similar`);
        groupConfidence = Math.max(groupConfidence, sim);
      }
      if (a.category && b.category && a.category === b.category) allReasons.add('Mesma categoria');
      if (a.brand && b.brand && a.brand.toLowerCase() === b.brand.toLowerCase())
        allReasons.add('Mesma marca');
    }

    const pastDecision = decisionMap.get(groupId);
    const status: 'pending' | 'merged' | 'dismissed' = pastDecision
      ? pastDecision.action === 'merged'
        ? 'merged'
        : 'dismissed'
      : 'pending';

    const dupProducts: DuplicateProduct[] = candidates.map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand ?? '',
      ean: p.ean ?? '—',
      unit: p.unit ?? '—',
      category: p.category ?? '—',
      chains: chainsByProduct.get(p.id) ?? [],
      avgPrice: p.avg_price ?? 0,
    }));

    groups.push({
      id: groupId,
      productName: primary.name,
      category: primary.category ?? '—',
      confidence: Math.min(100, groupConfidence),
      status,
      canonicalProductId: pastDecision?.canonical_product_id ?? undefined,
      products: dupProducts,
      matchReasons: Array.from(allReasons),
      detectedAt: new Date().toISOString(),
    });
  }

  return groups.sort((a, b) => {
    // Pending first, then by confidence desc
    if (a.status === 'pending' && b.status !== 'pending') return -1;
    if (a.status !== 'pending' && b.status === 'pending') return 1;
    return b.confidence - a.confidence;
  });
}

export default function DetectorDuplicadosPage() {
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState<DuplicateGroup | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'merged' | 'dismissed'>(
    'all'
  );
  const [filterConfidence, setFilterConfidence] = useState<'all' | 'high' | 'medium' | 'low'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<ToastType>(null);

  const showToast = (message: string, kind: 'success' | 'error') => {
    setToast({ message, kind });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();

    // Paginated and without archived products: the old .limit(500) silently ignored products beyond the first 500,
    // and products archived by a merge must not come back as duplicates.
    const [productsRes, decisionsRes, chainPricesRes] = await Promise.all([
      fetchAllRowsResult<RawProduct>((from, to) =>
        supabase
          .from('products')
          .select('id, name, brand, ean, unit, category, avg_price')
          .neq('product_status', 'archived')
          .order('name')
          .order('id')
          .range(from, to)
      ),
      supabase
        .from('duplicate_merge_decisions')
        .select(
          'group_id, action, canonical_product_id, confidence, match_reasons, product_name, decided_at'
        )
        .order('decided_at', { ascending: false }),
      fetchAllRowsResult<any>((from, to) =>
        supabase
          .from('chain_prices')
          .select('product_id, chain_id, supermarket_chains(name)')
          .order('id')
          .range(from, to)
      ),
    ]);

    const failed = productsRes.error ?? decisionsRes.error ?? chainPricesRes.error;
    if (failed) {
      console.error('[detector-duplicados] load failed:', failed.message);
      showToast(`Erro ao carregar os produtos: ${failed.message}`, 'error');
      setLoading(false);
      return;
    }

    const products: RawProduct[] = productsRes.data ?? [];
    const decisions: PastDecision[] = (decisionsRes.data ?? []) as PastDecision[];

    // Build chains-by-product map
    const chainsByProduct = new Map<string, string[]>();
    for (const row of chainPricesRes.data ?? []) {
      const chainName = Array.isArray(row.supermarket_chains)
        ? row.supermarket_chains[0]?.name
        : (row.supermarket_chains as { name: string } | null)?.name;
      if (!chainName) continue;
      if (!chainsByProduct.has(row.product_id)) chainsByProduct.set(row.product_id, []);
      const existing = chainsByProduct.get(row.product_id)!;
      if (!existing.includes(chainName)) existing.push(chainName);
    }

    const detected = detectDuplicateGroups(products, decisions, chainsByProduct);
    setGroups(detected);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const persistDecision = async (
    groupId: string,
    action: 'merged' | 'dismissed',
    canonicalProductId?: string
  ) => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const group = groups.find((g) => g.id === groupId);
    if (!group) return;

    const { error } = await supabase.from('duplicate_merge_decisions').insert({
      group_id: groupId,
      product_name: group.productName,
      action,
      canonical_product_id: canonicalProductId ?? null,
      decided_by: user?.id ?? null,
      confidence: group.confidence,
      match_reasons: group.matchReasons,
    });

    if (error) {
      console.error('Failed to persist decision:', error.message);
      throw error;
    }
  };

  const handleMerge = async (groupId: string, canonicalId: string) => {
    setIsSaving(true);
    try {
      const group = groups.find((g) => g.id === groupId);
      const duplicateIds = (group?.products ?? [])
        .map((p) => p.id)
        .filter((id) => id !== canonicalId);
      if (duplicateIds.length === 0) throw new Error('Nenhum duplicado para unificar');
      // The database function re-points prices/alerts/watchlists to the canonical product in ONE transaction,
      // archives the duplicates and records the decision (duplicate_merge_decisions + audit_logs).
      const { data: mergeResult, error: mergeError } = await createClient().rpc('merge_products', {
        p_canonical: canonicalId,
        p_duplicates: duplicateIds,
        p_group_id: groupId,
      });
      if (mergeError) throw mergeError;
      const tables = (mergeResult?.tables ?? {}) as Record<
        string,
        { moved: number; dropped: number }
      >;
      const movedRows = Object.values(tables).reduce((sum, t) => sum + (t.moved ?? 0), 0);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId ? { ...g, status: 'merged', canonicalProductId: canonicalId } : g
        )
      );
      setSelectedGroup((prev) =>
        prev?.id === groupId ? { ...prev, status: 'merged', canonicalProductId: canonicalId } : prev
      );
      showToast(
        `Produtos unificados: ${duplicateIds.length} arquivado(s), ${movedRows} registro(s) movido(s) para o produto canônico.`,
        'success'
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message;
      showToast(`Erro ao unificar produtos${msg ? `: ${msg}` : '. Tente novamente.'}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDismiss = async (groupId: string) => {
    setIsSaving(true);
    try {
      await persistDecision(groupId, 'dismissed');
      setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, status: 'dismissed' } : g)));
      setSelectedGroup((prev) => (prev?.id === groupId ? { ...prev, status: 'dismissed' } : prev));
      showToast('Grupo descartado e decisão salva com sucesso.', 'success');
    } catch {
      showToast('Erro ao salvar decisão. Tente novamente.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const filtered = groups.filter((g) => {
    if (filterStatus !== 'all' && g.status !== filterStatus) return false;
    if (filterConfidence === 'high' && g.confidence < 85) return false;
    if (filterConfidence === 'medium' && (g.confidence < 60 || g.confidence >= 85)) return false;
    if (filterConfidence === 'low' && g.confidence >= 60) return false;
    if (searchQuery && !g.productName.toLowerCase().includes(searchQuery.toLowerCase()))
      return false;
    return true;
  });

  const pendingCount = groups.filter((g) => g.status === 'pending').length;
  const mergedCount = groups.filter((g) => g.status === 'merged').length;
  const dismissedCount = groups.filter((g) => g.status === 'dismissed').length;
  const highConfidenceCount = groups.filter(
    (g) => g.confidence >= 85 && g.status === 'pending'
  ).length;

  return (
    <AppLayout>
      <RoleGuard minRole="analyst">
        <div className="min-h-screen bg-background">
          <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto space-y-5">
            <DuplicateHeader />

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 size={28} className="animate-spin text-primary" />
                <span className="ml-3 text-sm text-muted-foreground">
                  Analisando produtos para duplicatas…
                </span>
              </div>
            ) : (
              <>
                <DuplicateKPIStrip
                  pendingCount={pendingCount}
                  mergedCount={mergedCount}
                  dismissedCount={dismissedCount}
                  highConfidenceCount={highConfidenceCount}
                  totalGroups={groups.length}
                />
                <DuplicateFilters
                  filterStatus={filterStatus}
                  filterConfidence={filterConfidence}
                  searchQuery={searchQuery}
                  onStatusChange={setFilterStatus}
                  onConfidenceChange={setFilterConfidence}
                  onSearchChange={setSearchQuery}
                  resultCount={filtered.length}
                />

                <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
                  <div className="xl:col-span-3">
                    <DuplicateGroupList
                      groups={filtered}
                      selectedGroupId={selectedGroup?.id ?? null}
                      onSelect={setSelectedGroup}
                    />
                  </div>
                  <div className="xl:col-span-2">
                    <MergePanel
                      group={selectedGroup}
                      onMerge={handleMerge}
                      onDismiss={handleDismiss}
                      isSaving={isSaving}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <Toast toast={toast} onClose={() => setToast(null)} />
      </RoleGuard>
    </AppLayout>
  );
}

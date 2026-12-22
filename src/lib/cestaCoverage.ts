// Cobertura da cesta básica: para CADA rede habilitada, quantos dos itens têm preço real e por que faltam os demais.
// Regra do dono (21/12/2026): a cesta só tem valor se for transparente — rede sem preço aparece com o motivo, nunca some e nunca recebe preço inventado.

export interface CoverageItem {
  id: string;
  name: string;
}
export interface CoveragePrice {
  item_id: string;
  chain_id: string;
  in_stock: boolean;
}
export interface CoverageChain {
  id: string;
  name: string;
  short_name: string;
  color?: string;
}

export interface CoverageRow {
  chain: CoverageChain;
  covered: number;
  total: number;
  /** nomes dos itens sem preço nesta rede */
  missing: string[];
  /** motivo conhecido de a rede não ter (todos os) preços; null quando a coleta funciona */
  note: string | null;
}

/**
 * Motivos verificados em 21/12/2026 (consulta direta aos sites das redes). Só entra aqui o que foi conferido;
 * rede sem preço e sem motivo aqui aparece como "motivo ainda não investigado".
 */
export const CHAIN_COVERAGE_NOTES: Record<string, string> = {
  'chain-bretas-go':
    'O site próprio não vende online (a loja virtual aponta para iFood e 99): o catálogo existe, mas sem preço.',
  'chain-comper-go': 'A loja online do Comper não tem unidade em Goiás (só DF, MS, MT e SC).',
  'chain-fort-atacadista-ms':
    'A loja online do Fort Atacadista não tem unidade no MS (só RS, SC e SP).',
  'chain-carrefour': 'O catálogo online bloqueia a coleta automática (Cloudflare).',
  'chain-assai': 'Site sem API pública de catálogo (plataforma Magento).',
  'chain-gpa': 'Plataforma própria do GPA, ainda sem coletor.',
  'chain-pao-de-acucar-pr': 'Plataforma própria do GPA, ainda sem coletor.',
  'chain-tenda': 'Plataforma própria do Tenda Atacado, ainda sem coletor.',
};

/** Motivos por item que valem para todas as redes. */
export const ITEM_COVERAGE_NOTES: Record<string, string> = {
  'cb-banana':
    'Vendida por kg nas lojas, mas o item da cesta é por dúzia: falta uma conversão dúzia↔kg com fonte (o peso do IBGE, 75 g, é da parte comestível, sem casca).',
};

export const UNINVESTIGATED_NOTE = 'Motivo ainda não investigado.';

export function buildCoverage(
  items: CoverageItem[],
  prices: CoveragePrice[],
  chains: CoverageChain[]
): CoverageRow[] {
  const have = new Map<string, Set<string>>();
  for (const p of prices) {
    if (!p.in_stock) continue;
    if (!have.has(p.chain_id)) have.set(p.chain_id, new Set());
    have.get(p.chain_id)!.add(p.item_id);
  }
  const rows = chains.map((chain): CoverageRow => {
    const got = have.get(chain.id) ?? new Set<string>();
    const covered = items.filter((i) => got.has(i.id)).length;
    const missing = items.filter((i) => !got.has(i.id)).map((i) => i.name);
    let note: string | null = null;
    if (covered === 0) note = CHAIN_COVERAGE_NOTES[chain.id] ?? UNINVESTIGATED_NOTE;
    else if (CHAIN_COVERAGE_NOTES[chain.id]) note = CHAIN_COVERAGE_NOTES[chain.id];
    return { chain, covered, total: items.length, missing, note };
  });
  // mais completas primeiro; empate: nome
  return rows.sort(
    (a, b) => b.covered - a.covered || a.chain.short_name.localeCompare(b.chain.short_name)
  );
}

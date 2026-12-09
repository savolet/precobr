// Helpers for market segments (supermercado, farmácia, …). Pure functions; no I/O.

export interface Segment {
  id: string;
  nome: string;
  ordem: number;
  sensivel: boolean;
}

const DEFAULT_SEGMENT = 'supermercado';

/** Sort by `ordem`, then by `nome` (pt-BR). Does not mutate the input. */
export function sortSegments(rows: Segment[]): Segment[] {
  return [...rows].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Display name of a segment, or the id itself when unknown. */
export function segmentLabel(id: string, all: Segment[]): string {
  return all.find((s) => s.id === id)?.nome ?? id;
}

/** Valid value for a `?segmento=` param: the value if available, else the default, else the first available. */
export function parseSegmentParam(v: string | null, available: string[]): string {
  if (v && available.includes(v)) return v;
  if (available.includes(DEFAULT_SEGMENT)) return DEFAULT_SEGMENT;
  return available[0] ?? DEFAULT_SEGMENT;
}

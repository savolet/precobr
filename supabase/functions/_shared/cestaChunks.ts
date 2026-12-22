// Divisão das redes da coleta da cesta em blocos (um cron por bloco). A função tem ~100 s de orçamento: rede osuper
// (paginada, ~40 s) pesa mais que rede VTEX (~15 s). Divide por peso, de forma determinística (mesma entrada = mesma saída),
// para nenhum bloco estourar o tempo e para uma rede não mudar de bloco sem motivo.
export interface ChunkItem {
  id: string;
  weight: number;
}

export function assignChunks<T extends ChunkItem>(items: T[], total: number): T[][] {
  const bins = Array.from({ length: total }, () => ({ load: 0, items: [] as T[] }));
  const sorted = [...items].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
  for (const it of sorted) {
    let best = bins[0];
    for (const b of bins) if (b.load < best.load) best = b;
    best.items.push(it);
    best.load += it.weight;
  }
  return bins.map((b) => b.items);
}

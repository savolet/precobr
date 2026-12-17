/**
 * Busca de texto única do sistema. Falhas corrigidas (16/12/2026): (1) a lista vinha em ordem alfabética e as telas
 * mostravam só os N primeiros, então "leite" listava "Achocolatado com leite", "Biscoito de leite"... e nunca os nomes
 * que COMEÇAM com "Leite"; (2) acento atrapalhava ("cafe" não achava "café"); (3) a ordem das palavras importava
 * ("condensado leite" não achava "Leite Condensado").
 * Regra: todas as palavras da busca precisam aparecer (em qualquer ordem, sem acento, sem maiúscula) e o resultado é
 * ordenado por relevância ANTES de cortar em N: 0 = nome começa com a busca; 1 = a busca começa no início de uma palavra;
 * 2 = cada palavra começa no início de alguma palavra; 3 = só aparece dentro de uma palavra. Empate: nome mais curto, depois alfabético.
 * A versão SQL (função search_products) usa a mesma regra.
 */
export const normalizeText = (s: string | null | undefined): string =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const queryTokens = (q: string): string[] => normalizeText(q).split(' ').filter(Boolean);

/** Pontuação de relevância (menor = melhor); null = não casa. */
export function relevance(name: string | null | undefined, query: string): number | null {
  const q = normalizeText(query);
  if (!q) return null;
  const n = normalizeText(name);
  const tokens = q.split(' ');
  if (!tokens.every((t) => n.includes(t))) return null;
  if (n.startsWith(q)) return 0;
  if (n.includes(' ' + q)) return 1;
  if (tokens.every((t) => n.startsWith(t) || n.includes(' ' + t))) return 2;
  return 3;
}

/**
 * Filtra e ordena por relevância; `fields` são os textos onde procurar (o primeiro é o nome e domina a ordem).
 * Uma palavra pode casar em campos diferentes (ex.: "leite italac" = nome + marca).
 */
export function searchRank<T>(
  items: T[],
  query: string,
  getFields: (item: T) => (string | null | undefined)[],
  limit?: number
): T[] {
  const q = normalizeText(query);
  if (!q) return limit ? items.slice(0, limit) : items;
  const tokens = q.split(' ');
  const scored: { item: T; score: number; name: string }[] = [];
  for (const item of items) {
    const fields = getFields(item).map(normalizeText);
    const all = fields.join(' ');
    if (!tokens.every((t) => all.includes(t))) continue;
    const name = fields[0] ?? '';
    const own = relevance(name, q);
    // casou só somando campos (nome + marca): relevância 3 no nome, mas ainda abaixo de quem casa o nome inteiro
    scored.push({ item, score: own ?? 4, name });
  }
  scored.sort(
    (a, b) =>
      a.score - b.score || a.name.length - b.name.length || a.name.localeCompare(b.name, 'pt-BR')
  );
  const out = scored.map((s) => s.item);
  return limit ? out.slice(0, limit) : out;
}

/** Filtro para tabelas com ordenação própria: todas as palavras da busca aparecem em algum dos campos (sem acento, qualquer ordem). */
export function matchesSearch(query: string, fields: (string | null | undefined)[]): boolean {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return true;
  const hay = fields.map(normalizeText).join(' ');
  return tokens.every((t) => hay.includes(t));
}

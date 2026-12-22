// Estados em que uma rede atua. O cadastro tem `state` (um estado, a sede/região principal) e `reach_states`
// (todos os estados de atuação, confirmados). Redes de vários estados (Muffato PR+SP, Oba SP+DF+GO) têm `state` vazio:
// a tela regional precisa olhar também `reach_states`, senão elas não aparecem em estado nenhum.
//
// Atenção: rede com uma única loja virtual (Muffato, Oba) tem UMA lista de preços; ao aparecer em vários estados
// o índice dela é o mesmo em todos (não é preço medido por estado). A tela deixa isso explícito.

export interface ChainStateInfo {
  state?: string | null;
  reach_states?: string[] | null;
}

/** Todos os estados em que a rede atua (sem repetir, sem vazio). */
export function operatingStates(chain: ChainStateInfo): string[] {
  const out: string[] = [];
  for (const s of [chain.state, ...(chain.reach_states ?? [])]) {
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** Estados selecionados em que a rede atua, na ordem da seleção. */
export function chainStatesIn(chain: ChainStateInfo, selected: string[]): string[] {
  const mine = operatingStates(chain);
  return selected.filter((s) => mine.includes(s));
}

/** Filtro PostgREST `.or(...)`: rede cujo `state` ou `reach_states` toca algum dos estados. */
export function stateOrReachFilter(states: string[]): string {
  const list = states.join(',');
  return `state.in.(${list}),reach_states.ov.{${list}}`;
}

/** Uma rede está em mais de um estado dentre os selecionados? (o índice se repete em cada um) */
export function isMultiState(chain: ChainStateInfo): boolean {
  return operatingStates(chain).length > 1;
}

/**
 * Estados do Norte e Nordeste (exceto BA) sem fonte de preços liberada para coleta. Verificado em 22/12/2026:
 * as redes com loja online achadas (Nordestão RN e Pinheiro CE na Vipcommerce, Mateus em 11 estados) exigem chave de
 * visitante embutida no site, e o robots.txt das lojas veda busca e catálogo; sem autorização das redes, não coletamos.
 * Os demais estados sem preço (MG, ES, MT, MS...) só ainda não têm rede coletada, por isso não entram aqui.
 */
export const STATES_WITHOUT_PUBLIC_SOURCE = [
  'AM',
  'PA',
  'RO',
  'AC',
  'RR',
  'AP',
  'TO',
  'PE',
  'CE',
  'MA',
  'PB',
  'RN',
  'AL',
  'SE',
  'PI',
];

/** Separa os estados selecionados sem preço medido em "sem fonte liberada" e "ainda sem rede coletada". */
export function explainMissingStates(
  selected: string[],
  withData: string[]
): { noSource: string[]; notCollected: string[] } {
  const missing = selected.filter((s) => !withData.includes(s));
  return {
    noSource: missing.filter((s) => STATES_WITHOUT_PUBLIC_SOURCE.includes(s)),
    notCollected: missing.filter((s) => !STATES_WITHOUT_PUBLIC_SOURCE.includes(s)),
  };
}

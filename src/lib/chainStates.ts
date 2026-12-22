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

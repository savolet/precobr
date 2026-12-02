/**
 * Valor do salário mínimo nacional (R$) usado nas telas de cesta básica, planejador e relatórios.
 * Fonte única: antes estava repetido em 6 arquivos. Valor definido pelo usuário em 2026-12-02 (R$ 1.621,00).
 * Atualize SÓ aqui quando o decreto federal anual mudar.
 */
export const SALARIO_MINIMO = 1621.0;

/** Formata o salário mínimo para texto (ex.: "R$ 1.518,00"). */
export function salarioMinimoLabel(): string {
  return SALARIO_MINIMO.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Valor do salário mínimo nacional (R$) usado nas telas de cesta básica, planejador e relatórios.
 * Fonte única: antes estava repetido em 6 arquivos. ATENÇÃO: confirme o valor vigente do ano antes de
 * publicar (decreto federal anual) e atualize SÓ aqui.
 */
export const SALARIO_MINIMO = 1518.0;

/** Formata o salário mínimo para texto (ex.: "R$ 1.518,00"). */
export function salarioMinimoLabel(): string {
  return SALARIO_MINIMO.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

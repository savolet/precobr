import type { KeyboardEvent } from 'react';

/**
 * Teclado para elementos que não são <button> mas respondem a clique (cartões e linhas que expandem).
 * Use junto com role="button" e tabIndex={0}: Enter ou Espaço disparam o próprio onClick do elemento.
 * Só reage quando o foco está no próprio elemento, para não sequestrar teclas de botões/campos dentro dele.
 */
export function clickOnKey(e: KeyboardEvent<HTMLElement>): void {
  if (e.target !== e.currentTarget) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.currentTarget.click();
  }
}

/** Valor de `aria-sort` para o cabeçalho de uma coluna ordenável. */
export function ariaSort(active: boolean, asc: boolean): 'ascending' | 'descending' | 'none' {
  if (!active) return 'none';
  return asc ? 'ascending' : 'descending';
}

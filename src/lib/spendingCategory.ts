// Nome de categoria digitado pelo usuário (fila "Itens para classificar"): mesma regra do banco (2 a 60 caracteres).
export const CATEGORY_MIN = 2;
export const CATEGORY_MAX = 60;

/** Limpa espaços e põe a 1ª letra em maiúscula; devolve null se o nome não for válido. */
export function cleanCategoryName(input: string): string | null {
  const t = input.replace(/\s+/g, ' ').trim();
  if (t.length < CATEGORY_MIN || t.length > CATEGORY_MAX) return null;
  if (t.toLowerCase() === 'outros') return null; // "Outros" é justamente o que ainda não foi classificado
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Já existe uma categoria igual (sem diferenciar maiúscula/acento)? Devolve a existente para reaproveitar. */
export function findExistingCategory(name: string, existing: string[]): string | null {
  const key = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const k = key(name);
  return existing.find((c) => key(c) === k) ?? null;
}

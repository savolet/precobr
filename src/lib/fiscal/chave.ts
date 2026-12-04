/**
 * Access key (chave de acesso) and CNPJ validation for Brazilian fiscal documents.
 *
 * Since July 2026 the CNPJ can be ALPHANUMERIC (14 chars: 12 alphanumeric + 2 numeric check digits), and therefore so can
 * the CNPJ block inside the 44-char access key. Both check digits use value = charCode - 48 (digits keep their value,
 * "A" = 17 ... "Z" = 42), which is backward compatible with all-numeric CNPJs.
 *
 * Access key layout (44): cUF(2) AAMM(4) CNPJ(14) mod(2) serie(3) nDoc(9) tpEmis(1) cDoc(8) DV(1).
 * For CF-e SAT (mod 59) the layout differs after the model: serie SAT(9) nCFe(6) cCF(6) DV(1).
 */

export const UF_BY_CODE: Record<string, string> = {
  '11': 'RO',
  '12': 'AC',
  '13': 'AM',
  '14': 'RR',
  '15': 'PA',
  '16': 'AP',
  '17': 'TO',
  '21': 'MA',
  '22': 'PI',
  '23': 'CE',
  '24': 'RN',
  '25': 'PB',
  '26': 'PE',
  '27': 'AL',
  '28': 'SE',
  '29': 'BA',
  '31': 'MG',
  '32': 'ES',
  '33': 'RJ',
  '35': 'SP',
  '41': 'PR',
  '42': 'SC',
  '43': 'RS',
  '50': 'MS',
  '51': 'MT',
  '52': 'GO',
  '53': 'DF',
};

/** Strips spaces, dots and dashes (DANFE prints the key in groups of 4) and upper-cases. */
export function normalizeChave(raw: string): string {
  return (raw ?? '').replace(/[\s.\-/]/g, '').toUpperCase();
}

const charValue = (c: string) => c.charCodeAt(0) - 48;

/** Check digit of the 43-char body: mod 11 with weights 2..9 cycling from the right; remainder 0/1 -> 0. */
export function chaveCheckDigit(body43: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = body43.length - 1; i >= 0; i--) {
    sum += charValue(body43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export type ChaveCheck = { ok: true; chave: string } | { ok: false; reason: string };

export function validateChave(raw: string): ChaveCheck {
  const chave = normalizeChave(raw);
  if (chave.length !== 44)
    return { ok: false, reason: 'A chave de acesso deve ter 44 caracteres.' };
  if (!/^[0-9]{2}[0-9]{4}[0-9A-Z]{14}[0-9]{24}$/.test(chave)) {
    return { ok: false, reason: 'A chave de acesso tem caracteres inválidos.' };
  }
  const dv = chaveCheckDigit(chave.slice(0, 43));
  if (String(dv) !== chave[43])
    return { ok: false, reason: 'Dígito verificador da chave inválido.' };
  if (!UF_BY_CODE[chave.slice(0, 2)])
    return { ok: false, reason: 'Código de UF da chave inválido.' };
  return { ok: true, chave };
}

export function modeloFromChave(chave: string): string {
  return normalizeChave(chave).slice(20, 22);
}

export function ufFromChave(chave: string): string {
  return UF_BY_CODE[normalizeChave(chave).slice(0, 2)] ?? '';
}

export function cnpjFromChave(chave: string): string {
  return normalizeChave(chave).slice(6, 20);
}

/** CNPJ validation (numeric and alphanumeric). Accepts formatted input. */
export function validateCnpj(raw: string): boolean {
  const cnpj = (raw ?? '').replace(/[.\-/\s]/g, '').toUpperCase();
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false;
  if (/^(.)\1{13}$/.test(cnpj)) return false; // all equal characters
  return cnpj.endsWith(cnpjCheckDigits(cnpj.slice(0, 12)));
}

/** The two check digits for a 12-char (alphanumeric) CNPJ base. Used to build FICTITIOUS valid CNPJs in tests. */
export function cnpjCheckDigits(base12: string): string {
  const calc = (base: string) => {
    const weights =
      base.length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = base.split('').reduce((s, c, i) => s + charValue(c) * weights[i], 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const d1 = calc(base12);
  const d2 = calc(base12 + d1);
  return `${d1}${d2}`;
}

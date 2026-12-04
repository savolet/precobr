export type FiscalModel = '55' | '65' | '59';

export interface FiscalItem {
  n: number;
  codigo: string;
  nome: string;
  /** GTIN/EAN; empty when the document says "SEM GTIN" */
  ean: string;
  ncm: string;
  cfop: string;
  unidade: string;
  quantidade: number;
  /** commercial unit price (vUnCom) */
  precoUnitario: number;
  /** unit price actually paid, after the item discount */
  precoUnitarioLiquido: number;
  valorBruto: number;
  desconto: number;
  /** net item value (what was paid for the line) */
  valorTotal: number;
  /** tax-reform values DECLARED by the issuer in the XML (null when the field is absent) */
  reforma: {
    hasFields: boolean;
    cstIbsCbs: string | null;
    classTrib: string | null;
    vCbs: number | null;
    vIbs: number | null;
    vIs: number | null;
  };
}

export interface FiscalDoc {
  modelo: FiscalModel;
  chave: string;
  numero: string;
  serie: string;
  /** ISO-like timestamp as written on the document (with offset when it has one) */
  emissao: string;
  /** YYYY-MM-DD in Brasília time, as written on the document */
  emissaoDia: string;
  emitente: { cnpj: string; nome: string; fantasia: string; uf: string; municipio: string };
  valorTotal: number;
  itens: FiscalItem[];
  /** true = protocol says authorized; null = the format carries no protocol */
  autorizada: boolean | null;
  origem: 'xml' | 'pdf';
  /** non-blocking notes shown to the user (e.g. "needs review") */
  avisos: string[];
}

export type ParseResult = { ok: true; doc: FiscalDoc } | { ok: false; error: string };

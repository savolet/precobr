// Coleta dedicada da cesta básica DIEESE (13 itens). TypeScript puro: roda em Deno (edge function) e em Node (testes).
//
// Por que existe: a descoberta de catálogo (catalog-discovery) lê no máx. 250 produtos por categoria e EXCLUI de propósito
// hortifruti/carne/padaria; resultado: cada rede aparecia com 5-8 dos 13 itens (ex.: o Zaffari vende 18 arroz brancos e 31 leites
// integrais online, mas o catálogo tinha 4 arroz e nenhum leite integral). Aqui cada item é buscado por texto (`ft=`) em cada rede.
//
// Regras (CLAUDE.md): mesmo item na mesma rede; preço normalizado para a base do item da cesta (kg, L, café 500 g, óleo 900 ml,
// manteiga 200 g); itens de peso variável (carne, batata, tomate, pão) só valem quando a loja vende POR KG (measurementUnit = kg),
// o que descarta molho de tomate, batata chips, limpador "Mr Músculo" etc. Banana fica de fora: o item da cesta é por DÚZIA e não
// há conversão dz<->kg definida pelo dono. Sem dado suficiente a rede simplesmente não recebe preço do item (nada é inventado).

export interface CestaRule {
  item_id: string;
  /** termos de busca no catálogo da loja (ft=) */
  terms: string[];
  /** nome (minúsculo, sem acento) precisa casar */
  rx: RegExp;
  /** nome que casar aqui é descartado */
  excl: RegExp;
  kind: 'packaged' | 'bulk';
  /** packaged: base do preço (kg, l, g500, ml900, g200). bulk: sempre kg */
  basis: 'kg' | 'l' | 'g500' | 'ml900' | 'g200';
  /** faixa plausível do preço NA BASE (R$), para descartar erro de cadastro */
  min: number;
  max: number;
}

export const CESTA_RULES: CestaRule[] = [
  {
    item_id: 'cb-arroz',
    terms: ['arroz branco', 'arroz tipo 1'],
    rx: /^arroz (branco|tipo 1|agulhinha)/,
    excl: /integral|parboiliz|arboreo|japon|cateto|negro|vermelho|sache|pronto|risoto|bolinho|biscoito|doce|organico|baby|7 graos|10 graos|temperado/,
    kind: 'packaged',
    basis: 'kg',
    min: 2.5,
    max: 25,
  },
  {
    item_id: 'cb-feijao',
    terms: ['feijao carioca'],
    rx: /^feijao carioca/,
    excl: /sache|pronto|tropeiro|feijoada|caldo|enlatado|lata|organico|cozido|molho/,
    kind: 'packaged',
    basis: 'kg',
    min: 4,
    max: 30,
  },
  {
    item_id: 'cb-farinha',
    terms: ['farinha de trigo'],
    rx: /^farinha de trigo/,
    excl: /integral|especial para|pizza|sache|mistura|bolo|rosca|organica|sem gluten/,
    kind: 'packaged',
    basis: 'kg',
    min: 2.5,
    max: 20,
  },
  {
    item_id: 'cb-acucar',
    terms: ['acucar cristal', 'acucar refinado'],
    rx: /^acucar (cristal|refinado)/,
    excl: /mascavo|demerara|confeit|impalp|light|adocante|organico|baun|cubo|sache|coco|native/,
    kind: 'packaged',
    basis: 'kg',
    min: 2.5,
    max: 20,
  },
  {
    item_id: 'cb-oleo',
    terms: ['oleo de soja'],
    rx: /^oleo de soja/,
    excl: /girassol|milho|canola|composto|spray|azeite|organico/,
    kind: 'packaged',
    basis: 'ml900',
    min: 4,
    max: 25,
  },
  {
    item_id: 'cb-manteiga',
    terms: ['manteiga com sal'],
    rx: /^manteiga/,
    excl: /amendoim|cacau|margarina|garrafa|ghee|castanha|vegetal|sem sal|bufala|zero lactose|ghee|clarificada|de leite fermentado/,
    kind: 'packaged',
    basis: 'g200',
    min: 5,
    max: 40,
  },
  {
    item_id: 'cb-leite',
    terms: ['leite integral', 'leite uht integral'],
    // até 3 palavras (marca/UHT) entre "leite" e "integral": "Leite Itambé Integral", "Leite Aurora Uht Integral"; exclusões abaixo barram desnatado, em pó, condensado etc.
    rx: /^leite( \S+){0,3} integral|^leite longa vida integral/,
    excl: /condensado|creme|(^| )po( |$)|desnat|semi|coco|aveia|soja|amendoa|zero|lactose|fermentado|achocolat|formula|organico|a2|cabra/,
    kind: 'packaged',
    basis: 'l',
    min: 2.5,
    max: 15,
  },
  {
    item_id: 'cb-cafe',
    terms: ['cafe torrado e moido', 'cafe em po'],
    rx: /^cafe (torrado|em po|moido)/,
    excl: /capsula|soluvel|descafe|espresso|cappuccino|pronto|bebida|grao|instant|organico|especial|gourmet/,
    kind: 'packaged',
    basis: 'g500',
    min: 10,
    max: 90,
  },
  // peso variável: só POR KG (measurementUnit = kg) e nome estrito
  {
    item_id: 'cb-batata',
    terms: ['batata inglesa', 'batata lavada', 'batata branca'],
    rx: /^batata[ -](inglesa|lavada|branca)/,
    excl: /chips|palha|frita|congelad|pre ?frita|doce|baroa|salgadinho|snack|bolinha|chip|rustica|pure|massa/,
    kind: 'bulk',
    basis: 'kg',
    min: 2,
    max: 25,
  },
  {
    item_id: 'cb-tomate',
    terms: ['tomate'],
    rx: /^tomate( |$)/,
    excl: /pelado|seco|cereja|molho|extrato|passata|ketchup|sache|polpa|conserva|enlatad|organic|uva|grape|mini|sweet|ceia/,
    kind: 'bulk',
    basis: 'kg',
    min: 2,
    max: 40,
  },
  {
    item_id: 'cb-pao',
    terms: ['pao frances'],
    rx: /^pao (frances|cacetinho)|^pao cacetinho/,
    excl: /integral|folhado|parmes|recheado|mini|torrada|forma|queijo|congelad|massa|pre-assad|bisnaga|hot dog|hamburguer|doce|aveia|gergelim|centeio|sem gluten/,
    kind: 'bulk',
    basis: 'kg',
    min: 9,
    max: 45,
  },
  {
    item_id: 'cb-carne',
    terms: ['musculo bovino', 'carne bovina musculo'],
    rx: /^(carne bovina )?musculo( traseiro| dianteiro)?( bovino)?/,
    excl: /limpador|mr |desengord|cozinha|banheiro|limao|refil|spray|moido|moida|hamburguer|cubos? congelad|pronto/,
    kind: 'bulk',
    basis: 'kg',
    min: 15,
    max: 120,
  },
];

export interface VtexSeller {
  commertialOffer?: { Price?: number; AvailableQuantity?: number };
}
export interface VtexItem {
  itemId?: string;
  ean?: string;
  name?: string;
  measurementUnit?: string;
  unitMultiplier?: number;
  sellers?: VtexSeller[];
}
export interface VtexProduct {
  productName?: string;
  items?: VtexItem[];
}

export const normName = (s: string | null | undefined): string =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Tamanho do pacote em unidades-base (kg, L) lido do NOME ("1kg", "500g", "900ml", "1 litro", "1l", "5 kg"). null = não achou. */
export function parsePackSize(name: string): { value: number; unit: 'kg' | 'l' } | null {
  const n = normName(name).replace(/,/g, '.');
  const m = /(\d+(?:\.\d+)?)\s*(kg|g|ml|l|lt|lts|litro|litros)\b/.exec(n);
  if (!m) return null;
  const v = Number(m[1]);
  if (!(v > 0)) return null;
  switch (m[2]) {
    case 'kg':
      return { value: v, unit: 'kg' };
    case 'g':
      return { value: v / 1000, unit: 'kg' };
    case 'ml':
      return { value: v / 1000, unit: 'l' };
    default:
      return { value: v, unit: 'l' };
  }
}

export interface Reading {
  item_id: string;
  code: string;
  name: string;
  /** preço normalizado para a base do item (R$) */
  price: number;
  /** preço cru da loja (R$) */
  raw_price: number;
}

/** Quanto do tamanho do pacote (em kg ou L) corresponde à base do preço. */
const BASIS_TO_BASE: Record<CestaRule['basis'], { unit: 'kg' | 'l'; size: number }> = {
  kg: { unit: 'kg', size: 1 },
  l: { unit: 'l', size: 1 },
  g500: { unit: 'kg', size: 0.5 },
  ml900: { unit: 'l', size: 0.9 },
  g200: { unit: 'kg', size: 0.2 },
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Transforma os produtos devolvidos pela busca da loja em leituras válidas do item (ou []). */
export function extractReadings(rule: CestaRule, products: VtexProduct[]): Reading[] {
  const out: Reading[] = [];
  for (const p of products) {
    const name = p.productName ?? '';
    const n = normName(name);
    if (!n || !rule.rx.test(n) || rule.excl.test(n)) continue;
    // primeiro SKU com estoque e preço
    let item: VtexItem | undefined;
    let price = 0;
    for (const it of p.items ?? []) {
      const o = it.sellers?.[0]?.commertialOffer;
      if (o && Number(o.Price) > 0 && Number(o.AvailableQuantity) > 0) {
        item = it;
        price = Number(o.Price);
        break;
      }
    }
    if (!item) continue;

    let norm: number | null = null;
    if (rule.kind === 'bulk') {
      // peso variável: o preço da loja já é por kg quando a unidade de medida é kg
      if (normName(item.measurementUnit) !== 'kg') continue;
      norm = price;
    } else {
      const size = parsePackSize(name);
      const base = BASIS_TO_BASE[rule.basis];
      if (!size || size.unit !== base.unit) continue;
      norm = (price / size.value) * base.size;
    }
    if (!(norm > 0) || norm < rule.min || norm > rule.max) continue;
    out.push({
      item_id: rule.item_id,
      code: String(item.ean || item.itemId || n),
      name: name.slice(0, 120),
      price: round2(norm),
      raw_price: round2(price),
    });
  }
  return out;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  // mediana "discreta" (um valor que existe de fato), como na função SQL da cesta
  return s.length % 2 === 1 ? s[mid] : s[mid - 1];
}

export interface DailyRow {
  item_id: string;
  chain_id: string;
  price: number;
  n_products: number;
  sample: string[];
}

/**
 * Uma linha por (item, rede): o MENOR preço normalizado entre os produtos que atendem à especificação do item.
 * Por que o mínimo e não a mediana: a mediana de "todos os cafés" depende da mistura de marcas premium de cada loja
 * (ex.: Zaffari 59,80 x Giassi 24,98 no mesmo item), o que mede o catálogo e não o preço. O menor preço do item
 * especificado é estável a essa mistura e é o que a cesta "mais barata" compara. Zero leituras = nenhuma linha.
 */
export function aggregateChain(chainId: string, readings: Reading[]): DailyRow[] {
  const byItem = new Map<string, Reading[]>();
  for (const r of readings) {
    const list = byItem.get(r.item_id) ?? [];
    // mesmo código (EAN/SKU) lido por 2 termos de busca conta uma vez
    if (!list.some((x) => x.code === r.code)) list.push(r);
    byItem.set(r.item_id, list);
  }
  const rows: DailyRow[] = [];
  for (const [item_id, list] of byItem) {
    const price = Math.min(...list.map((r) => r.price));
    if (!(price > 0)) continue;
    rows.push({
      item_id,
      chain_id: chainId,
      price,
      n_products: list.length,
      sample: list.slice(0, 3).map((r) => r.name),
    });
  }
  return rows.sort((a, b) => a.item_id.localeCompare(b.item_id));
}

export const searchUrl = (host: string, term: string, from = 0, to = 49): string =>
  `https://${host}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(term)}&_from=${from}&_to=${to}`;

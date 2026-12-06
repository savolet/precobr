// Tests for the fiscal parsers. ALL data below is FICTITIOUS (made-up issuers, CPF-like numbers and products).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chaveCheckDigit,
  cnpjCheckDigits,
  validateChave,
  validateCnpj,
} from '../src/lib/fiscal/chave.ts';
import { parseFiscalXml } from '../src/lib/fiscal/parseXml.ts';
import {
  computeReformaItem,
  isReformaVigente,
  sumReforma,
  type RateEntry,
} from '../src/lib/fiscal/reforma.ts';

const CNPJ = '12345678000' + '1'; // 12-char base; DV appended below
const FAKE_CNPJ = CNPJ.slice(0, 12) + cnpjCheckDigits(CNPJ.slice(0, 12));
const FAKE_CPF = '98765432100'; // fictitious consumer CPF — must never appear in the parsed output

function makeChave(opts: {
  uf?: string;
  aamm?: string;
  cnpj?: string;
  mod: string;
  serie?: string;
  n?: string;
}): string {
  const body =
    (opts.uf ?? '35') +
    (opts.aamm ?? '2612') +
    (opts.cnpj ?? FAKE_CNPJ) +
    opts.mod +
    (opts.serie ?? '001') +
    (opts.n ?? '000000123') +
    '1' +
    '12345678';
  return body + chaveCheckDigit(body);
}

const nfeXml = (o: {
  mod: '55' | '65';
  chave: string;
  dh?: string;
  cStat?: string | null;
  items?: string;
  extra?: string;
}) => `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${o.chave}" versao="4.00">
<ide><cUF>35</cUF><mod>${o.mod}</mod><serie>1</serie><nNF>123</nNF><dhEmi>${o.dh ?? '2026-12-01T10:30:00-03:00'}</dhEmi></ide>
<emit><CNPJ>${FAKE_CNPJ}</CNPJ><xNome>MERCADO FICTICIO LTDA</xNome><xFant>Mercado Ficticio</xFant><enderEmit><xMun>Cidade Exemplo</xMun><UF>SP</UF></enderEmit></emit>
<dest><CPF>${FAKE_CPF}</CPF><xNome>CONSUMIDOR FICTICIO</xNome></dest>
${
  o.items ??
  `<det nItem="1"><prod><cProd>001</cProd><cEAN>SEM GTIN</cEAN><xProd>ARROZ TIPO 1 5KG</xProd><NCM>10063021</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>2.0000</qCom><vUnCom>25.0000</vUnCom><vProd>50.00</vProd><vDesc>5.00</vDesc></prod><imposto></imposto></det>
<det nItem="2"><prod><cProd>002</cProd><cEAN>7891234567895</cEAN><xProd>LEITE UHT 1L</xProd><NCM>04012010</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>6.0000</qCom><vUnCom>5.0000</vUnCom><vProd>30.00</vProd></prod><imposto></imposto></det>`
}
<total><ICMSTot><vNF>75.00</vNF></ICMSTot></total>${o.extra ?? ''}
</infNFe></NFe>${o.cStat === null ? '' : `<protNFe><infProt><chNFe>${o.chave}</chNFe><cStat>${o.cStat ?? '100'}</cStat></infProt></protNFe>`}</nfeProc>`;

test('chave: valid, invalid DV, formatted input and alphanumeric CNPJ', () => {
  const chave = makeChave({ mod: '65' });
  assert.equal(validateChave(chave).ok, true);
  const spaced = chave.replace(/(.{4})/g, '$1 ').trim();
  assert.equal(validateChave(spaced).ok, true);
  const bad = chave.slice(0, 43) + ((Number(chave[43]) + 1) % 10);
  assert.equal(validateChave(bad).ok, false);
  assert.equal(validateChave('123').ok, false);

  const alnum = 'AB12CD34EF56'; // alphanumeric CNPJ base (valid format since 2026)
  const cnpj = alnum + cnpjCheckDigits(alnum);
  assert.equal(validateCnpj(cnpj), true);
  assert.equal(validateCnpj(alnum + '00'), false);
  assert.equal(validateChave(makeChave({ mod: '65', cnpj })).ok, true);
});

test('validateCnpj: numeric, formatted and rejects repeated digits', () => {
  assert.equal(validateCnpj(FAKE_CNPJ), true);
  const f = FAKE_CNPJ.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
  assert.equal(validateCnpj(f), true);
  assert.equal(validateCnpj('11111111111111'), false);
});

test('NFC-e (model 65, SP): items, discount, authorization and NO consumer CPF in the output', () => {
  const chave = makeChave({ mod: '65' });
  const r = parseFiscalXml(nfeXml({ mod: '65', chave }));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.doc.modelo, '65');
  assert.equal(r.doc.chave, chave);
  assert.equal(r.doc.autorizada, true);
  assert.equal(r.doc.emissaoDia, '2026-12-01');
  assert.equal(r.doc.emitente.uf, 'SP');
  assert.equal(r.doc.itens.length, 2);
  const rice = r.doc.itens[0];
  assert.equal(rice.ean, ''); // "SEM GTIN"
  assert.equal(rice.valorTotal, 45); // 50.00 - 5.00 discount
  assert.equal(rice.precoUnitario, 25);
  assert.equal(rice.precoUnitarioLiquido, 22.5);
  assert.equal(r.doc.itens[1].ean, '7891234567895');
  const dump = JSON.stringify(r.doc);
  assert.ok(!dump.includes(FAKE_CPF), 'consumer CPF leaked');
  assert.ok(!dump.includes('CONSUMIDOR FICTICIO'), 'consumer name leaked');
});

test('NF-e (model 55) parses the same way', () => {
  const r = parseFiscalXml(nfeXml({ mod: '55', chave: makeChave({ mod: '55' }) }));
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.doc.modelo, '55');
});

test('cancelled / denied notes are rejected; missing protocol is only a warning', () => {
  const chave = makeChave({ mod: '65' });
  const cancelled = parseFiscalXml(nfeXml({ mod: '65', chave, cStat: '101' }));
  assert.equal(cancelled.ok, false);
  const noProt = parseFiscalXml(nfeXml({ mod: '65', chave, cStat: null }));
  assert.ok(noProt.ok);
  if (noProt.ok) {
    assert.equal(noProt.doc.autorizada, null);
    assert.ok(noProt.doc.avisos.some((a) => /protocolo/i.test(a)));
  }
});

test('events, CF-e cancellation, NFS-e and DOCTYPE are rejected with a clear reason', () => {
  assert.match(
    (parseFiscalXml('<procEventoNFe><evento/></procEventoNFe>') as { error: string }).error,
    /evento/i
  );
  assert.match(
    (parseFiscalXml('<CFeCanc><infCFe/></CFeCanc>') as { error: string }).error,
    /cancelamento/i
  );
  assert.match(
    (parseFiscalXml('<CompNfse><Nfse/></CompNfse>') as { error: string }).error,
    /NFS-e/
  );
  assert.match(
    (
      parseFiscalXml('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><NFe/>') as {
        error: string;
      }
    ).error,
    /DOCTYPE/
  );
  assert.equal(parseFiscalXml('').ok, false);
  assert.equal(parseFiscalXml('<foo/>').ok, false);
});

test('wrong check digit is a warning, not a failure', () => {
  const good = makeChave({ mod: '65' });
  const bad = good.slice(0, 43) + ((Number(good[43]) + 1) % 10);
  const r = parseFiscalXml(nfeXml({ mod: '65', chave: bad }));
  assert.ok(r.ok);
  if (r.ok) assert.ok(r.doc.avisos.some((a) => /verificador/i.test(a)));
});

test('CF-e SAT (model 59, SP): vItem, UF from the key, no protocol', () => {
  const body = '35' + '2612' + FAKE_CNPJ + '59' + '900000001' + '000123' + '654321';
  const chave = body + chaveCheckDigit(body);
  const xml = `<?xml version="1.0"?><CFe><infCFe Id="CFe${chave}" versao="0.08">
<ide><cUF>35</cUF><mod>59</mod><nserieSAT>900000001</nserieSAT><nCFe>000123</nCFe><dEmi>20261203</dEmi><hEmi>143015</hEmi></ide>
<emit><CNPJ>${FAKE_CNPJ}</CNPJ><xNome>PADARIA FICTICIA</xNome><xFant>Padaria</xFant><enderEmit><xMun>SAO PAULO</xMun></enderEmit></emit>
<dest><CPF>${FAKE_CPF}</CPF></dest>
<det nItem="1"><prod><cProd>7</cProd><cEAN>SEM GTIN</cEAN><xProd>PAO FRANCES</xProd><NCM>19059090</NCM><CFOP>5102</CFOP><uCom>KG</uCom><qCom>0.5000</qCom><vUnCom>20.0000</vUnCom><vProd>10.00</vProd><vDesc>0.00</vDesc><vItem>10.00</vItem></prod><imposto/></det>
<total><vCFe>10.00</vCFe></total></infCFe></CFe>`;
  const r = parseFiscalXml(xml);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.doc.modelo, '59');
  assert.equal(r.doc.emissaoDia, '2026-12-03');
  assert.equal(r.doc.emissao, '2026-12-03T14:30:15-03:00');
  assert.equal(r.doc.emitente.uf, 'SP');
  assert.equal(r.doc.valorTotal, 10);
  assert.equal(r.doc.itens[0].valorTotal, 10);
  assert.equal(r.doc.autorizada, null);
  assert.ok(!JSON.stringify(r.doc).includes(FAKE_CPF));
});

const REFORMA_ITEM = `<det nItem="1"><prod><cProd>1</cProd><cEAN>SEM GTIN</cEAN><xProd>ITEM TESTE</xProd><NCM>10063021</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>100.0000</vUnCom><vProd>100.00</vProd></prod>
<imposto><IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS><vBC>100.00</vBC><gIBSUF><pIBSUF>0.10</pIBSUF><vIBSUF>0.10</vIBSUF></gIBSUF><gIBSMun><pIBSMun>0.00</pIBSMun><vIBSMun>0.05</vIBSMun></gIBSMun><vIBS>0.15</vIBS><gCBS><pCBS>0.90</pCBS><vCBS>0.90</vCBS></gCBS></gIBSCBS></IBSCBS>
<IS><CSTIS>000</CSTIS><vIS>2.00</vIS></IS></imposto></det>`;

test('reform fields declared in the XML are extracted (CBS, IBS = UF+Mun, IS, class)', () => {
  const r = parseFiscalXml(
    nfeXml({ mod: '65', chave: makeChave({ mod: '65' }), items: REFORMA_ITEM })
  );
  assert.ok(r.ok);
  if (!r.ok) return;
  const ref = r.doc.itens[0].reforma;
  assert.equal(ref.hasFields, true);
  assert.equal(ref.vCbs, 0.9);
  assert.equal(ref.vIbs, 0.15);
  assert.equal(ref.vIs, 2);
  assert.equal(ref.classTrib, '000001');
  assert.equal(ref.cstIbsCbs, '000');
});

test('reform gating: nothing is computed before 2027-01-01', () => {
  assert.equal(isReformaVigente('2026-12-31'), false);
  assert.equal(isReformaVigente('2027-01-01'), true);
  assert.equal(isReformaVigente(''), false);
  const declared = { vCbs: 0.9, vIbs: 0.15, vIs: 2, hasFields: true };
  const before = computeReformaItem('2026-12-31', { baseItem: 100, declared });
  assert.deepEqual(before, { status: 'fora_vigencia', vCbs: null, vIbs: null, vIs: null });
  const after = computeReformaItem('2027-01-01', { baseItem: 100, declared });
  assert.deepEqual(after, { status: 'declarado', vCbs: 0.9, vIbs: 0.15, vIs: 2 });
});

test('reform estimate uses ONLY registered rates (no hard-coded rate) and respects validity', () => {
  const none = { vCbs: null, vIbs: null, vIs: null, hasFields: false };
  assert.equal(
    computeReformaItem('2027-03-10', { baseItem: 100, declared: none }).status,
    'sem_campos'
  );
  const rates: RateEntry[] = [
    { tax: 'CBS', ratePct: 10, validFrom: '2027-01-01', validTo: null },
    { tax: 'CBS', ratePct: 12, validFrom: '2027-06-01', validTo: null },
  ];
  const a = computeReformaItem('2027-03-10', { baseItem: 33.33, declared: none }, rates);
  assert.equal(a.status, 'estimado');
  assert.equal(a.vCbs, 3.33); // 10% of 33.33 -> rounded to cents
  assert.equal(a.vIbs, null);
  const b = computeReformaItem('2027-07-01', { baseItem: 100, declared: none }, rates);
  assert.equal(b.vCbs, 12); // the later validFrom wins
  const onlyIbs: RateEntry[] = [{ tax: 'IBS', ratePct: 5, validFrom: '2028-01-01', validTo: null }];
  assert.equal(
    computeReformaItem('2027-03-10', { baseItem: 100, declared: none }, onlyIbs).status,
    'sem_aliquota'
  );
});

test('sumReforma adds in cents (no float drift) and counts computed items', () => {
  const results = [
    { status: 'declarado' as const, vCbs: 0.1, vIbs: 0.2, vIs: null },
    { status: 'declarado' as const, vCbs: 0.2, vIbs: 0.1, vIs: null },
    { status: 'sem_campos' as const, vCbs: null, vIbs: null, vIs: null },
  ];
  const t = sumReforma(results);
  assert.equal(t.vCbs, 0.3);
  assert.equal(t.vIbs, 0.3);
  assert.equal(t.computedItems, 2);
  assert.equal(t.totalItems, 3);
});

// ── PDF text (DANFE) — synthetic text lines, FICTITIOUS data ─────────────────────────────────────────────────────
import { findChave, parsePdfText } from '../src/lib/fiscal/parsePdfText.ts';
import { consultaRows, type PdfToken } from '../src/lib/fiscal/parsePdfConsulta.ts';

const spaced = (c: string) => c.replace(/(.{4})/g, '$1 ').trim();

test('PDF cupom (NFC-e): key is the anchor; model/UF/CNPJ come from the key; items flagged for review', () => {
  const chave = makeChave({ mod: '65' });
  const r = parsePdfText([
    'MERCADO FICTICIO LTDA CNPJ: 12.345.678/0001-95',
    'DANFE NFC-e - Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica',
    'CÓDIGO DESCRIÇÃO QTDE UN VL UNIT VL TOTAL',
    '001 ARROZ TIPO 1 5KG 2,0000 UN 22,50 45,00',
    '002 LEITE UHT 1L 6,0000 UN 5,00 30,00',
    'Consumidor CPF: ' + FAKE_CPF,
    'Emissão: 01/12/2026 10:30:00',
    'Chave de acesso',
    spaced(chave),
  ]);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.doc.origem, 'pdf');
  assert.equal(r.doc.modelo, '65');
  assert.equal(r.doc.chave, chave);
  assert.equal(r.doc.emitente.uf, 'SP');
  assert.equal(r.doc.emitente.cnpj, FAKE_CNPJ);
  assert.equal(r.doc.emissaoDia, '2026-12-01');
  assert.equal(r.doc.itens.length, 2);
  assert.equal(r.doc.itens[0].valorTotal, 45);
  assert.equal(r.doc.itens[1].precoUnitarioLiquido, 5);
  assert.equal(r.doc.valorTotal, 75);
  assert.ok(r.doc.avisos.some((a) => /CONFIRA/.test(a)));
  assert.ok(!JSON.stringify(r.doc).includes(FAKE_CPF));
});

test('PDF A4 DANFE layout with NCM/CFOP columns', () => {
  const chave = makeChave({ mod: '55' });
  const r = parsePdfText([
    'EMPRESA EXEMPLO S/A CNPJ: ' + FAKE_CNPJ,
    'COD DESCRIÇÃO NCM CST CFOP UN QUANT V.UNIT V.TOTAL',
    '123 FEIJAO CARIOCA 1KG 07133319 0102 5102 UN 3,0000 8,9900 26,97',
    'DATA DA EMISSÃO 03/12/2026',
    spaced(chave),
  ]);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.doc.modelo, '55');
  assert.equal(r.doc.itens[0].ncm, '07133319');
  assert.equal(r.doc.itens[0].cfop, '5102');
  assert.equal(r.doc.itens[0].quantidade, 3);
  assert.equal(r.doc.itens[0].valorTotal, 26.97);
});

// ── PDF da tela de consulta da NFC-e (cupom estreito, item em 1-3 linhas): leitura POR POSIÇÃO, dados FICTÍCIOS ─────────
const tk = (x: number, y: number, s: string): PdfToken => ({ page: 1, x, y, s });
function consultaTokens(): PdfToken[] {
  return [
    // cabeçalho do emitente (longe do 1º item: não pode vazar para o nome)
    tk(354, 585, 'MERCADO FICTICIO LTDA'),
    tk(370, 579, 'CNPJ: 12.345.678/0001-95'),
    // item A: descrição em 1 linha; o total fica na linha da quantidade
    tk(322, 558, 'PAO FRANCES TESTE'),
    tk(390, 558, ' '),
    tk(392, 558, '(Código: 1000001 )'),
    tk(447, 558, 'Vl. Total'),
    tk(322, 554, 'Qtde.:'),
    tk(340, 554, '2'),
    tk(350, 554, 'UN:'),
    tk(363, 554, 'UN'),
    tk(373, 554, 'Vl. Unit.:'),
    tk(401, 554, '5,5'),
    tk(454, 554, '11,00'),
    // item B: o ")" do código quebra para a linha de baixo e o total vem uma linha abaixo do rótulo
    tk(322, 548, 'LEITE INTEGRAL 1L'),
    tk(393, 548, ' '),
    tk(396, 548, '(Código: 1000002'),
    tk(447, 548, 'Vl. Total'),
    tk(322, 544, ')'),
    tk(458, 544, '7,00'),
    tk(322, 540, 'Qtde.:'),
    tk(340, 540, '1'),
    tk(350, 540, 'UN:'),
    tk(363, 540, 'kg'),
    tk(373, 540, 'Vl. Unit.:'),
    tk(401, 540, '7,0'),
    // item C: descrição em 2 linhas, depois a linha do código; vendido por peso
    tk(322, 534, 'QUEIJO MUSSARELA'),
    tk(447, 534, 'Vl. Total'),
    tk(322, 530, 'FATIADO'),
    tk(454, 530, '30,00'),
    tk(322, 526, '(Código: 1000003 )'),
    tk(322, 522, 'Qtde.:'),
    tk(340, 522, '0,500'),
    tk(350, 522, 'UN:'),
    tk(363, 522, 'kg'),
    tk(373, 522, 'Vl. Unit.:'),
    tk(401, 522, '60,0'),
  ];
}

test('consulta NFC-e: item em 1, 2 e 3 linhas; nome, código, unidade, quantidade, unitário e total', () => {
  const rows = consultaRows(consultaTokens());
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], {
    codigo: '1000001',
    nome: 'PAO FRANCES TESTE',
    unidade: 'UN',
    qtd: 2,
    unit: 5.5,
    total: 11,
  });
  assert.deepEqual(rows[1], {
    codigo: '1000002',
    nome: 'LEITE INTEGRAL 1L',
    unidade: 'kg',
    qtd: 1,
    unit: 7,
    total: 7,
  });
  assert.deepEqual(rows[2], {
    codigo: '1000003',
    nome: 'QUEIJO MUSSARELA FATIADO',
    unidade: 'kg',
    qtd: 0.5,
    unit: 60,
    total: 30,
  });
  assert.ok(
    !rows.some((r) => /FICTICIO|CNPJ/.test(r.nome)),
    'cabeçalho não entra no nome do 1º item'
  );
});

test('consulta NFC-e: parsePdfText usa a leitura por posição quando o texto por linha não acha itens', () => {
  const chave = makeChave({ mod: '65' });
  const lines = [
    'MERCADO FICTICIO LTDA',
    'CNPJ: 12.345.678/0001-95',
    'Emissão: 01/12/2026 10:15:44',
    'Chave de acesso',
    spaced(chave),
    'Informações gerais da Nota',
  ];
  const r = parsePdfText(lines, consultaTokens());
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.doc.modelo, '65');
  assert.equal(r.doc.itens.length, 3);
  assert.equal(r.doc.itens[2].unidade, 'KG');
  assert.equal(r.doc.valorTotal, 48);
  assert.equal(r.doc.emitente.nome, 'MERCADO FICTICIO LTDA', 'nome na linha acima do CNPJ');
  assert.ok(r.doc.avisos.some((a) => /CONFIRA/.test(a)));
  // sem os trechos de posição o mesmo texto continua falhando com orientação (XML)
  const semPosicao = parsePdfText(lines);
  assert.equal(semPosicao.ok, false);
});

test('PDF sem camada de texto (Microsoft Print to PDF / escaneado): o erro diz a causa e a saída', () => {
  for (const lines of [[], ['', '  '], ['ab']]) {
    const r = parsePdfText(lines);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.match(r.error, /não tem texto selecionável/);
      assert.match(r.error, /Salvar como PDF/);
    }
  }
});

test('PDF: no valid key, or key without a recognisable item table, fails with guidance (use the XML)', () => {
  const noKey = parsePdfText(['qualquer texto', 'sem chave 1234 5678']);
  assert.equal(noKey.ok, false);
  const chave = makeChave({ mod: '65' });
  const noItems = parsePdfText(['texto', spaced(chave)]);
  assert.equal(noItems.ok, false);
  if (!noItems.ok) assert.match(noItems.error, /XML/);
});

test('findChave ignores 44-digit numbers with a wrong check digit', () => {
  const good = makeChave({ mod: '65' });
  const bad = good.slice(0, 43) + ((Number(good[43]) + 1) % 10);
  assert.equal(findChave(spaced(bad)), null);
  assert.equal(findChave('prefixo ' + spaced(good) + ' sufixo'), good);
});

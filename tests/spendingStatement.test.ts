// Leitura de extrato OFX/CSV. SÓ dados fictícios (nomes e documentos inventados).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseOfx,
  parseCsv,
  parseStatement,
  sanitizeDescription,
  parseMoneyCell,
  parseDateBr,
} from '../src/lib/spending/statement.ts';

const OFX = `OFXHEADER:100
DATA:OFXSGML
CHARSET:1252
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203120000[-3:BRT]<TRNAMT>-45.90<FITID>A001<MEMO>PIX ENVIADO MERCADO EXEMPLO LTDA</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261204<TRNAMT>1200.00<FITID>A002<MEMO>PIX RECEBIDO FULANO DE TAL</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-200,00<FITID>A003<MEMO>SAQUE ATM 24H</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261206<TRNAMT>-12.50<FITID>A004<MEMO>PIX ENVIADO 123.456.789-09 PADARIA FICTICIA</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261399<TRNAMT>-10.00<FITID>A005<MEMO>DATA INVALIDA</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

test('OFX: lê débitos, ignora créditos, aceita vírgula decimal e conta linhas ilegíveis', () => {
  const r = parseOfx(OFX);
  assert.equal(r.rows.length, 3);
  assert.equal(r.ignoredCredits, 1);
  assert.equal(r.unreadable, 1);
  assert.deepEqual(
    r.rows.map((x) => [x.data, x.valor, x.ref]),
    [
      ['2026-12-03', 45.9, 'ofx:A001'],
      ['2026-12-05', 200, 'ofx:A003'],
      ['2026-12-06', 12.5, 'ofx:A004'],
    ]
  );
});

test('OFX: saque é marcado como saque (não é gasto) e Pix como pix', () => {
  const r = parseOfx(OFX);
  assert.equal(r.rows[0].tipo, 'pix');
  assert.equal(r.rows[1].tipo, 'saque');
});

test('LGPD: CPF, CNPJ, telefone e e-mail saem da descrição antes de gravar', () => {
  assert.equal(parseOfx(OFX).rows[2].descricao.includes('123.456'), false);
  assert.equal(
    sanitizeDescription('PIX ENVIADO ***.456.789-** JOSE FICTICIO'),
    'PIX ENVIADO JOSE FICTICIO'
  );
  assert.equal(sanitizeDescription('TRANSF 12.345.678/0001-95 LOJA TESTE'), 'TRANSF LOJA TESTE');
  assert.equal(sanitizeDescription('PIX (11) 91234-5678 MARIA TESTE'), 'PIX MARIA TESTE');
  assert.equal(sanitizeDescription('PIX fulano@exemplo.com.br MERCADO'), 'PIX MERCADO');
  assert.equal(
    sanitizeDescription('PAGAMENTO  CONTA 000123456789 PADARIA'),
    'PAGAMENTO CONTA PADARIA'
  );
});

test('OFX: linhas idênticas sem FITID viram gastos distintos (não colidem)', () => {
  const t = `<STMTTRN><DTPOSTED>20261210<TRNAMT>-10.00<MEMO>PIX CAFE X</STMTTRN>
<STMTTRN><DTPOSTED>20261210<TRNAMT>-10.00<MEMO>PIX CAFE X</STMTTRN>`;
  const r = parseOfx(t);
  assert.equal(r.rows.length, 2);
  assert.notEqual(r.rows[0].ref, r.rows[1].ref);
  assert.equal(parseOfx(t).rows[0].ref, r.rows[0].ref); // estável entre leituras
});

test('CSV: coluna única de valor, formato brasileiro, ponto e vírgula', () => {
  const csv = `Extrato da conta\nData;Descrição;Valor\n03/12/2026;PIX MERCADO EXEMPLO;-1.234,56\n04/12/2026;SALARIO;5.000,00\n05/12/2026;SAQUE CAIXA;-100,00\nSaldo final;;`;
  const r = parseCsv(csv);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].valor, 1234.56);
  assert.equal(r.rows[0].data, '2026-12-03');
  assert.equal(r.rows[1].tipo, 'saque');
  assert.equal(r.ignoredCredits, 1);
});

test('CSV: colunas separadas de débito e crédito', () => {
  const csv = `Data,Histórico,Débito,Crédito\n2026-12-03,PIX LOJA TESTE,"45,90",\n2026-12-04,DEPOSITO,,"300,00"`;
  const r = parseCsv(csv);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].valor, 45.9);
  assert.equal(r.ignoredCredits, 1);
});

test('CSV sem cabeçalho reconhecível não inventa linhas', () => {
  assert.equal(parseCsv('a;b;c\n1;2;3').rows.length, 0);
});

test('valores: negativo por sinal, parênteses ou D; data inválida é recusada', () => {
  assert.equal(parseMoneyCell('-12,30'), -12.3);
  assert.equal(parseMoneyCell('(12,30)'), -12.3);
  assert.equal(parseMoneyCell('12,30 D'), -12.3);
  assert.equal(parseMoneyCell('R$ 1.000,00'), 1000);
  assert.ok(Number.isNaN(parseMoneyCell('abc')));
  assert.equal(parseDateBr('31/02/2026'), '');
  assert.equal(parseDateBr('05/12/2026 10:30'), '2026-12-05');
});

test('parseStatement escolhe OFX ou CSV pelo conteúdo', () => {
  assert.equal(parseStatement(OFX).rows.length, 3);
  assert.equal(parseStatement('Data;Valor;Descrição\n01/12/2026;-5,00;PIX X').rows.length, 1);
});

import { parsePdfStatement } from '../src/lib/spending/statement.ts';

test('PDF: data na própria linha, sinal negativo, e crédito ignorado', () => {
  const r = parsePdfStatement([
    'Extrato Conta Corrente',
    '03/12/2026 PIX ENVIADO MERCADO EXEMPLO -45,90',
    '04/12/2026 PIX RECEBIDO FULANO TESTE 1.200,00',
    '05/12/2026 SAQUE CAIXA 24H -200,00',
  ]);
  assert.deepEqual(
    r.rows.map((x) => [x.data, x.valor, x.tipo]),
    [
      ['2026-12-03', 45.9, 'pix'],
      ['2026-12-05', 200, 'saque'],
    ]
  );
  assert.equal(r.ignoredCredits, 1);
  assert.equal(r.unreadable, 0);
});

test('PDF: data em linha de cabeçalho vale para as linhas seguintes; mês por extenso', () => {
  const r = parsePdfStatement([
    '29 DEZ 2026',
    'Transferência enviada pelo Pix PADARIA FICTICIA R$ 12,50',
    'Compra no débito LOJA TESTE R$ 8,00',
  ]);
  assert.deepEqual(
    r.rows.map((x) => [x.data, x.valor]),
    [
      ['2026-12-29', 12.5],
      ['2026-12-29', 8],
    ]
  );
});

test('PDF: sem sentido claro ou com valor+saldo na linha NÃO é adivinhado (vira ilegível)', () => {
  const r = parsePdfStatement([
    '10/12/2026 MOVIMENTO QUALQUER 50,00',
    '11/12/2026 PIX ENVIADO LOJA X 30,00 1.970,00',
    '12/12/2026 SALDO DO DIA 2.000,00',
  ]);
  assert.equal(r.rows.length, 0);
  assert.equal(r.unreadable, 2);
});

test('PDF: CPF no texto não vira valor nem vaza para a descrição', () => {
  const r = parsePdfStatement(['06/12/2026 PIX ENVIADO 123.456.789-09 PADARIA FICTICIA -12,50']);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].valor, 12.5);
  assert.equal(r.rows[0].descricao.includes('123.456'), false);
});

test('PDF (layout Itaú: data, descrição e valor em linhas separadas; dados fictícios)', () => {
  const r = parsePdfStatement([
    '23/12/2026',
    'PIX TRANSF MARIA E23/12',
    '-420,00',
    '22/12/2026',
    'PIX QRS Padaria Pago 22/12',
    '-85,18',
    '22/12/2026',
    'PIX TRANSF LOJA X22/12',
    '-1.050,00',
    '18/12/2026',
    'PIX QRS TESTE I18/12',
    '-0,50',
  ]);
  assert.deepEqual(
    r.rows.map((x) => [x.data, x.valor, x.descricao]),
    [
      ['2026-12-23', 420, 'PIX TRANSF MARIA E'],
      ['2026-12-22', 85.18, 'PIX QRS Padaria Pago'],
      ['2026-12-22', 1050, 'PIX TRANSF LOJA X'],
      ['2026-12-18', 0.5, 'PIX QRS TESTE I'],
    ]
  );
  assert.equal(r.unreadable, 0);
  assert.ok(r.rows.every((x) => x.tipo === 'pix'));
});

test('PDF Itaú "extrato Pix / lançamentos": tabela em uma linha por lançamento, com cabeçalho cheio de datas (fictício)', () => {
  const r = parsePdfStatement([
    'extrato Pix / lançamentos',
    'período de visualização: últimos 15 dias - de 14/12/2026 a 29/12/2026 emitido em: 29/12/2026 12:46:02',
    'data lançamentos valor (R$)',
    '23/12/2026 PIX TRANSF MARIA E23/12 -420,00',
    '22/12/2026 PIX QRS Padaria Pago 22/12 -85,18',
    '15/12/2026 PIX TRANSF LOJA X15/12 -1.050,00',
  ]);
  assert.deepEqual(
    r.rows.map((x) => [x.data, x.valor, x.descricao]),
    [
      ['2026-12-23', 420, 'PIX TRANSF MARIA E'],
      ['2026-12-22', 85.18, 'PIX QRS Padaria Pago'],
      ['2026-12-15', 1050, 'PIX TRANSF LOJA X'],
    ]
  );
  assert.equal(r.unreadable, 0);
});

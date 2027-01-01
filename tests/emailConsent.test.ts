// Regras dos e-mails de relatório (cancelamento por link, perfil mínimo, dado suficiente). Dados fictícios.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isUuid,
  listUnsubscribeHeaders,
  roleAtLeast,
  hasEnoughData,
  unsubscribeFooterHtml,
  unsubscribePageUrl,
} from '../supabase/functions/_shared/emailConsent.ts';

const TOKEN = '3f2b8c1e-5a4d-4c6b-9e1f-0a1b2c3d4e5f';

test('isUuid: aceita uuid v4 e recusa o resto', () => {
  assert.equal(isUuid(TOKEN), true);
  assert.equal(isUuid('abc'), false);
  assert.equal(isUuid("3f2b8c1e-5a4d-4c6b-9e1f-0a1b2c3d4e5f' or 1=1"), false);
  assert.equal(isUuid(null), false);
});

test('cabeçalhos de cancelamento em um clique (RFC 8058) apontam para o POST com o token', () => {
  const h = listUnsubscribeHeaders(TOKEN);
  assert.equal(h['List-Unsubscribe'], `<https://precobr.com.br/api/email/unsubscribe?t=${TOKEN}>`);
  assert.equal(h['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
});

test('rodapé tem o link de cancelamento e diz por que a pessoa recebe', () => {
  const html = unsubscribeFooterHtml('weekly', TOKEN);
  assert.ok(html.includes(unsubscribePageUrl(TOKEN)));
  assert.ok(html.includes('pediu o Resumo Semanal'));
});

test('perfil mínimo: viewer < analyst < admin < master_admin; perfil desconhecido não passa', () => {
  assert.equal(roleAtLeast('viewer', 'viewer'), true);
  assert.equal(roleAtLeast('viewer', 'analyst'), false);
  assert.equal(roleAtLeast('master_admin', 'analyst'), true);
  assert.equal(roleAtLeast(null, 'viewer'), false);
  assert.equal(roleAtLeast('qualquer', 'viewer'), false);
});

test('dado suficiente: tudo zerado não envia', () => {
  assert.equal(hasEnoughData([0, 0, 0]), false);
  assert.equal(hasEnoughData([0, 3]), true);
  assert.equal(hasEnoughData([]), false);
});

test('rodapé dos alertas de preço também leva o link de cancelamento', () => {
  const html = unsubscribeFooterHtml('alert', TOKEN);
  assert.ok(html.includes(unsubscribePageUrl(TOKEN)));
  assert.ok(html.includes('os alertas de preço'));
});

// Acesso por perfil: fonte única x menu lateral x bloqueio por URL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ROUTE_ACCESS,
  accessFor,
  canAccess,
  minRoleFor,
  isRestricted,
} from '../src/lib/routeAccess.ts';

test('prefixo: a entrada mais específica vence', () => {
  assert.equal(minRoleFor('/admin/users'), 'admin');
  assert.equal(minRoleFor('/admin/master-scan'), 'master_admin');
  assert.equal(minRoleFor('/admin/backlog/'), 'master_admin');
  assert.equal(minRoleFor('/admin'), 'admin');
  assert.equal(minRoleFor('/administrador-falso'), 'viewer'); // não é subcaminho de /admin
});

test('canAccess: hierarquia viewer < analyst < admin < master_admin', () => {
  assert.equal(canAccess('viewer', '/busca'), true);
  assert.equal(canAccess('viewer', '/deteccao-cartel'), false);
  assert.equal(canAccess('analyst', '/deteccao-cartel'), true);
  assert.equal(canAccess('analyst', '/painel-fornecedores'), false);
  assert.equal(canAccess('admin', '/painel-fornecedores'), true);
  assert.equal(canAccess('admin', '/admin/master-scan'), false);
  assert.equal(canAccess('master_admin', '/admin/master-scan'), true);
});

test('perfil ainda não carregado (null) só enxerga o nível viewer', () => {
  assert.equal(canAccess(null, '/'), true);
  assert.equal(canAccess(null, '/alertas'), false);
  assert.equal(canAccess(undefined, '/admin/users'), false);
});

test('query string e barra final não mudam a decisão; rota desconhecida = viewer', () => {
  assert.equal(minRoleFor('/alertas?x=1'), 'analyst');
  assert.equal(minRoleFor('/alertas/'), 'analyst');
  assert.equal(minRoleFor('/qualquer-outra'), 'viewer');
  assert.equal(isRestricted('/scan-triggers'), true);
  assert.equal(isRestricted('/busca'), false);
});

test('sem caminho duplicado na tabela', () => {
  const paths = ROUTE_ACCESS.map((e) => e.path);
  assert.equal(new Set(paths).size, paths.length);
});

test('todo item do menu lateral tem o mesmo perfil mínimo da fonte única', () => {
  const src = readFileSync(
    new URL('../src/components/Sidebar.tsx', import.meta.url),
    'utf-8'
  ).replace(/\r\n/g, '\n'); // independe do fim de linha do checkout
  const blocks = src.split(/\n {2}\{\n {4}id: 'nav-/).slice(1);
  assert.ok(blocks.length > 30); // sanidade: o parser achou os itens do menu
  for (const b of blocks) {
    const href = /href: '([^']+)'/.exec(b)?.[1];
    const min = /minRole: '([^']+)'/.exec(b)?.[1];
    assert.ok(href, 'item sem href');
    const entry = accessFor(href);
    assert.ok(entry || href === '/', `menu aponta para rota fora da tabela: ${href}`);
    assert.equal(minRoleFor(href), min ?? 'viewer', `perfil divergente em ${href}`);
  }
});

test('menu não repete o mesmo href (cada página aparece uma vez)', () => {
  const src = readFileSync(
    new URL('../src/components/Sidebar.tsx', import.meta.url),
    'utf-8'
  ).replace(/\r\n/g, '\n'); // independe do fim de linha do checkout
  const hrefs = [...src.matchAll(/\n {4}href: '([^']+)'/g)].map((m) => m[1]);
  const dup = hrefs.filter((h, i) => hrefs.indexOf(h) !== i);
  assert.deepEqual(dup, []);
});

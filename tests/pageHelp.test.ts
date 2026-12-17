// Ajuda por página: toda página de src/app tem texto, e todo texto aponta para uma página que existe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { PAGE_HELP, getPageHelp, PUBLIC_HELP_PATHS } from '../src/lib/pageHelp.ts';

function pages(dir: string, base = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const p = `${base}/${e.name}`;
    if (existsSync(`${dir}/${e.name}/page.tsx`)) out.push(p);
    out.push(...pages(`${dir}/${e.name}`, p));
  }
  return out;
}

test('toda página tem ajuda e toda ajuda tem página', () => {
  const real = new Set([
    '/',
    ...pages(new URL('../src/app', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
  ]);
  const help = new Set(Object.keys(PAGE_HELP));
  const semAjuda = [...real].filter((p) => !help.has(p));
  const semPagina = [...help].filter((p) => !real.has(p));
  assert.deepEqual(semAjuda, [], `páginas sem ajuda: ${semAjuda.join(', ')}`);
  assert.deepEqual(semPagina, [], `ajuda sem página: ${semPagina.join(', ')}`);
});

test('texto não vazio e getPageHelp tolera barra final e rota desconhecida', () => {
  for (const [path, h] of Object.entries(PAGE_HELP)) {
    assert.ok(h.purpose.trim().length > 20, `${path}: texto curto demais`);
  }
  assert.ok(getPageHelp('/busca/'));
  assert.equal(getPageHelp('/nao-existe'), null);
  assert.equal(getPageHelp(null), null);
});

test('páginas públicas conferem com a lista do e2e', async () => {
  const { PUBLIC_PAGES } = await import('../e2e/routes.ts');
  assert.deepEqual([...PUBLIC_HELP_PATHS].sort(), [...PUBLIC_PAGES].sort());
});

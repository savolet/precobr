import { test, expect } from '@playwright/test';
import { ADMIN_PAGES, LOGGED_PAGES, PUBLIC_PAGES, RESTRICTED_CARD_PAGES } from './routes';
import { expectNoErrorScreen, openPage } from './helpers';

test.describe('visitante sem login', () => {
  for (const path of PUBLIC_PAGES) {
    test(`abre ${path}`, async ({ page }) => {
      const errors = await openPage(page, path);
      expect(new URL(page.url()).pathname).toBe(path);
      await expectNoErrorScreen(page);
      expect(errors, 'erros JS').toEqual([]);
    });
  }

  for (const path of RESTRICTED_CARD_PAGES) {
    test(`${path} mostra acesso restrito`, async ({ page }) => {
      const errors = await openPage(page, path);
      await expect(page.getByText('Acesso Restrito')).toBeVisible();
      expect(errors, 'erros JS').toEqual([]);
    });
  }

  // Amostra (a lista toda já é coberta pelo projeto viewer): exigem login.
  for (const path of ['/', '/cesta-basica', '/meus-gastos', '/perfil', ADMIN_PAGES[0]]) {
    test(`${path} manda para /login`, async ({ page }) => {
      await openPage(page, path);
      await expect(page).toHaveURL(/\/login/);
    });
  }

  test('lista de rotas cobre o app', () => {
    // Se uma rota nova for criada, inclua-a em e2e/routes.ts.
    expect(
      PUBLIC_PAGES.length + RESTRICTED_CARD_PAGES.length + ADMIN_PAGES.length + LOGGED_PAGES.length
    ).toBe(66);
  });
});

test.describe('API pública v1 (sem chave)', () => {
  for (const ep of ['products', 'chains']) {
    test(`${ep} responde 200 com JSON`, async ({ request }) => {
      const res = await request.get(`/api/v1/${ep}?limit=1`);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain('application/json');
    });
  }

  for (const ep of ['basket', 'price-trends']) {
    test(`${ep} exige plano pago (403)`, async ({ request }) => {
      const res = await request.get(`/api/v1/${ep}`);
      expect(res.status()).toBe(403);
      expect((await res.json()).reason).toBe('feature_not_in_plan');
    });
  }
});

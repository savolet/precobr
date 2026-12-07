import { test, expect } from '@playwright/test';
import { ADMIN_PAGES, LOGGED_PAGES, RESTRICTED_CARD_PAGES } from './routes';
import { expectNoErrorScreen, openPage } from './helpers';

// Somente leitura: abre as telas e confere o que aparece. Nunca clica em ações que gravam.
test.describe('viewer logado', () => {
  for (const path of [...LOGGED_PAGES, ...RESTRICTED_CARD_PAGES]) {
    test(`abre ${path}`, async ({ page }) => {
      const errors = await openPage(page, path);
      await expect(page).not.toHaveURL(/\/login/);
      await expectNoErrorScreen(page);
      expect(errors, 'erros JS').toEqual([]);
    });
  }

  for (const path of ADMIN_PAGES) {
    test(`${path} é negado ao viewer`, async ({ page }) => {
      await openPage(page, path);
      expect(new URL(page.url()).pathname).toBe('/');
    });
  }

  test('menu lateral aparece na página inicial', async ({ page }) => {
    await openPage(page, '/');
    await expect(page.getByRole('navigation').first()).toBeVisible();
  });
});

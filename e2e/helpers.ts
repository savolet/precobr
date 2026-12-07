import { expect, type Page } from '@playwright/test';

/** Abre a rota, espera a rede acalmar e devolve os erros JS não tratados da página. */
export async function openPage(page: Page, path: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const res = await page.goto(path, { waitUntil: 'networkidle' });
  expect(res?.status(), `HTTP de ${path}`).toBeLessThan(400);
  return errors;
}

/** Falha se a página mostrar tela de erro do Next ou do app. */
export async function expectNoErrorScreen(page: Page) {
  await expect(page.locator('body')).not.toContainText(
    /Application error|Unhandled Runtime Error/i
  );
}

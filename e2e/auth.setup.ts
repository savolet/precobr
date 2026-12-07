import { test as setup, expect } from '@playwright/test';

// Login da conta de teste (papel viewer). Credenciais só por variável de ambiente
// (segredos E2E_EMAIL / E2E_PASSWORD no GitHub); o arquivo de sessão é gitignored.
setup('login viewer', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#email').fill(process.env.E2E_EMAIL!);
  await page.locator('#password').fill(process.env.E2E_PASSWORD!);
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
  await page.context().storageState({ path: 'e2e/.auth/viewer.json' });
});

import { defineConfig, devices } from '@playwright/test';

/**
 * Testes de interface (somente leitura) contra o site publicado.
 * - Público: sempre roda.
 * - Logado (viewer): só roda se E2E_EMAIL e E2E_PASSWORD existirem (segredos do GitHub).
 *
 * SEGURANÇA: o repositório é público e os artefatos do CI também. Trace, vídeo e
 * screenshot ficam DESLIGADOS porque guardariam o token de sessão da conta de teste.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'https://precobr.com.br';
const hasCreds = !!process.env.E2E_EMAIL && !!process.env.E2E_PASSWORD;

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  workers: 4,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    locale: 'pt-BR',
  },
  projects: [
    { name: 'public', testMatch: /public\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    ...(hasCreds
      ? [
          { name: 'setup', testMatch: /auth\.setup\.ts/ },
          {
            name: 'viewer',
            testMatch: /viewer\.spec\.ts/,
            dependencies: ['setup'],
            use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/viewer.json' },
          },
        ]
      : []),
  ],
});

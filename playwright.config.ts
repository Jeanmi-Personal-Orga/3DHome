import { defineConfig, devices } from '@playwright/test'

// Les parcours utilisent leur propre dossier de données, jamais data/.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5173', viewport: { width: 1440, height: 900 } },
  webServer: {
    command: 'rm -rf test-results/e2e-data && DATA_DIR=test-results/e2e-data PRODUCT_PAGES_DIR=fixtures/pages npm run dev',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})

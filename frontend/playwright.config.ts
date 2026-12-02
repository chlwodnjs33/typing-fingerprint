import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const python = path.join(root, '.venv', 'Scripts', 'python.exe');
export default defineConfig({
  testDir: './e2e', timeout: 45000, workers: 1, fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:8001', trace: 'retain-on-failure', actionTimeout: 15000 },
  projects: [
    { name: 'chromium-mobile', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'webkit-mobile', use: { ...devices['iPhone 13'], browserName: 'webkit' } },
  ],
  webServer: {
    command: `"${python}" -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001`,
    cwd: root, url: 'http://127.0.0.1:8001/api/health', reuseExistingServer: false,
    env: { DATABASE_URL: `sqlite:///${path.join(root, '.tools', `e2e-${Date.now()}.db`)}`, PYTHONUTF8: '1',
      TYPING_ADMIN_KEY: 'e2e-admin-key-not-for-production', FRONTEND_DIST: path.join(root, 'frontend', 'dist-next') },
  },
});

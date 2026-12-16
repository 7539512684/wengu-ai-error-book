import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: process.env.WENGU_TEST_URL || 'http://localhost:3116',
    channel: 'msedge',
    locale: 'zh-CN',
    viewport: { width: 1366, height: 900 },
  },
});

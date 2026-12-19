import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  testDir: '.',
  testMatch: 'session.test.ts',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5200' },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command: './node_modules/.bin/vite',
    url: 'http://127.0.0.1:5200/app/',
    reuseExistingServer: false,
  },
})

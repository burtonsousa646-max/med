import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  testDir: '.',
  testMatch: 'federation.test.ts',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5200' },
  webServer: [
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      command:
        'cd test/fixtures/session-remote && ../../../node_modules/.bin/vite build && ../../../node_modules/.bin/vite preview',
      url: 'http://127.0.0.1:5201/partners_app_session_fixture/remoteEntry.js',
      reuseExistingServer: false,
    },
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      command: './node_modules/.bin/vite --mode federation-test',
      url: 'http://127.0.0.1:5200/app/',
      reuseExistingServer: false,
    },
  ],
})

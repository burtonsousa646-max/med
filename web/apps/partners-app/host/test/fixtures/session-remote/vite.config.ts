import { defineAppConfig } from '@platform/web-config/vite'

export default defineAppConfig({
  name: 'partners_app_session_fixture',
  port: 5201,
  exposes: { './Module': './src/Module/index.ts' },
  overrides: {
    base: '/partners_app_session_fixture/',
    preview: { host: '127.0.0.1' },
  },
})

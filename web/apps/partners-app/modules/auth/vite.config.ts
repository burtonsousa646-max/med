import { defineAppConfig } from '@platform/web-config/vite'
export default defineAppConfig({
  name: 'partners_app_auth',
  port: 5202,
  exposes: { './Module': './src/Module/index.ts' },
  overrides: { base: '/partners_app_auth/', preview: { host: '127.0.0.1' } },
})

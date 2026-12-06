import { defineAppConfig } from '@platform/web-config/vite'
import { loadEnv, type Plugin } from 'vite'

export default ({ mode }: { mode: string }) => {
  const { VITE_API_PROXY_TARGET } = loadEnv(mode, process.cwd(), 'VITE_')
  const rejectMissingApi: Plugin = {
    name: 'reject-unconfigured-api',
    configureServer(server) {
      if (!VITE_API_PROXY_TARGET) {
        server.middlewares.use('/api', (_req, res) => {
          res.statusCode = 503
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({ code: 'api_unavailable', message: 'Сервис временно недоступен' }),
          )
        })
      }
    },
  }
  return defineAppConfig({
    name: 'partners_app_host',
    port: 5200,
    remotes:
      mode === 'federation-test'
        ? {
            session_fixture: {
              type: 'module',
              name: 'partners_app_session_fixture',
              entry: 'http://127.0.0.1:5200/partners_app_session_fixture/remoteEntry.js',
            },
          }
        : {},
    overrides: {
      base: '/app/',
      plugins: [rejectMissingApi],
      server: {
        host: '127.0.0.1',
        proxy: {
          ...(VITE_API_PROXY_TARGET ? { '/api': { target: VITE_API_PROXY_TARGET } } : {}),
          ...(mode === 'federation-test'
            ? { '/partners_app_session_fixture/': { target: 'http://127.0.0.1:5201' } }
            : {}),
        },
      },
    },
  })
}

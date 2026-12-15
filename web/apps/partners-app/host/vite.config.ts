import { defineAppConfig } from '@platform/web-config/vite'
import { loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'

/** Vite ожидает завершающий слеш у base, а корневой адрес кабинета — /app. */
function serveAppEntry(server: ViteDevServer | PreviewServer): void {
  server.middlewares.use((request, _response, next) => {
    if (request.url) request.url = request.url.replace(/^\/app(?=\?|$)/, '/app/')
    next()
  })
}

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
    fileRoutes: false,
    remotes:
      mode === 'federation-test'
        ? {
            session_fixture: {
              type: 'module',
              name: 'partners_app_session_fixture',
              entry: 'http://127.0.0.1:5200/partners_app_session_fixture/remoteEntry.js',
            },
          }
        : {
            auth_module: {
              type: 'module',
              name: 'partners_app_auth',
              entry: '/partners_app_auth/remoteEntry.js',
            },
          },
    overrides: {
      base: '/app/',
      plugins: [
        {
          name: 'partners-app-entry',
          configureServer: serveAppEntry,
          configurePreviewServer: serveAppEntry,
        },
        rejectMissingApi,
      ],
      server: {
        host: '127.0.0.1',
        proxy: {
          '/partners_app_auth/': { target: 'http://127.0.0.1:5202', changeOrigin: true },
          ...(VITE_API_PROXY_TARGET ? { '/api': { target: VITE_API_PROXY_TARGET } } : {}),
          ...(mode === 'federation-test'
            ? { '/partners_app_session_fixture/': { target: 'http://127.0.0.1:5201' } }
            : {}),
        },
      },
    },
  })
}

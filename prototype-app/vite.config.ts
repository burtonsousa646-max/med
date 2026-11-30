import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function contractOcrLanguages(): Plugin {
  const require = createRequire(import.meta.url)
  const folder = 'contract-ocr'
  const assets = ['rus', 'eng'].map(language => {
    const name = `${language}.traineddata.gz`
    return { name, path: require.resolve(`@tesseract.js-data/${language}/4.0.0_best_int/${name}`) }
  })

  return {
    name: 'contract-ocr-languages',
    configureServer(server) {
      server.middlewares.use(`${server.config.base}${folder}`, async (req, res, next) => {
        const asset = assets.find(({ name }) => req.url === `/${name}`)
        if (!asset) return next()
        try {
          res.setHeader('Content-Type', 'application/gzip')
          res.end(await readFile(asset.path))
        } catch (error) {
          next(error)
        }
      })
    },
    async generateBundle() {
      for (const { name, path } of assets) {
        this.emitFile({ type: 'asset', fileName: `${folder}/${name}`, source: await readFile(path) })
      }
    },
  }
}

export default defineConfig({
  base: '/',
  plugins: [react(), contractOcrLanguages()],
  worker: { format: 'es' },
  optimizeDeps: {
    // Vite discovers worker-only imports after startup unless they are listed here.
    include: ['tesseract.js', 'fflate', 'mammoth', '@office-open/doc', 'xlsx', 'xlsx/dist/cpexcel.full.mjs'],
  },
  // дизайн-система лежит рядом, в ../design-system; /api — тестовый сервер из server/
  server: { host: '127.0.0.1', port: 5173, fs: { allow: ['..'] }, proxy: {
    '/api/autocomplete/': 'http://127.0.0.1:8788',
    '/api/business/lookup': 'http://127.0.0.1:8788',
    '/api': 'http://127.0.0.1:' + (process.env.API_PORT ?? '8787'),
  } },
})

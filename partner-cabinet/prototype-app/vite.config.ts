import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { funnelCounterId } from './shared/funnel-counter.ts'
import react from '@vitejs/plugin-react'
import customMedia from 'postcss-custom-media'

const require = createRequire(import.meta.url)

function contractOcrLanguages(): Plugin {
  const folder = 'contract-ocr'
  const assets = ['rus', 'eng'].map(language => {
    const name = `${language}.traineddata.gz`
    return { name, path: require.resolve(`@tesseract.js-data/${language}/4.0.0_best_int/${name}`) }
  })

  return {
    name: 'contract-ocr-languages',
    configureServer(server) {
      server.middlewares.use(`${server.config.base}${folder}`, (req, res, next) => {
        const asset = assets.find(({ name }) => req.url === `/${name}`)
        if (!asset) { next(); return; }
        void readFile(asset.path).then(data => {
          res.setHeader('Content-Type', 'application/gzip')
          res.end(data)
        }).catch((error: unknown) => { next(error) })
      })
    },
    async generateBundle() {
      for (const { name, path } of assets) {
        this.emitFile({ type: 'asset', fileName: `${folder}/${name}`, source: await readFile(path) })
      }
    },
  }
}

// У приложения общий index.html. Пиксель без JavaScript нужен на лендинге и витрине.
function publicCounterHtml(): Plugin {
  let counter = 0
  return {
    name: 'public-counter-html',
    apply: 'build',
    configResolved(config) { counter = funnelCounterId(config.env) },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        if (!counter) return
        const index = bundle['index.html']
        if (index.type !== 'asset' || typeof index.source !== 'string') throw new Error('Не найден HTML приложения')
        const pixel = `<noscript><div><img src="https://mc.yandex.ru/watch/${counter}" style="position:absolute; left:-9999px;" alt="" referrerpolicy="origin" /></div></noscript>`
        this.emitFile({ type: 'asset', fileName: 'public-counter.html', source: index.source.replace('<body>', '<body>\n' + pixel) })
      },
    },
  }
}

export default defineConfig({
  base: '/',
  plugins: [react(), contractOcrLanguages(), publicCounterHtml()],
  resolve: {
    alias: {
      // В поставке готовая тема есть в CSS, а публичный экспорт ведёт на исходный PostCSS.
      '@carnica/themes/tokens.css': resolve(dirname(require.resolve('@carnica/themes/package.json')), 'styles/light-theme.module.css'),
    },
    dedupe: ['react', 'react-dom'],
  },
  css: { postcss: { plugins: [customMedia({ preserve: false })] } },
  worker: { format: 'es' },
  optimizeDeps: {
    // Vite discovers worker-only imports after startup unless they are listed here.
    include: ['@carnica/ui-kit', '@beef/react', 'tesseract.js', 'fflate', 'mammoth', '@office-open/doc', 'xlsx', 'xlsx/dist/cpexcel.full.mjs'],
  },
  // /api — тестовый сервер из server/
  server: { host: '127.0.0.1', port: 5173, fs: { allow: ['..'] }, proxy: {
    '/api/autocomplete/': 'http://127.0.0.1:8788',
    '/api/business/lookup': 'http://127.0.0.1:8788',
    '/api': 'http://127.0.0.1:' + (process.env.API_PORT ?? '8787'),
  } },
})

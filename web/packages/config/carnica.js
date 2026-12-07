import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'

// Публичный импорт темы ведёт на исходный PCSS. Используем готовый CSS той же
// поставки, чтобы не подключать устаревший pipeline сборки дизайн-системы.
export function carnicaStyles() {
  return {
    name: 'platform-carnica-styles',
    resolveId(source, importer) {
      if (source !== '@carnica/themes/styles/light-theme.pcss') return
      const require = createRequire(importer ?? resolve(process.cwd(), 'package.json'))
      return resolve(
        dirname(require.resolve('@carnica/themes/package.json')),
        'styles/light-theme.module.css',
      )
    },
  }
}

import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import platform from '../eslint.config.mjs'

export default defineConfig(
  ...platform,
  // Сторонние библиотеки со своими лицензиями. TypeScript проверяет StageShow вместе с приложением.
  globalIgnores([
    'prototype-app/public/vendor/leaflet/leaflet.js',
    'prototype-app/src/vendor/stageshow/kit/',
  ]),
  {
    // Здесь также проверяются функции Playwright, выполняемые внутри страницы.
    files: [
      'design-system/offer-selections/element.js',
      'prototype-app/public/nearby-map/view.js',
      'prototype-app/scripts/*.e2e.mjs',
      'prototype-app/scripts/check-{campaign-demo,landing-v4,mvp-promo,offer-generation}.mjs',
    ],
    languageOptions: { globals: globals.browser },
  },
)

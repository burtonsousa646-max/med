import { defineStorybookConfig } from '@platform/web-config/storybook'
import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vite'

const base = defineStorybookConfig()

export default {
  ...base,
  async viteFinal(config, options) {
    return mergeConfig((await base.viteFinal?.(config, options)) ?? config, {
      resolve: {
        alias: {
          'auth_module/Module': fileURLToPath(
            new URL('../test/fixtures/AuthModuleFixture.tsx', import.meta.url),
          ),
        },
      },
    })
  },
} satisfies typeof base

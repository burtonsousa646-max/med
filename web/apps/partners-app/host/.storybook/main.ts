import { defineStorybookConfig } from '@platform/web-config/storybook'
import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vite'

const base = defineStorybookConfig()
const core = typeof base.core === 'object' ? base.core : {}
const allowedHosts = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

export default {
  ...base,
  stories: [
    '../src/**/*.stories.@(ts|tsx)',
    '../../modules/*/src/**/*.stories.@(ts|tsx)',
    '../../../../packages/shared-components/src/**/*.stories.@(ts|tsx)',
  ],
  // Storybook проверяет Host отдельно от Vite, поэтому передаём ему тот же список.
  core: { ...core, allowedHosts },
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

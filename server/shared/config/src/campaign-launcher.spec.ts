import { expect, it } from 'vitest'
import { readCampaignLauncherConfig } from './config.ts'

it('отклоняет неполное или некорректное подключение Launcher', () => {
  const env = { CAMPAIGN_LAUNCHER_DATABASE_URL: 'postgresql://localhost/test' }
  expect(readCampaignLauncherConfig(env).grpc.host).toBe('127.0.0.1')
  expect(() => readCampaignLauncherConfig({})).toThrow('CAMPAIGN_LAUNCHER_DATABASE_URL')
  expect(() =>
    readCampaignLauncherConfig({ ...env, CAMPAIGN_LAUNCHER_PARTNERS_GRPC_TARGET: 'localhost:0' }),
  ).toThrow('CAMPAIGN_LAUNCHER_PARTNERS_GRPC_TARGET')
  expect(() => readCampaignLauncherConfig({ ...env, HTTP_PORT: '50056' })).toThrow(
    'CAMPAIGN_LAUNCHER_GRPC_PORT',
  )
})

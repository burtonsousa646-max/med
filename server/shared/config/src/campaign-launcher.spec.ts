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

it('подключает справочник точек только с полным комплектом mTLS', () => {
  const env = {
    CAMPAIGN_LAUNCHER_DATABASE_URL: 'postgresql://localhost/test',
    CAMPAIGN_LAUNCHER_SALES_POINTS_GRPC_TARGET: 'localhost:50059',
  }
  expect(() => readCampaignLauncherConfig(env)).toThrow()
  expect(
    readCampaignLauncherConfig({
      ...env,
      CAMPAIGN_LAUNCHER_SALES_POINTS_TLS_CA_FILE: 'ca',
      CAMPAIGN_LAUNCHER_SALES_POINTS_TLS_CERT_FILE: 'cert',
      CAMPAIGN_LAUNCHER_SALES_POINTS_TLS_KEY_FILE: 'key',
    }).salesPoints,
  ).toEqual({ target: 'localhost:50059', ca: 'ca', cert: 'cert', key: 'key' })
})

it('проверяет границы порта Partners и отделяет его от IPv6 в скобках', () => {
  const config = (target: string) =>
    readCampaignLauncherConfig({
      CAMPAIGN_LAUNCHER_DATABASE_URL: 'postgresql://localhost/test',
      CAMPAIGN_LAUNCHER_PARTNERS_GRPC_TARGET: target,
    })
  for (const target of ['[::1]:1', 'partners:65535'])
    expect(config(target).partnersTarget).toBe(target)
  for (const target of ['::1:80', 'partners:65536', 'partners:', 'partners:abc'])
    expect(() => config(target)).toThrow('CAMPAIGN_LAUNCHER_PARTNERS_GRPC_TARGET')
})

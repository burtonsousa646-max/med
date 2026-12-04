import { expect, test } from '@playwright/test'

test('контекст host доступен в remote и обновляется', async ({ page }) => {
  await page.goto('/app/test/fixtures/session-host.html')
  await expect(page.getByText('Пользователь: нет')).toBeVisible()
  await page.getByRole('button', { name: 'Обновить пользователя' }).click()
  await expect(page.getByText('Пользователь: user-1')).toBeVisible()
})

test('после ошибки загрузку remote можно повторить', async ({ page }) => {
  const entry = '**/partners_app_session_fixture/remoteEntry.js*'
  await page.route(entry, (route) => route.abort())
  await page.goto('/app/test/fixtures/session-host.html')
  await page.getByRole('button', { name: 'Повторить' }).waitFor()
  await page.unroute(entry)
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByText('Пользователь: нет')).toBeVisible()
})

test('прямые переходы под app и запросы к api обрабатываются раздельно', async ({
  page,
  request,
}) => {
  for (const path of ['/app/auth', '/app/dashboard', '/app/unknown']) {
    const response = await page.goto(path)
    expect(response?.status()).toBe(200)
    await page.reload()
    await expect(page.locator('#root')).not.toBeEmpty()
  }
  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible()
  const response = await request.get('/api/v1/feature-flags/app')
  expect(response.status()).toBe(503)
  expect(response.headers()['content-type']).toContain('application/json')
})

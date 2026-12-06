import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/feature-flags/app', (route) => route.fulfill({ json: {} }))
})

test('R3.2 неавторизованный посетитель попадает на страницу входа', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ status: 401, json: { code: 'invalid_session', message: 'Нет доступа' } }),
  )
  await page.goto('/app/dashboard')
  await expect(page).toHaveURL(/\/app\/auth$/)
})

test('R2.2 подтверждённая сессия открывает кабинет', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )
  await page.goto('/app/dashboard')
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toBeVisible()
})

test('R3.3 при недоступном профиле показывает повтор и не открывает кабинет', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) => route.abort())
  await page.goto('/app/dashboard')
  await expect(page.getByRole('alert')).toContainText('Не удалось проверить сессию')
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toHaveCount(0)
})

test('R3.4 истёкший токен обновляется без перехода на страницу входа', async ({ page }) => {
  let profileCalls = 0
  let refreshCalls = 0
  await page.route('**/api/v1/partners/profile', (route) => {
    profileCalls += 1
    if (profileCalls === 1) {
      return route.fulfill({
        status: 401,
        json: { code: 'access_expired', message: 'Доступ истёк' },
      })
    }
    return route.fulfill({
      json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false },
    })
  })
  await page.route('**/api/v1/auth/sessions/refresh', (route) => {
    refreshCalls += 1
    return route.fulfill({ status: 204 })
  })
  const paths: string[] = []
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) paths.push(new URL(frame.url()).pathname)
  })
  await page.goto('/app/dashboard')
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toBeVisible()
  expect(paths).not.toContain('/app/auth')
  expect(profileCalls).toBe(2)
  expect(refreshCalls).toBe(1)
})

test('при открытии auth провайдер проверяет сессию, а маршрут показывает страницу входа', async ({
  page,
}) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )
  const profileResponse = page.waitForResponse('**/api/v1/partners/profile')
  await page.goto('/app/auth')
  expect((await profileResponse).ok()).toBe(true)
  await expect(page).toHaveURL(/\/app\/auth$/)
  await expect(page.getByRole('main')).toBeVisible()
})

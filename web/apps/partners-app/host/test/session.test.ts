import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/feature-flags/app', (route) => route.fulfill({ json: {} }))
  await page.route('**/api/v1/partners/access', (route) =>
    route.fulfill({ json: { role: 'partner-employee', permissions: [] } }),
  )
})

test('R3.2 неавторизованный посетитель попадает на страницу входа', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ status: 401, json: { code: 'invalid_session', message: 'Нет доступа' } }),
  )
  await page.goto('/app')
  await expect(page).toHaveURL(/\/app\/auth$/)
})

test('R2.2 подтверждённая сессия открывает кабинет', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )
  await page.goto('/app')
  await expect(page.getByRole('main', { name: 'Содержимое' })).toBeVisible()
})

test('010/T6 каркас появляется после загрузки прав и флагов', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )
  let finishAccess: () => void = () => undefined
  let finishFlags: () => void = () => undefined
  const waitForAccess = new Promise<void>((resolve) => {
    finishAccess = resolve
  })
  const waitForFlags = new Promise<void>((resolve) => {
    finishFlags = resolve
  })
  await page.route('**/api/v1/partners/access', async (route) => {
    await waitForAccess
    await route.fulfill({ json: { role: 'partner-employee', permissions: [] } })
  })
  await page.route('**/api/v1/feature-flags/app', async (route) => {
    await waitForFlags
    await route.fulfill({ json: {} })
  })

  try {
    const accessRequest = page.waitForRequest('**/api/v1/partners/access')
    const flagsRequest = page.waitForRequest('**/api/v1/feature-flags/app')
    await page.goto('/app')
    await Promise.all([accessRequest, flagsRequest])
    await expect(page.getByText('Загрузка…', { exact: true })).toBeVisible()
    await expect(page.getByRole('banner', { name: 'Верхняя панель' })).toHaveCount(0)
    const accessResponse = page.waitForResponse('**/api/v1/partners/access')
    finishAccess()
    await accessResponse
    await expect(page.getByText('Загрузка…', { exact: true })).toBeVisible()
    await expect(page.getByRole('banner', { name: 'Верхняя панель' })).toHaveCount(0)
  } finally {
    finishAccess()
    finishFlags()
  }
  await expect(page.getByRole('banner', { name: 'Верхняя панель' })).toBeVisible()
  await expect(page.getByRole('main', { name: 'Содержимое' })).toBeVisible()
})

test('010/T6 показывает ошибку прав и открывает каркас после повтора', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )
  await page.route(
    '**/api/v1/partners/access',
    (route) =>
      route.fulfill({
        status: 503,
        json: { code: 'unavailable', message: 'Сервис недоступен' },
      }),
    { times: 1 },
  )

  await page.goto('/app')
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить данные')
  await expect(page.getByRole('main', { name: 'Содержимое' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByRole('main', { name: 'Содержимое' })).toBeVisible()
})

test('R3.3 при недоступном профиле показывает повтор и не открывает кабинет', async ({ page }) => {
  await page.route('**/api/v1/partners/profile', (route) => route.abort())
  await page.goto('/app')
  await expect(page.getByRole('alert')).toContainText('Не удалось проверить сессию')
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeVisible()
  await expect(page.getByRole('main', { name: 'Содержимое' })).toHaveCount(0)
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
  await page.goto('/app')
  await expect(page.getByRole('main', { name: 'Содержимое' })).toBeVisible()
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

test('010/T6 показывает запрет доступа и неизвестный маршрут разными состояниями', async ({
  page,
}) => {
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )
  await page.goto('/app/stats')
  await expect(page.getByRole('heading', { name: 'Нет доступа к разделу' })).toBeVisible()
  await page.goto('/app/unknown')
  await expect(page.getByRole('heading', { name: 'Раздел не найден' })).toBeVisible()
})

test('010/T6 мобильное меню закрывается по Escape и возвращает фокус', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )

  await page.goto('/app')
  const trigger = page.getByRole('button', { name: 'Открыть меню' })
  await expect(page.getByRole('button', { name: 'Свернуть боковую панель' })).toBeHidden()
  const drawer = page.getByRole('dialog', { name: 'Меню кабинета' })
  await expect(drawer).toBeHidden()
  await trigger.click()
  await expect(drawer.getByRole('link', { name: 'Витрина предложений' })).toHaveAttribute(
    'href',
    '/market',
  )
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('010/T6 боковая панель на десктопе сворачивается и разворачивается', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/v1/partners/profile', (route) =>
    route.fulfill({ json: { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false } }),
  )

  await page.goto('/app')
  const market = page.getByRole('link', { name: 'Витрина предложений' })
  const topBar = page.getByRole('banner', { name: 'Верхняя панель' })
  await expect(market).toBeVisible()
  await topBar.getByRole('button', { name: 'Свернуть боковую панель' }).click()
  const expand = topBar.getByRole('button', { name: 'Развернуть боковую панель' })
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect(market).toBeHidden()
  await expand.click()
  await expect(market).toBeVisible()
})

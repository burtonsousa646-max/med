import assert from 'node:assert/strict'
import { test } from 'node:test'
import { preview } from 'vite'
import { chromium } from 'playwright'

test('лендинг Carnica в собранном приложении', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-12-04T12:00:00+03:00'))
  const errors = []
  const mediaRequests = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (request.resourceType() === 'media') mediaRequests.push(request.url())
  })
  await page.goto(origin + '/?utm_source=release-check')
  const heroTitle = 'Находите новых клиентов'
  const hero = page.getByRole('region', { name: heroTitle, exact: true })
  await hero.getByRole('heading', { level: 1, name: heroTitle, exact: true }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/')
  assert.equal(new URL(page.url()).searchParams.get('utm_source'), 'release-check')
  assert.equal(await page.locator('header .brand').getAttribute('href'), '/')
  await page.goto(origin + '/')
  await hero.getByText('Показывайте рекламу абонентам билайна и приглашайте их на сайт, в приложение или мессенджер', { exact: true }).waitFor()
  const posterRegion = hero.getByRole('figure')
  const poster = posterRegion.getByRole('img', { name: /бариста/i })
  const video = posterRegion.locator('video')
  await poster.waitFor()
  assert.equal(await poster.count(), 1)
  const alt = await poster.getAttribute('alt')
  for (const profession of [/бариста/i, /флорист/i, /барбер/i]) {
    assert.match(alt ?? '', profession)
  }
  const offer = posterRegion.getByRole('link', { name: /Флаувау.*−10%.*от 2\s500\s₽/u })
  assert.equal(await offer.count(), 1)
  assert.equal(await offer.getAttribute('href'), '/market/offer/beef0000-0000-5000-8000-000000004263')
  await offer.locator('img').evaluate(image => image.decode())
  assert.equal(await hero.getByRole('button', { includeHidden: true }).count(), 0)
  const campaign = hero.getByRole('link', { name: 'Запустить рекламу', exact: true })
  const eligibility = hero.getByText('Доступно для ИП и юрлиц', { exact: true })
  assert.equal(await hero.getByText(/за размещение/i).count(), 0)
  assert.equal(await campaign.locator('svg, [data-t-id="components-Icon"]').count(), 0)
  assert.equal(await campaign.getAttribute('href'), '/app/?start=campaign')
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const menuToggle = page.getByRole('button', { name: /^(Открыть|Закрыть) меню$/u })
    const icon = menuToggle.locator('svg')
    const mobilePricing = page.getByRole('navigation', { name: 'Разделы лендинга' }).getByRole('link', { name: 'Стоимость' })
    assert.equal(await menuToggle.getAttribute('aria-expanded'), 'false')
    await icon.waitFor()
    const closedIcon = await icon.innerHTML()
    const iconContrast = () => icon.evaluate(svg => {
      const luminance = color => {
        const channel = [...color.matchAll(/[0-9]+(?:\.[0-9]+)?/g)].slice(0, 3).map(([v]) => {
          const s = Number(v) / 255
          return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4
        })
        return .2126 * channel[0] + .7152 * channel[1] + .0722 * channel[2]
      }
      const foreground = luminance(getComputedStyle(svg).stroke)
      const background = luminance(getComputedStyle(svg.closest('button')).backgroundColor)
      return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05)
    })
    assert.ok(await iconContrast() >= 3, 'контраст закрытого меню при ширине ' + width)
    await menuToggle.press('Enter')
    assert.equal(await menuToggle.getAttribute('aria-expanded'), 'true')
    assert.notEqual(await icon.innerHTML(), closedIcon)
    assert.ok(await iconContrast() >= 3, 'контраст открытого меню при ширине ' + width)
    await mobilePricing.press('Escape')
    assert.equal(await menuToggle.getAttribute('aria-expanded'), 'false')
    assert.ok(await menuToggle.evaluate(button => button === document.activeElement))
    if (width === 360) {
      await menuToggle.press('Enter')
      await mobilePricing.press('Enter')
    } else {
      await menuToggle.click()
      await mobilePricing.click()
    }
    await page.waitForURL(origin + '/#pricing')
    assert.equal(await menuToggle.getAttribute('aria-expanded'), 'false')
    await page.waitForFunction(() => document.activeElement?.matches('.cv6-menu'))
  }
  for (const width of [320, 390, 480, 600, 760, 761, 768, 800, 801, 1023, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'ширина ' + width)
    assert.deepEqual(await page.getByText('&nbsp;').allInnerTexts(), [], 'На лендинге виден код неразрывного пробела при ширине ' + width)
    const sectionSizes = await page.locator('#audience > h2, #audience-how > h2, #showcase > header > h2, #pricing > h2, #faq > h2')
      .evaluateAll(titles => titles.map(title => getComputedStyle(title).fontSize))
    assert.equal(new Set(sectionSizes).size, 1, 'общая шкала заголовков при ширине ' + width)
    const launchSizes = await page.locator('[data-campaign-start]')
      .evaluateAll(buttons => buttons.map(button => {
        const { width, height } = button.getBoundingClientRect()
        return { width, height }
      }))
    assert.ok(launchSizes.every(button => button.width === launchSizes[0].width && button.height === launchSizes[0].height && button.height >= 44), 'единый размер кнопок при ширине ' + width)
    await poster.evaluate(image => image.decode())
    const posterBox = await poster.boundingBox()
    assert.ok(
      posterBox && posterBox.x >= 0 && posterBox.x + posterBox.width <= width &&
        posterBox.width > 64 && posterBox.height > 64,
      'иллюстрация помещается по горизонтали при ширине ' + width,
    )
    const offerBox = await offer.boundingBox()
    assert.ok(offerBox && offerBox.x >= posterBox.x && offerBox.y >= posterBox.y &&
      offerBox.x + offerBox.width <= posterBox.x + posterBox.width &&
      offerBox.y + offerBox.height <= posterBox.y + posterBox.height, 'оффер в кадре при ширине ' + width)
    assert.ok(await campaign.isVisible(), 'кнопка видна при ширине ' + width)
    const buttonBox = await campaign.boundingBox()
    const noteBox = await eligibility.boundingBox()
    assert.ok(
      buttonBox && noteBox && noteBox.y >= buttonBox.y + buttonBox.height &&
        noteBox.x >= buttonBox.x && noteBox.x + noteBox.width <= buttonBox.x + buttonBox.width,
      'подпись расположена под кнопкой при ширине ' + width,
    )
  }
  assert.equal(await video.isVisible(), false)
  assert.deepEqual(await video.evaluateAll(elements => elements.map(element => element.currentSrc).filter(Boolean)), [])
  const showcase = page.locator('#showcase')
  const chapters = showcase.getByRole('group', { name: 'Площадка размещения' })
  const chapter = name => chapters.getByRole('button', { name, exact: true })
  for (const surface of [showcase, showcase.locator('figure')]) {
    assert.equal(await surface.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)')
  }
  assert.equal(await showcase.locator('video').count(), 0, 'при уменьшенном движении ролик заменён стоп-кадрами')
  assert.equal(await chapter('Приложение').getAttribute('aria-pressed'), 'true')
  await chapter('На сайте').click()
  assert.equal(await chapter('На сайте').getAttribute('aria-pressed'), 'true')
  await chapter('На сайте').press('ArrowRight')
  assert.equal(await chapter('У партнеров').getAttribute('aria-pressed'), 'true')
  await chapter('У партнеров').press('Home')
  assert.equal(await chapter('Приложение').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#anywhere, #how, #cv6-navigation a[href="#how"]').count(), 0)
  const pricing = page.getByRole('region', { name: 'Стоимость размещения' })
  const promo = pricing.getByRole('article', { name: 'Акционное размещение' })
  const special = pricing.getByRole('article', { name: 'Спецпроект' })
  assert.equal(await showcase.locator('xpath=following::h2[1]').textContent(), 'Стоимость размещения')
  assert.equal(await pricing.locator('xpath=following::h2[1]').textContent(), 'Частые вопросы')
  await page.getByRole('navigation', { name: 'Разделы лендинга' }).getByRole('link', { name: 'Стоимость' }).click()
  await page.waitForURL(origin + '/#pricing')
  assert.equal(await pricing.getByRole('article').count(), 2)
  await promo.getByText('1 000 ₽', { exact: true }).waitFor()
  assert.equal(await promo.locator('time').getAttribute('datetime'), '2027-03-01')
  assert.equal(await promo.getByRole('link', { name: 'Запустить рекламу' }).getAttribute('href'), '/app/?start=campaign')
  const specialProject = special.getByRole('button', { name: 'Обсудить спецпроект', exact: true })
  assert.equal(await pricing.evaluate(el => el.getAnimations({ subtree: true }).length), 0)
  const requests = []
  const navigations = []
  const recordNavigation = frame => {
    if (frame === page.mainFrame()) navigations.push(frame.url())
  }
  page.on('framenavigated', recordNavigation)
  await page.route('**/api/v6/special-project-requests', async route => {
    assert.equal(route.request().method(), 'POST')
    requests.push(route.request().postDataJSON())
    if (requests.length === 1) {
      await route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } })
    } else {
      await route.fulfill({ status: 201, json: { id: requests[0].requestId, status: 'accepted' } })
    }
  })
  await specialProject.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Обсудить спецпроект', exact: true })
  await dialog.waitFor()
  assert.ok(await dialog.evaluate(element => element.contains(document.activeElement)))
  assert.equal(await special.locator('a[href^="mailto:"]').count(), 0)
  assert.equal(await dialog.locator('a[href^="mailto:"]').count(), 0)
  const company = dialog.getByLabel('Название компании')
  const email = dialog.getByLabel('Электронная почта')
  const brief = dialog.getByLabel('Задача проекта')
  const consent = dialog.getByRole('checkbox')
  const submit = dialog.getByRole('button', { name: 'Отправить заявку', exact: true })
  await dialog.getByRole('link', { name: /обработк[аеуы].*данных/i }).waitFor()
  await submit.click()
  assert.ok(await dialog.isVisible())
  assert.equal(requests.length, 0)
  const application = {
    company: 'ООО «Пример»',
    email: 'lead@example.test',
    brief: 'Реклама открытия новой кофейни',
    consent: true,
  }
  await company.fill(application.company)
  await email.fill(application.email)
  await brief.fill(application.brief)
  await consent.check()
  await submit.click()
  await dialog.getByRole('alert').waitFor()
  assert.equal(requests.length, 1)
  const { requestId } = requests[0]
  assert.match(requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  assert.deepEqual(requests[0], { requestId, ...application })
  assert.equal(await company.inputValue(), application.company)
  assert.equal(await email.inputValue(), application.email)
  assert.equal(await brief.inputValue(), application.brief)
  assert.equal(await consent.isChecked(), true)
  await submit.press('Enter')
  const success = dialog.getByRole('heading', { name: 'Заявка принята', exact: true })
  await success.waitFor()
  assert.deepEqual(requests, [{ requestId, ...application }, { requestId, ...application }])
  assert.ok(await success.evaluate(element => element === document.activeElement))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await specialProject.evaluate(element => element === document.activeElement))
  await page.setViewportSize({ width: 390, height: 900 })
  await specialProject.click()
  await dialog.waitFor()
  const dialogBox = await dialog.boundingBox()
  assert.ok(dialogBox && dialogBox.x >= 0 && dialogBox.x + dialogBox.width <= 390)
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await specialProject.evaluate(element => element === document.activeElement))
  page.off('framenavigated', recordNavigation)
  assert.deepEqual(navigations, [])
  assert.equal(page.url(), origin + '/#pricing')
  assert.equal(page.context().pages().length, 1)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('navigation', { name: 'Разделы лендинга' }).getByRole('link', { name: 'Аудитория' }).click()
  await page.waitForURL(origin + '/#audience')
  const question = page.locator('#carnica-faq-format')
  await question.locator('summary').focus()
  await page.keyboard.press('Enter')
  assert.ok(await question.evaluate(el => el.open))
  assert.equal(await question.getByRole('listitem').count(), 3)
  for (const text of [/рабочая почта/u, /предложение, промокод, срок действия/u, /ИНН, реквизиты компании и банка/u,
    /карточки компании/u, /сохранённого черновика/u, /Менеджер проверит подпись/u]) {
    await question.getByText(text).waitFor()
  }
  const priceQuestion = page.locator('#carnica-faq-price')
  const priceSummary = priceQuestion.locator('summary')
  const priceLabel = /^Что входит в размещение за 1\s000\s₽\?$/u
  assert.match(await priceSummary.innerText(), priceLabel)
  assert.ok(await priceQuestion.evaluate(element => element.parentElement.querySelector('details') === element))
  await priceSummary.press('Enter')
  assert.ok(await priceQuestion.evaluate(element => element.open))
  await priceQuestion.getByText(/28\s+февраля\s+2027\s+года\s+включительно/u).waitFor()
  await priceQuestion.getByText(/спецпроект/iu).waitFor()
  const finalTitle = 'Пригласите тех, кто рядом'
  const final = page.getByRole('region', { name: finalTitle, exact: true })
  const finalHeading = final.getByRole('heading', { level: 2, name: finalTitle, exact: true })
  const finalPhoto = final.getByRole('img', { name: /барбер/i })
  const finalCampaign = final.getByRole('link', { name: 'Запустить рекламу', exact: true })
  await finalHeading.waitFor()
  assert.equal(await final.getAttribute('id'), 'start')
  assert.equal(await final.locator('img').count(), 1)
  assert.equal(await final.locator('picture > img.carnica-journey__barber').count(), 1)
  assert.equal(await final.locator('picture > source').getAttribute('media'), '(max-width: 600px)')
  assert.equal(await final.getByRole('link', { includeHidden: true }).count(), 1)
  await finalPhoto.scrollIntoViewIfNeeded()
  await finalPhoto.evaluate(image => image.decode())
  const desktopFinalSource = await finalPhoto.evaluate(image => image.currentSrc)
  assert.ok(await finalPhoto.evaluate(image => image.naturalWidth > image.naturalHeight))
  assert.equal(await finalCampaign.getAttribute('href'), '/app/?start=campaign')
  assert.equal(await finalCampaign.getAttribute('data-campaign-start'), 'final')
  await final.getByText('Доступно для ИП и юрлиц', { exact: true }).waitFor()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    // Прокрутка при раскрытии FAQ может сдвинуть баннер между двумя замерами.
    const fillsBanner = await final.evaluate(element => {
      const banner = element.getBoundingClientRect()
      const photo = element.querySelector('img')?.getBoundingClientRect()
      return photo && photo.width > 0 && photo.height > 0
        && photo.left <= banner.left + 1 && photo.top <= banner.top + 1
        && photo.right >= banner.right - 1 && photo.bottom >= banner.bottom - 1
    })
    assert.ok(fillsBanner, `фото барбера заполняет баннер при ширине ${width}px`)
  }
  await page.waitForFunction(desktopSource => {
    const image = document.querySelector('#start .carnica-journey__barber')
    return image?.currentSrc && image.currentSrc !== desktopSource
  }, desktopFinalSource)
  await finalPhoto.evaluate(image => image.decode())
  assert.ok(await finalPhoto.evaluate(image => image.naturalHeight > image.naturalWidth))
  await page.setViewportSize({ width: 1440, height: 900 })
  assert.deepEqual(mediaRequests, [], 'при уменьшенном движении браузер не запрашивает видео')
  assert.equal(await showcase.getByRole('link', { name: 'Открыть витрину' }).count(), 0)
  assert.equal(await showcase.getByRole('link').count(), 1)
  await page.goto(origin + '/v5')
  await page.locator('#audience.v5-audience').waitFor({ state: 'attached' })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(origin + '/v6')
  await video.waitFor()
  await offer.waitFor()
  assert.equal(await offer.count(), 1)
  assert.equal(await hero.getByRole('button', { includeHidden: true }).count(), 0)
  const playback = await video.evaluate(element => ({
    muted: element.muted,
    loop: element.loop,
    playsInline: element.playsInline,
  }))
  assert.deepEqual(playback, { muted: true, loop: true, playsInline: true })
  const frames = await video.evaluate(element => {
    const { totalVideoFrames, droppedVideoFrames } = element.getVideoPlaybackQuality()
    return totalVideoFrames - droppedVideoFrames
  })
  await page.waitForFunction(previousFrames => {
    const element = document.querySelector('.cv6-poster-frame video')
    if (!element || element.paused) return false
    const { totalVideoFrames, droppedVideoFrames } = element.getVideoPlaybackQuality()
    return totalVideoFrames - droppedVideoFrames > previousFrames + 1
  }, frames, { timeout: 10000 })
  assert.ok(await offer.isVisible(), 'оффер виден во время воспроизведения')
  const audience = page.getByRole('region', { name: 'Расскажите о своём бизнесе абонентам билайн и партнеров', exact: true })
  await audience.waitFor()
  const cards = audience.getByRole('article')
  assert.equal(await cards.count(), 2)
  await cards.first().getByRole('heading', { name: 'Реклама в радиусе от 500 метров' }).waitFor()
  await cards.first().getByText('всем, кто находится, живет и часто бывает поблизости.').waitFor()
  const audiencePhoto = cards.first().getByRole('img', { name: /смотрит в телефон/ })
  await audiencePhoto.scrollIntoViewIfNeeded()
  await audiencePhoto.evaluate(image => image.decode())
  await cards.last().getByRole('heading', { name: 'Реклама по интересам' }).waitFor()
  const examples = cards.last().getByRole('table', { name: 'Примеры рекламы по интересам' })
  assert.equal(await examples.getByRole('row').count(), 5)
  await examples.getByRole('row', { name: 'Мебель Переехал в новостройку', exact: true }).waitFor()
  const coffeeSteps = page.getByRole('region', { name: 'Как это работает', exact: true })
  await coffeeSteps.getByRole('heading', { level: 2, name: 'Как это работает' }).waitFor()
  assert.ok(await coffeeSteps.evaluate(section => section.previousElementSibling?.id === 'audience'))
  await coffeeSteps.getByText('Surf Coffee', { exact: true }).waitFor()
  await coffeeSteps.getByText('SURF-5-BEE', { exact: true }).waitFor()
  assert.equal(await coffeeSteps.getByRole('listitem').count(), 3)
  assert.equal(await coffeeSteps.getByRole('link', { name: 'Запустить рекламу' }).getAttribute('href'), '/app/?start=campaign')
  const desktopGeo = await cards.first().boundingBox()
  const desktopOffers = await cards.last().boundingBox()
  assert.ok(desktopGeo && desktopOffers && desktopGeo.x + desktopGeo.width <= desktopOffers.x, 'на широком экране карточки рядом')
  await page.setViewportSize({ width: 390, height: 900 })
  const mobileGeo = await cards.first().boundingBox()
  const mobileOffers = await cards.last().boundingBox()
  assert.ok(mobileGeo && mobileOffers && mobileGeo.y + mobileGeo.height <= mobileOffers.y, 'на телефоне карточки друг под другом')
  assert.equal(await page.locator('.cv6-page-ribbon, .l6-page-ribbon, .l6-hero-ribbon, .cv6-scene-plane svg').count(), 0)
  const film = showcase.locator('video')
  await showcase.locator('figure').scrollIntoViewIfNeeded()
  await page.waitForFunction(() => {
    const v = document.querySelector('#showcase video')
    return v && !v.paused && v.currentTime > .1
  })
  assert.equal(await film.evaluate(v => v.loop && v.muted && v.playsInline), true)
  const front = showcase.locator('.iris-device[data-slot="front"]')
  await page.waitForFunction(() => document.querySelector('#showcase .iris-device[data-slot="front"]')?.getAttribute('data-kind') === 'web')
  assert.equal(await chapter('На сайте').getAttribute('aria-pressed'), 'true', 'площадка автоматически сменилась вместе с переключателем')
  await showcase.getByRole('button', { name: 'Приостановить видео' }).click()
  assert.equal(await film.evaluate(v => v.paused), true)
  await chapter('Приложение').click()
  for (const name of ['Приложение', 'На сайте', 'У партнеров']) {
    await chapter(name).click()
    const card = front.locator('.iris-offer-card').filter({ has: page.getByText('Ваза в подарок', { exact: true }) }).first()
    await card.locator('.iris-offer-card__brand img').evaluate(image => image.decode())
    assert.equal(await card.locator('.iris-offer-card__brand span').textContent(), 'Ирис')
    assert.equal(await card.locator('.iris-offer-card__disclosure').textContent(), 'Реклама ')
  }
  await page.setViewportSize({ width: 1282, height: 900 })
  await chapter('На сайте').click()
  await page.waitForFunction(() => {
    const r=document.querySelector('#showcase .iris-device[data-slot="front"]').getBoundingClientRect()
    return r.width > r.height * 1.55
  })
  assert.ok(await front.locator('.iris-device__base').isVisible())
  assert.deepEqual(await front.locator('.iris-offer-card__brand span').allTextContents().then(brands => brands.sort()),
    ['Ирис', 'Флаувау', 'SUNLIGHT', '585GOLD'].sort())
  assert.equal(await showcase.getByRole('link', {name:'Запустить рекламу'}).getAttribute('href'), '/app/?start=campaign')
  await showcase.getByRole('button', { name: 'Воспроизвести видео' }).press('Enter')
  await page.waitForFunction(() => !document.querySelector('#showcase video').paused)
  await finalCampaign.click({ trial: true })
  await page.clock.setFixedTime(new Date('2027-01-01T00:01:00+03:00'))
  await page.reload()
  await poster.waitFor()
  assert.equal(await offer.count(), 0, 'завершившаяся акция скрыта')
  await page.clock.setFixedTime(new Date('2027-03-01T00:00:00+03:00'))
  await page.reload()
  await promo.getByText('Акция завершена').waitFor()
  assert.equal(await promo.getByRole('link').count(), 0)
  assert.equal(await specialProject.count(), 1)
  await priceSummary.waitFor()
  assert.match(await priceSummary.innerText(), priceLabel)
  await priceSummary.press('Enter')
  await priceQuestion.getByText(/^Акция завершилась/u).waitFor()
  const invitationUrl = origin + '/docs/invitation-v4.pdf'
  const invitationLink = page.getByRole('link', { name: 'Оферта', exact: true })
  assert.equal(await invitationLink.getAttribute('href'), '/docs/invitation-v4.pdf')
  const [invitationResponse] = await Promise.all([
    page.context().waitForEvent('response', response => response.url() === invitationUrl),
    invitationLink.click(),
  ])
  assert.equal(invitationResponse.status(), 200)
  assert.match(invitationResponse.headers()['content-type'], /^application\/pdf\b/i)
  for (const route of ['/offer', '/v4/offer']) {
    const direct = await browser.newPage()
    const [response] = await Promise.all([
      direct.waitForResponse(response => response.url() === invitationUrl),
      direct.goto(origin + route, { waitUntil: 'commit' }),
    ])
    await direct.close()
    assert.equal(response.status(), 200)
    assert.match(response.headers()['content-type'], /^application\/pdf\b/i)
  }
  assert.deepEqual(errors, [])
})

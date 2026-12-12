(() => {
  'use strict'

  const groupLabels = {
    food: 'еда и кофе', grocery: 'магазины у дома', shopping: 'покупки и подарки', beauty: 'красота',
    health: 'здоровье', auto: 'авто', home: 'дом', sport: 'спорт', kids: 'дети',
    fun: 'развлечения', finance: 'финансы', digital: 'цифровые сервисы', other: 'другие',
  }
  const colors = ['#9a3849', '#1d5770', '#765096', '#456733', '#b14824', '#405cac', '#007260']
  const bounds = (value, min, max) => Math.max(min, Math.min(max, value))
  const distanceText = meters => meters < 1000 ? Math.round(meters) + ' м' : (meters / 1000).toLocaleString('ru-RU', {maximumFractionDigits: 1}) + ' км'
  // Геопривязка district-map.svg. Оси Web Mercator в градусах, как в исходной карте.
  const mapWidth = 1360, mapHeight = 1000, mapScale = 39500
  const mapLatitude = 55.7355, mapLongitude = 37.5916
  const radians = Math.PI / 180
  const mercator = latitude => Math.asinh(Math.tan(latitude * radians)) / radians
  const mapCenterY = mercator(mapLatitude)
  function mapPoint({latitude, longitude}) {
    return {x: mapWidth / 2 + (longitude - mapLongitude) * mapScale,
      y: mapHeight / 2 + (mapCenterY - mercator(latitude)) * mapScale}
  }
  function geographicPoint({x, y}) {
    const latitude = Math.atan(Math.sinh((mapCenterY + (mapHeight / 2 - y) / mapScale) * radians)) / radians
    return {latitude, longitude: mapLongitude + (x - mapWidth / 2) / mapScale}
  }
  const onMap = ({x, y}) => x >= 0 && x <= mapWidth && y >= 0 && y <= mapHeight
  function straightDistance(a, b) {
    const lat = (b.latitude - a.latitude) * radians
    const lon = (b.longitude - a.longitude) * radians
    const h = Math.sin(lat / 2) ** 2 + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(lon / 2) ** 2
    return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)))
  }
  const attributionURL = 'https://www.openstreetmap.org/copyright'
  const icons = {
    back: 'm14 5-6 7 6 7', right: 'm9 5 6 7-6 7', search: 'M15.5 15.5 21 21 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
    check: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 5-6',
    pin: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M12 12v8', plus: 'M5 12h14 M12 5v14', minus: 'M5 12h14',
    locate: 'M12 2v3m0 14v3M2 12h3m14 0h3m-3 0a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-4 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  }
  function el(tag, name, text) {
    const node = document.createElement(tag)
    node.className = name
    if (text !== undefined) node.textContent = text
    return node
  }
  function icon(name, size = 20) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', size)
    svg.setAttribute('height', size)
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', icons[name])
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-width', '1.8')
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
    svg.append(path)
    return svg
  }
  function button(name, label, action) {
    const node = el('button', name, label)
    node.type = 'button'
    if (action) node.addEventListener('click', action)
    return node
  }
  function iconButton(name, label, symbol, action) {
    const node = button(name, undefined, action)
    node.setAttribute('aria-label', label)
    node.title = label
    node.append(icon(symbol))
    return node
  }
  function attribution() {
    const link = el('a', 'mn-attribution', '© OpenStreetMap')
    link.href = attributionURL
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    return link
  }
  function monogram(place) {
    const name = place.brand.match(/[«„“"]([^»“”"]+)/u)?.[1] || place.brand
    const words = name.match(/[\p{L}\p{N}]+/gu) || ['•']
    return words.slice(0, 2).map(word => word[0].toLocaleUpperCase('ru')).join('')
  }
  function brandStamp(place, source) {
    const stamp = el('span', 'mn-stamp')
    stamp.setAttribute('aria-hidden', 'true')
    const colorIndex = [...place.brand].reduce((sum, char) => sum + char.codePointAt(0), 0)
    stamp.style.backgroundColor = colors[colorIndex % colors.length]
    if (source) {
      const img = el('img', 'mn-img')
      img.alt = ''
      img.draggable = false
      img.src = source
      img.addEventListener('error', () => {
        if (place.logo && img.getAttribute('src') === place.logo && place.image && place.image !== place.logo) {
          img.src = place.image
        } else {
          stamp.textContent = monogram(place)
        }
      })
      stamp.append(img)
    } else stamp.textContent = monogram(place)
    return stamp
  }

  function mount(host, options) {
    let opts = options
    const state = {
      sheetOpen: true, group: '', panX: 0, panY: 0, zoom: 1, listScroll: 0, chipsScroll: 0, miniScroll: 0,
      lastControl: '', selectedId: '', ...options.initialState,
    }
    let cityOpen = false
    let disposed = false
    let focusFrame = 0
    let lastInput = ''
    let returnFromOffer = false
    let mapFailed = false
    let activePosition, recenter = false
    let miniCityButton, miniOpenButton, stage, world, sheet, handle, filters, list, status, back, city, zoomOut, zoomIn
    let miniStage, miniWorld, cityLocation, fullLocation
    const miniMap = {}, fullMap = {}
    let providerFailed = false
    let restoreProviderPin = state.lastControl.startsWith('market-yandex-pin-')
    const section = el('section', 'mn-mini')
    const dialog = el('dialog', 'mn-dialog')
    dialog.setAttribute('aria-label', 'Карта предложений')
    const cityPage = el('dialog', 'mn-dialog mn-city-page')
    cityPage.setAttribute('aria-label', 'Город')
    host.append(section, dialog, cityPage)

    function publish() {
      if (fullMap.ready) state.providerCamera = fullMap.instance.getCamera() || state.providerCamera
      if (!disposed) opts.onStateChange?.({...state})
    }
    function places() {
      if (outsideDemo()) return []
      return (opts.places || []).filter(p => Number.isFinite(p.distance) && Number.isFinite(p.angle))
        .map(p => {
          // У демонстрационных точек задано положение на схеме, а фактических адресов поставщиков здесь нет.
          const a = p.angle * radians
          const x = mapWidth / 2 + Math.cos(a) * p.distance * 0.24
          const y = mapHeight / 2 + Math.sin(a) * p.distance * 0.24
          const distance = opts.position ? straightDistance(opts.position, geographicPoint({x, y})) : p.distance
          return {...p, x, y, distance}
        }).filter(p => !opts.position || onMap(p))
        .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    }
    const outsideDemo = () => opts.position && !onMap(mapPoint(opts.position))
    const fromOrigin = () => opts.fromCenter || (opts.position && !outsideDemo())
    function filtered(items) {
      return items.filter(p => (!state.group || state.group === p.group)
        && (!fromOrigin() || !opts.radius || p.distance <= opts.radius))
    }
    function focus(key) {
      if (!key) return false
      const node = key.startsWith('market-yandex-pin-')
        ? fullMap.host?.querySelector('[data-yandex-offer-key="' + CSS.escape(key.slice('market-yandex-pin-'.length)) + '"]')
        : document.getElementById(key)
      if (!node || !host.contains(node) || !node.getClientRects().length) return false
      if ((node.classList.contains('mn-pin') || node.hasAttribute('data-yandex-offer-key')) && !pinVisible(node)) return false
      node.focus({preventScroll: true})
      return true
    }
    // Маркеры и шторка лежат в разных слоях. В Tab-порядок входят только доступные для нажатия точки.
    function pinVisible(pin) {
      if ((!fullMap.ready && mapFailed) || cityOpen || !dialog.open) return false
      const rect = pin.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return !!hit && pin.contains(hit)
    }
    function syncPinFocus() {
      if (!dialog.open || cityOpen || disposed) return
      const pins = fullMap.ready ? fullMap.host.querySelectorAll('button[data-yandex-offer-key]') : world.querySelectorAll('.mn-pin')
      for (const pin of pins) {
        const reachable = pinVisible(pin)
        pin.tabIndex = reachable ? 0 : -1
        if (!reachable && document.activeElement === pin) stage.focus({preventScroll: true})
      }
    }
    function schedulePinFocus() {
      if (focusFrame || disposed || !dialog.open) return
      focusFrame = requestAnimationFrame(() => { focusFrame = 0; syncPinFocus() })
    }
    function openOffer(place, trigger) {
      state.lastControl = trigger.id
      state.selectedId = place.id
      returnFromOffer = true
      publish()
      if (dialog.open) dialog.close()
      opts.onOffer(place.id, trigger)
    }
    function toggleMap(open) {
      state.lastControl = ''
      if (!open) {
        if (dialog.open) dialog.close()
        miniOpenButton?.focus({preventScroll: true})
      }
      publish()
      opts.onOpenChange(open)
    }
    function cityButton(className) {
      const b = button(className + ' mn-city', undefined, () => changeCity(true, b))
      updateCityButton(b)
      b.setAttribute('aria-haspopup', 'dialog')
      return b
    }
    function updateCityButton(b) {
      const locationLabel = b.classList.contains('mn-mini-city') ? 'Выбрать город' : 'Местоположение'
      b.replaceChildren(document.createTextNode(opts.position ? locationLabel : 'Москва'), icon('right', 16))
    }
    function locationControls(container, context) {
      if (!opts.onUseLocation) return
      const id = 'mn-location-' + context
      const focused = document.activeElement?.id === id
      const messages = {
        pending: 'Определяем местоположение…',
        denied: 'Доступ к геолокации закрыт. Разрешите его в браузере или выберите район вручную.',
        unavailable: 'Браузер не поддерживает геолокацию. Выберите район вручную.',
        error: 'Не удалось определить местоположение. Попробуйте ещё раз.',
      }
      const message = messages[opts.geoStatus] || (opts.position
        ? outsideDemo() ? 'Вы находитесь вне демо-района.' : 'Местоположение определено.'
        : '')
      const action = button('mn-locate', undefined, opts.onUseLocation)
      const retry = ['denied', 'error', 'unavailable'].includes(opts.geoStatus)
      action.id = id
      action.append(icon('locate', 18), retry ? 'Повторить геолокацию' : 'Моё местоположение')
      if (opts.geoStatus === 'pending') action.setAttribute('aria-disabled', 'true')
      const feedback = el('p', 'mn-location-status', message)
      feedback.setAttribute('role', 'status')
      action.setAttribute('aria-describedby', id + '-status')
      feedback.id = id + '-status'
      container.replaceChildren(action, feedback)
      if (opts.position && context !== 'city') container.append(button('mn-use-demo', 'Вернуться к Хамовникам', opts.onUseDemo))
      if (focused && action.isConnected) action.focus({preventScroll: true})
    }
    let cityTrigger
    function changeCity(open, trigger = cityTrigger) {
      cityTrigger = trigger
      if (opts.onCityChange) opts.onCityChange(open)
      else if (open) openCity(trigger)
      else closeCity()
    }
    function closeCity() {
      cityOpen = false
      cityPage.close()
      schedulePinFocus()
      const trigger = cityTrigger?.isConnected ? cityTrigger : (dialog.open ? city : miniCityButton)
      trigger?.focus({preventScroll: true})
    }
    function openCity(trigger) {
      cityTrigger = trigger
      cityOpen = true
      const head = el('header', 'mn-city-head')
      head.append(iconButton('mn-circle', 'Назад', 'back', () => changeCity(false)), el('h2', '', 'город'))
      const label = el('label', 'mn-search-wrap')
      const input = el('input', 'mn-city-search')
      input.type = 'search'
      input.placeholder = 'найти город'
      input.setAttribute('aria-label', 'Найти город')
      label.append(icon('search', 16), input)
      const place = button('mn-city-option', undefined, () => changeCity(false))
      const text = el('span', '')
      text.append(el('span', '', 'Москва'), el('small', '', 'Хамовники, демо'))
      place.addEventListener('click', () => opts.onUseDemo?.())
      place.append(text, icon('check'))
      const empty = el('p', 'mn-city-empty', 'Такого города пока нет в списке')
      empty.setAttribute('role', 'status')
      empty.hidden = true
      input.addEventListener('input', () => {
        place.hidden = !'москва'.includes(input.value.trim().toLocaleLowerCase('ru'))
        empty.hidden = !place.hidden
      })
      const content = el('div', 'mn-city-content')
      cityLocation = el('div', 'mn-location mn-location--city')
      locationControls(cityLocation, 'city')
      content.append(head, label, cityLocation, place, empty)
      cityPage.replaceChildren(content)
      cityPage.showModal()
      head.querySelector('button').focus({preventScroll: true})
    }
    cityPage.addEventListener('cancel', event => { event.preventDefault(); changeCity(false) })
    cityPage.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        changeCity(false)
      }
    })
    dialog.addEventListener('cancel', event => { event.preventDefault(); toggleMap(false) })
    dialog.addEventListener('keydown', event => { if (event.key === 'Tab') syncPinFocus() }, true)

    function card(p, small) {
      const btn = button(small ? 'mn-small-card' : 'mn-row')
      btn.id = (small ? 'market-map-card-' : 'market-map-row-') + p.id
      btn.addEventListener('click', () => openOffer(p, btn))
      const copy = el('span', 'mn-card-copy')
      copy.append(el('span', 'mn-offer-title', p.title || p.benefit))
      const sub = (small && fromOrigin() ? distanceText(p.distance) + ' · ' : '') + p.brand
      copy.append(el('span', 'mn-offer-brand', sub))
      if (fromOrigin() && !small) {
        const d = el('span', 'mn-distance')
        d.append(icon('pin', 14), distanceText(p.distance))
        copy.append(d)
      }
      btn.append(brandStamp(p, p.logo || p.image), copy)
      return btn
    }
    function makeWorld() {
      const plane = el('div', 'mn-world')
      const base = el('img', 'mn-basemap')
      base.alt = ''
      base.draggable = false
      function report(failed) {
        if (disposed || (plane !== miniWorld && plane !== world)) return
        mapFailed = failed
        for (const viewport of [stage, miniStage]) {
          if (viewport) viewport.dataset.mapError = String(failed)
        }
        schedulePinFocus()
      }
      base.addEventListener('load', () => report(false))
      base.addEventListener('error', () => report(true))
      base.src = String(opts.assetBase || '').replace(/\/$/, '') + '/district-map.svg'
      plane.append(base)
      return plane
    }
    function mapFallback() {
      const notice = el('div', 'mn-map-fallback')
      const message = el('span', '', 'Не удалось загрузить карту')
      message.setAttribute('role', 'status')
      const retry = button('mn-retry', 'Повторить', () => {
        for (const plane of [miniWorld, world]) {
          const image = plane?.querySelector('.mn-basemap')
          if (image) image.setAttribute('src', image.src)
        }
      })
      notice.append(message, retry)
      return notice
    }
    function drawPoints(plane, items, mini) {
      plane.querySelectorAll('.mn-pin,.mn-dot,.mn-center').forEach(n => n.remove())
      if (fromOrigin()) {
        const center = el('span', 'mn-center')
        center.title = opts.position ? 'Ваше местоположение' : 'Центр Хамовников'
        center.setAttribute('role', 'img')
        center.setAttribute('aria-label', center.title)
        if (opts.position) {
          const point = mapPoint(opts.position)
          placePoint(center, point)
        }
        plane.append(center)
      }
      items.forEach(p => {
        const point = mini ? el('span', 'mn-dot') : button('mn-pin')
        placePoint(point, p)
        if (!mini) {
          point.tabIndex = -1
          point.append(brandStamp(p, p.logo || p.image))
          point.id = 'market-map-pin-' + p.id
          point.setAttribute('aria-label', p.brand + ' — ' + (p.title || p.benefit))
          point.title = p.brand + ' · ' + (p.title || p.benefit)
          point.dataset.selected = String(state.selectedId === p.id)
          point.addEventListener('click', () => openOffer(p, point))
        }
        plane.append(point)
      })
      if (!mini) schedulePinFocus()
    }
    function placePoint(element, {x, y}) {
      element.style.setProperty('--mn-x', x / mapWidth * 100 + '%')
      element.style.setProperty('--mn-y', y / mapHeight * 100 + '%')
    }
    function removeProvider(slot) {
      if (!slot.host) return
      const viewport = slot.host.parentElement
      if (viewport) delete viewport.dataset.provider
      slot.ready = false
      slot.instance?.destroy()
      slot.host.remove()
      slot.host = slot.instance = undefined
    }
    function updateProvider(slot, viewport, items) {
      if (!opts.mountYandex || providerFailed) return
      const mini = slot === miniMap
      if (outsideDemo() || (!mini && !dialog.open)) {
        removeProvider(slot)
        return
      }
      const center = opts.position || {latitude:mapLatitude, longitude:mapLongitude}
      const settings = {
        interactive: !mini,
        points: items.map(p=>({key:p.id, label:p.brand + ' — ' + (p.title || p.benefit), brand:p.brand,
          image:mini ? undefined : p.logo || p.image, ...geographicPoint(p)})),
        camera: (!mini && state.providerCamera) || {center, zoom:mini ? 15 : 16},
        userPosition: opts.position || (opts.fromCenter ? center : null),
        userLabel: opts.position ? 'Ваше местоположение' : 'Центр Хамовников',
        onSelect(key) {
          if (mini) { toggleMap(true); return }
          const place = items.find(p=>p.id === key)
          const trigger = slot.host?.querySelector('[data-yandex-offer-key="' + CSS.escape(key) + '"]')
          if (!place || !trigger) return
          trigger.id = 'market-yandex-pin-' + key
          openOffer(place, trigger)
        },
        onReady() {
          if (disposed || !slot.host?.isConnected) return
          slot.ready = true
          slot.host.inert = false
          viewport.dataset.provider = 'yandex'
          if (!mini) {
            zoomOut.disabled = zoomIn.disabled = false
            syncPinFocus()
            if (restoreProviderPin && focus(state.lastControl)) restoreProviderPin = false
          }
        },
        onError() {
          if (disposed) return
          providerFailed = true
          removeProvider(miniMap)
          removeProvider(fullMap)
          transform()
        },
      }
      if (slot.instance) { slot.instance.update(settings); return }
      slot.host = el('div', 'mn-yandex-host')
      slot.host.inert = true
      viewport.prepend(slot.host)
      slot.instance = opts.mountYandex(slot.host, settings)
    }
    function miniView(items) {
      const heading = el('div', 'mn-mini-head')
      heading.append(el('h2', '', 'рядом с вами'))
      const actions = el('div', 'mn-location mn-location--mini')
      miniCityButton = cityButton('mn-mini-city')
      locationControls(actions, 'mini')
      actions.prepend(miniCityButton)
      heading.append(actions)
      if (!miniStage) {
        miniStage = el('div', 'mn-mini-stage')
        miniWorld = makeWorld()
        miniStage.append(miniWorld)
        section.append(heading, miniStage)
      } else {
        section.firstElementChild.replaceWith(heading)
        Array.from(miniStage.children).forEach(node=>{
          if (node !== miniWorld && node !== miniMap.host) node.remove()
        })
      }
      miniStage.dataset.mapError = String(mapFailed)
      miniStage.dataset.outside = String(!!outsideDemo())
      drawPoints(miniWorld, items, true)
      miniOpenButton = button('mn-mini-open', undefined, () => toggleMap(true))
      miniOpenButton.setAttribute('aria-label', 'Открыть карту предложений')
      miniOpenButton.setAttribute('aria-haspopup', 'dialog')
      const rail = el('div', 'mn-mini-rail')
      rail.setAttribute('aria-label', 'Предложения рядом')
      rail.addEventListener('scroll', () => { state.miniScroll = rail.scrollLeft }, {passive: true})
      items.slice(0, 6).forEach(p => rail.append(card(p, true)))
      miniStage.append(miniOpenButton)
      if (outsideDemo()) miniStage.append(el('p', 'mn-mini-empty', 'Сейчас демо показывает предложения только в Хамовниках.'))
      else miniStage.append(el('span', 'mn-note', opts.position ? 'Демо-точки · расстояние по прямой' : 'Хамовники, демо'), rail, mapFallback(), attribution())
      updateProvider(miniMap, miniStage, items)
      rail.scrollLeft = state.miniScroll
    }

    function transform() {
      if (!stage || !world || !dialog.open) return
      stage.style.setProperty('--mn-sheet-cover', Math.max(0, stage.getBoundingClientRect().bottom-sheet.getBoundingClientRect().top) + 'px')
      const width = Math.max(1360, stage.clientWidth * 1.5, stage.clientHeight * 1.36 * 1.3)
      const height = width * 1000 / 1360
      const scale = state.zoom
      const maxX = Math.max(0, (width * scale - stage.clientWidth) / 2)
      const maxY = Math.max(0, (height * scale - stage.clientHeight) / 2)
      if (recenter && opts.position && !outsideDemo()) {
        const point = mapPoint(opts.position)
        state.panX = (0.5 - point.x / mapWidth) * width * scale
        const availableHeight = sheet.getBoundingClientRect().top - stage.getBoundingClientRect().top
        const bias = availableHeight > 100 && availableHeight < stage.clientHeight ? (availableHeight - stage.clientHeight) * 0.4 : 0
        state.panY = (0.5 - point.y / mapHeight) * height * scale + bias
        recenter = false
      }
      state.panX = bounds(state.panX, -maxX, maxX)
      state.panY = bounds(state.panY, -maxY, maxY)
      world.style.width = width + 'px'
      world.style.height = height + 'px'
      world.style.setProperty('--mn-inverse', String(1 / scale))
      world.style.transform = 'translate(-50%, -50%) translate(' + state.panX + 'px,' + state.panY + 'px) scale(' + scale + ')'
      zoomIn.disabled = !fullMap.ready && scale >= 4
      zoomOut.disabled = !fullMap.ready && scale <= 0.85
      schedulePinFocus()
    }
    function zoom(value, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
      const scale = bounds(value, 0.85, 4)
      const ratio = scale / state.zoom
      state.panX = (state.panX - x + stage.clientWidth / 2) * ratio + x - stage.clientWidth / 2
      state.panY = (state.panY - y + stage.clientHeight / 2) * ratio + y - stage.clientHeight / 2
      state.zoom = scale
      transform()
    }
    function moveProvider(dx, dy, deltaZoom) {
      const camera = fullMap.ready && fullMap.instance.getCamera()
      if (!camera) return false
      const step = 360 / (256 * 2 ** camera.zoom)
      const longitude = camera.center.longitude - dx * step
      const latitude = Math.atan(Math.sinh((mercator(camera.center.latitude) + dy * step) * radians)) / radians
      state.providerCamera = {center:{latitude,longitude},zoom:bounds(camera.zoom+deltaZoom, 2, 19)}
      updateProvider(fullMap, stage, filtered(places()))
      return true
    }
    function gestures() {
      const pointers = new Map()
      let dragged = false, suppressedUntil = 0
      stage.addEventListener('pointerdown', e => {
        if (fullMap.ready || mapFailed || e.button !== 0 || !e.isPrimary && e.pointerType === 'mouse') return
        if (!pointers.size) dragged = false
        pointers.set(e.pointerId, {x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY})
      })
      stage.addEventListener('pointermove', e => {
        const prev = pointers.get(e.pointerId)
        if (!prev) return
        if (!dragged && pointers.size < 2 && Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) < 5) return
        dragged = true
        stage.setPointerCapture(e.pointerId)
        const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)?.[1]
        if (other) {
          const oldDistance = Math.hypot(other.x - prev.x, other.y - prev.y)
          const nextDistance = Math.hypot(other.x - e.clientX, other.y - e.clientY)
          if (oldDistance > 1) {
            const rect = stage.getBoundingClientRect()
            zoom(state.zoom * nextDistance / oldDistance, (other.x + prev.x) / 2 - rect.left, (other.y + prev.y) / 2 - rect.top)
          }
        }
        state.panX += (e.clientX - prev.x) / (other ? 2 : 1)
        state.panY += (e.clientY - prev.y) / (other ? 2 : 1)
        prev.x = e.clientX
        prev.y = e.clientY
        transform()
      })
      function end(e) {
        if (!pointers.delete(e.pointerId)) return
        if (dragged) suppressedUntil = performance.now() + 180
        if (!pointers.size && dragged) publish()
      }
      stage.addEventListener('pointerup', end)
      stage.addEventListener('pointercancel', end)
      stage.addEventListener('pointerleave', e => { if (!stage.hasPointerCapture(e.pointerId)) end(e) })
      stage.addEventListener('click', e => {
        if (e.detail && performance.now() < suppressedUntil) { e.preventDefault(); e.stopPropagation() }
      }, true)
      stage.addEventListener('wheel', e => {
        if (fullMap.ready) return
        e.preventDefault()
        const rect = stage.getBoundingClientRect()
        zoom(state.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - rect.left, e.clientY - rect.top)
        publish()
      }, {passive: false})
      stage.addEventListener('keydown', e => {
        if (e.target !== stage) return
        const steps = {ArrowLeft: [60,0], ArrowRight: [-60,0], ArrowUp: [0,60], ArrowDown: [0,-60]}
        if (Object.hasOwn(steps, e.key)) {
          const [dx,dy] = steps[e.key]
          if (!moveProvider(dx,dy,0)) { state.panX += dx; state.panY += dy }
        } else if (['+', '=', '-'].includes(e.key)) {
          if (!moveProvider(0,0,e.key === '-' ? -1 : 1)) zoom(state.zoom * (e.key === '-' ? 0.8 : 1.25))
        }
        else return
        e.preventDefault()
        transform()
        publish()
      })
    }
    function setSheet(open) {
      state.sheetOpen = open
      sheet.dataset.open = String(open)
      handle.setAttribute('aria-expanded', String(open))
      list.inert = !open
      publish()
    }
    function makeFull() {
      stage = el('div', 'mn-stage')
      stage.dataset.mapError = String(mapFailed)
      stage.tabIndex = 0
      stage.setAttribute('role', 'group')
      stage.setAttribute('aria-label', 'Схема Хамовников. Стрелки перемещают карту, плюс и минус меняют масштаб.')
      world = makeWorld()
      stage.append(world, mapFallback())
      gestures()
      back = iconButton('mn-back mn-circle', 'Назад к витрине', 'back', () => toggleMap(false))
      city = cityButton('mn-city-top')
      const zoomBox = el('div', 'mn-zoom')
      zoomIn = iconButton('mn-zoom-control', 'Увеличить масштаб', 'plus', () => { if (!moveProvider(0,0,1)) zoom(state.zoom * 1.25); publish() })
      zoomOut = iconButton('mn-zoom-control', 'Уменьшить масштаб', 'minus', () => { if (!moveProvider(0,0,-1)) zoom(state.zoom / 1.25); publish() })
      zoomBox.append(zoomIn, zoomOut)
      sheet = el('section', 'mn-sheet')
      sheet.setAttribute('aria-label', 'Предложения на карте')
      handle = button('mn-handle')
      handle.setAttribute('aria-expanded', String(state.sheetOpen))
      const grip = el('span', 'mn-grip')
      grip.setAttribute('aria-hidden', 'true')
      const caption = el('span', 'mn-caption')
      caption.append(el('span', 'mn-title', 'рядом с вами'), el('span', 'mn-area', 'Хамовники, демо'))
      handle.append(grip, caption)
      let startY, swiped = false
      handle.addEventListener('pointerdown', e => { startY = e.clientY; swiped = false; handle.setPointerCapture(e.pointerId) })
      handle.addEventListener('pointercancel', () => { startY = undefined })
      handle.addEventListener('pointerup', e => {
        if (startY !== undefined && Math.abs(e.clientY - startY) > 30) {
          setSheet(e.clientY < startY)
          swiped = true
        }
        startY = undefined
      })
      handle.addEventListener('click', () => { if (!swiped) setSheet(!state.sheetOpen); swiped = false })
      filters = el('div', 'mn-filters')
      filters.setAttribute('role', 'group')
      filters.setAttribute('aria-label', 'Фильтры карты')
      list = el('div', 'mn-results')
      list.setAttribute('role', 'region')
      list.setAttribute('aria-label', 'Предложения на схеме')
      list.addEventListener('scroll', () => { state.listScroll = list.scrollTop }, {passive: true})
      filters.addEventListener('scroll', () => { state.chipsScroll = filters.scrollLeft }, {passive: true})
      status = el('p', 'mn-sr')
      status.setAttribute('role', 'status')
      sheet.append(handle, filters, list, status)
      fullLocation = el('div', 'mn-location mn-location--map')
      dialog.append(stage, back, city, zoomBox, fullLocation, sheet, attribution())
    }
    function chip(label, key, active, onClick) {
      const b = button('mn-chip', label, onClick)
      b.dataset.filter = key
      b.setAttribute('aria-pressed', String(active))
      return b
    }
    function renderResults(items) {
      const filterKey = filters.contains(document.activeElement) ? document.activeElement.dataset.filter : ''
      const all = filtered(items)
      const cats = new Set(items.map(p => p.group).filter(Boolean))
      if (state.group) cats.add(state.group)
      const chips = document.createDocumentFragment()
      function selectGroup(group) {
        state.group = group
        state.listScroll = 0
        renderResults(items)
        publish()
      }
      chips.append(chip('все', 'all', !state.group && !opts.radius, () => {
        selectGroup('')
        if (opts.radius) opts.onAreaChange(opts.fromCenter, 0)
      }))
      const origin = chip('От центра Хамовников', 'center', !!opts.fromCenter, () => {
        state.listScroll = 0
        opts.onAreaChange(!opts.fromCenter, 0)
      })
      origin.classList.add('mn-origin')
      if (fromOrigin()) {
        for (const [r, label] of [[500, 'до 500 м'], [1000, 'до 1 км'], [3000, 'до 3 км']]) {
          chips.append(chip(label, String(r), opts.radius === r, () => {
            state.listScroll = 0
            opts.onAreaChange(opts.fromCenter, opts.radius === r ? 0 : r)
          }))
        }
      }
      for (const key of Object.keys(groupLabels).filter(key => cats.has(key))) {
        chips.append(chip(groupLabels[key], key, state.group === key, () => selectGroup(state.group === key ? '' : key)))
      }
      chips.append(origin)
      filters.replaceChildren(chips)
      const rows = document.createDocumentFragment()
      if (opts.error) {
        rows.append(el('p', 'mn-empty', 'Не удалось загрузить предложения'))
        if (opts.onRetry) rows.append(button('mn-more', 'Повторить', opts.onRetry))
      } else {
        for (const p of all) rows.append(card(p, false))
        if (opts.loading) rows.append(el('p', 'mn-empty', 'Загружаем предложения…'))
        else if (!all.length) rows.append(el('p', 'mn-empty', outsideDemo()
          ? 'Рядом с вами нет предложений в демо. Вы можете посмотреть Хамовники.'
          : opts.radius ? 'В этом радиусе подходящих мест нет' : 'По текущим фильтрам рядом нет предложений'))
        if (opts.hasMore && opts.onMore && !opts.loading) rows.append(button('mn-more', 'Показать ещё', opts.onMore))
      }
      const listScroll = state.listScroll, chipsScroll = state.chipsScroll
      list.replaceChildren(rows)
      list.scrollTop = listScroll
      filters.scrollLeft = chipsScroll
      if (filterKey) [...filters.children].find(b => b.dataset.filter === filterKey)?.focus({preventScroll: true})
      drawPoints(world, opts.error ? [] : all, false)
      if (dialog.open) updateProvider(fullMap, stage, opts.error ? [] : all)
      status.textContent = opts.error ? 'Не удалось загрузить предложения' : 'Предложений на карте: ' + all.length
    }
    makeFull()
    const observer = new ResizeObserver(transform)
    observer.observe(stage)
    observer.observe(sheet)
    function update(next) {
      opts = next
      if (opts.position !== activePosition) {
        if (activePosition !== undefined) delete state.providerCamera
        recenter = !!opts.position
        if (!recenter && activePosition) {
          state.panX = 0
          state.panY = 0
          state.zoom = 1
        }
        activePosition = opts.position
      }
      const items = places()
      const input = JSON.stringify([items, opts.position, opts.geoStatus, opts.fromCenter, opts.radius, opts.open,
        opts.hasMore, opts.loading, opts.error, opts.assetBase])
      const changed = input !== lastInput
      if (changed) {
        const focusedId = host.contains(document.activeElement) && document.activeElement.id
        const wasMiniFocused = document.activeElement === miniOpenButton
        const wasCityFocused = document.activeElement === miniCityButton
        miniView(opts.error ? [] : filtered(items))
        renderResults(items)
        const outside = !!outsideDemo()
        dialog.dataset.outside = String(outside)
        stage.inert = outside
        stage.setAttribute('aria-label', opts.position
          ? 'Демонстрационная карта Хамовников и ваше местоположение. Стрелки перемещают карту, плюс и минус меняют масштаб.'
          : 'Схема Хамовников. Стрелки перемещают карту, плюс и минус меняют масштаб.')
        handle.querySelector('.mn-area').textContent = outside ? 'Вне демо-района'
          : opts.position ? 'Демо · по прямой' : 'Хамовники, демо'
        updateCityButton(city)
        locationControls(fullLocation, 'map')
        if (cityOpen && cityLocation) locationControls(cityLocation, 'city')
        lastInput = input
        if (focusedId) focus(focusedId)
        else if (wasMiniFocused) miniOpenButton.focus({preventScroll: true})
        else if (wasCityFocused) miniCityButton.focus({preventScroll: true})
      }
      if (opts.open && !dialog.open) {
        dialog.showModal()
        sheet.dataset.open = String(state.sheetOpen)
        handle.setAttribute('aria-expanded', String(state.sheetOpen))
        list.inert = !state.sheetOpen
        transform()
        updateProvider(fullMap, stage, opts.error ? [] : filtered(items))
        list.scrollTop = state.listScroll
        filters.scrollLeft = state.chipsScroll
        if (!focus(state.lastControl)) back.focus({preventScroll: true})
      } else if (!opts.open && dialog.open) {
        if (cityOpen) closeCity()
        dialog.close()
        miniOpenButton.focus({preventScroll: true})
      } else if (!opts.open && (returnFromOffer || options.initialState === next.initialState && !lastMounted)) {
        if (state.lastControl.startsWith('market-map-card-')) focus(state.lastControl)
      }
      if (!opts.open) removeProvider(fullMap)
      if (opts.open && recenter) transform()
      if (typeof opts.cityOpen === 'boolean' && opts.cityOpen !== cityOpen) {
        if (opts.cityOpen) openCity(opts.open ? city : miniCityButton)
        else closeCity()
      }
      lastMounted = true
      returnFromOffer = false
    }
    let lastMounted = false
    update(options)
    return {
      update,
      destroy() {
        disposed = true
        cancelAnimationFrame(focusFrame)
        observer.disconnect()
        removeProvider(miniMap)
        removeProvider(fullMap)
        if (cityPage.open) cityPage.close()
        if (dialog.open) dialog.close()
        section.remove()
        dialog.remove()
        cityPage.remove()
      },
    }
  }
  window.MarketNearbyMap = {mount}
})()

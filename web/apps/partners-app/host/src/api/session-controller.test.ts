import { createApi, unwrap } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import type { SessionState } from '@platform/web-session-context'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { appStore, denySection, initialAppState, type AppState } from '../store/appStore'
import { sessionStore, setSessionStatus } from '../store/sessionStore'
import { createSessionController } from './session-controller'

const profile = { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false }
const unauthorized = (code = 'invalid_session') =>
  Response.json({ code, message: 'Нет доступа' }, { status: 401 })

function setup(fetcher: typeof fetch, state: Partial<SessionState & AppState> = {}) {
  const api = createApi<paths>({ baseUrl: 'http://localhost/api', fetch: fetcher })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  appStore.setState(() => ({
    user: state.user ?? null,
    access: state.access ?? null,
    sidebarMenu: state.sidebarMenu ?? null,
  }))
  setSessionStatus(state.status ?? 'checking')
  const operations = createSessionController({
    api,
    queryClient,
    onSectionDenied: denySection,
  })
  operations.initialize()
  return { api, queryClient, store: sessionStore, operations, appStore }
}

afterEach(() => {
  appStore.setState(() => initialAppState)
  setSessionStatus('checking')
})

describe('проверка сессии', () => {
  it('подключает middleware явно и только один раз', () => {
    const api = createApi<paths>({ baseUrl: 'http://localhost/api' })
    const use = vi.spyOn(api, 'use')
    const session = createSessionController({
      api,
      queryClient: new QueryClient(),
    })

    expect(use).not.toHaveBeenCalled()
    session.initialize()
    session.initialize()
    expect(use).toHaveBeenCalledOnce()
  })

  it('R2.2 подтверждает профиль свежим запросом', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(profile))
    const { operations, store, appStore } = setup(fetcher)
    expect(appStore.get()).toEqual({ user: null, access: null, sidebarMenu: null })
    await operations.checkSession()
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({
      status: 'authenticated',
      user: { userId: '018f4ca0-f068-7762-8a00-000000000002' },
      access: null,
      sidebarMenu: null,
    })
    expect(fetcher).toHaveBeenCalledOnce()
  })

  it('R3.2 закрывает доступ при недействительной сессии', async () => {
    const { operations, store, appStore } = setup(
      vi.fn<typeof fetch>().mockResolvedValue(unauthorized()),
    )
    await expect(operations.checkSession()).rejects.toThrow()
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({ status: 'anonymous', user: null })
  })

  it('R3.3 при недоступности показывает ошибку, не подтверждая доступ', async () => {
    const { operations, store, appStore } = setup(
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('network')),
    )
    await expect(operations.checkSession()).rejects.toThrow()
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({ status: 'error', user: null })
  })

  it('R3.4 объединяет refresh и повторяет оба отклонённых запроса по одному разу', async () => {
    let profileCalls = 0
    let refreshCalls = 0
    let releaseRefresh: (() => void) | undefined
    const pending = new Promise<void>((resolve) => {
      releaseRefresh = resolve
    })
    const fetcher = vi.fn<typeof fetch>(async (request) => {
      const url = new URL((request as Request).url)
      if (url.pathname.endsWith('/refresh')) {
        refreshCalls += 1
        await pending
        return new Response(null, { status: 204 })
      }
      profileCalls += 1
      return profileCalls <= 2 ? unauthorized('access_expired') : Response.json(profile)
    })
    const { api, store, appStore } = setup(fetcher, {
      status: 'authenticated',
      user: { userId: 'user-1' },
    })
    const first = api.GET('/v1/partners/profile')
    const second = api.GET('/v1/partners/profile')
    await vi.waitFor(() => {
      expect(refreshCalls).toBe(1)
    })
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({
      status: 'refreshing',
      user: { userId: 'user-1' },
    })
    releaseRefresh?.()
    expect(unwrap(await first).userId).toBe(profile.userId)
    expect(unwrap(await second).userId).toBe(profile.userId)
    expect(profileCalls).toBe(4)
    expect(refreshCalls).toBe(1)
    expect(store.get().status).toBe('authenticated')
  })

  it('010/R6.1 закрывает только раздел, о котором сообщил сервер', async () => {
    let call = 0
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        call++ === 0
          ? Response.json(
              { code: 'operation_access_denied', message: 'Действие запрещено' },
              { status: 403 },
            )
          : Response.json(
              {
                code: 'section_access_denied',
                message: 'Нет доступа к разделу',
                details: { section: 'stats' },
              },
              { status: 403 },
            ),
      ),
    )
    const { api, appStore } = setup(fetcher, {
      status: 'authenticated',
      user: { userId: 'user-1' },
      access: {
        owner: 'user-1',
        role: 'partner-employee',
        flags: {},
        permissions: [],
        deniedSections: [],
      },
    })

    await api.GET('/v1/partners/access')
    expect(appStore.get().access?.deniedSections).toEqual([])
    await api.GET('/v1/partners/access')
    expect(appStore.get().access?.deniedSections).toEqual(['stats'])
  })

  it('R3.5 очищает данные, если refresh отклонён', async () => {
    const fetcher = vi.fn<typeof fetch>((request) =>
      Promise.resolve(
        new URL((request as Request).url).pathname.endsWith('/refresh')
          ? unauthorized()
          : unauthorized('access_expired'),
      ),
    )
    const { api, store, queryClient, appStore } = setup(fetcher, {
      status: 'authenticated',
      user: { userId: 'user-1' },
      access: {
        owner: 'user-1',
        role: 'partner-employee',
        flags: {},
        permissions: [],
        deniedSections: [],
      },
      sidebarMenu: [],
    })
    queryClient.setQueryData(['private'], { userId: 'user-1' })
    await expect(api.GET('/v1/partners/profile')).rejects.toThrow()
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({ status: 'anonymous', user: null })
    expect(appStore.get()).toEqual({ user: null, access: null, sidebarMenu: null })
    expect(queryClient.getQueryData(['private'])).toBeUndefined()
  })

  it('R3.3 сохраняет экран при сетевой ошибке refresh', async () => {
    const fetcher = vi.fn<typeof fetch>((request) => {
      if (new URL((request as Request).url).pathname.endsWith('/refresh'))
        return Promise.reject(new TypeError('network'))
      return Promise.resolve(unauthorized('access_expired'))
    })
    const { api, store, appStore } = setup(fetcher, {
      status: 'authenticated',
      user: { userId: 'user-1' },
    })
    await expect(api.GET('/v1/partners/profile')).rejects.toThrow()
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({
      status: 'error',
      user: { userId: 'user-1' },
    })
  })

  it('R3.2 не восстанавливает сессию из позднего ответа после очистки', async () => {
    let release: ((response: Response) => void) | undefined
    const fetcher = vi.fn<typeof fetch>(
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )
    const { operations, store, appStore } = setup(fetcher)
    const checking = operations.checkSession()
    await vi.waitFor(() => {
      expect(release).toBeDefined()
    })
    operations.clearSession()
    release?.(Response.json(profile))
    await expect(checking).rejects.toThrow()
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({ status: 'anonymous', user: null })
  })

  it('R3.4 не повторяет команду при потере сетевого ответа', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('network'))
    const { api } = setup(fetcher, { status: 'authenticated', user: { userId: 'user-1' } })
    await expect(
      api.POST('/v1/partners/invitations/{invitationId}', {
        params: { path: { invitationId: '00000000-0000-4000-8000-000000000001' } },
        body: { recipientEmail: 'person@example.test' },
      }),
    ).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledOnce()
  })
})

describe('повтор защищённой команды', () => {
  it('R3.4 повторяет отклонённую команду с тем же телом и ключом', async () => {
    const bodies: string[] = []
    const paths: string[] = []
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const request = input as Request
      if (request.url.endsWith('/refresh')) return new Response(null, { status: 204 })
      bodies.push(await request.text())
      paths.push(new URL(request.url).pathname)
      return bodies.length === 1
        ? unauthorized('access_expired')
        : Response.json({ invitationId: '00000000-0000-4000-8000-000000000001' }, { status: 201 })
    })
    const { api } = setup(fetcher, { status: 'authenticated', user: { userId: 'user-1' } })
    await api.POST('/v1/partners/invitations/{invitationId}', {
      params: {
        path: { invitationId: '00000000-0000-4000-8000-000000000001' },
      },
      body: { recipientEmail: 'person@example.test' },
    })
    expect(bodies).toHaveLength(2)
    expect(bodies[0]).toBe(bodies[1])
    expect(paths).toEqual([
      '/api/v1/partners/invitations/00000000-0000-4000-8000-000000000001',
      '/api/v1/partners/invitations/00000000-0000-4000-8000-000000000001',
    ])
  })
})

describe('разделение поколений сессии', () => {
  it('R3.2 не возвращает поздний результат повторённой команды после очистки', async () => {
    let calls = 0
    let release: ((value: Response) => void) | undefined
    const fetcher = vi.fn<typeof fetch>((input) => {
      const request = input as Request
      if (request.url.endsWith('/refresh'))
        return Promise.resolve(new Response(null, { status: 204 }))
      calls += 1
      if (calls === 1) return Promise.resolve(unauthorized('access_expired'))
      return new Promise((resolve) => {
        release = resolve
      })
    })
    const { api, operations, store, appStore } = setup(fetcher, {
      status: 'authenticated',
      user: { userId: 'user-1' },
    })
    const response = api.GET('/v1/partners/profile')
    await vi.waitFor(() => {
      expect(release).toBeDefined()
    })
    operations.clearSession()
    release?.(Response.json(profile))
    await expect(response).rejects.toMatchObject({ name: 'AbortError' })
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({ status: 'anonymous', user: null })
  })

  it('R2.2 новая проверка не ожидает незавершённый запрос прежней сессии', async () => {
    let oldResponse: ((value: Response) => void) | undefined
    let calls = 0
    const fetcher = vi.fn<typeof fetch>(() => {
      calls += 1
      return calls === 1
        ? new Promise((resolve) => {
            oldResponse = resolve
          })
        : Promise.resolve(Response.json(profile))
    })
    const { operations, store, appStore } = setup(fetcher)
    const oldCheck = operations.checkSession()
    await vi.waitFor(() => {
      expect(oldResponse).toBeDefined()
    })
    operations.clearSession()
    await operations.checkSession()
    oldResponse?.(Response.json(profile))
    await expect(oldCheck).rejects.toThrow()
    expect({ ...store.get(), ...appStore.get() }).toMatchObject({
      status: 'authenticated',
      user: { userId: profile.userId },
    })
  })
})

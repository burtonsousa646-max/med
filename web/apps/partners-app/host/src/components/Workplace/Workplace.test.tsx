import { act, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { LayoutStoryRouter } from '../../../test/fixtures/LayoutStoryRouter'
import type { AppAccess } from '../../modules/sections'
import type * as SectionsModule from '../../modules/sections'
import { appStore, initialAppState } from '../../store/appStore'
import { Workplace } from './Workplace'

const { loadSection } = vi.hoisted(() => ({ loadSection: vi.fn() }))

vi.mock('../../modules/sections', async (importOriginal) => {
  const original = await importOriginal<typeof SectionsModule>()

  return {
    ...original,
    findSection: (path: string) => {
      const section = original.findSection(path)
      if (section?.id === 'stats')
        return { ...section, permission: 'fixture.section', load: loadSection }
      return section
    },
  }
})

afterEach(() => {
  appStore.setState(() => initialAppState)
  vi.resetAllMocks()
})

it('загружает разрешённый раздел и заменяет его заглушкой при отзыве доступа', async () => {
  const access: AppAccess = {
    owner: 'user',
    role: 'partner-employee',
    permissions: ['fixture.section'],
    flags: { 'app.section.stats': true },
    deniedSections: [],
  }

  loadSection.mockResolvedValue({ default: () => <p>Модуль статистики</p> })
  render(<LayoutStoryRouter root={Workplace} path="/stats" />)

  const workplace = within(await screen.findByRole('main', { name: 'Содержимое' }))
  expect(workplace.getByRole('heading', { name: 'Нет доступа к разделу' })).toBeInTheDocument()
  expect(loadSection).not.toHaveBeenCalled()

  act(() => {
    appStore.setState((state) => ({ ...state, access }))
  })

  expect(await workplace.findByText('Модуль статистики')).toBeInTheDocument()
  expect(loadSection).toHaveBeenCalledTimes(1)

  act(() => {
    appStore.setState((state) => ({ ...state, access: { ...access, deniedSections: ['stats'] } }))
  })

  expect(workplace.getByRole('heading', { name: 'Нет доступа к разделу' })).toBeInTheDocument()
  expect(workplace.queryByText('Модуль статистики')).not.toBeInTheDocument()
})

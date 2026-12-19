import { globalStyle, style } from '@vanilla-extract/css'
import { wideScreen } from '../../model/layout-breakpoint'

globalStyle('body', { margin: 0 })

export const shell = style({
  height: '100dvh',
  boxSizing: 'border-box',
  overflow: 'hidden',
  background: 'var(--color-background-primary)',
  color: 'var(--color-text-primary)',
  padding: 'var(--space-200)',
  '@media': { [wideScreen]: { padding: 'var(--space-300)' } },
})
export const mainColumn = style({ minWidth: 0, minHeight: 0 })

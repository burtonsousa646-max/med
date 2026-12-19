import { style } from '@vanilla-extract/css'
import { wideScreen } from '../../../model/layout-breakpoint'

export const content = style({ minHeight: 0 })
export const desktop = style([
  content,
  {
    display: 'none !important',
    boxSizing: 'border-box',
    width: 'calc(var(--size-2400) * 2.35)',
    overflowY: 'auto',
    overflowX: 'hidden',
    padding: 'var(--space-600) 24px',
    background: 'var(--color-background-secondary)',
    borderRadius: 'var(--radius-800)',
    border: 'var(--border-25) solid var(--color-border-secondary)',
    '@media': { [wideScreen]: { display: 'flex !important' } },
  },
])
export const navigation = style({ width: '100%' })
export const divider = style({ width: '100%', alignSelf: 'stretch', flexShrink: 0 })
export const collapsed = style([
  desktop,
  {
    width: 'max-content',
    alignItems: 'center',
    padding: '12px 12px var(--space-600)',
  },
])
export const additional = style({
  marginBlockStart: 'auto',
  paddingBlockStart: 'var(--space-400)',
  borderBlockStart: 'var(--border-25) solid var(--color-border-secondary)',
})

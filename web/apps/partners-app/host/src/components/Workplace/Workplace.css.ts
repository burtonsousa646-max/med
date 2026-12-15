import { style } from '@vanilla-extract/css'
import { wideScreen } from '../../model/layout-breakpoint'

export const workplace = style({
  minWidth: 0,
  minHeight: 0,
  flex: '1 1 auto',
  overflow: 'auto',
  padding: 'var(--space-200)',
  '@media': { [wideScreen]: { padding: 'var(--space-400)' } },
})

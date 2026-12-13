import { style } from '@vanilla-extract/css'

export const placeholder = style({
  minHeight: '100dvh',
  boxSizing: 'border-box',
  background: 'var(--color-background-primary)',
  color: 'var(--color-text-primary)',
  padding: 'var(--space-400)',
})

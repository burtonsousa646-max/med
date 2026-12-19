import { style } from '@vanilla-extract/css'

export const drawer = style({
  position: 'fixed',
  inset: '0 0 0 auto',
  margin: 0,
  boxSizing: 'border-box',
  width: 'min(100%, 400px)',
  maxWidth: 'none',
  maxHeight: 'none',
  height: '100dvh',
  padding: 'var(--space-400)',
  background: 'var(--color-background-secondary)',
  color: 'var(--color-text-primary)',
  border: 'var(--border-25) solid var(--color-border-secondary)',
  borderRadius: 'var(--radius-800)',
  selectors: {
    '&::backdrop': { background: 'var(--color-background-overlay-invert)' },
  },
})

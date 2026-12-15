import { style } from '@vanilla-extract/css'

export const item = style({
  boxSizing: 'border-box',
  width: '100%',
  minHeight: 40,
  padding: '10px 16px',
  borderRadius: 'var(--radius-infinite)',
  color: 'var(--color-text-primary)',
  textDecoration: 'none',
  backgroundColor: 'transparent',
  selectors: {
    '&:hover': { backgroundColor: 'var(--color-background-tertiary)' },
    '&:focus-visible': { outline: '2px solid var(--color-brand-primary)', outlineOffset: 2 },
  },
})

export const collapsed = style({ width: 40, padding: 10 })

export const active = style({
  backgroundColor: 'var(--color-background-primary-invert)',
  selectors: {
    '&:hover': { backgroundColor: 'var(--color-background-primary-invert)' },
  },
})

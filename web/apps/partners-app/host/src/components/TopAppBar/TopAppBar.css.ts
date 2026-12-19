import { style } from '@vanilla-extract/css'

export const top = style({
  background: 'var(--color-background-secondary)',
  color: 'var(--color-text-primary)',
  borderRadius: 'var(--radius-infinite)',
  border: 'var(--border-25) solid var(--color-border-secondary)',
  minHeight: 'var(--size-1400)',
  padding: '8px 16px',
  flexShrink: 0,
})
export const expandIcon = style({ transform: 'rotate(180deg)' })
export const actions = style({ marginLeft: 'auto', flexShrink: 0 })

import { style } from '@vanilla-extract/css'
export const page = style({
  minHeight: '100vh',
  padding: 16,
  background: 'var(--color-background-secondary, #f1f2f4)',
})
export const panel = style({
  minHeight: 'calc(100vh - 32px)',
  background: 'var(--color-background-primary, white)',
  borderRadius: 32,
  padding: 40,
  '@media': { 'screen and (max-width: 600px)': { padding: 20, borderRadius: 20 } },
})
export const content = style({
  padding: '48px 0',
})

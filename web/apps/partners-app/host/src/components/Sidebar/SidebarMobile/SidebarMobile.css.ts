import { keyframes, style } from '@vanilla-extract/css'

const slide = keyframes({
  from: { transform: 'translateX(-100%)' },
  to: { transform: 'translateX(0)' },
})
export const drawer = style({
  background: 'var(--color-background-secondary)',
  color: 'var(--color-text-primary)',
  borderRadius: 'var(--radius-800)',
  border: 'var(--border-25) solid var(--color-border-secondary)',
  position: 'fixed',
  inset: '0 auto 0 0',
  boxSizing: 'border-box',
  margin: 0,
  width: 'min(100%, calc(var(--size-2400) * 3))',
  maxWidth: 'none',
  maxHeight: 'none',
  height: '100dvh',
  overflowY: 'auto',
  padding: 'var(--space-400)',
  selectors: {
    '&:not([open])': { display: 'none !important' },
    '&[open]': { animation: `${slide} 180ms ease-out` },
    '&::backdrop': { background: 'var(--color-background-overlay-invert)' },
  },
  '@media': { '(prefers-reduced-motion: reduce)': { animationDuration: '0ms !important' } },
})

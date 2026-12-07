import { globalStyle, style } from '@vanilla-extract/css'

export const title = style({})

globalStyle(`${title} h1`, {
  '@media': {
    'screen and (max-width: 767px)': {
      fontSize: 28,
      lineHeight: '34px',
    },
  },
})

export const root = style({
  width: '100%',
  maxWidth: 440,
})
export const progress = style({ listStyle: 'none', padding: 0, margin: 0 })
export const step = style({
  width: 28,
  height: 4,
  borderRadius: 4,
  background: 'var(--color-content-tertiary, #dfe3ea)',
})
export const active = style({ background: 'var(--color-content-primary, #252e40)' })

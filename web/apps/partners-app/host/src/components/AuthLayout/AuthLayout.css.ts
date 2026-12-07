import { globalStyle, style } from '@vanilla-extract/css'

globalStyle('body', { margin: 0 })

export const page = style({
  height: '100dvh',
  boxSizing: 'border-box',
  overflow: 'hidden',
  padding: 16,
  background: '#f0f2f4',
  '@media': {
    'screen and (max-width: 900px)': {
      height: 'auto',
      minHeight: '100dvh',
      overflow: 'visible',
      padding: 0,
      background: '#fff',
    },
  },
})
export const panel = style({
  flex: '1 1 0',
  minWidth: 0,
  boxSizing: 'border-box',
  height: '100%',
  minHeight: 0,
  overflowY: 'auto',
  background: '#fff',
  borderRadius: 32,
  padding: 40,
  '@media': {
    'screen and (max-width: 900px)': {
      height: 'auto',
      minHeight: '100dvh',
      overflowY: 'visible',
      padding: '16px 24px',
      borderRadius: 0,
    },
  },
})
export const content = style({ padding: '48px 0' })

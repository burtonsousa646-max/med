import { style } from '@vanilla-extract/css'

export const aside = style({
  flex: '1.1 1 0',
  minWidth: 0,
  boxSizing: 'border-box',
  height: '100%',
  minHeight: 0,
  overflowY: 'auto',
  borderRadius: 32,
  background: 'linear-gradient(135deg, #d7eaff 0%, #e9def9 55%, #c9f6e4 100%)',
  padding: 40,
  '@media': { 'screen and (max-width: 900px)': { display: 'none !important' } },
})
export const inner = style({ width: '100%', maxWidth: 520, margin: '0 auto' })
export const card = style({
  background: '#fff',
  borderRadius: 24,
  overflow: 'hidden',
  boxShadow: '0 25px 70px rgba(36, 45, 63, .16)',
})
export const cardHeader = style({ minHeight: 42, padding: '0 24px' })
export const map = style({ display: 'block', width: '100%', aspectRatio: '520 / 328' })
export const cardFooter = style({
  padding: '24px 28px',
})
export const benefits = style({
  listStyle: 'none',
  padding: 0,
  margin: '28px 0 0',
})

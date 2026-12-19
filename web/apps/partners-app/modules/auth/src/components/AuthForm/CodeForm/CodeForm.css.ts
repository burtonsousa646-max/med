import { globalStyle, style } from '@vanilla-extract/css'

export const codeInput = style({ width: '100%' })

globalStyle(`${codeInput} > ul`, { justifyContent: 'center' })

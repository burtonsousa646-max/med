import { style } from '@vanilla-extract/css'

export const button = style({
  backgroundColor: 'transparent !important',
  transform: 'none !important',
  selectors: {
    '&::after': {
      background: 'transparent !important',
    },
    '&:hover:not(:disabled):not([data-disabled="true"])': {
      backgroundColor:
        'var(--menu-button-hover-background, var(--button-bg-color-action)) !important',
      transform: 'none !important',
    },
    '&:focus-visible': {
      transform: 'none !important',
    },
  },
})

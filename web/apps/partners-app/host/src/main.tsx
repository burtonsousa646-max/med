import '@carnica/themes/styles/light-theme.pcss'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AppProviders } from './providers/AppProviders'
import { initializeSession } from './session'

const root = document.getElementById('root')
if (!root) throw new Error('Не найден корневой элемент приложения')

initializeSession()

createRoot(root).render(
  <StrictMode>
    <AppProviders />
  </StrictMode>,
)

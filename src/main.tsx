import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { CloudGate } from './components/CloudGate'
import { registerSW } from 'virtual:pwa-register'
import './styles.css'

registerSW({ immediate: true })

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Chýba koreňový element aplikácie.')
}

createRoot(rootElement).render(
  <StrictMode>
    <CloudGate><App /></CloudGate>
  </StrictMode>,
)


import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { installTouchSupport } from './touch'

// Phones / tablets: finger drag = drag & drop, press-and-hold = right click (see touch.js)
installTouchSupport()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

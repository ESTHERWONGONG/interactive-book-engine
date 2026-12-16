import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import Offline from './reader/Offline.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Offline />
  </StrictMode>,
)

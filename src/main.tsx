import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Self-hosted display typeface (DESIGN.md §2) — no runtime font CDN, the
// app is fully client-side. 600 is the regular weight, 800 the display weight;
// 400/700 cover any not-yet-restyled surfaces.
import '@fontsource/bricolage-grotesque/latin-400.css'
import '@fontsource/bricolage-grotesque/latin-600.css'
import '@fontsource/bricolage-grotesque/latin-700.css'
import '@fontsource/bricolage-grotesque/latin-800.css'
import './index.css'
import App from './app/App.tsx'
import { startServiceWorker } from './shared/pwa'

// The browser has the only copy of the user's stats and pieces (DESIGN.md §5),
// and best-effort storage can be evicted under disk pressure. Ask for persistent
// storage; Chrome grants it silently for installed or well-used sites, and a
// refusal changes nothing.
void navigator.storage?.persist?.().catch(() => false)

startServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// The service worker (DESIGN.md §5). A new version downloads in the
// background and waits; Home offers a reload once it's ready (§2), and
// closing every window of the app still lets it take over on its own.

import { useEffect } from 'react'
import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { registerSW } from 'virtual:pwa-register'

// `reloadDue`: another window switched versions, and this one still runs the
// old code. It keeps going — nothing may cut a session off — and reloads the
// next time it is on Home.
export const updateStore = createStore(() => ({
  ready: false,
  reloadDue: false,
}))
let applyUpdate = () => {}
let asked = false

export function startServiceWorker(): void {
  const update = registerSW({
    onNeedRefresh: () => updateStore.setState({ ready: true }),
    // Every open window hears that the new version took over.
    onNeedReload: () => {
      if (asked) window.location.reload()
      else updateStore.setState({ reloadDue: true })
    },
    onRegisteredSW: (_url, registration) => {
      if (!registration) return
      // iOS resumes an installed app rather than relaunching it, so a
      // launch-time check alone would rarely see a new version.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return
        registration.update().catch(() => {})
      })
    },
  })
  applyUpdate = () => void update(true)
}

export const useUpdateReady = () => useStore(updateStore, (s) => s.ready)

// Activates the waiting version and reloads into it.
export function reloadToUpdate(): void {
  asked = true
  applyUpdate()
}

// Home's: finishes the update another window started. Home is up only while no
// session is.
export function useReloadWhenDue(): void {
  const due = useStore(updateStore, (s) => s.reloadDue)
  useEffect(() => {
    if (due) window.location.reload()
  }, [due])
}

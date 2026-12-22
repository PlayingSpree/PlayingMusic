import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Options {
  onNeedRefresh(): void
  onNeedReload(): void
}
let options: Options
const activate = vi.fn()
vi.mock('virtual:pwa-register', () => ({
  registerSW: (given: Options) => {
    options = given
    return activate
  },
}))

const reload = vi.fn()

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubGlobal('window', { location: { reload } })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

async function open() {
  const pwa = await import('./pwa')
  pwa.startServiceWorker()
  options.onNeedRefresh()
  return pwa
}

// What the service worker does once a new version takes over: it tells every
// open window, not just the one that asked for it.
describe('a new version taking over', () => {
  it('reloads the window that asked for it', async () => {
    const pwa = await open()
    pwa.reloadToUpdate()
    expect(activate).toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
    options.onNeedReload()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('leaves another window until it is back on Home', async () => {
    const pwa = await open()
    expect(pwa.updateStore.getState().reloadDue).toBe(false)
    options.onNeedReload()
    expect(reload).not.toHaveBeenCalled()
    expect(pwa.updateStore.getState().reloadDue).toBe(true)
  })
})

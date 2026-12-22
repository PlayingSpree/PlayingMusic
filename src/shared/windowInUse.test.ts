import { describe, expect, it } from 'vitest'
import { createWindowInUse, type WindowChannel } from './windowInUse'

function browser() {
  const listeners: Parameters<WindowChannel['listen']>[0][] = []
  return (hasFocus: boolean) => {
    const own = listeners.length
    return createWindowInUse(
      {
        listen: (listener) => void listeners.push(listener),
        postMessage: (message) =>
          listeners.forEach((listener, i) => {
            if (i !== own) listener(message)
          }),
      },
      hasFocus,
    )
  }
}

describe('windowInUse', () => {
  it('is a window on its own, focused or not', () => {
    expect(browser()(true).inUse()).toBe(true)
    expect(browser()(false).inUse()).toBe(true)
  })

  it('is only ever the window focused last', () => {
    const open = browser()
    const one = open(true)
    const two = open(true)
    expect([one.inUse(), two.inUse()]).toEqual([false, true])
    one.focused()
    expect([one.inUse(), two.inUse()]).toEqual([true, false])
  })

  it('stays put when a window opens in the background', () => {
    const open = browser()
    const one = open(true)
    const two = open(false)
    expect([one.inUse(), two.inUse()]).toEqual([true, false])
  })

  it('passes on when the window in use closes', () => {
    const open = browser()
    const one = open(true)
    const two = open(true)
    two.closed()
    expect(one.inUse()).toBe(true)
  })
})

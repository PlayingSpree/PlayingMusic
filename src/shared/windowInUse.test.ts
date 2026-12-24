import { describe, expect, it } from 'vitest'
import { createWindowInUse, type WindowChannel } from './windowInUse'

function browser() {
  let time = 0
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
      () => ++time,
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

  it('passes on to one window only, the one used before it', () => {
    const open = browser()
    const one = open(true)
    const two = open(true)
    const three = open(true)
    const inUse = () => [one, two, three].map((each) => each.inUse())
    one.focused()
    three.focused()
    expect(inUse()).toEqual([false, false, true])
    three.closed()
    expect([one.inUse(), two.inUse()]).toEqual([true, false])
    one.closed()
    expect(two.inUse()).toBe(true)
  })

  it('passes on to one of the windows never focused', () => {
    const open = browser()
    const one = open(true)
    const others = [open(false), open(false), open(false)]
    one.closed()
    expect(others.filter((each) => each.inUse())).toHaveLength(1)
  })

  it('leaves it where it is when another window closes', () => {
    const open = browser()
    const one = open(true)
    const two = open(true)
    const three = open(false)
    one.closed()
    expect([two.inUse(), three.inUse()]).toEqual([true, false])
  })

  it('goes to the window focused though the clock was set back', () => {
    const sent: Parameters<WindowChannel['listen']>[0][] = []
    let time = 1000
    const one = createWindowInUse(
      { listen: (listener) => void sent.push(listener), postMessage: () => {} },
      true,
      () => time,
    )
    sent[0]?.({ kind: 'used', id: 2, usedAt: 2000 })
    expect(one.inUse()).toBe(false)
    time = 10
    one.focused()
    expect(one.inUse()).toBe(true)
  })
})

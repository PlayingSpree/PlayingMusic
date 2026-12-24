// Which of the app's open windows is in use: the one focused last (DESIGN.md
// §3). Every window hears the same MIDI keyboard, so without this two open
// windows would each count the same minutes and judge the same notes.

// Every window knows them all and when each was last used, so all of them agree
// on the one in use, also after it closes: the one used before it.
export type WindowMessage =
  | { kind: 'opened' | 'used'; id: number; usedAt: number }
  | { kind: 'closed'; id: number }

export interface WindowChannel {
  postMessage(message: WindowMessage): void
  listen(listener: (message: WindowMessage) => void): void
}

export interface WindowInUse {
  inUse(): boolean
  focused(): void
  closed(): void
}

export function createWindowInUse(
  channel: WindowChannel,
  hasFocus: boolean,
  now: () => number = Date.now,
): WindowInUse {
  const me = Math.random()
  // By window, this one too; 0 for one never focused, only opened.
  const usedAt = new Map([[me, hasFocus ? now() : 0]])
  const mine = () => usedAt.get(me) ?? 0
  const tell = (kind: 'opened' | 'used') =>
    channel.postMessage({ kind, id: me, usedAt: mine() })
  channel.listen((message) => {
    if (message.kind === 'closed') {
      usedAt.delete(message.id)
      return
    }
    usedAt.set(message.id, message.usedAt)
    // A window just opened knows of no other yet.
    if (message.kind === 'opened') tell('used')
  })
  tell('opened')
  return {
    // So one alone never waits for focus.
    inUse: () =>
      [...usedAt].every(
        ([id, at]) => at < mine() || (at === mine() && id <= me),
      ),
    focused: () => {
      // Past every other, whatever happened to the computer's clock.
      usedAt.set(me, Math.max(now(), ...[...usedAt.values()].map((t) => t + 1)))
      tell('used')
    },
    closed: () => channel.postMessage({ kind: 'closed', id: me }),
  }
}

function watchWindows(): WindowInUse | null {
  if (
    typeof window === 'undefined' ||
    typeof BroadcastChannel === 'undefined'
  ) {
    return null
  }
  // Not the name builds before 1.27.0 used: they answer any message they don't
  // know.
  const channel = new BroadcastChannel('playingmusic:windows')
  const watched = createWindowInUse(
    {
      postMessage: (message) => channel.postMessage(message),
      listen: (listener) => {
        channel.onmessage = (event: MessageEvent<WindowMessage>) =>
          listener(event.data)
      },
    },
    document.hasFocus(),
  )
  window.addEventListener('focus', watched.focused)
  window.addEventListener('pagehide', watched.closed)
  // Back from the browser's cache, where it was closed to the others.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && document.hasFocus()) watched.focused()
  })
  return watched
}

const watched = watchWindows()

export const windowInUse = (): boolean => watched?.inUse() ?? true

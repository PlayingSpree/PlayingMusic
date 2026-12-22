// Which of the app's open windows is in use: the one focused last (DESIGN.md
// §3). Every window hears the same MIDI keyboard, so without this two open
// windows would each count the same minutes and judge the same notes.

type Message = 'mine' | 'whose' | 'closed'

export interface WindowChannel {
  postMessage(message: Message): void
  listen(listener: (message: Message) => void): void
}

export interface WindowInUse {
  inUse(): boolean
  focused(): void
  closed(): void
}

export function createWindowInUse(
  channel: WindowChannel,
  hasFocus: boolean,
): WindowInUse {
  // Until another window says otherwise, so one alone never waits for focus.
  let mine = true
  channel.listen((message) => {
    if (message === 'mine') mine = false
    else if (message === 'closed') mine = true
    else if (mine) channel.postMessage('mine')
  })
  const focused = () => {
    mine = true
    channel.postMessage('mine')
  }
  // Opened in the background: the window in use, if there is one, stays it.
  if (hasFocus) focused()
  else channel.postMessage('whose')
  return {
    inUse: () => mine,
    focused,
    closed: () => {
      if (mine) channel.postMessage('closed')
    },
  }
}

function watchWindows(): WindowInUse | null {
  if (
    typeof window === 'undefined' ||
    typeof BroadcastChannel === 'undefined'
  ) {
    return null
  }
  const channel = new BroadcastChannel('playingmusic:window-in-use')
  const watched = createWindowInUse(
    {
      postMessage: (message) => channel.postMessage(message),
      listen: (listener) => {
        channel.onmessage = (event: MessageEvent<Message>) =>
          listener(event.data)
      },
    },
    document.hasFocus(),
  )
  window.addEventListener('focus', watched.focused)
  window.addEventListener('pagehide', watched.closed)
  return watched
}

const watched = watchWindows()

export const windowInUse = (): boolean => watched?.inUse() ?? true

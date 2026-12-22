// Active practice time (MELODIES.md §5), the rule ported from PlayingChord:
// time accrues between consecutive interaction events — a tap, a replay, an
// undo, the Start tap — whenever the player idles at most
// ACTIVE_IDLE_WINDOW_MS between two. Listening isn't idling, so the window
// opens once the app has finished playing: a long melody's feedback and the
// prompt after it can outlast the window by themselves. A longer gap earns
// nothing: walking away stops the clock at the last tap, and the next tap
// starts a fresh segment. Pure TS, as a value rather than PlayingChord's
// class, so a session state can hold it.

export const ACTIVE_IDLE_WINDOW_MS = 15_000

export interface ActivityClock {
  lastEventMs: number | null
  // When the notes played since the last event end; null with none.
  playingUntilMs: number | null
  activeMs: number
}

export const IDLE_CLOCK: ActivityClock = {
  lastEventMs: null,
  playingUntilMs: null,
  activeMs: 0,
}

function idleAt(clock: ActivityClock, nowMs: number): boolean {
  const { lastEventMs, playingUntilMs } = clock
  if (lastEventMs === null) return true
  const since = Math.max(lastEventMs, playingUntilMs ?? lastEventMs)
  return nowMs - since > ACTIVE_IDLE_WINDOW_MS
}

// Registers an interaction event at `nowMs`, crediting the gap since the
// previous one if the player didn't idle in it.
export function touchActivity(
  clock: ActivityClock,
  nowMs: number,
): ActivityClock {
  const gap = clock.lastEventMs === null ? 0 : nowMs - clock.lastEventMs
  // A first event, or clock skew, earns nothing.
  const earned = gap > 0 && !idleAt(clock, nowMs) ? gap : 0
  return {
    lastEventMs: nowMs,
    playingUntilMs: null,
    activeMs: clock.activeMs + earned,
  }
}

// The app starts playing for `lengthMs`. Once the window has already closed —
// the computer slept through a wait — playing doesn't open it again.
export function listenActivity(
  clock: ActivityClock,
  nowMs: number,
  lengthMs: number,
): ActivityClock {
  return idleAt(clock, nowMs)
    ? clock
    : { ...clock, playingUntilMs: nowMs + lengthMs }
}

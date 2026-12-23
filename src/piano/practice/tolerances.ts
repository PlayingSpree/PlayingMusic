// How exact playing written music has to be (PIANO.md §6.8, §6.9), in one place
// since it is tuned by feel.

// ── Waiting for the player ──
// How far apart notes written together may land. A key let go within this still
// counts, since nobody's hands are perfectly even.
export const TOGETHER_MS = 250
// Wrong keys this close to each other are one slip, and so is one brushed along
// with the right key.
export const SLIP_MS = 100
// How long after its first key a rolled chord's others may come.
export const ROLL_MS = 1500

// ── To a beat ──
// This close to its moment, a note is on the beat. In a piece, further off it
// isn't that note any more.
export const ON_BEAT_MS = 200
// In a piece notes closer together than twice that share the time between them,
// so that a smear of keys isn't a run. But never less than this, or no hand
// could play the fastest ones.
export const LEAST_REACH_MS = 60
// In a piece, a note this far off its moment says that it was early or late, if it
// is asked to. Closer is as good as on it.
export const EARLY_LATE_MS = 60
// On a page of Reading, the least a note's moment reaches: pressed within it, the
// key was read right even if it came early or late.
export const MIN_REACH_MS = 450
// In a piece, a key this far from a note that never came is that note, played out
// of time: one mistake, in its bar, rather than a second one where it landed.
export const OUT_OF_TIME_MS = 1000
// A clock that jumped this far was asleep, and what went by wasn't missed.
export const CLOCK_GAP_MS = 1000

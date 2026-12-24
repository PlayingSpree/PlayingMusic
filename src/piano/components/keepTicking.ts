// What moves a piece's beat on the Stage (PIANO.md §6.9): every paint frame, and
// a timer besides. A browser can stop drawing for seconds while everything else
// goes on, and the clicks and the app's hand are set only a little ahead of
// each tick (store/beatPass.ts), so the music mustn't stop with it. A hidden page
// does stop.

// Well within how far ahead a pass sets its sounds.
export const TICK_MS = 40

// Until the function it gives back is called.
export function keepTicking(tick: () => void): () => void {
  let frame = requestAnimationFrame(function run() {
    tick()
    frame = requestAnimationFrame(run)
  })
  const timer = setInterval(() => {
    if (!document.hidden) tick()
  }, TICK_MS)
  return () => {
    cancelAnimationFrame(frame)
    clearInterval(timer)
  }
}

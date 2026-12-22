import type { ReactNode } from 'react'
import { cx } from '../shared/ui/cx'

// A screen's box, clear of the phone's notch and home bar. `narrow` is the
// Melodies session's phone-width column, at any window size (MELODIES.md §7).
//
// A fixed box that scrolls itself rather than a page sized in dvh: Chrome on
// Android can keep a stale, too-tall dvh after the update's reload until the
// app relaunches, which overflowed the Melodies Stage. A fixed box always
// covers exactly the screen the browser shows.
export function Screen({
  narrow = false,
  children,
}: {
  narrow?: boolean
  children: ReactNode
}) {
  return (
    <div className="fixed inset-0 overflow-y-auto bg-surface">
      <main
        className={cx(
          'mx-auto flex min-h-full w-full flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-ink',
          narrow ? 'max-w-md' : 'max-w-5xl sm:px-6',
        )}
      >
        {children}
      </main>
    </div>
  )
}

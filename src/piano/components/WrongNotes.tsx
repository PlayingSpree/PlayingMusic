import type { HabitWords } from '../practice'

// The wrong notes that keep coming back (PIANO.md §6.4), the most frequent
// first: in the Report those of the session, on Progress all of them.
export function WrongNotes({ habits }: { habits: readonly HabitWords[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-[15px] text-ink-soft">
      {habits.map(({ name, plays, chord }) => (
        <li key={`${name} ${plays}`}>
          <b className="text-ink">{name}:</b> you play {plays}
          {chord !== null && (
            <span className="text-ink-muted">. That’s {chord}.</span>
          )}
        </li>
      ))}
    </ul>
  )
}

import type { HardSkill } from '../practice/reading'

// What is misread most, worst first (PIANO.md §6.8): in the Report the top
// three, on Progress all of it.
export function HardToRead({ skills }: { skills: readonly HardSkill[] }) {
  return (
    <ul className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2.5">
      {skills.map(({ id, label, right, tries }) => (
        <li key={id} className="contents">
          <span className="font-extrabold">{label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-track">
            <span
              className="block h-full rounded-full bg-info"
              style={{ width: `${(100 * right) / tries}%` }}
            />
          </span>
          <span className="text-[15px] tabular-nums text-ink-soft">
            {right} of {tries} right
          </span>
        </li>
      ))}
    </ul>
  )
}

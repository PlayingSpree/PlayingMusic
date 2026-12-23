// The beat of a count-in, to see where the sound is off: Reading's (PIANO.md §6.8)
// and Pieces' (§6.9).
export function CountNumber({ count }: { count: number }) {
  return (
    <p
      key={count}
      role="status"
      className="text-6xl font-extrabold tabular-nums text-info [animation:beat-pulse_200ms_ease-out]"
    >
      {count}
    </p>
  )
}

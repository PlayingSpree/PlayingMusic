// The Report's goal line (PIANO.md §7.4), under every kind of session.
export function goalLine(
  todayMinutes: number,
  goalMinutes: number,
  streak: number,
): string {
  if (todayMinutes >= goalMinutes) {
    return `🔥 Streak safe — ${Math.round(todayMinutes)}/${goalMinutes} min done today`
  }
  const remaining = Math.ceil(goalMinutes - todayMinutes)
  return `${remaining} more min today to ${streak > 0 ? 'keep the' : 'start a'} streak`
}

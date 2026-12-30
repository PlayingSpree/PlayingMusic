import type { ReactNode } from 'react'
import { Card, RaisedButton } from '../../shared/ui/ui'
import { useMissingMidi } from './missingMidi'

// Gates the practice view behind MIDI availability (PIANO.md §2, §6.1):
// unsupported browsers and no-device states get blocking screens — there is
// no fallback input mode. Hot-plugging a device resumes automatically, and
// the session it interrupted resumes with it (the store keeps it live across
// the Stage unmount). `onBack` is the way out when the device doesn't come
// back: it ends the session like the Stage's End button, so the gate is never
// a dead end.
export function MidiGate({
  onBack,
  children,
}: {
  onBack: () => void
  children: ReactNode
}) {
  const missing = useMissingMidi({
    title: 'Chords, scales, reading and Course need MIDI',
    here: 'Melodies and Theory work right here.',
  })
  if (missing !== null) return <BlockingScreen {...missing} onBack={onBack} />
  return <>{children}</>
}

function BlockingScreen({
  title,
  body,
  onBack,
}: {
  title: string
  body: string
  onBack: () => void
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-8 text-ink">
      <Card className="flex max-w-md flex-col items-center gap-4 p-8 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="text-[15px] text-ink-muted">{body}</p>
        <RaisedButton variant="outline" size="sm" onClick={onBack}>
          ← Home
        </RaisedButton>
      </Card>
    </main>
  )
}

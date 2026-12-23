import { useRef, useState, type ReactNode } from 'react'
import { Card, RaisedButton } from '../../shared/ui/ui'
import { saveFile } from '../../shared/ui/saveFile'
import { presetSide, type Preset } from '../practice'
import type { ImportResult } from '../storage'
import { libraryStore } from '../store/libraryStore'
import { practiceStore, usePractice } from '../store/practiceStore'
import { PageHeader } from './PageHeader'
import { PresetList } from './PresetList'
import { PresetMaker } from './PresetMaker'
import { PresetPage } from './PresetPage'
import { UndoBar } from './UndoBar'
import { noun, Noun } from './sides'

type Page =
  | { kind: 'list' }
  | { kind: 'preset'; id: string }
  | { kind: 'maker'; from: Preset | null; copy: boolean }

interface Deleted {
  preset: Preset
  at: number
  picked: boolean
}

// The Presets page (PIANO.md §7.7): the list to pick from, a preset's own page
// and the maker. `open` is a preset to start on instead of the list.
export function PresetsView({
  open,
  onHome,
  onStart,
  onShowKnown,
}: {
  open: string | null
  onHome: () => void
  onStart: () => void
  onShowKnown: () => void
}) {
  const [page, setPage] = useState<Page>(
    open === null ? { kind: 'list' } : { kind: 'preset', id: open },
  )
  const [last, setLast] = useState<string>()
  const [deleted, setDeleted] = useState<Deleted | null>(null)
  const presets = usePractice((s) => s.presets)

  const openPreset = (id: string) => {
    setLast(id)
    setDeleted(null)
    setPage({ kind: 'preset', id })
  }

  if (page.kind === 'maker') {
    const { from, copy } = page
    const back = () =>
      from === null ? setPage({ kind: 'list' }) : openPreset(from.id)
    return (
      <PresetMaker
        from={from}
        copy={copy}
        onClose={back}
        // A new one is made to be played, so it is picked and Home has Start.
        onSaved={from === null || copy ? onHome : back}
      />
    )
  }

  // One deleted in another window goes back to the list.
  if (page.kind === 'preset' && presets.some(({ id }) => id === page.id)) {
    return (
      <PresetPage
        key={page.id}
        presetId={page.id}
        backLabel={page.id === open ? '← Home' : '← Presets'}
        onBack={page.id === open ? onHome : () => setPage({ kind: 'list' })}
        onStart={onStart}
        onShowKnown={onShowKnown}
        onEdit={(from) => setPage({ kind: 'maker', from, copy: false })}
        onCopy={(from) => setPage({ kind: 'maker', from, copy: true })}
        onDelete={(preset) => {
          const { customPresets, deletePreset } = libraryStore.getState()
          setDeleted({
            preset,
            at: customPresets.findIndex(({ id }) => id === preset.id),
            picked: practiceStore.getState().presetId === preset.id,
          })
          deletePreset(preset.id)
          setPage({ kind: 'list' })
        }}
      />
    )
  }

  return (
    <ListPage
      shown={last}
      onHome={onHome}
      onOpen={openPreset}
      onMake={() => {
        setDeleted(null)
        setPage({ kind: 'maker', from: null, copy: false })
      }}
    >
      {deleted !== null && (
        <UndoBar
          text={`${deleted.preset.name} deleted.`}
          onUndo={() => {
            const { preset, at, picked } = deleted
            libraryStore.getState().savePreset(preset, at)
            if (picked) practiceStore.getState().setPreset(preset.id)
            setDeleted(null)
          }}
        />
      )}
    </ListPage>
  )
}

function ListPage({
  shown,
  onHome,
  onOpen,
  onMake,
  children,
}: {
  shown: string | undefined
  onHome: () => void
  onOpen: (id: string) => void
  onMake: () => void
  children: ReactNode
}) {
  const side = usePractice((s) => s.side)
  const presetId = usePractice((s) => s.presetId)
  const diatonicKey = usePractice((s) => s.diatonicKey)
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`${Noun(side, 1)} presets`}
        back="← Home"
        onBack={onHome}
      >
        <RaisedButton size="sm" onClick={onMake}>
          + Your own
        </RaisedButton>
      </PageHeader>
      <p className="text-[15px] text-ink-muted">
        Tap one to practice it. → shows its {noun(side)} first.
      </p>
      <PresetList
        wide
        selected={presetId}
        diatonicKey={diatonicKey}
        shown={shown}
        onOpen={onOpen}
        onPick={(id) => {
          practiceStore.getState().setPreset(id)
          onHome()
        }}
      />
      <ShareCard />
      {children}
    </div>
  )
}

// The player's own presets and voicings as a file (§4): both sides', whichever
// is open.
function ShareCard() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const { exportJson, importJson } = libraryStore.getState()

  const onFile = async (file: File | undefined) => {
    if (file) setResult(importJson(await file.text()))
  }

  return (
    <Card
      aria-label="Your presets as a file"
      className="flex flex-col gap-3 p-[18px]"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[200px] flex-1">
          <b className="text-base">Your presets as a file</b>
          <div className="text-xs text-ink-muted">
            To share, or for another device. A file you open adds to yours.
          </div>
        </div>
        <RaisedButton
          size="sm"
          onClick={() =>
            void saveFile(exportJson(), 'playingmusic-library.json')
          }
        >
          Export
        </RaisedButton>
        <RaisedButton
          size="sm"
          variant="outline"
          onClick={() => fileInput.current?.click()}
        >
          Import…
        </RaisedButton>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Import presets file"
          onChange={(e) => {
            void onFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {result && <ImportReport result={result} />}
    </Card>
  )
}

function ImportReport({ result }: { result: ImportResult }) {
  if (!result.ok) {
    return <p className="text-sm text-danger">✘ {result.error}</p>
  }
  const { plan } = result
  // The other side's presets aren't in the list here, so each says its own.
  const added = [
    ...plan.presets.map((p) => `${p.name} (${presetSide(p)})`),
    ...plan.voicingRules.map((rule) => `${rule.name} (voicing)`),
  ]
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="text-primary-light">
        {added.length === 0
          ? '✔ Nothing new in it'
          : `✔ Added ${added.join(', ')}`}
      </p>
      {plan.alreadyPresent.length > 0 && (
        <p className="text-ink-muted">
          Already present: {plan.alreadyPresent.join(', ')}
        </p>
      )}
      {plan.conflicts.length > 0 && (
        <p className="text-info-light">
          ⚠ Conflicts (kept your version): {plan.conflicts.join(', ')}
        </p>
      )}
      {plan.invalid > 0 && (
        <p className="text-ink-muted">
          {plan.invalid} invalid entr{plan.invalid === 1 ? 'y' : 'ies'} skipped
        </p>
      )}
    </div>
  )
}

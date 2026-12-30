// The pool a session draws from (PIANO.md §4, §5): a preset resolved against
// the current library, expanded into combos, ordered for the unlock queue, and
// paired with the §5.1 progress record that says which of it is in play.
//
// Those four things are only ever meaningful together — a chord order without
// its record can't say what's unlocked, a record without the expansion can't
// say what a chord is called — so they are one value. It is **immutable**: a
// progress change produces a new Pool (`withProgress`), which is what keeps the
// derived unlock set from drifting out of step with the record it came from.
//
// The same value answers questions about the *active* preset and about one the
// session sheet has merely drafted (§7.2). That is the point of resolving it
// per (presetId, key) rather than holding one: a draft is not a special case,
// it is another pool.
//
// Session state never lives here. A stats source, a session's event log, a rep
// that hasn't been recorded yet — all arrive as arguments.

import {
  comboKey,
  isScaleCombo,
  withoutHands,
  type ChordCombo,
  type Combo,
  type ScaleCombo,
} from './combos'
import { expandPreset, isScalePreset, type Preset } from './presets'
import {
  canSetAside,
  chordOrderOf,
  chordPassList,
  chordsOpenedBefore,
  filterUnlockedCombos,
  INITIAL_UNLOCK_COUNT,
  initialProgress,
  notPassedChordKeys,
  openChord,
  openChordKeys,
  passedIndices,
  passesToNextUnlock,
  passKnown,
  poolChordKey,
  reconcileProgress,
  recordChordAttempt,
  remapProgress,
  setAsideChord,
  unlockedChordKeys,
  unlockedTotal,
  type ChordPassEntry,
  type PresetProgressRecord,
} from './progress'
import {
  defaultLearnSelection,
  learnFillerChords,
  learnPoolChordKeys,
  sanitizeLearnSelection,
  selectableLearnChords,
} from './learnLoop'
import {
  comboLabel,
  comboLabelParts,
  createPrompt,
  type ChordPrompt,
  type Prompt,
  type ScalePrompt,
} from './prompts'
import { passedChordKeys } from './daily'
import { byEar, earOffer, type EarOffer } from './ear'
import { smoothOffer, type SmoothOffer } from './smooth'
import { knownItems, type KnownItem } from './known'
import { inversionName, soundsOnOneBass, type EarSample } from './earSounds'
import { songChordLabel } from './song'
import {
  rankWorstCombos,
  worstChordDisplayGrade,
  worstChordGrade,
  type ComboGrade,
  type ComboStatsSource,
  type DisplayGrade,
  type KeyedRecord,
} from './stats'
import type { Rng } from './generator'
import type { ReportChord } from './report'
import { MODE_POLICY, type SessionEvent, type SessionMode } from './session'
import {
  chordRootNames,
  getChordType,
  spellRoot,
  type Hand,
  type NoteSpelling,
  type PitchClass,
  type VoicingLibrary,
} from '../theory'

// The §5 unlock standing of a pool, as the top-bar chip and Home read it.
export interface PoolProgress {
  unlocked: number
  passed: number
  total: number
  // Unlocked chords the player has set aside (§5.2). Part of the snapshot so a
  // set-aside — which moves neither of the counts above — still changes this
  // object, and Home's In play row re-derives from it.
  setAside: number
  // Passes still needed before the next item opens; 0 once all are open.
  toNextUnlock: number
}

// One chord's status in the unlock drill-down (§7), with its display label
// resolved through this pool's spelling.
export interface PoolChordEntry extends ChordPassEntry {
  label: string
}

// A chord on Home's In play row (§7.1): its standing plus its grade, folded over
// this pool's combos only — the figure the pass is judged on (§5.1).
export interface PoolPassEntry extends PoolChordEntry {
  grade: DisplayGrade | null
}

export interface PoolParts {
  preset: Preset
  combos: readonly Combo[]
  rootSpellings: ReadonlyMap<PitchClass, NoteSpelling>
  chordOrder: readonly string[]
  progressRecord: PresetProgressRecord
  // Did reconciling the stored record against the real pool size change it?
  // The caller persists the self-heal so it happens once rather than on every
  // load — and only for the pool it actually switched to, never for a draft.
  reconciled: boolean
  // The §5.1 learning window the record is settled against.
  learning: number
  voicings: VoicingLibrary
  stats: ComboStatsSource
}

export class Pool {
  readonly preset: Preset
  readonly combos: readonly Combo[]
  readonly chordOrder: readonly string[]
  readonly progressRecord: PresetProgressRecord
  readonly reconciled: boolean
  readonly learning: number
  readonly #rootSpellings: ReadonlyMap<PitchClass, NoteSpelling>
  readonly #voicings: VoicingLibrary
  readonly #stats: ComboStatsSource
  // Derived from the record, so it is settled once per value rather than on
  // every prompt — the whole reason a progress change builds a new Pool.
  #inPlay: readonly Combo[] | null = null
  #ear: EarOffer | null = null
  #smooth: SmoothOffer | null = null

  constructor(parts: PoolParts) {
    this.preset = parts.preset
    this.combos = parts.combos
    this.chordOrder = parts.chordOrder
    this.progressRecord = parts.progressRecord
    this.reconciled = parts.reconciled
    this.learning = parts.learning
    this.#rootSpellings = parts.rootSpellings
    this.#voicings = parts.voicings
    this.#stats = parts.stats
  }

  get presetId(): string {
    return this.preset.id
  }

  // The same pool under a moved progress record (§5.1): a chord passed, the next
  // unlocked, one set aside by hand. Everything derived from the record —
  // in-play, the pass list, the learn choices — comes out of the new value, so
  // none of it can be left behind.
  withProgress(next: PresetProgressRecord): Pool {
    return new Pool({
      preset: this.preset,
      combos: this.combos,
      rootSpellings: this.#rootSpellings,
      chordOrder: this.chordOrder,
      progressRecord: next,
      reconciled: false, // a deliberate move is not a reconciliation
      learning: this.learning,
      voicings: this.#voicings,
      stats: this.#stats,
    })
  }

  // The same pool after a rep of this chord (§5.1): passed, if its grade on
  // `source` — this rep included — has reached the bar while it is unlocked
  // and not yet passed; itself otherwise. The pass opens the next item in its
  // place, which openedSince reads back.
  pass(chordKey: string, source: ComboStatsSource = this.#stats): Pool {
    const update = recordChordAttempt(
      this.chordOrder,
      this.progressRecord,
      chordKey,
      this.chordGrade(chordKey, source),
      this.learning,
    )
    return this.#moved(update.record)
  }

  // The same pool with a chord set aside by hand (§5.2), or itself when it
  // may not be. Setting aside an item still waiting opens the next one in
  // its place; openedSince reads it back.
  setAside(chordKey: string): Pool {
    return this.#moved(
      setAsideChord(
        this.chordOrder,
        this.progressRecord,
        chordKey,
        this.learning,
      ),
    )
  }

  // The same pool with a chord opened for play (§5.2) — brought back, or the
  // frontier dragged up to it — or itself when it is already in play.
  open(chordKey: string): Pool {
    return this.#moved(
      openChord(this.chordOrder, this.progressRecord, chordKey),
    )
  }

  // The same pool with chords passed because the player showed they know them
  // (§5.5), wherever they stand in the unlock order.
  passKnown(chordKeys: Iterable<string>): Pool {
    return this.#moved(
      passKnown(this.chordOrder, this.progressRecord, chordKeys, this.learning),
    )
  }

  // The chords behind this pool's unlock frontier that were not behind
  // `before`'s (§5.1) — what a move opened, or what a library edit or a
  // raised learning window did. Keyed, so it holds across a reshaped order.
  openedSince(before: Pool): string[] {
    const was = new Set(openChordKeys(before.chordOrder, before.progressRecord))
    return openChordKeys(this.chordOrder, this.progressRecord).filter(
      (chordKey) => !was.has(chordKey),
    )
  }

  #moved(next: PresetProgressRecord): Pool {
    return next === this.progressRecord ? this : this.withProgress(next)
  }

  // What generation may draw from (§5): unlocked and not set aside.
  get inPlay(): readonly Combo[] {
    this.#inPlay ??= filterUnlockedCombos(
      this.combos,
      unlockedChordKeys(this.chordOrder, this.progressRecord),
    )
    return this.#inPlay
  }

  // What Ear deals from this pool (§6.7), or why it can't: the passed chords
  // that share a bass note with another.
  get ear(): EarOffer {
    this.#ear ??= earOffer(
      withoutHands(this.combos),
      passedChordKeys(this.chordOrder, this.progressRecord),
      this.#voicings,
    )
    return this.#ear
  }

  // What Smooth deals from this pool (§6.10), or why it can't: the passed chords
  // one hand can hold.
  get smooth(): SmoothOffer {
    this.#smooth ??= smoothOffer(
      this.combos,
      passedChordKeys(this.chordOrder, this.progressRecord),
    )
    return this.#smooth
  }

  // Has this mode anything to deal from this pool? Ear and Smooth draw on what
  // is passed; every other mode always has.
  canRun(mode: SessionMode): boolean {
    const { byEar: ear, smooth } = MODE_POLICY[mode]
    return (
      (!ear || this.ear.blocked === null) &&
      (!smooth || this.smooth.blocked === null)
    )
  }

  // What Ear would deal, each sound once on one bass note: the Ready? panel's
  // chords (§7.3).
  get earSamples(): readonly EarSample[] {
    return soundsOnOneBass(this.ear.combos, this.#voicings).map(
      ({ combo, kind }) => {
        const { displayName, example } = this.promptFor(combo)
        return {
          name: displayName,
          inversion: inversionName(kind.inversion),
          notes: example,
        }
      },
    )
  }

  // The hands this pool asks for (§3.3, §3.6). None on Any, nor where every
  // voicing takes two, whatever is picked.
  get hands(): readonly Hand[] {
    return (['rh', 'lh'] as const).filter((hand) =>
      this.combos.some((combo) => combo.hand === hand),
    )
  }

  get progress(): PoolProgress {
    return {
      unlocked: unlockedTotal(this.progressRecord),
      passed: passedIndices(this.progressRecord).length,
      total: this.chordOrder.length,
      setAside: this.progressRecord.setAsideIndices.length,
      toNextUnlock: passesToNextUnlock(
        this.chordOrder,
        this.progressRecord,
        this.learning,
      ),
    }
  }

  // ---- spelling -----------------------------------------------------------

  // This pool's spelling of a root — the diatonic pools respell to their key
  // (§3.5), everything else takes the default.
  rootSpelling(root: PitchClass): NoteSpelling {
    return this.#rootSpellings.get(root) ?? spellRoot(root)
  }

  // The combo to be asked by one of its root's names, drawn at random (§3.5).
  // Itself where the name isn't free: a scale is named by its key, as is a
  // chord of a diatonic pool, and by ear the name is the answer.
  randomlyNamed(combo: Combo, rng: Rng): Combo {
    if (isScaleCombo(combo) || combo.ear || this.#rootSpellings.size > 0) {
      return combo
    }
    const names = chordRootNames({
      root: combo.root,
      type: getChordType(combo.typeId),
    })
    const rootName = names[Math.floor(rng() * names.length)]
    return rootName === undefined ? combo : { ...combo, rootName }
  }

  #nameOf(combo: Combo): NoteSpelling | undefined {
    const drawn = isScaleCombo(combo) ? undefined : combo.rootName
    return drawn ?? this.#rootSpellings.get(combo.root)
  }

  // The same pool naming its chords by the default policy — for an easy start,
  // whose chords come from every preset, so the active one's key says nothing
  // about them (§5.3).
  withoutKey(): Pool {
    if (this.#rootSpellings.size === 0) return this
    return new Pool({
      preset: this.preset,
      combos: this.combos,
      rootSpellings: new Map(),
      chordOrder: this.chordOrder,
      progressRecord: this.progressRecord,
      reconciled: this.reconciled,
      learning: this.learning,
      voicings: this.#voicings,
      stats: this.#stats,
    })
  }

  // A combo's full display name, voicing included (§7 prompt area).
  comboLabel(combo: Combo): string {
    return comboLabel(combo, this.#nameOf(combo), this.#voicings)
  }

  // The same label split into name and voicing/shape (§7.3 preview).
  comboLabelParts(combo: Combo): { name: string; variant: string | null } {
    return comboLabelParts(combo, this.#nameOf(combo), this.#voicings)
  }

  promptFor(combo: ChordCombo): ChordPrompt
  promptFor(combo: ScaleCombo): ScalePrompt
  promptFor(combo: Combo): Prompt
  promptFor(combo: Combo): Prompt {
    const prompt = createPrompt(combo, this.#nameOf(combo), this.#voicings)
    return prompt.kind === 'chord' && !isScaleCombo(combo) && combo.ear
      ? byEar(prompt, (pc) => this.rootSpelling(pc))
      : prompt
  }

  // Compact "Am"-style label for a chord-order key — the unlock toast, the
  // learn set, the Report's chord lines; a scale reads as its name ("E♭
  // major"), shapes aside, as its chord-order key is. Falls back to the key
  // itself for a chord this pool doesn't contain, which a stale selection can
  // still name. `rootName` is the name it was just asked by, if drawn (§3.5).
  label(chordKey: string, rootName?: NoteSpelling): string {
    const combo = this.combos.find((c) => poolChordKey(c) === chordKey)
    if (combo === undefined) return chordKey
    if (isScaleCombo(combo)) return this.promptFor(combo).displayName
    return songChordLabel(
      rootName ?? this.rootSpelling(combo.root),
      combo.typeId,
    )
  }

  // ---- grades -------------------------------------------------------------

  // The §5.1 pass grade of a whole chord: the worst of its combos in this pool
  // — the same figure Home's In play row shows (§7.1), so a chord can't read
  // red there and pass here. Combos with no history don't count against it,
  // save a scale's hand (handUnplayed); with none at all the chord has no
  // grade. `source` swaps in other records than the pool's own — the learn
  // loop's session-local ones (§5.4).
  chordGrade(
    chordKey: string,
    source: ComboStatsSource = this.#stats,
  ): ComboGrade | null {
    const records: KeyedRecord[] = []
    for (const combo of this.combos) {
      if (poolChordKey(combo) !== chordKey) continue
      const key = comboKey(combo)
      const record = source.get(key)
      if (record !== null) records.push([key, record])
    }
    const grade = worstChordGrade(records)
    return grade !== null && this.#handUnplayed(chordKey, source) ? 'F' : grade
  }

  // The same fold through the display rule (§7.5) — an unproven combo reads
  // `pending`, not F, and so does a scale held back only by a hand not played
  // yet: that F is a missing hand, not a verdict. What the §5.2 suggestion
  // judges on: a chord that has barely been played needs reps, not a bench.
  displayGrade(chordKey: string): DisplayGrade | null {
    const records: KeyedRecord[] = []
    for (const combo of this.combos) {
      if (poolChordKey(combo) !== chordKey) continue
      const key = comboKey(combo)
      const record = this.#stats.get(key)
      if (record !== null) records.push([key, record])
    }
    const grade = worstChordDisplayGrade(records)
    return grade !== null && grade !== 'F' && this.#handUnplayed(chordKey)
      ? 'pending'
      : grade
  }

  // Is this a scale dealt for both hands, one of which has no record yet
  // (§3.6)? Then it isn't passed: a scale passes only once both hands reach D,
  // which is what makes a lagging hand hold the unlock queue. Otherwise two
  // clean right-hand runs would pass it before the left was ever dealt. An
  // untried voicing or shape still doesn't count against an item (§5.1); a hand
  // is what the player chose to have both of.
  #handUnplayed(
    chordKey: string,
    source: ComboStatsSource = this.#stats,
  ): boolean {
    const played = new Map<Hand, boolean>()
    for (const combo of this.combos) {
      if (!isScaleCombo(combo) || combo.hand === null) continue
      if (poolChordKey(combo) !== chordKey) continue
      const record = source.get(comboKey(combo))
      played.set(combo.hand, played.get(combo.hand) === true || record !== null)
    }
    return played.size > 1 && [...played.values()].includes(false)
  }

  // Was this chord ever played for another hand than the ones dealt, or for none
  // (§3.3)? Asked of one without a grade, whose earlier ones are then kept.
  playedOtherwise(chordKey: string): boolean {
    const hands = [undefined, 'rh', 'lh'] as const
    return withoutHands(this.combos).some(
      (combo) =>
        !isScaleCombo(combo) &&
        poolChordKey(combo) === chordKey &&
        hands.some(
          (hand) => this.#stats.get(comboKey({ ...combo, hand })) !== null,
        ),
    )
  }

  // ---- narrowings ---------------------------------------------------------

  // The §5/§7 "worst chords only" pool: chords with a miss on the record, plus
  // the unlocked chords not yet passed (§5.1). A chord
  // you've never passed belongs in a weak-spots drill even with a clean sheet —
  // most likely you've barely played it, and leaving it out means the toggle
  // can only revisit old mistakes and never the gaps. Worst first, so the
  // ranking still leads the weighted draw. Empty means the toggle has nothing
  // to narrow to, which is both what makes generation fall back to the whole
  // pool and what disables the toggle in the sheet.
  worstOnly(): readonly Combo[] {
    const available = this.inPlay
    const worst = rankWorstCombos(available, this.#stats, available.length)
    const worstKeys = new Set(worst.map(({ combo }) => comboKey(combo)))
    const notPassed = notPassedChordKeys(this.chordOrder, this.progressRecord)
    const learning = available.filter(
      (combo) =>
        notPassed.has(poolChordKey(combo)) && !worstKeys.has(comboKey(combo)),
    )
    return [...worst.map(({ combo }) => combo), ...learning]
  }

  // The learn loop's pool (§5.4): the selected chords plus the passed ones
  // dealt alongside them to keep three in play. Empty when the selection names
  // nothing this pool still contains — the caller falls back to the whole pool.
  learnSet(selection: readonly string[]): readonly Combo[] {
    const keys = learnPoolChordKeys(
      this.chordOrder,
      this.progressRecord,
      selection,
    )
    return this.inPlay.filter((combo) => keys.has(poolChordKey(combo)))
  }

  // ---- progress questions -------------------------------------------------

  // Every pool chord in unlock order with its locked/unlocked/passed status,
  // display label and grade — Home's In play row (§7.1). The grade is this
  // pool's fold, so a chord can't read red there and pass here: records of
  // voicings the pool doesn't list, from another preset or a deleted rule,
  // don't count.
  passList(): PoolPassEntry[] {
    return chordPassList(this.chordOrder, this.progressRecord).map((entry) => ({
      ...this.#display(entry),
      grade: this.displayGrade(entry.key),
    }))
  }

  // May this chord be set aside right now (§5.2)? False once doing so would
  // leave too little in play.
  canSetAside(chordKey: string): boolean {
    return canSetAside(this.chordOrder, this.progressRecord, chordKey)
  }

  // How many chords ahead of a locked one would open with it — the unlock
  // frontier is a prefix (§5.1), so the control can say so.
  openedWith(chordKey: string): number {
    return chordsOpenedBefore(this.chordOrder, this.progressRecord, chordKey)
  }

  // The benched chords in unlock order (§5.2), for the Report's bring-back
  // offer.
  setAsideChords(): { chordKey: string; label: string }[] {
    return chordPassList(this.chordOrder, this.progressRecord)
      .filter((entry) => entry.setAside)
      .map((entry) => ({ chordKey: entry.key, label: this.label(entry.key) }))
  }

  // What *Show what I know* (§5.5) would ask: every chord neither passed nor
  // set aside, unless that is no more than are being learned at once anyway.
  // Then practice gets there as fast, and the list is empty.
  get showable(): KnownItem[] {
    const open = new Set(
      chordPassList(this.chordOrder, this.progressRecord)
        .filter((entry) => !entry.passed && !entry.setAside)
        .map((entry) => entry.key),
    )
    return open.size > Math.max(this.learning, INITIAL_UNLOCK_COUNT)
      ? knownItems(this.chordOrder, this.combos, open)
      : []
  }

  // ---- the learn loop's picker (§5.4) -------------------------------------

  // The chords the picker may offer: everything in play, with their labels and
  // current pass state.
  learnChoices(): PoolChordEntry[] {
    return selectableLearnChords(this.chordOrder, this.progressRecord).map(
      (entry) => this.#display(entry),
    )
  }

  #display(entry: ChordPassEntry): PoolChordEntry {
    return {
      ...entry,
      label: this.label(entry.key),
    }
  }

  // A selection kept to what the picker may offer, in unlock order — a stale
  // key (a preset or key change, a library edit, a set-aside) drops out. Empty
  // means nothing left to learn.
  sanitizeLearnSet(selection: readonly string[]): string[] {
    return sanitizeLearnSelection(
      this.chordOrder,
      this.progressRecord,
      selection,
    )
  }

  // What the picker opens with: the in-play chords not yet passed, or the most
  // recently reached ones when there is nothing waiting.
  defaultLearnSet(): readonly string[] {
    return defaultLearnSelection(this.chordOrder, this.progressRecord)
  }

  // The passed chords that would be dealt alongside a selection to keep the
  // pool at three, as labels for the sheet's summary line.
  fillerLabels(selection: readonly string[]): readonly string[] {
    return learnFillerChords(
      this.chordOrder,
      this.progressRecord,
      selection,
    ).map((key) => this.label(key))
  }

  // ---- the Report (§7.4) --------------------------------------------------

  // The chords a session actually played, folded from its per-combo events,
  // with what the §5.2 suggestion rule needs to judge them. The log is the
  // session's; the spelling, the grades and the bench rule are the pool's.
  reportChords(events: readonly SessionEvent[]): ReportChord[] {
    const chordOf = new Map<string, string>()
    for (const combo of this.combos) {
      chordOf.set(comboKey(combo), poolChordKey(combo))
    }
    const misses = new Map<string, number>()
    const played: string[] = []
    for (const event of events) {
      const chordKey = chordOf.get(event.key)
      if (chordKey === undefined) continue
      if (!played.includes(chordKey)) played.push(chordKey)
      if (event.outcome === 'missed') {
        misses.set(chordKey, (misses.get(chordKey) ?? 0) + 1)
      }
    }
    return played.map((chordKey) => ({
      chordKey,
      label: this.label(chordKey),
      grade: this.displayGrade(chordKey),
      misses: misses.get(chordKey) ?? 0,
      canSetAside: this.canSetAside(chordKey),
    }))
  }
}

// What resolution needs from the layers around it: the preset list for a key
// (built-ins plus the custom library), the voicing library those presets
// reference, the stored §5.1 progress, the unlock-order and learning-window
// settings, and the
// persisted per-combo records the grades and the worst-only narrow read, and
// the hands a pool is dealt for: a scale pool's runs the right hand's alone when
// absent (§3.6), a chord pool then naming none (§3.3).
export interface PoolSources {
  presets: (diatonicKey: PitchClass) => readonly Preset[]
  voicings: () => VoicingLibrary
  storedProgress: (presetId: string) => PresetProgressRecord | null
  unlockByFifths: () => boolean
  learningAtOnce: () => number
  stats: ComboStatsSource
  scaleHands?: () => readonly Hand[]
  chordHands?: () => readonly Hand[]
}

// A preset's unlock order (§5.1), from its expansion. Circle-of-fifths order
// applies only to root-ordered (product) chord pools — diatonic/explicit orders
// are deliberate as-is. Scale pools always unlock by accidental count, whatever
// the setting.
export function unlockOrderOf(
  preset: Preset,
  combos: readonly Combo[],
  unlockByFifths: boolean,
): string[] {
  return chordOrderOf(
    combos,
    isScalePreset(preset)
      ? 'keys'
      : unlockByFifths && preset.pool.kind === 'product'
        ? 'fifths'
        : 'pool',
  )
}

// A custom preset's stored progress carried across a library edit (§5.1): an
// edit to the preset — or to a voicing rule that leaves one of its chords
// unplayable — can move every item's place in the unlock order, so the marks
// follow the items rather than the places. A diatonic pool is the exception:
// its places are scale degrees, which is what survives a key change.
export function carryProgressAcrossEdit(
  before: { preset: Preset; voicings: VoicingLibrary },
  after: { preset: Preset; voicings: VoicingLibrary },
  record: PresetProgressRecord,
  unlockByFifths: boolean,
  learning: number,
): PresetProgressRecord {
  if (
    before.preset.pool.kind === 'diatonic' &&
    after.preset.pool.kind === 'diatonic'
  ) {
    return record
  }
  const orderOf = ({ preset, voicings }: typeof before) =>
    unlockOrderOf(preset, expandPreset(preset, voicings).combos, unlockByFifths)
  return remapProgress(orderOf(before), orderOf(after), record, learning)
}

export type PoolResolver = (presetId: string, diatonicKey: PitchClass) => Pool

export function createPoolResolver(sources: PoolSources): PoolResolver {
  return (presetId, diatonicKey) => {
    const list = sources.presets(diatonicKey)
    const first = list[0]
    if (!first) throw new Error('No presets defined')
    const voicings = sources.voicings()
    let preset = list.find((p) => p.id === presetId) ?? first
    const hands = isScalePreset(preset)
      ? sources.scaleHands?.()
      : sources.chordHands?.()
    let expansion = expandPreset(preset, voicings, hands)
    // A custom preset can expand to nothing (its rules were edited under it, or
    // persisted junk); fall back to the first preset — built-ins always have
    // satisfiable combos.
    if (expansion.combos.length === 0 && preset !== first) {
      preset = first
      expansion = expandPreset(preset, voicings, hands)
    }

    const chordOrder = unlockOrderOf(
      preset,
      expansion.combos,
      sources.unlockByFifths(),
    )
    // A custom pool can shrink under its saved progress, so what was stored is
    // reconciled against the real size before anything reads it.
    const stored = sources.storedProgress(preset.id)
    const learning = sources.learningAtOnce()
    const progressRecord = reconcileProgress(
      stored ?? initialProgress(chordOrder.length),
      chordOrder.length,
      learning,
    )
    const reconciled =
      stored !== null &&
      JSON.stringify(stored) !== JSON.stringify(progressRecord)

    return new Pool({
      preset,
      combos: expansion.combos,
      rootSpellings: expansion.rootSpellings,
      chordOrder,
      progressRecord,
      reconciled,
      learning,
      voicings,
      stats: sources.stats,
    })
  }
}

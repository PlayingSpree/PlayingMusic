// What the piano side saves, field by field, under each key's version. A window
// still on an older build, and an older build restoring a backup, can tell a
// newer state only by its version (DESIGN.md §4): a field added without moving
// it is saved back or restored without it. So the shapes are recorded here with
// their versions, and a shape that changes alone fails.

import { describe, expect, it } from 'vitest'
import { parseBars } from '../theory'
import type { KeyValueStore } from '../../shared/kv'
import { SavedState } from '../../shared/savedState'
import { fakeBrowser, fieldPaths } from '../../shared/testing'
import { AppStorage } from './appStorage'
import { migrateState } from './migrate'
import {
  PIECES_STORAGE_KEY,
  PIECES_VERSION,
  PiecesStorage,
  sanitizePieces,
  type Piece,
  type PiecesState,
} from './pieces'
import {
  defaultState,
  sanitizeStateV2,
  SCHEMA_VERSION,
  STATE_STORAGE_KEY,
  type PersistedState,
} from './schema'

const counts = {
  prompts: 4,
  firstTrySuccesses: 3,
  timedPrompts: 4,
  timeToCorrectMs: 8_000,
}

// Every field the piano side saves, each with something in it.
const piano: PersistedState = {
  ...defaultState(),
  lastMidiDevice: { id: 'there', name: 'Studio piano' },
  presetSelection: { presetId: 'diatonic', diatonicKey: 7 },
  routine: {
    goal: { kind: 'piece', id: 'a' },
    lastEasy: 'reading',
    folded: true,
  },
  comboStats: {
    '0:maj:any': {
      attempts: 2,
      firstTrySuccesses: 1,
      recentOutcomes: ['missed', 'first-try'],
      timeToCorrectMs: [4_000, 1_500],
    },
  },
  dailyRecords: {
    '2026-12-22': {
      date: '2026-12-22',
      activeMinutes: 12,
      ...counts,
      scales: counts,
      ear: counts,
      songsByEar: counts,
      smooth: counts,
      dailyMinutes: { chords: 5, scales: 3 },
    },
  },
  customVoicingRules: [
    {
      id: 'rule-wide',
      name: 'Wide root',
      bass: { kind: 'chordTone', degree: 0 },
      span: { min: 12 },
      doubling: 'exact',
    },
    {
      kind: 'pattern',
      id: 'rule-shell',
      name: 'Shell',
      leftHand: [1, 5],
      rightHand: [1, 3, 5],
    },
  ],
  customPresets: [
    {
      id: 'preset-jazz',
      name: 'Jazz sevenths',
      pool: { kind: 'product', roots: [0, 5], chordTypes: ['maj7', 'dom7'] },
      voicingIds: ['any', 'rule-wide'],
    },
    {
      kind: 'scale',
      id: 'my-scales',
      name: 'My scales',
      pool: { kind: 'product', roots: [2], scaleTypes: ['harmonic-minor'] },
      shapeIds: ['updown-1'],
    },
  ],
  presetProgress: {
    'major-triads': {
      unlockedCount: 5,
      masteredIndices: [0, 2],
      setAsideIndices: [1],
      aheadIndices: [6],
    },
  },
  bestComboStreak: 7,
  side: 'scales',
  scalePresetId: 'major-scales',
  bestScaleComboStreak: 4,
  reading: {
    level: 2,
    length: 10,
    vanish: true,
    again: true,
    beat: true,
    unmarked: true,
    tempo: 70,
    recent: ['A', 'B'],
    days: {
      '2026-12-22': {
        '2': {
          pages: 1,
          spots: 20,
          right: 18,
          timed: 17,
          inRhythm: 16,
          beats: 30.5,
          ms: 41_000,
          skills: { leaps: { tries: 8, right: 5 } },
        },
      },
    },
  },
  course: {
    place: 'half-beat-bounce',
    fresh: ['half-beat-bounce'],
    met: { inversions: 12 },
    tempos: { 'straight-beat': 90 },
    solidDays: { 'straight-beat': ['2026-12-20'] },
    reviews: {
      'straight-beat': {
        due: '2026-12-25',
        days: 2,
        slipped: true,
        piece: 'auld-lang-syne',
      },
    },
    tune: true,
  },
  customProgressions: [
    {
      id: 'progression-abc123',
      name: 'Mine',
      mode: 'major',
      key: 7,
      bars: parseBars('I | V/7 | vi | IV'),
    },
  ],
  songsByEar: {
    step: 3,
    key: 7,
    recent: [0, 2],
    heard: { ii: ['missed', 'first-try'] },
  },
  wrongNotes: { '0:maj': { '4>3': { times: 3, since: 1 } } },
  theory: { keys: { 'major:0': { recent: [false, true], passed: true } } },
}

const pieces: PiecesState = {
  version: PIECES_VERSION,
  keyboard: 61,
  pieces: [
    {
      id: 'a',
      name: 'Waltz',
      bars: 32,
      parts: 2,
      part: 1,
      openedAt: 5,
      choices: {
        hands: 'left',
        bars: { from: 4, to: 5, start: 0.75, end: 0.5 },
        pace: 'time',
        speed: 75,
        trouble: true,
        repeats: true,
        climbs: true,
        straightOn: true,
        earlyLate: true,
        stallWaits: true,
      },
      marks: [{ bar: 4, slips: 2, clean: 1 }],
      fingers: [
        { bar: 4, at: 0, hand: 'left', midi: 48, finger: 5 },
        { bar: 4, at: 0.25, hand: 'right', midi: 72, finger: null },
      ],
      trouble: [
        { bar: 4, at: 0.25, hand: 'right', midi: 72, slips: 3, clean: 1 },
      ],
    },
  ],
}

const roundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

const BUMP =
  'the saved shape changed: if a field was added, bump the version and add a migration (migrate.ts, pieces.ts), then record the new shape below'

describe('the saved shapes', () => {
  it('piano, at its version', () => {
    // Nothing in the example is lost on the way, or the shape would miss it.
    const saved = migrateState(roundTrip(piano))
    expect(saved).toEqual(piano)
    expect(
      { version: SCHEMA_VERSION, fields: fieldPaths(saved) },
      BUMP,
    ).toEqual({ version: 6, fields: PIANO_V6 })
  })

  it('pieces, at their version', () => {
    const saved = sanitizePieces(roundTrip(pieces))
    expect(saved).toEqual(pieces)
    expect(
      { version: PIECES_VERSION, fields: fieldPaths(saved) },
      BUMP,
    ).toEqual({ version: 6, fields: PIECES_V6 })
  })
})

describe('a save from 1.25.0, before the versions moved', () => {
  it('loads with every field, and nothing of what came later, as piano v6', () => {
    const older = { ...(roundTrip(piano) as object), version: 2 }
    const { routine } = defaultState()
    expect(migrateState(older)).toEqual({ ...piano, theory: {}, routine })
  })

  it('loads whole from 1.29.0, with no goal in the routine', () => {
    const older = { ...(roundTrip(piano) as object), version: 4 }
    const { routine } = defaultState()
    expect(migrateState(older)).toEqual({ ...piano, routine })
  })

  it('loads from 1.30.0, with Reading’s marks on', () => {
    const { unmarked: _, ...reading } = piano.reading
    const older = roundTrip({ ...piano, version: 5, reading })
    expect(migrateState(older)).toEqual({
      ...piano,
      reading: { ...reading, unmarked: false },
    })
  })

  it('loads with every field, as pieces v6', () => {
    const older = { ...(roundTrip(pieces) as object), version: 1 }
    expect(sanitizePieces(older)).toEqual(pieces)
  })

  it('loads whole from 1.32.0, with no finger numbers', () => {
    const [{ fingers: _, ...piece }] = pieces.pieces as [Piece]
    const older = roundTrip({ ...pieces, version: 4, pieces: [piece] })
    expect(sanitizePieces(older)).toEqual({ ...pieces, pieces: [piece] })
  })

  it('loads whole from 1.33.0, with no trouble notes and the switch off', () => {
    const [{ trouble: _, choices, ...piece }] = pieces.pieces as [Piece]
    const { trouble: __, ...before } = choices!
    const older = roundTrip({
      ...{ ...pieces, version: 5 },
      pieces: [{ ...piece, choices: before }],
    })
    expect(sanitizePieces(older)).toEqual({
      ...pieces,
      pieces: [{ ...piece, choices: { ...before, trouble: false } }],
    })
  })
})

// A window still on 1.25.0 read piano v2 and pieces v1, with these sanitizers.
const pianoOn125 = (kv: KeyValueStore) =>
  new SavedState(kv, STATE_STORAGE_KEY, sanitizeStateV2({}), (raw) =>
    sanitizeStateV2(raw as Record<string, unknown>),
  )
const piecesOn125 = (kv: KeyValueStore) =>
  new SavedState(
    kv,
    PIECES_STORAGE_KEY,
    { ...sanitizePieces(null), version: 1 },
    (raw) => ({ ...sanitizePieces(raw), version: 1 }),
  )

describe('a window still on 1.25.0 beside this build', () => {
  it('stops saving the piano side rather than drop what it doesn’t know', () => {
    const browser = fakeBrowser()
    const older = pianoOn125(browser.open())
    const newer = new AppStorage(browser.open())
    newer.replace(piano)
    const text = browser.data.get(STATE_STORAGE_KEY)
    older.update((state) => ({ ...state, bestComboStreak: 99 }))
    expect(browser.data.get(STATE_STORAGE_KEY)).toBe(text)
  })

  it('stops saving the pieces too', () => {
    const browser = fakeBrowser()
    const older = piecesOn125(browser.open())
    const newer = new PiecesStorage(browser.open())
    newer.replace(pieces)
    const text = browser.data.get(PIECES_STORAGE_KEY)
    older.update((state) => ({ ...state, keyboard: 88 }))
    expect(browser.data.get(PIECES_STORAGE_KEY)).toBe(text)
  })
})

// The shapes at the versions above. A bump records the new one in its place.
const PIANO_V6 = [
  'bestComboStreak',
  'bestScaleComboStreak',
  'comboStats.0:maj:any.attempts',
  'comboStats.0:maj:any.firstTrySuccesses',
  'comboStats.0:maj:any.recentOutcomes[]',
  'comboStats.0:maj:any.timeToCorrectMs[]',
  'course.fresh[]',
  'course.met.inversions',
  'course.place',
  'course.reviews.straight-beat.days',
  'course.reviews.straight-beat.due',
  'course.reviews.straight-beat.piece',
  'course.reviews.straight-beat.slipped',
  'course.solidDays.straight-beat[]',
  'course.tempos.straight-beat',
  'course.tune',
  'customPresets[].id',
  'customPresets[].kind',
  'customPresets[].name',
  'customPresets[].pool.chordTypes[]',
  'customPresets[].pool.kind',
  'customPresets[].pool.roots[]',
  'customPresets[].pool.scaleTypes[]',
  'customPresets[].shapeIds[]',
  'customPresets[].voicingIds[]',
  'customProgressions[].bars[][].bass.degree',
  'customProgressions[].bars[][].bass.semitones',
  'customProgressions[].bars[][].root.degree',
  'customProgressions[].bars[][].root.semitones',
  'customProgressions[].bars[][].typeId',
  'customProgressions[].id',
  'customProgressions[].key',
  'customProgressions[].mode',
  'customProgressions[].name',
  'customVoicingRules[].bass.degree',
  'customVoicingRules[].bass.kind',
  'customVoicingRules[].doubling',
  'customVoicingRules[].id',
  'customVoicingRules[].kind',
  'customVoicingRules[].leftHand[]',
  'customVoicingRules[].name',
  'customVoicingRules[].rightHand[]',
  'customVoicingRules[].span.min',
  'dailyRecords.2026-12-22.activeMinutes',
  'dailyRecords.2026-12-22.dailyMinutes.chords',
  'dailyRecords.2026-12-22.dailyMinutes.scales',
  'dailyRecords.2026-12-22.date',
  'dailyRecords.2026-12-22.ear.firstTrySuccesses',
  'dailyRecords.2026-12-22.ear.prompts',
  'dailyRecords.2026-12-22.ear.timeToCorrectMs',
  'dailyRecords.2026-12-22.ear.timedPrompts',
  'dailyRecords.2026-12-22.firstTrySuccesses',
  'dailyRecords.2026-12-22.prompts',
  'dailyRecords.2026-12-22.scales.firstTrySuccesses',
  'dailyRecords.2026-12-22.scales.prompts',
  'dailyRecords.2026-12-22.scales.timeToCorrectMs',
  'dailyRecords.2026-12-22.scales.timedPrompts',
  'dailyRecords.2026-12-22.smooth.firstTrySuccesses',
  'dailyRecords.2026-12-22.smooth.prompts',
  'dailyRecords.2026-12-22.smooth.timeToCorrectMs',
  'dailyRecords.2026-12-22.smooth.timedPrompts',
  'dailyRecords.2026-12-22.songsByEar.firstTrySuccesses',
  'dailyRecords.2026-12-22.songsByEar.prompts',
  'dailyRecords.2026-12-22.songsByEar.timeToCorrectMs',
  'dailyRecords.2026-12-22.songsByEar.timedPrompts',
  'dailyRecords.2026-12-22.timeToCorrectMs',
  'dailyRecords.2026-12-22.timedPrompts',
  'lastMidiDevice.id',
  'lastMidiDevice.name',
  'presetProgress.major-triads.aheadIndices[]',
  'presetProgress.major-triads.masteredIndices[]',
  'presetProgress.major-triads.setAsideIndices[]',
  'presetProgress.major-triads.unlockedCount',
  'presetSelection.diatonicKey',
  'presetSelection.presetId',
  'reading.again',
  'reading.beat',
  'reading.days.2026-12-22.2.beats',
  'reading.days.2026-12-22.2.inRhythm',
  'reading.days.2026-12-22.2.ms',
  'reading.days.2026-12-22.2.pages',
  'reading.days.2026-12-22.2.right',
  'reading.days.2026-12-22.2.skills.leaps.right',
  'reading.days.2026-12-22.2.skills.leaps.tries',
  'reading.days.2026-12-22.2.spots',
  'reading.days.2026-12-22.2.timed',
  'reading.length',
  'reading.level',
  'reading.recent[]',
  'reading.tempo',
  'reading.unmarked',
  'reading.vanish',
  'routine.folded',
  'routine.goal.id',
  'routine.goal.kind',
  'routine.lastEasy',
  'scalePresetId',
  'settings.allowOctaveDoubling',
  'settings.autoAdvanceMs',
  'settings.chimeEnabled',
  'settings.chordHand',
  'settings.chordNameSize',
  'settings.dailyCapMinutes',
  'settings.dailyChordShare',
  'settings.holdNewUnlocks',
  'settings.judgmentDelayMs',
  'settings.learningAtOnce',
  'settings.pianoSoundEnabled',
  'settings.randomRootNames',
  'settings.scaleFingeringShown',
  'settings.scaleHand',
  'settings.songChordCount',
  'settings.songKey',
  'settings.songKeyMoves',
  'settings.songProgression',
  'settings.songShowExample',
  'settings.songTempoBpm',
  'settings.staffEnabled',
  'settings.staffKeyEnabled',
  'settings.strictExtraNotes',
  'settings.unlockByFifths',
  'side',
  'songsByEar.heard.ii[]',
  'songsByEar.key',
  'songsByEar.recent[]',
  'songsByEar.step',
  'theory.keys.major:0.passed',
  'theory.keys.major:0.recent[]',
  'version',
  'wrongNotes.0:maj.4>3.since',
  'wrongNotes.0:maj.4>3.times',
]
const PIECES_V6 = [
  'keyboard',
  'pieces[].bars',
  'pieces[].choices.bars.end',
  'pieces[].choices.bars.from',
  'pieces[].choices.bars.start',
  'pieces[].choices.bars.to',
  'pieces[].choices.climbs',
  'pieces[].choices.earlyLate',
  'pieces[].choices.hands',
  'pieces[].choices.pace',
  'pieces[].choices.repeats',
  'pieces[].choices.speed',
  'pieces[].choices.stallWaits',
  'pieces[].choices.straightOn',
  'pieces[].choices.trouble',
  'pieces[].fingers[].at',
  'pieces[].fingers[].bar',
  'pieces[].fingers[].finger',
  'pieces[].fingers[].hand',
  'pieces[].fingers[].midi',
  'pieces[].id',
  'pieces[].marks[].bar',
  'pieces[].marks[].clean',
  'pieces[].marks[].slips',
  'pieces[].name',
  'pieces[].openedAt',
  'pieces[].part',
  'pieces[].parts',
  'pieces[].trouble[].at',
  'pieces[].trouble[].bar',
  'pieces[].trouble[].clean',
  'pieces[].trouble[].hand',
  'pieces[].trouble[].midi',
  'pieces[].trouble[].slips',
  'version',
]

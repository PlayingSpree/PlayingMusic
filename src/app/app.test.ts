import { describe, expect, it } from 'vitest'
import {
  AppStorage as PianoStorage,
  defaultState as pianoDefaults,
  exportBackupJson,
  PIECES_VERSION,
  PiecesStorage,
  type PiecesState,
} from '../piano/storage'
import {
  AppStorage as MelodiesStorage,
  defaultState as melodiesDefaults,
  exportStateJson,
} from '../melodies/storage'
import type { KeyValueStore } from '../shared/kv'
import { lastDateKeys } from '../shared/days'
import { fakeFiles } from '../shared/testing'
import { NEW_PIECE } from '../piano/practice/pieces/choices'
import { exportAppBackup, parseAppBackup, type AppBackup } from './backup'
import { goalDown, goalUp } from './goalSteps'
import { defaultPart } from './part'
import { restoreBackup, restoredGoal } from './restore'

const APP = { goalMinutes: 15, noteVolume: 0.6 }
const NOW = new Date('2026-12-22T09:30:00Z')
const DAY = { '2026-12-20': { date: '2026-12-20', activeMinutes: 12 } }
const piano = {
  ...pianoDefaults(),
  bestComboStreak: 17,
  lastMidiDevice: { id: 'there', name: 'Studio piano' },
}
const melodies = { ...melodiesDefaults(), dailyRecords: DAY }

const SCORE = new TextEncoder().encode('<score-partwise/>')
const NAMED = { name: 'Waltz', bars: 32, parts: 1, part: null, openedAt: 5 }
const pieces: PiecesState = {
  version: PIECES_VERSION,
  keyboard: 61,
  pieces: [{ ...NAMED, id: 'a' }],
}
const everything = async () => {
  const files = fakeFiles()
  files.data.set('a', SCORE)
  return (await exportAppBackup(APP, piano, melodies, pieces, files, NOW)).json
}
// A file from before Pieces.
const versionOne = async () => {
  const file = JSON.parse(await everything()) as Record<string, unknown>
  delete file.pieces
  return JSON.stringify({ ...file, version: 1 })
}

function memoryKV(accepts: (value: string) => boolean = () => true) {
  const data = new Map<string, string>()
  const kv: KeyValueStore = {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      if (!accepts(value)) return false
      data.set(key, value)
      return true
    },
  }
  return kv
}

function parsed(json: string) {
  const result = parseAppBackup(json)
  if (!result.ok) throw new Error(result.error)
  return result.backup
}

describe('backup', () => {
  it('round-trips the goal, both sides and the pieces', async () => {
    expect(parsed(await everything())).toEqual({
      exportedAt: '2026-12-22T09:30:00.000Z',
      goalMinutes: 15,
      noteVolume: 0.6,
      previousGoal: null,
      piano,
      melodies,
      pieces: { state: pieces, files: new Map([['a', SCORE]]) },
    })
  })

  it('still reads version 1, which has no pieces', async () => {
    expect(parsed(await versionOne())).toMatchObject({
      goalMinutes: 15,
      piano,
      melodies,
      pieces: null,
    })
  })

  it('restores a file from 1.25.0, from before the versions moved', async () => {
    const file = JSON.parse(await everything()) as {
      piano: { state: { version: number } }
      pieces: { version: number }
    }
    file.piano.state.version = 2
    file.pieces.version = 1
    expect(parsed(JSON.stringify(file))).toEqual(parsed(await everything()))
  })

  it('is newer than 1.25.0 reads, which refuses it', async () => {
    // 1.25.0 read up to piano v2 and pieces v1: it says so rather than restore
    // the file without the fields it doesn't know (DESIGN.md §4).
    const file = JSON.parse(await everything()) as {
      piano: { state: { version: number } }
      pieces: { version: number }
    }
    expect(file.piano.state.version).toBeGreaterThan(2)
    expect(file.pieces.version).toBeGreaterThan(1)
  })

  it('brings back what was picked for a piece, and its marks', async () => {
    const practiced: PiecesState = {
      ...pieces,
      pieces: [
        {
          ...NAMED,
          id: 'a',
          choices: {
            hands: 'left',
            bars: { from: 4, to: 5 },
            pace: 'time',
            speed: 75,
            repeats: true,
            climbs: true,
            trouble: true,
            straightOn: true,
            earlyLate: true,
            stallWaits: true,
          },
          marks: [{ bar: 4, slips: 2, clean: 1 }],
        },
      ],
    }
    const files = fakeFiles()
    files.data.set('a', SCORE)
    const { json } = await exportAppBackup(
      APP,
      piano,
      melodies,
      practiced,
      files,
      NOW,
    )
    expect(parsed(json).pieces?.state).toEqual(practiced)

    // One from before there were options, and one from before pieces could be
    // played in time.
    const [three] = json.match(/,\s*"repeats":\s*true[^}]*/) ?? []
    const [two] = json.match(/,\s*"pace":\s*"time"[^}]*/) ?? []
    const from = (cut = 'nothing found') =>
      parsed(json.replace(cut, '')).pieces?.state.pieces[0]
    const loop = { hands: 'left', bars: { from: 4, to: 5 } }
    const marks = [{ bar: 4, slips: 2, clean: 1 }]
    expect(from(three)).toMatchObject({
      choices: { ...NEW_PIECE, ...loop, pace: 'time', speed: 75 },
      marks,
    })
    expect(from(two)).toMatchObject({
      choices: { ...NEW_PIECE, ...loop },
      marks,
    })
  })

  it('keeps a piece whose file the browser has lost', async () => {
    const { json } = await exportAppBackup(
      APP,
      piano,
      melodies,
      pieces,
      fakeFiles(),
      NOW,
    )
    expect(parsed(json).pieces).toEqual({ state: pieces, files: new Map() })
  })

  it('backs up everything else when the pieces can’t be read', async () => {
    const files = fakeFiles()
    files.get = () => Promise.reject(new Error('Blocked'))
    const { json, complete } = await exportAppBackup(
      APP,
      piano,
      melodies,
      pieces,
      files,
      NOW,
    )
    expect(complete).toBe(false)
    expect(parsed(json)).toMatchObject({ piano, melodies, pieces: null })
  })

  it('refuses pieces that are damaged or not scores', async () => {
    const file = JSON.parse(await everything()) as { pieces: object }
    for (const broken of [
      null,
      [],
      {},
      { ...file.pieces, version: PIECES_VERSION + 1 },
      { ...file.pieces, files: { a: '%%%' } },
      { ...file.pieces, files: { a: 7 } },
      { ...file.pieces, files: { a: btoa('https://example.com/a.xml') } },
    ]) {
      const result = parseAppBackup(JSON.stringify({ ...file, pieces: broken }))
      expect(result.ok, JSON.stringify(broken)).toBe(false)
    }
  })

  it('reads either separate app’s file as that side alone', () => {
    const chord = parsed(exportBackupJson(piano, NOW))
    expect(chord).toMatchObject({ piano, melodies: null, goalMinutes: null })
    const ear = parsed(exportStateJson(melodies))
    expect(ear).toMatchObject({ piano: null, melodies, goalMinutes: null })
  })

  it('finds the note volume an older Melodies backup kept', async () => {
    const older = JSON.parse(exportStateJson(melodies)) as { settings: object }
    older.settings = { ...older.settings, noteVolume: 0.3 }
    expect(parsed(JSON.stringify(older)).noteVolume).toBe(0.3)
    const file = JSON.parse(await everything()) as {
      noteVolume?: number
    }
    expect(
      parsed(JSON.stringify({ ...file, melodies: older })).noteVolume,
    ).toBe(0.6)
    delete file.noteVolume
    expect(
      parsed(JSON.stringify({ ...file, melodies: older })).noteVolume,
    ).toBe(0.3)
    // One that holds none leaves this browser's alone.
    expect(parsed(exportStateJson(melodies)).noteVolume).toBeNull()
  })

  it('refuses junk, other files, a newer version and half a file', async () => {
    const file = JSON.parse(await everything()) as object
    for (const json of [
      '{nope',
      'null',
      '[]',
      '{"kind":"playingchord-library","version":2}',
      JSON.stringify({ ...file, version: 3 }),
      JSON.stringify({ ...file, melodies: undefined }),
      JSON.stringify({ ...file, piano: { kind: 'playingchord-backup' } }),
    ]) {
      expect(parseAppBackup(json).ok, json.slice(0, 60)).toBe(false)
    }
  })
})

describe('restoreBackup', () => {
  it('replaces both sides and the goal, keeping this machine’s keyboard', async () => {
    const p = new PianoStorage(memoryKV())
    const m = new MelodiesStorage(memoryKV())
    const goals: number[] = []
    const backup = parsed(await everything())
    const volumes: number[] = []
    const files = fakeFiles()
    files.data.set('old', SCORE)
    const s = new PiecesStorage(memoryKV())
    s.replace({ ...pieces, pieces: [{ ...NAMED, id: 'old' }], keyboard: 49 })
    expect(
      await restoreBackup(
        backup,
        p,
        m,
        (goal) => goals.push(goal),
        10,
        (volume) => volumes.push(volume),
        s,
        files,
      ),
    ).toBe(true)
    expect(volumes).toEqual([0.6])
    expect(p.state).toEqual({ ...piano, lastMidiDevice: null })
    expect(m.state).toEqual(melodies)
    expect(goals).toEqual([15])
    // The piece is back with its file, the one that was here is gone, and the
    // keyboard's size is still this machine's.
    const [id = ''] = files.data.keys()
    expect(s.state).toEqual({
      version: PIECES_VERSION,
      keyboard: 49,
      pieces: [{ ...NAMED, id }],
    })
    expect(files.data).toEqual(new Map([[id, SCORE]]))
  })

  it('keeps the routine on its piece, which has a new id here', async () => {
    const goal = { kind: 'piece', id: 'a' } as const
    const { json } = await exportAppBackup(
      APP,
      { ...piano, routine: { goal, lastEasy: 'chords', folded: false } },
      melodies,
      pieces,
      fakeFiles(),
      NOW,
    )
    const p = new PianoStorage(memoryKV())
    const s = new PiecesStorage(memoryKV())
    const restored = await restoreBackup(
      parsed(json),
      p,
      new MelodiesStorage(memoryKV()),
      () => {},
      10,
      () => {},
      s,
      fakeFiles(),
    )
    expect(restored).toBe(true)
    const [piece] = s.state.pieces
    expect(piece?.id).not.toBe('a')
    expect(p.state.routine).toEqual({
      goal: { kind: 'piece', id: piece?.id },
      lastEasy: 'chords',
      folded: false,
    })
  })

  it('reads a backup from before the routine, with no goal in it', async () => {
    const file = JSON.parse(await everything()) as {
      piano: { state: Record<string, unknown> }
    }
    file.piano.state.version = 4
    delete file.piano.state.routine
    expect(parsed(JSON.stringify(file)).piano).toEqual(piano)
  })

  it('leaves the pieces here alone for a version 1 backup', async () => {
    const files = fakeFiles()
    files.data.set('a', SCORE)
    const s = new PiecesStorage(memoryKV())
    s.replace(pieces)
    const landed = await restoreBackup(
      parsed(await versionOne()),
      new PianoStorage(memoryKV()),
      new MelodiesStorage(memoryKV()),
      () => {},
      10,
      () => {},
      s,
      files,
    )
    expect(landed).toBe(true)
    expect(s.state).toEqual(pieces)
    expect(files.data.size).toBe(1)
  })

  it('changes nothing when the pieces can’t be saved', async () => {
    const backup = parsed(await everything())
    for (const [filesFit, listFits] of [
      [false, true],
      [true, false],
    ]) {
      const p = new PianoStorage(memoryKV())
      const m = new MelodiesStorage(memoryKV())
      const files = fakeFiles(() => filesFit === true)
      files.data.set('old', SCORE)
      const s = new PiecesStorage(
        memoryKV((v) => listFits === true || !v.includes('Waltz')),
      )
      const goals: number[] = []
      const landed = await restoreBackup(
        backup,
        p,
        m,
        (goal) => goals.push(goal),
        10,
        () => {},
        s,
        files,
      )
      expect(landed).toBe(false)
      expect(p.state).toEqual(pianoDefaults())
      expect(m.state).toEqual(melodiesDefaults())
      expect(s.state.pieces).toEqual([])
      expect([...files.data.keys()]).toEqual(['old'])
      expect(goals).toEqual([])
    }
  })

  it('needs no room for files when the backup has none', async () => {
    const none = { ...pieces, pieces: [] }
    const nowhere = fakeFiles(() => false)
    const { json } = await exportAppBackup(
      APP,
      piano,
      melodies,
      none,
      nowhere,
      NOW,
    )
    const p = new PianoStorage(memoryKV())
    const landed = await restoreBackup(
      parsed(json),
      p,
      new MelodiesStorage(memoryKV()),
      () => {},
      10,
      () => {},
      new PiecesStorage(memoryKV()),
      nowhere,
    )
    expect(landed).toBe(true)
    expect(p.state).toEqual({ ...piano, lastMidiDevice: null })
  })

  it('leaves the side and goal a file doesn’t hold', async () => {
    const p = new PianoStorage(memoryKV())
    p.replace(piano)
    const m = new MelodiesStorage(memoryKV())
    const goals: number[] = []
    await restoreBackup(parsed(exportStateJson(melodies)), p, m, (g) =>
      goals.push(g),
    )
    expect(p.state).toEqual(piano)
    expect(m.state).toEqual(melodies)
    expect(goals).toEqual([])
  })

  it('takes a separate app’s goal along, so its streak survives', async () => {
    const file = (goalMinutes: number, dailyRecords: object = DAY) => {
      const state = JSON.parse(exportStateJson(melodies)) as {
        settings: object
      }
      return parsed(
        JSON.stringify({
          ...state,
          settings: { ...state.settings, goalMinutes },
          dailyRecords,
        }),
      )
    }
    const fresh = { piano: pianoDefaults(), melodies: melodiesDefaults() }
    const pianoDay = {
      date: '2026-12-21',
      activeMinutes: 10,
      prompts: 0,
      firstTrySuccesses: 0,
      timedPrompts: 0,
      timeToCorrectMs: 0,
    }
    const played = {
      ...fresh,
      piano: { ...pianoDefaults(), dailyRecords: { '2026-12-21': pianoDay } },
    }
    // Nothing practiced here yet: the file's goal, higher or lower.
    expect(restoredGoal(file(5), 10, fresh)).toBe(5)
    expect(restoredGoal(file(20), 10, fresh)).toBe(20)
    // Practiced on the other side: the lower, as on first launch (§4).
    expect(restoredGoal(file(5), 10, played)).toBe(5)
    expect(restoredGoal(file(20), 10, played)).toBe(10)
    // The app was never practiced in, or its file has no goal.
    expect(restoredGoal(file(5, {}), 10, fresh)).toBe(10)
    expect(restoredGoal(parsed(exportStateJson(melodies)), 10, fresh)).toBe(10)

    const chord = JSON.parse(exportBackupJson(piano, NOW)) as {
      state: { settings: object }
    }
    const chordFile = parsed(
      JSON.stringify({
        ...chord,
        state: {
          ...chord.state,
          settings: { ...chord.state.settings, dailyGoalMinutes: 5 },
          dailyRecords: { '2026-12-21': pianoDay },
        },
      }),
    )
    const goals: number[] = []
    await restoreBackup(
      chordFile,
      new PianoStorage(memoryKV()),
      new MelodiesStorage(memoryKV()),
      (goal) => goals.push(goal),
      10,
    )
    expect(goals).toEqual([5])
  })

  it('puts the first side back when the second can’t be saved', async () => {
    const p = new PianoStorage(memoryKV())
    const m = new MelodiesStorage(memoryKV((v) => !v.includes('2026-12-20')))
    const goals: number[] = []
    const backup = parsed(await everything())
    expect(
      await restoreBackup(
        backup,
        p,
        m,
        (goal) => goals.push(goal),
        10,
        () => {},
        new PiecesStorage(memoryKV()),
        fakeFiles(),
      ),
    ).toBe(false)
    expect(p.state).toEqual(pianoDefaults())
    expect(m.state).toEqual(melodiesDefaults())
    expect(goals).toEqual([])
  })

  // One quota for every key together, as localStorage has.
  function fullKV() {
    const data = new Map<string, string>()
    const used = () => [...data.values()].reduce((sum, v) => sum + v.length, 0)
    let room = Infinity
    const kv: KeyValueStore = {
      get: (key) => data.get(key) ?? null,
      set: (key, value) => {
        const more = value.length - (data.get(key)?.length ?? 0)
        if (used() + more > room) return false
        data.set(key, value)
        return true
      },
    }
    return { kv, leave: (free: number) => void (room = used() + free) }
  }
  const manyDays = Object.fromEntries(
    lastDateKeys('2026-12-20', 80).map((date) => [
      date,
      { date, activeMinutes: 12 },
    ]),
  )
  const manyPianoDays = Object.fromEntries(
    Object.entries(manyDays).map(([date, day]) => [
      date,
      {
        ...day,
        prompts: 40,
        firstTrySuccesses: 30,
        timedPrompts: 40,
        timeToCorrectMs: 90_000,
      },
    ]),
  )
  const file: AppBackup = {
    exportedAt: null,
    goalMinutes: null,
    noteVolume: null,
    previousGoal: null,
    piano: null,
    melodies: null,
    pieces: null,
  }
  const restore = (
    backup: AppBackup,
    p: PianoStorage,
    m: MelodiesStorage,
    s: PiecesStorage,
  ) =>
    restoreBackup(
      backup,
      p,
      m,
      () => {},
      10,
      () => {},
      s,
      fakeFiles(),
    )

  it('puts every side back when storage is nearly full', async () => {
    const { kv, leave } = fullKV()
    const p = new PianoStorage(kv)
    const m = new MelodiesStorage(kv)
    const s = new PiecesStorage(kv)
    p.update((state) => ({ ...state, dailyRecords: manyPianoDays }))
    leave(50)
    // Melodies grows into the room the piano side makes, so the piano side only
    // fits again once Melodies is back. The pieces don't fit at all.
    const manyPieces = Array.from({ length: 200 }, (_, i) => ({
      ...NAMED,
      id: `p${i}`,
    }))
    const landed = await restore(
      {
        ...file,
        piano: pianoDefaults(),
        melodies: { ...melodiesDefaults(), dailyRecords: manyDays },
        pieces: { state: { ...pieces, pieces: manyPieces }, files: new Map() },
      },
      p,
      m,
      s,
    )
    expect(landed).toBe(false)
    // What a reload finds.
    expect(new PianoStorage(kv).state.dailyRecords).toEqual(manyPianoDays)
    expect(new MelodiesStorage(kv).state).toEqual(melodiesDefaults())
    expect(new PiecesStorage(kv).state.pieces).toEqual([])
  })

  it('lands a side that only fits in the room another makes', async () => {
    const { kv, leave } = fullKV()
    const p = new PianoStorage(kv)
    const m = new MelodiesStorage(kv)
    const few = Object.fromEntries(Object.entries(manyPianoDays).slice(0, 20))
    m.update((state) => ({ ...state, dailyRecords: manyDays }))
    leave(50)
    const landed = await restore(
      {
        ...file,
        piano: { ...pianoDefaults(), dailyRecords: few },
        melodies: melodiesDefaults(),
      },
      p,
      m,
      new PiecesStorage(kv),
    )
    expect(landed).toBe(true)
    expect(new PianoStorage(kv).state.dailyRecords).toEqual(few)
    expect(new MelodiesStorage(kv).state).toEqual(melodiesDefaults())
  })
})

describe('defaultPart', () => {
  it('opens on Melodies without MIDI, or when only it was practiced', () => {
    expect(defaultPart(false, DAY, {})).toBe('melodies')
    expect(defaultPart(true, {}, DAY)).toBe('melodies')
    expect(defaultPart(true, DAY, DAY)).toBe('piano')
    expect(defaultPart(true, {}, {})).toBe('piano')
  })
})

describe('goal steps', () => {
  it('goes minute by minute up to 5, then in fives', () => {
    expect([1, 4, 5, 7, 10].map(goalUp)).toEqual([2, 5, 10, 10, 15])
    expect([1, 5, 7, 10, 15].map(goalDown)).toEqual([1, 4, 5, 5, 10])
  })
})

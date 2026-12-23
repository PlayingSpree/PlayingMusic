import { describe, expect, it } from 'vitest'
import {
  getChordType,
  getScaleType,
  spellingOf,
  spellRoot,
  type ChordTypeId,
  type ScaleTypeId,
} from '../theory'
import type { ChordCombo, ScaleCombo } from './combos'
import { createPrompt } from './prompts'
import {
  countRep,
  HABIT_TIMES,
  habitsIn,
  habitWords,
  isWrongNoteOf,
  readRunNote,
  readWrongNotes,
  RIGHTS_TO_CLEAR,
  WRONG_NOTES_KEPT,
  WrongNoteWatch,
  type WrongNote,
  type WrongNotes,
  type WrongNotesSource,
} from './wrongNotes'

const chord = (
  root: number,
  typeId: ChordTypeId,
  voicingId = 'any',
): ChordCombo => ({ root, typeId, voicingId })

const read = (combo: ChordCombo, ...pressed: number[]) =>
  readWrongNotes(pressed, createPrompt(combo))

const w = (right: number, played: number): WrongNote => ({ right, played })

function made(
  item: string,
  wrong: WrongNote[],
  times: number,
  all: WrongNotes = {},
): WrongNotes {
  let next = all
  for (let i = 0; i < times; i++) {
    next = countRep(next, item, wrong, false)
  }
  return next
}

const wordsOf = (all: WrongNotes) => habitsIn(all).map((h) => habitWords(h))

describe('reading a chord miss', () => {
  it('reads a note played in place of another, in any shape', () => {
    expect(read(chord(0, 'maj'), 60, 63, 67)).toEqual([w(4, 3)])
    expect(read(chord(0, 'maj'), 51, 55, 60, 72)).toEqual([w(4, 3)])
    expect(read(chord(0, 'sus4'), 60, 64, 67)).toEqual([w(5, 4)])
    expect(read(chord(0, 'maj'), 60, 62, 67)).toEqual([w(4, 2)])
  })

  it('reads half a shape, as far as it goes', () => {
    expect(read(chord(0, 'maj7'), 60, 63)).toEqual([w(4, 3)])
  })

  it('reads another chord as the notes that make it', () => {
    expect(read(chord(0, 'maj7'), 60, 63, 67, 70)).toEqual([w(4, 3), w(11, 10)])
    expect(read(chord(1, 'maj'), 62, 66, 69)).toEqual([
      w(0, 1),
      w(4, 5),
      w(7, 8),
    ])
  })

  it('hears nothing in a brushed key', () => {
    expect(read(chord(0, 'maj'), 60, 63, 64, 67)).toEqual([])
    expect(read(chord(0, 'maj'), 60, 64, 65)).toEqual([])
  })

  it('hears nothing in a hunt', () => {
    expect(read(chord(0, 'maj'), 63)).toEqual([])
    expect(read(chord(0, 'maj'), 61, 63)).toEqual([])
    expect(read(chord(0, 'maj'), 60, 63, 66, 68)).toEqual([])
    expect(read(chord(0, 'maj7'), 60, 62, 67, 69)).toEqual([])
  })

  it('hears nothing in the right notes', () => {
    expect(read(chord(0, 'maj', 'first-inversion'), 60, 64, 67)).toEqual([])
  })

  it('reads a block scale too', () => {
    const block: ScaleCombo = {
      kind: 'scale',
      root: 7,
      scaleTypeId: 'major',
      shapeId: 'block',
      hand: null,
    }
    const pressed = [55, 57, 59, 60, 62, 64, 65]
    expect(readWrongNotes(pressed, createPrompt(block))).toEqual([w(11, 10)])
  })
})

describe('reading a run', () => {
  const scale = (root: number, id: ScaleTypeId) => ({
    root,
    type: getScaleType(id),
  })

  it('reads the key outside the scale played for the next note', () => {
    expect(readRunNote(65, 66, scale(7, 'major'))).toEqual(w(11, 10))
    expect(readRunNote(67, 68, scale(9, 'harmonic-minor'))).toEqual(w(11, 10))
  })

  it('hears nothing in a note of the scale, or one far away', () => {
    expect(readRunNote(67, 66, scale(7, 'major'))).toBeNull()
    expect(readRunNote(63, 66, scale(7, 'major'))).toBeNull()
  })
})

describe('what is a habit', () => {
  it('is the same wrong note three times', () => {
    expect(habitsIn(made('0:maj', [w(4, 3)], HABIT_TIMES - 1))).toEqual([])
    expect(habitsIn(made('0:maj', [w(4, 3)], HABIT_TIMES))).toEqual([
      { items: ['0:maj'], wrong: [w(4, 3)], times: HABIT_TIMES },
    ])
  })

  it('is not three different ones', () => {
    let all = made('0:maj', [w(4, 3)], 2)
    all = made('0:maj', [w(7, 8)], 2, all)
    expect(habitsIn(all)).toEqual([])
  })

  const rights = (item: string, times: number, all: WrongNotes) => {
    let next = all
    for (let i = 0; i < times; i++) next = countRep(next, item, [], true)
    return next
  }

  it('is gone after three right answers since the last time', () => {
    let all = made('0:maj', [w(4, 3)], 3)
    all = rights('0:maj', RIGHTS_TO_CLEAR - 1, all)
    // Another miss says nothing about it, either way.
    all = countRep(all, '0:maj', [], false)
    expect(habitsIn(all)).toHaveLength(1)
    expect(rights('0:maj', 1, all)).toEqual({})
  })

  it('starts the right answers over when it comes back', () => {
    const all = rights('0:maj', 2, made('0:maj', [w(4, 3)], 3))
    expect(made('0:maj', [w(4, 3)], 1, all)).toEqual({
      '0:maj': { '4>3': { times: 4, since: 0 } },
    })
  })

  it('never adds up from a slip now and then', () => {
    let all: WrongNotes = {}
    for (let i = 0; i < 20; i++) {
      all = rights('0:maj', RIGHTS_TO_CLEAR, made('0:maj', [w(4, 3)], 1, all))
      expect(all).toEqual({})
    }
  })

  it('leaves the saved notes as they are when there is nothing to count', () => {
    const all = made('0:maj', [w(4, 3)], 1)
    expect(countRep(all, '2:min', [], true)).toBe(all)
    expect(countRep(all, '0:maj', [], false)).toBe(all)
  })

  it('keeps few per item, the latest', () => {
    let all: WrongNotes = {}
    for (const played of [1, 2, 3, 5, 6]) {
      all = countRep(all, '0:maj', [w(4, played)], false)
    }
    const keys = Object.keys(all['0:maj'] ?? {})
    expect(keys).toHaveLength(WRONG_NOTES_KEPT)
    expect(keys.at(-1)).toBe('4>6')
  })

  it('counts a note alone and with others, and names them together only then', () => {
    let all = made('0:dim', [w(3, 4)], 3)
    all = made('0:dim', [w(6, 7)], 3, all)
    expect(habitsIn(all).map((h) => h.wrong)).toEqual([[w(3, 4)], [w(6, 7)]])

    // Half the shape heard once: still the same E♭, and still C min7.
    all = made('0:maj7', [w(4, 3)], 1)
    all = made('0:maj7', [w(11, 10), w(4, 3)], 2, all)
    expect(habitsIn(all)).toMatchObject([{ wrong: [w(4, 3)], times: 3 }])
    all = made('0:maj7', [w(4, 3), w(11, 10)], 1, all)
    expect(habitsIn(all)).toMatchObject([
      { wrong: [w(4, 3), w(11, 10)], times: 3 },
    ])
  })

  it('is about the type once three of its roots share it', () => {
    let all = made('0:maj', [w(4, 3)], 1)
    all = made('5:maj', [w(4, 3)], 1, all)
    all = made('5:min', [w(3, 4)], 1, all)
    expect(habitsIn(all)).toEqual([])
    all = made('7:maj', [w(4, 3)], 4, all)
    expect(habitsIn(all)).toEqual([
      { items: ['0:maj', '5:maj', '7:maj'], wrong: [w(4, 3)], times: 6 },
    ])
  })
})

describe('in words', () => {
  it('names the notes, and the chord they make', () => {
    expect(wordsOf(made('0:maj', [w(4, 3)], 3))).toEqual([
      {
        name: 'C maj',
        plays: 'E♭ where E belongs',
        chord: 'C min',
        reminder: 'E, not E♭',
        again: 'You keep playing E♭ here',
      },
    ])
    expect(wordsOf(made('0:maj7', [w(4, 3), w(11, 10)], 3))[0]).toMatchObject({
      plays: 'E♭ and B♭ where E and B belong',
      chord: 'C min7',
    })
  })

  it('names only the chord when every note is off', () => {
    const all = made('1:maj', [w(0, 1), w(4, 5), w(7, 8)], 3)
    expect(wordsOf(all)[0]).toMatchObject({
      plays: 'D maj',
      chord: null,
      again: 'You keep playing D maj here',
    })
  })

  it('spells a white key plainly, and a black one beside the right note', () => {
    const plays = (item: string, wrong: WrongNote) =>
      wordsOf(made(item, [wrong], 3))[0]?.plays
    expect(plays('0:sus4', w(5, 4))).toBe('E where F belongs')
    expect(plays('2:maj', w(4, 3))).toBe('F where F♯ belongs')
    expect(plays('0:min', w(3, 1))).toBe('D♭ where E♭ belongs')
    expect(plays('4:maj', w(7, 8))).toBe('C where B belongs')
  })

  it('stays with the flats or sharps it is among', () => {
    const plays = (item: string, wrong: WrongNote, root?: string) => {
      const [habit] = habitsIn(made(item, [wrong], 3))
      const spell = root === undefined ? spellRoot : () => spellingOf(root)
      return habit && habitWords(habit, spell)?.plays
    }
    expect(plays('1:maj', w(0, 2), 'D♭')).toBe('E♭ where D♭ belongs')
    expect(plays('1:maj', w(4, 2), 'C♯')).toBe('D♯ where E♯ belongs')
    // As the chord it makes writes it: F sus4 has a B♭.
    expect(plays('5:maj', w(4, 5))).toBe('B♭ where A belongs')
    expect(plays('0:maj', w(7, 8))).toBe('G♯ where G belongs')
    // So does a chord on another root.
    expect(wordsOf(made('0:min7', [w(7, 8)], 3))[0]).toMatchObject({
      plays: 'A♭ where G belongs',
      chord: 'A♭ add9',
    })
    expect(wordsOf(made('6:maj', [w(7, 9)], 3))[0]).toMatchObject({
      plays: 'D♯ where C♯ belongs',
      chord: 'D♯ min',
    })
  })

  it('names no chord for a wrong note the chord itself has not got', () => {
    // LH root and 5th, RH the 2nd and 3rd: D♭ for the D is no C maj.
    const wrong = [w(2, 1)]
    expect(wordsOf(made('0:maj', wrong, 3))[0]).toMatchObject({
      plays: 'D♭ where D belongs',
      chord: null,
    })
    let all = made('0:maj', wrong, 1)
    all = made('5:maj', wrong, 1, all)
    all = made('7:maj', wrong, 1, all)
    expect(wordsOf(all)[0]?.chord).toBeNull()
  })

  it('goes by the name the root is asked by', () => {
    const [habit] = habitsIn(made('3:min', [w(3, 4)], 3))
    const words = habit && habitWords(habit, () => spellingOf('D♯'))
    expect(words).toMatchObject({
      name: 'D♯ min',
      plays: 'G where F♯ belongs',
      chord: 'D♯ maj',
    })
  })

  it('names a scale and its note', () => {
    const all = made('s:9:harmonic-minor', [w(11, 10)], 3)
    expect(wordsOf(all)[0]).toMatchObject({
      name: 'A harmonic minor',
      plays: 'G where G♯ belongs',
      chord: null,
    })
  })

  it('names the step for a whole type', () => {
    let all: WrongNotes = {}
    for (const root of [0, 5, 7]) {
      all = made(`${root}:maj7`, [w(4, 3), w(11, 10)], 1, all)
      all = made(`s:${root}:harmonic-minor`, [w(11, 10)], 1, all)
    }
    expect(wordsOf(all)).toEqual([
      expect.objectContaining({
        name: 'maj7 chords',
        plays: 'the 3rd and the 7th a half step low',
        chord: 'min7',
      }),
      expect.objectContaining({
        name: 'harmonic minor scales',
        plays: 'the 7th a half step low',
        again: 'You keep missing the 7th in harmonic minor scales',
      }),
    ])
  })

  it('has words for every wrong note that can be saved', () => {
    for (const { id } of [getChordType('dom13'), getChordType('dim7')]) {
      for (let right = 0; right < 12; right++) {
        for (let played = 0; played < 12; played++) {
          const note = w(right, played)
          if (!isWrongNoteOf(`1:${id}`, note)) continue
          expect(wordsOf(made(`1:${id}`, [note], 3))[0]?.plays).toMatch(
            /^[A-G][♭♯]* where [A-G][♭♯]* belongs$/,
          )
        }
      }
    }
  })
})

describe('over a session', () => {
  function watch(saved: WrongNotes = {}) {
    let all = saved
    const source: WrongNotesSource = {
      all: () => all,
      save: (next) => {
        all = next
      },
    }
    return { watch: new WrongNoteWatch(source), all: () => all }
  }

  it('says it at the third time, and in the Report', () => {
    const s = watch(made('0:maj', [w(4, 3)], 1))
    s.watch.promptShown()
    expect(s.watch.noted('0:maj', [w(4, 3)])).toBeNull()
    s.watch.repDone('0:maj', false)
    expect(s.watch.report()).toBeNull()
    s.watch.promptShown()
    expect(s.watch.noted('0:maj', [w(4, 3)])).toBe('You keep playing E♭ here')
    s.watch.repDone('0:maj', false)
    expect(s.watch.report()).toMatchObject({
      habits: [{ name: 'C maj' }],
      fixed: [],
    })
  })

  it('speaks only of what was played just now', () => {
    let saved = made('0:dim', [w(3, 4)], 2)
    saved = made('0:dim', [w(6, 7)], 3, saved)
    const s = watch(saved)
    s.watch.promptShown()
    expect(s.watch.noted('0:dim', [w(3, 4)])).toBe('You keep playing E here')
  })

  it('counts a wrong note once a rep, however often a run meets it', () => {
    const s = watch()
    s.watch.promptShown()
    s.watch.noted('s:7:major', [w(11, 10)])
    s.watch.noted('s:7:major', [w(11, 10)])
    s.watch.repDone('s:7:major', false)
    expect(s.all()).toEqual({
      's:7:major': { '11>10': { times: 1, since: 0 } },
    })
  })

  it('saves nothing before the ✔', () => {
    const s = watch()
    s.watch.promptShown()
    s.watch.noted('0:maj', [w(4, 3)])
    s.watch.promptShown()
    s.watch.repDone('0:maj', true)
    expect(s.all()).toEqual({})
  })

  it('reports only what came up, and what was fixed', () => {
    let saved = made('0:maj', [w(4, 3)], 3)
    saved = made('2:min', [w(3, 4)], 3, saved)
    const s = watch(saved)
    expect(s.watch.watchFor(new Set(['0:maj']))).toMatchObject([
      { name: 'C maj', reminder: 'E, not E♭' },
    ])
    for (let i = 0; i < RIGHTS_TO_CLEAR; i++) {
      s.watch.promptShown()
      s.watch.repDone('0:maj', true)
    }
    expect(s.watch.report()).toMatchObject({
      habits: [],
      fixed: [{ name: 'C maj', reminder: 'E, not E♭' }],
    })
    // Back again: not fixed after all, and not yet a habit.
    s.watch.promptShown()
    s.watch.noted('0:maj', [w(4, 3)])
    s.watch.repDone('0:maj', false)
    expect(s.watch.report()).toBeNull()
  })

  it('says a type is fixed once, and not while it is back', () => {
    const third = [w(4, 3)]
    let saved = made('0:maj', third, 1)
    saved = made('5:maj', third, 1, saved)
    saved = made('7:maj', third, 1, saved)
    const s = watch(saved)
    const rights = (item: string) => {
      for (let i = 0; i < RIGHTS_TO_CLEAR; i++) {
        s.watch.promptShown()
        s.watch.repDone(item, true)
      }
    }
    rights('0:maj')
    s.watch.promptShown()
    s.watch.noted('2:maj', third)
    s.watch.repDone('2:maj', false)
    expect(s.watch.report()).toMatchObject({
      habits: [{ name: 'maj chords' }],
      fixed: [],
    })
    rights('2:maj')
    expect(s.watch.report()?.fixed).toHaveLength(1)
  })

  it('tells a whole type fixed too', () => {
    let saved = made('0:maj', [w(4, 3)], 1)
    saved = made('5:maj', [w(4, 3)], 1, saved)
    saved = made('7:maj', [w(4, 3)], 1, saved)
    const s = watch(saved)
    for (let i = 0; i < RIGHTS_TO_CLEAR; i++) {
      expect(s.watch.report()).toBeNull()
      s.watch.promptShown()
      s.watch.repDone('5:maj', true)
    }
    expect(s.watch.report()).toMatchObject({
      habits: [],
      fixed: [{ name: 'maj chords', plays: 'the 3rd a half step low' }],
    })
  })
})

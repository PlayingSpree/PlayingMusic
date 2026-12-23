import { describe, expect, it } from 'vitest'
import {
  ALL_PITCH_CLASSES,
  CHORD_TYPES,
  chordNumeral,
  readChordName,
  spellRoot,
  type OwnProgression,
} from '../theory'
import {
  addChord,
  barsInKey,
  captureChord,
  guessKey,
  MAX_OWN_CHORDS,
  nameChord,
  NO_CAPTURE,
  numeralName,
  progressionText,
  readProgression,
  removeLastChord,
} from './ownProgressions'
import { songChordLabel } from './song'

const words = (text: string) =>
  readProgression(text).bars.map((bar) => bar.map((c) => c.text).join(' '))

const messages = (text: string) =>
  readProgression(text).problems.map((p) => p.message)

const numerals = (text: string, key = guessKey(readProgression(text))) =>
  barsInKey(readProgression(text), key)
    .map((bar) => bar.map(chordNumeral).join(' '))
    .join(' | ')

const own = (text: string): OwnProgression => {
  const read = readProgression(text)
  const key = guessKey(read)
  return { id: 'progression-1', name: 'x', ...key, bars: barsInKey(read, key) }
}

describe('readProgression', () => {
  it('gives each chord a bar, however they are set apart', () => {
    for (const text of [
      'Am F C G',
      'Am - F - C - G',
      'Am-F-C-G',
      'Am, F, C, G',
      'Am – F → C\nG',
      'Am->F->C->G',
    ]) {
      expect(words(text)).toEqual(['Am', 'F', 'C', 'G'])
    }
    expect(words('A-7 D7')).toEqual(['A-7', 'D7'])
  })

  it('takes a dash right after a letter for minor', () => {
    const types = readProgression('C- F-, G | C-|').bars.flat()
    expect(types.map((c) => c.chord?.typeId)).toEqual([
      'min',
      'min',
      'maj',
      'min',
    ])
  })

  it('takes a bar from between two bar lines', () => {
    expect(words('| Am | F C | G |')).toEqual(['Am', 'F C', 'G'])
    expect(words('||: Am / / / | F :||')).toEqual(['Am', 'F'])
    // Line by line, so a sheet that mixes them reads as it looks.
    expect(words('Am F\n| C G |')).toEqual(['Am', 'F', 'C G'])
  })

  it('writes out repeats', () => {
    expect(words('C % % F')).toEqual(['C', 'C', 'C', 'F'])
    expect(words('| C G | % |')).toEqual(['C G', 'C G'])
    expect(words('Am F x2\nC G')).toEqual(['Am', 'F', 'Am', 'F', 'C', 'G'])
    expect(words('C G (×3)')).toHaveLength(6)
    expect(messages('% C')).toEqual(['% repeats the bar before it.'])
    // Alone it has nothing to repeat, and says so.
    expect(messages('Am F\nx2')).toEqual([
      'x2 goes at the end of the line it repeats.',
    ])
  })

  it('names what it can’t read, where it stands, and a close chord', () => {
    const text = 'Am G7sus4\nVerse C'
    const { bars, problems } = readProgression(text)
    expect(bars.flat().map((c) => c.chord !== null)).toEqual([
      true,
      false,
      false,
      true,
    ])
    expect(problems.map((p) => p.message)).toEqual([
      'The app doesn’t know the chord G7sus4.',
      '“Verse” isn’t a chord name.',
    ])
    const fix = problems[0]?.fix
    expect(fix && text.slice(fix.start, fix.end)).toBe('G7sus4')
    expect(fix?.text).toBe('G7')
    // One line on, the place is still counted from the start.
    const later = readProgression('Am\nF C5').problems[0]?.fix
    expect(later).toMatchObject({ start: 5, end: 7 })
  })

  it('stops at the longest it holds', () => {
    expect(messages('C '.repeat(MAX_OWN_CHORDS))).toEqual([])
    expect(messages('C '.repeat(MAX_OWN_CHORDS + 1))).toHaveLength(1)
    expect(messages('C G x99999')).toHaveLength(1)
  })

  it('names a very long word by its start', () => {
    const start = performance.now()
    const [message] = messages('A1'.repeat(50_000))
    expect(message?.length).toBeLessThan(80)
    expect(performance.now() - start).toBeLessThan(1000)
  })
})

describe('barsInKey', () => {
  it('turns names into degrees, the bass included', () => {
    expect(numerals('Am F C G')).toBe('i | ♭VI | ♭III | ♭VII')
    expect(numerals('| C C/E | Dm7 G7 |')).toBe('I I/3 | ii7 V7')
  })

  it('keeps a chord outside the key as it was written', () => {
    const c = { key: 0, mode: 'major' } as const
    expect(numerals('A7 Db Bb Fm', c)).toBe('VI7 | ♭II | ♭VII | iv')
    expect(numerals('F# Gb G# Ab', c)).toBe('♯IV | ♭V | ♯V | ♭VI')
    // A note of the key is that note however it was spelled.
    expect(numerals('G# D#', { key: 0, mode: 'minor' })).toBe('♭VI | ♭III')
  })

  it('goes back to the text it came from', () => {
    for (const text of [
      'Am F C G',
      'C E7 Am F♯°\nF Fm C G7',
      '| C | F C/E | Dm7 G7 | C |',
      'E♭maj7 A♭ B♭sus4 B♭',
      // Six sharps stay sharps: the minor key on D♯ is named E♭.
      'D♯m B F♯ C♯',
      'B C♯ F♯ D♯m',
      'E♭m C♭ G♭ D♭',
    ]) {
      expect(progressionText(own(text))).toBe(text)
    }
  })

  it('reads every name it writes, on every root, in every key', () => {
    for (const root of ALL_PITCH_CLASSES) {
      for (const { id } of CHORD_TYPES) {
        const name = songChordLabel(spellRoot(root), id)
        expect(readChordName(name)).toMatchObject({
          root: { pc: root },
          typeId: id,
        })
        for (const key of ALL_PITCH_CLASSES) {
          for (const mode of ['major', 'minor'] as const) {
            const bars = barsInKey(readProgression(name), { key, mode })
            const back = progressionText({ id: '', name: '', key, mode, bars })
            expect(readChordName(back)).toMatchObject({
              root: { pc: root },
              typeId: id,
            })
          }
        }
      }
    }
  })
})

describe('numeralName', () => {
  it('is the first four numerals', () => {
    expect(numeralName(own('C G Am F').bars)).toBe('I V vi IV')
    expect(numeralName(own('C G Am F C').bars)).toBe('I V vi IV …')
    expect(numeralName(own('C G/B Am').bars)).toBe('I V vi')
  })
})

describe('adding and taking off a chord', () => {
  it('goes at the end, in a bar of its own', () => {
    expect(addChord('', 'Am')).toBe('Am')
    expect(addChord('Am F ', 'C')).toBe('Am F C')
    expect(addChord('| Am | F C |', 'G')).toBe('| Am | F C | G |')
    expect(addChord('Am | F', 'G')).toBe('Am | F | G')
    expect(addChord('| C |\nAm', 'F')).toBe('| C |\nAm F')
  })

  it('takes the last one off with what set it apart', () => {
    expect(removeLastChord('Am F C ')).toBe('Am F')
    expect(removeLastChord('Am\nF')).toBe('Am')
    expect(removeLastChord('| Am | F |')).toBe('| Am')
    expect(removeLastChord('Am-F-C')).toBe('Am-F')
    expect(removeLastChord('Am, F, C')).toBe('Am, F')
    expect(removeLastChord('Am - F -')).toBe('Am')
    expect(removeLastChord('C- F-')).toBe('C-')
    expect(removeLastChord('Am')).toBe('')
    expect(removeLastChord('')).toBe('')
  })
})

describe('captureChord', () => {
  // Each step is the keys down after one key moved.
  const play = (...steps: number[][]) => {
    let capture = NO_CAPTURE
    let before: ReadonlySet<number> = new Set()
    const names: (string | null)[] = []
    for (const keys of steps) {
      const held = new Set(keys)
      const step = captureChord(capture, before, held)
      capture = step.capture
      before = held
      if (step.played !== null) {
        const named = nameChord(step.played)
        names.push(named.ok ? named.name : null)
      }
    }
    return names
  }

  it('takes a chord once, when it is let go', () => {
    expect(play([60], [60, 64], [60, 64, 67])).toEqual([])
    expect(
      play([60], [60, 64], [60, 64, 67], [64, 67], [67], [], [60]),
    ).toEqual(['C'])
  })

  it('tells chords apart when the hand never lifts whole', () => {
    // C, then Am with C and E kept down, then F with A and C kept down.
    expect(
      play(
        [60, 64, 67],
        [60, 64],
        [60, 64, 69],
        [60, 69],
        [60, 65, 69],
        [60, 65],
        [],
      ),
    ).toEqual(['C', 'Am', 'F'])
  })

  it('takes a repeated chord as another bar', () => {
    expect(play([60, 64, 67], [], [60, 64, 67], [])).toEqual(['C', 'C'])
  })

  it('passes over a slip that makes no chord', () => {
    expect(
      play([60, 64], [60, 64, 65], [60, 64], [60, 64, 67], [60, 64]),
    ).toEqual([null, 'C'])
  })
})

describe('nameChord', () => {
  it('names an inversion by its chord', () => {
    expect(nameChord([64, 67, 72])).toEqual({ ok: true, name: 'C' })
    expect(nameChord([48, 67, 72, 76])).toEqual({ ok: true, name: 'C' })
    expect(nameChord([63, 67, 70])).toEqual({ ok: true, name: 'E♭' })
  })

  it('says which notes it heard when they are no chord', () => {
    expect(nameChord([60, 67])).toEqual({
      ok: false,
      message: 'C G alone isn’t a chord. Hold all of it, then let go.',
    })
    expect(nameChord([60, 61, 62])).toEqual({
      ok: false,
      message: 'C C♯ D isn’t a chord the app knows, so nothing was added.',
    })
  })
})

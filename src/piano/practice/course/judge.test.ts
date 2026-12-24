import { describe, expect, it } from 'vitest'
import {
  getProgression,
  namedChord,
  pitchClass,
  progressionInKey,
  spellingOf,
  tuneNotes,
} from '../../theory'
import {
  ADD_TWOS,
  SEVENTHS,
  SIXTHS,
  SLASH_CHORDS,
  type CourseChord,
} from './chords'
import { notesToPlay, rightHandTones } from './hands'
import type { HandState, Verdict } from './judge'
import type { LaidNote } from './layOut'
import { getRhythm, RHYTHMS, type RhythmId } from './patterns'
import { BarRun, layLoop, type Part, type PlacedBar } from './run'
import { ALL_SHAPES, inShapes } from './shapes'
import { startTempo, TARGET_TEMPO, TEMPO_STEP } from './tempos'
import { keysFor, pressAll, type KeyPress, type Playing } from './testing'
import { DELIVERY_MS, ON_TIME_MS, ON_TIME_SHARE, REACH_MS } from './timing'

const chord = (root: string, type: 'maj' | 'min' | 'dom7' = 'maj') =>
  namedChord(spellingOf(root), type)
const C = chord('C')
const FOUR_CHORDS = progressionInKey(
  getProgression('one-six-four-five'),
  0,
).flat()

const START = 5000

const pitchClasses = (note: LaidNote) => notesToPlay(note).map(pitchClass)

function runOf(
  id: RhythmId,
  chords: readonly CourseChord[],
  tempo = startTempo(id),
  part: Part = 'both',
) {
  const rhythm = getRhythm(id)
  const run = new BarRun(START)
  for (const bar of layLoop(rhythm, chords)) {
    run.add({ ...bar, meter: rhythm.meter, beatsPerMinute: tempo, part })
  }
  return run
}

const play = (run: BarRun, how?: Playing): KeyPress[] =>
  run.bars.flatMap((bar) => keysFor(bar, how))

// Presses the keys and gives the verdicts, the clock ticking like a screen's.
function judged(run: BarRun, keys: readonly KeyPress[]): Verdict[] {
  const sorted = [...keys].sort((a, b) => a.at - b.at)
  const verdicts: Verdict[] = []
  let next = 0
  for (let now = START - 1000; now < run.endsAt + 1000; now += 16) {
    while ((sorted[next]?.at ?? Infinity) <= now) {
      const key = sorted[next++]
      if (key) run.press(key.note, key.at)
    }
    verdicts.push(...run.verdicts(now))
  }
  return verdicts
}

const slipsOf = (verdicts: readonly Verdict[]) =>
  verdicts.flatMap(({ bar, slips }) =>
    slips.map(({ kind, hand, count }) => `${bar}:${count} ${hand} ${kind}`),
  )

const states = (run: BarRun, bar = 0): (HandState | null)[] =>
  run
    .marks(bar)
    .flatMap(({ rh, lh }) => [rh?.state, lh?.state].map((s) => s ?? null))

const PLAYABLE = Object.keys(RHYTHMS) as RhythmId[]

// Those with a right hand that plays chords.
const CHORD_RHYTHMS = PLAYABLE.filter((id) =>
  RHYTHMS[id].notes.some(({ play }) => typeof play === 'string'),
)

function temposOf(id: RhythmId): number[] {
  const tempos: number[] = []
  for (let t = startTempo(id); t < TARGET_TEMPO[id]; t += TEMPO_STEP) {
    tempos.push(t)
  }
  return [...tempos, TARGET_TEMPO[id]]
}

describe('a player who is exactly in time', () => {
  it.each(PLAYABLE)('is never early or late: %s', (id) => {
    for (const tempo of temposOf(id)) {
      const run = runOf(id, FOUR_CHORDS, tempo)
      expect(slipsOf(judged(run, play(run))), `at ${tempo}`).toEqual([])
    }
  })

  it.each(PLAYABLE)('nor with the right hand alone: %s', (id) => {
    for (const tempo of temposOf(id)) {
      const run = runOf(id, FOUR_CHORDS, tempo, 'right')
      const verdicts = judged(run, play(run, { hands: ['rh'] }))
      expect(
        verdicts.every(({ right }) => right),
        `at ${tempo}`,
      ).toBe(true)
    }
  })

  // Nobody is exact: a steady player off by up to 80 ms, at every target.
  it.each(PLAYABLE)('nor when a little off: %s', (id) => {
    const wobble = [0, 60, -45, 80, -80, 25, -60]
    const run = runOf(id, FOUR_CHORDS, TARGET_TEMPO[id])
    const keys = play(run).map((key, i) => ({
      ...key,
      at: key.at + (wobble[i % wobble.length] ?? 0),
    }))
    expect(slipsOf(judged(run, keys))).toEqual([])
  })

  it('is clean on every chord of section 1', () => {
    for (const id of ['straight-beat', 'split-chord', 'twist'] as const) {
      const list = [...SEVENTHS, ...SIXTHS, ...ADD_TWOS, ...SLASH_CHORDS]
      const run = runOf(id, list)
      expect(slipsOf(judged(run, play(run)))).toEqual([])
    }
  })
})

describe('early and late', () => {
  const offBy = (id: RhythmId, tempo: number, off: number) => {
    const run = runOf(id, [C], tempo)
    const [first] = judged(run, play(run, { off }))
    return new Set(first?.slips.map(({ kind }) => kind))
  }

  it('allows 0.2 s either way', () => {
    expect(offBy('straight-beat', 60, ON_TIME_MS)).toEqual(new Set())
    expect(offBy('straight-beat', 60, -ON_TIME_MS)).toEqual(new Set())
    expect(offBy('straight-beat', 60, ON_TIME_MS + 1)).toEqual(
      new Set(['late']),
    )
    expect(offBy('straight-beat', 60, -ON_TIME_MS - 1)).toEqual(
      new Set(['early']),
    )
  })

  it('allows less between neighbours, so none is on time for two', () => {
    // Half beats at 112: 268 ms apart.
    const gap = 60_000 / 112 / 2
    const allowed = gap * ON_TIME_SHARE
    expect(allowed).toBeLessThan(gap / 2)
    expect(offBy('twist', 112, allowed - 1)).toEqual(new Set())
    expect(offBy('twist', 112, allowed + 1)).toEqual(new Set(['late']))
    expect(offBy('twist', 112, -allowed - 1)).toEqual(new Set(['early']))
  })

  it('says it was missed once it is far off, and that the key was extra', () => {
    const kinds = offBy('left-note-right-chord', 60, REACH_MS + 20)
    expect(kinds).toEqual(new Set(['missed', 'extra']))
  })

  it('marks the hand that was off', () => {
    const run = runOf('straight-beat', [C])
    const keys = [
      ...play(run, { hands: ['rh'] }),
      ...play(run, { hands: ['lh'], off: 300 }),
    ]
    expect(slipsOf(judged(run, keys))).toEqual(['0:0 lh late'])
  })

  // One key or chord late, the rest in time, in two bars.
  const unclean = (
    id: RhythmId,
    tempo: number,
    chords: readonly CourseChord[],
    late: { count: number; off: number; next?: number },
  ) => {
    const run = runOf(id, chords, tempo)
    const { countMs = 0 } = run.bars[0] ?? {}
    const from = (count: number) => START + count * countMs
    const keys = play(run).map((key) => {
      if (Math.abs(key.at - from(late.count)) < 1) {
        return { ...key, at: key.at + late.off }
      }
      const isNext = Math.abs(key.at - from(4)) < 1
      return isNext ? { ...key, at: key.at + (late.next ?? 0) } : key
    })
    const bad = judged(run, keys).filter(({ both }) => !both)
    return { bars: bad.map(({ bar }) => bar), slips: slipsOf(bad) }
  }

  it('is late for its own beat before it is early for the next', () => {
    // Halfway between the left hand’s last note and a chord that has it too.
    const am = chord('A', 'min')
    const late = { count: 3.5, off: 200 }
    expect(unclean('half-beat-bounce', 76, [C, am], late).slips).toEqual([
      '0:3.5 lh late',
    ])
  })

  it('costs one bar when a bar’s last chord is very late', () => {
    // Out of reach of its own beat, and nearly on the next bar’s.
    const f = chord('F')
    const late = { count: 3, off: 500 }
    expect(unclean('straight-beat', 90, [C, f], late).bars).toEqual([0])
    // Or taken for the next one, until that is played.
    const both = { count: 3.5, off: 320, next: 90 }
    expect(unclean('straight-beat-eighths', 60, [C, C], both).bars).toEqual([0])
  })

  it('doesn’t take a late left hand for the lowest note of the next chord', () => {
    // A is in F too, so it goes to the chord it nearly falls on.
    const chords = [chord('A', 'min'), chord('F')]
    const run = runOf('more-six-eight', chords, 40)
    const last = START + 5 * 500
    const keys = play(run).map((key) =>
      key.at === last ? { ...key, at: last + 300 } : key,
    )
    expect(slipsOf(judged(run, keys))).toEqual(['0:5 lh missed'])
  })

  it('takes a late message for the time of its key', () => {
    const run = runOf('straight-beat', [C])
    const at = START + ON_TIME_MS
    run.verdicts(at + DELIVERY_MS - 1)
    for (const note of [48, 60, 64, 67]) run.press(note, at)
    expect(states(run).slice(0, 2)).toEqual(['on', 'on'])
  })

  it('leaves a moment open until it is out of reach', () => {
    const run = runOf('straight-beat', [C])
    run.verdicts(START + REACH_MS)
    expect(states(run)[0]).toBe('waiting')
    run.verdicts(START + REACH_MS + DELIVERY_MS)
    expect(states(run)[0]).toBe('missed')
  })

  it('lets a rolled chord take its time', () => {
    const roll = (step: number) => {
      const run = runOf('static-broken-chord', [C])
      const keys = [48, 60, 64, 67].map((note, i) => ({
        note,
        at: START + i * step,
      }))
      return slipsOf(judged(run, keys))
    }
    expect(roll(150)).toEqual([])
    expect(roll(250)).not.toEqual([])
  })
})

describe('which keys are right', () => {
  // One bar of the straight beat, the right hand's chord given.
  const withRight = (
    keys: readonly number[],
    of: CourseChord = C,
    bass = 48,
  ) => {
    const run = runOf('straight-beat', [of])
    return slipsOf(
      judged(
        run,
        play(run, { as: ({ hand }) => (hand === 'lh' ? [bass] : keys) }),
      ),
    )
  }

  it('takes the chord in each inversion, with and without its root', () => {
    for (const keys of [
      [60, 64, 67],
      [64, 67, 72],
      [67, 72, 76],
      [64, 67],
      [67, 76],
    ]) {
      expect(withRight(keys), String(keys)).toEqual([])
    }
  })

  it('takes C7 as B♭ E G over C, and not without its seventh', () => {
    const C7 = chord('C', 'dom7')
    expect(rightHandTones(C7)).toEqual([4, 7, 10])
    expect(withRight([58, 64, 67], C7)).toEqual([])
    expect(withRight([60, 64, 67, 70], C7)).toEqual([])
    expect(withRight([60, 64, 67], C7)).not.toEqual([])
  })

  it('takes the root in every octave below', () => {
    for (const bass of [24, 36, 48]) {
      expect(withRight([60, 64, 67], C, bass), String(bass)).toEqual([])
    }
  })

  it('takes a chord tone doubled', () => {
    expect(withRight([60, 64, 67, 72])).toEqual([])
  })

  it('misses a note left out', () => {
    expect(withRight([60, 64])[0]).toBe('0:0 rh missed')
  })

  it('hears that the left hand never came', () => {
    const run = runOf('straight-beat', [C])
    expect(slipsOf(judged(run, play(run, { hands: ['rh'] })))).toEqual([
      '0:0 lh missed',
    ])
  })

  it('marks a wrong key, and a chord where none belongs', () => {
    const run = runOf('oom-pah-2', [C])
    const keys = [...play(run), { note: 61, at: START + 1000 }]
    expect(slipsOf(judged(run, keys))).toEqual(['0:1 null wrong'])
    const four = runOf('oom-pah-2', [C])
    const strays = [60, 64].map((note) => ({ note, at: START }))
    expect(slipsOf(judged(four, [...play(four), ...strays]))).toEqual([
      '0:0 null extra',
    ])
  })

  it('takes the fifth above for the fifth below', () => {
    const run = runOf('oom-pah', [C])
    const up = ({ play: what }: LaidNote) =>
      typeof what === 'string'
        ? [64, 67, 72]
        : what[0]?.tone === 'fifth'
          ? [55]
          : [48]
    expect(slipsOf(judged(run, play(run, { as: up })))).toEqual([])
  })

  it('needs no root in the bass of a slash chord but its own note', () => {
    const overB = SLASH_CHORDS[0]
    if (!overB) throw new Error('no slash chord')
    expect(withRight([60, 64, 67], overB, 47)).toEqual([])
    expect(withRight([60, 64, 67], overB, 48)).not.toEqual([])
  })

  it('hears both hands of a slash chord played close together', () => {
    for (const chord of SLASH_CHORDS) {
      const { root, bass } = chord
      const right = [0, 4, 7].map((up) => 60 + root.pc + up)
      const below = 48 + root.pc + ((bass.pc - root.pc + 12) % 12)
      expect(withRight(right, chord, below), `${root.pc}/${bass.pc}`).toEqual(
        [],
      )
    }
    // The bass alone is still missed, and so is the chord without it.
    const overB = SLASH_CHORDS[0]
    if (!overB) throw new Error('no slash chord')
    expect(withRight([60, 64, 67], overB, 60)).not.toEqual([])
    expect(withRight([64, 67], overB, 59)).not.toEqual([])
  })

  it('leaves trying the keys before the first bar alone', () => {
    const run = runOf('straight-beat', [C])
    const early = [61, 63, 66].map((note) => ({ note, at: START - 700 }))
    expect(slipsOf(judged(run, [...early, ...play(run)]))).toEqual([])
  })

  it('forgives a key that bounces', () => {
    const run = runOf('straight-beat', [C])
    const bounce = { note: 64, at: START + 40 }
    expect(slipsOf(judged(run, [...play(run), bounce]))).toEqual([])
  })
})

describe('the split chord', () => {
  // The parts of a shape: all of it, its lowest note, the rest.
  const shaped =
    (shape: readonly number[], bass = 48) =>
    ({ play: part }: LaidNote): readonly number[] => {
      if (typeof part !== 'string') return [bass]
      if (part === 'chord') return shape
      return part === 'lowest' ? shape.slice(0, 1) : shape.slice(1)
    }
  const slips = (id: RhythmId, as: Playing['as']) => {
    const run = runOf(id, [C])
    return slipsOf(judged(run, play(run, { as })))
  }

  it('is of the shape in hand, whichever inversion', () => {
    for (const id of ['split-chord', 'left-note-split-chord'] as const) {
      expect(slips(id, shaped([60, 64, 67])), id).toEqual([])
      expect(slips(id, shaped([64, 67, 72])), id).toEqual([])
      expect(slips(id, shaped([55, 60, 64], 36)), id).toEqual([])
      expect(slips(id, shaped([64, 67])), id).toEqual([])
    }
  })

  it('wants the lowest note of it, not another', () => {
    const wrongLow = ({ play: part }: LaidNote) =>
      part === 'lowest'
        ? [64]
        : shaped([60, 64, 67])({ play: part } as LaidNote)
    expect(slips('split-chord', wrongLow)).toContain('0:0.5 rh missed')
  })

  it('is not the whole chord on every beat', () => {
    const all = ({ play: part }: LaidNote) =>
      typeof part === 'string' ? [60, 64, 67] : [48]
    expect(slips('split-chord', all)).toContain('0:1 null extra')
  })

  it('may take the upper notes alone at a chord change', () => {
    const run = runOf('split-chord', FOUR_CHORDS)
    const keys = play(run).filter(({ at, note }) => {
      const bar = run.bars.findLast((b) => b.at <= at)
      if (!bar || at !== bar.at || note < 60) return true
      const laid = keysFor(bar, { hands: ['rh'] }).filter((k) => k.at === at)
      return note !== Math.min(...laid.map((k) => k.note))
    })
    expect(slipsOf(judged(run, keys))).toEqual([])
  })
})

describe('a shape that is asked for', () => {
  const drill = inShapes(
    [chord('F'), chord('B♭'), chord('E♭')],
    ['middle', 'root'],
  )
  // Its lowest note on top instead.
  const inAnother = (note: LaidNote) =>
    notesToPlay(note).map((key, i) =>
      note.hand === 'rh' && i === 0 ? key + 12 : key,
    )

  it.each(CHORD_RHYTHMS)('is clean in %s, from each shape', (id) => {
    for (const shape of ALL_SHAPES) {
      const run = runOf(id, [...drill, ...inShapes([chord('A')], [shape])])
      expect(slipsOf(judged(run, play(run))), shape).toEqual([])
    }
  })

  it('is a slip of its own when the chord is right', () => {
    const run = runOf('straight-beat', drill)
    const verdicts = judged(run, play(run, { as: inAnother }))
    expect(verdicts.every(({ both }) => !both)).toBe(true)
    expect(slipsOf(verdicts)[0]).toBe('0:0 rh shape')
  })

  it('isn’t made by the left hand’s root below another shape', () => {
    const run = runOf('straight-beat', inShapes([chord('C')], ['root']))
    const slips = slipsOf(judged(run, play(run, { as: inAnother })))
    expect(slips).toEqual([0, 1, 2, 3].map((count) => `0:${count} rh shape`))
  })

  it.each(CHORD_RHYTHMS)('is all that is said of another one in %s', (id) => {
    const chords = [chord('F'), chord('B♭'), chord('A', 'min')]
    for (const asked of ALL_SHAPES) {
      for (const played of ALL_SHAPES.filter((shape) => shape !== asked)) {
        const as = (note: LaidNote) => {
          const [other = note.chord] = inShapes([note.chord], [played])
          return notesToPlay({ ...note, chord: other })
        }
        for (const tempo of [startTempo(id), TARGET_TEMPO[id]]) {
          const run = runOf(id, inShapes(chords, [asked]), tempo)
          const verdicts = judged(run, play(run, { as }))
          expect(verdicts.some(({ both }) => both)).toBe(false)
          const kinds = verdicts.flatMap(({ slips }) =>
            slips.map((s) => s.kind),
          )
          expect(new Set(kinds), `${played} for ${asked}`).toEqual(
            new Set(['shape']),
          )
        }
      }
    }
  })

  it('is missed, and no shape, when nothing was played', () => {
    const run = runOf('straight-beat', drill)
    const slips = slipsOf(judged(run, play(run, { hands: ['lh'] })))
    expect(slips.some((slip) => slip.endsWith('shape'))).toBe(false)
    expect(slips[0]).toBe('0:0 rh missed')
  })
})

describe('a free rhythm', () => {
  it('welcomes the chord’s notes between, and no others', () => {
    const run = runOf('static-broken-chord', [C, chord('F')], 66)
    const beat = 60_000 / 66
    const fill = [1, 1.5, 2, 2.75, 3.5, 3.75].map((count, i) => ({
      note: [72, 76, 79, 60, 64, 72][i] ?? 72,
      at: START + count * beat,
    }))
    expect(slipsOf(judged(run, [...play(run), ...fill]))).toEqual([])
    const again = runOf('static-broken-chord', [C], 66)
    const wrong = { note: 61, at: START + 2 * beat }
    expect(slipsOf(judged(again, [...play(again), wrong]))).toEqual([
      '0:2 null wrong',
    ])
  })
})

describe('joining back in', () => {
  it('costs only the bars that were left out', () => {
    const run = runOf('half-beat-bounce', FOUR_CHORDS)
    const keys = play(run).filter(
      ({ at }) => at < START + 4000 || at >= START + 8000,
    )
    const verdicts = judged(run, keys)
    expect(verdicts.map(({ both }) => both)).toEqual([true, false, true, true])
  })

  it('judges by pitch, whichever hand it was', () => {
    // Count 10 of 1-114 may be either hand's: MIDI can't tell.
    const run = runOf('1-5-123-5-1', [C])
    expect(slipsOf(judged(run, play(run)))).toEqual([])
    expect(pitchClass(62)).toBe(2)
  })
})

describe('two notes at once in the left hand', () => {
  const shuffle = (as: Playing['as']) => {
    const run = runOf('boogie-shuffle', [C])
    return slipsOf(judged(run, play(run, as && { as })))
  }

  it('are both needed, in any octave', () => {
    const left = (notes: readonly number[]) => (note: LaidNote) =>
      note.hand === 'rh'
        ? [60, 64, 67]
        : pitchClasses(note).includes(7)
          ? notes
          : [36, 45]
    expect(shuffle(left([36, 43]))).toEqual([])
    expect(shuffle(left([48, 55]))).toEqual([])
    expect(shuffle(left([36]))).toEqual([
      '0:0 lh missed',
      '0:2 lh missed',
      '0:6 lh missed',
      '0:8 lh missed',
    ])
  })

  it('aren’t made up of one of them and a note of the right hand', () => {
    const missing = (id: RhythmId, chords: CourseChord[], pc: number) => {
      const run = runOf(id, chords)
      const as = (note: LaidNote) =>
        notesToPlay(note).filter(
          (key) => note.at > 0 || note.hand === 'rh' || pitchClass(key) !== pc,
        )
      return slipsOf(judged(run, play(run, { as }))).slice(0, 1)
    }
    expect(missing('boogie-shuffle', [C], 0)).toEqual(['0:0 lh missed'])
    expect(missing('boogie-shuffle', [C], 7)).toEqual(['0:0 lh missed'])
    expect(missing('boogie-shuffle', [chord('F')], 5)).toEqual([
      '0:0 lh missed',
    ])
  })

  it('cost their own bar alone when they come late', () => {
    // The sixth and the root of C are both in F, which comes next.
    const run = runOf('boogie-shuffle', [C, chord('F')], 72)
    const beat = START + 11 * (60_000 / 72 / 3)
    const keys = play(run).map((key) =>
      Math.abs(key.at - beat) < 1 ? { ...key, at: key.at + 150 } : key,
    )
    expect(slipsOf(judged(run, keys))).toEqual(['0:11 lh late'])
  })
})

describe('single notes', () => {
  it('count in any octave, but no other note does', () => {
    const run = runOf('broken-chord-ballad', [chord('F')])
    // Everything within two octaves, for a small keyboard.
    const folded = play(run).map(({ note, at }) => ({
      note: 48 + (note % 24),
      at,
    }))
    expect(slipsOf(judged(run, folded))).toEqual([])
    const again = runOf('1-5-123', [C])
    const second = (note: LaidNote) =>
      note.at === 1.5 ? [65] : notesToPlay(note)
    expect(slipsOf(judged(again, play(again, { as: second })))).toEqual([
      '0:1.5 null wrong',
      '0:1.5 rh missed',
    ])
  })

  it('played as written are not right turned round', () => {
    const shape = (as: readonly number[]) => {
      const run = runOf('blues-brothers', [chord('G')])
      const first = ({ at, hand }: LaidNote) => hand === 'rh' && at < 2
      const keys = keysFor(run.bars[0] as PlacedBar, {
        as: (note) => (first(note) ? as : notesToPlay(note)),
      })
      return slipsOf(judged(run, keys).slice(0, 1))
    }
    expect(shape([67, 71, 74])).toEqual([])
    expect(shape([55, 59, 62])).toEqual([])
    expect(shape([62, 67, 71])).toEqual(['0:0 rh missed', '0:1 rh missed'])
  })
})

describe('a tune over the left hand', () => {
  const withTune = (
    id: RhythmId,
    tune: readonly [count: number, note: number][],
    beatsPerMinute = 60,
  ) => {
    const rhythm = getRhythm(id)
    const run = new BarRun(START)
    for (const bar of layLoop(rhythm, [C], tuneNotes(0, 'major'))) {
      run.add({ ...bar, meter: rhythm.meter, beatsPerMinute, part: 'both' })
    }
    const extra = tune.map(([count, note]) => ({
      note,
      at: START + (count * 60_000) / beatsPerMinute,
    }))
    return slipsOf(judged(run, [...play(run), ...extra]))
  }

  it('may have any note of the key at any time, and no other', () => {
    for (const id of ['left-hand-split', 'left-hand-1-5-123'] as const) {
      expect(
        withTune(id, [
          [-0.1, 76],
          [0, 69],
          [0.3, 71],
          [0.95, 72],
          [1.7, 79],
          [2.4, 77],
        ]),
      ).toEqual([])
      expect(withTune(id, [[1.7, 78]])).toEqual(['0:1.75 null wrong'])
    }
  })

  it('is free once the run-up of the improvising is over', () => {
    const riff: [number, number][] = [
      [2.75, 81],
      [3.5, 77],
      [4.25, 74],
      [5, 69],
      [6.5, 71],
    ]
    expect(withTune('improvising-1-5-123', riff)).toEqual([])
    expect(withTune('improvising-1-5-123', [[5, 70]])).toEqual([
      '1:1 null wrong',
    ])
  })

  it('isn’t the left hand’s suggested note come late', () => {
    // C and G are what the left hand may play on 1 and 1&.
    const riff: [number, number][] = [
      [3.5, 76],
      [4.25, 72],
      [4.8, 79],
      [5.75, 72],
    ]
    expect(withTune('improvising-1-5-123', riff)).toEqual([])
    // Nor is the third again, once it is free.
    expect(withTune('improvising-1-5-123', [[2.4, 88]], 72)).toEqual([])
  })

  it('may run on into the run-up of the next chord', () => {
    // The same key again on 2&, and another one of its name.
    for (const note of [62, 74]) {
      expect(withTune('improvising-1-5-123', [[1.25, note]])).toEqual([])
    }
  })

  it('doesn’t make up a left hand’s pair with one note of it', () => {
    const run = runOf('left-hand-split', [C])
    const as = (note: LaidNote) =>
      note.at === 1 ? [52, 79] : notesToPlay(note)
    expect(slipsOf(judged(run, play(run, { as })))).toEqual(['0:1 lh missed'])
  })

  it('leaves a bar with nothing that has to be played out of the count', () => {
    const run = runOf('improvising-1-5-123', [C])
    expect(judged(run, []).map(({ asks }) => asks)).toEqual([true, false])
  })

  it('doesn’t stand in for the left hand', () => {
    const run = runOf('left-hand-split', [C])
    expect(slipsOf(judged(run, [{ note: 77, at: START }]))).toContain(
      '0:0 lh missed',
    )
  })
})

it('keeps judging a long session at the same speed', () => {
  const many = Array.from({ length: 60 }, () => FOUR_CHORDS).flat()
  const run = runOf('split-chord', many)
  const started = performance.now()
  pressAll(run, [])
  expect(judged(run, play(run)).every(({ both }) => both)).toBe(true)
  expect(performance.now() - started).toBeLessThan(5000)
})

import { describe, expect, it } from 'vitest'
import { parseBars, progressionInKey, tuneNotes } from '../../theory'
import { ChangeLoop, CLEAN_PASSES } from './changeLoop'
import { courseChordLabel, notesToPlay } from './hands'
import type { RhythmId } from './patterns'
import { PlayThrough } from './playThrough'
import { inNearestShapes } from './shapes'
import { keysFor, pressAll, type Playing } from './testing'

const chart = (text: string) =>
  progressionInKey({ bars: parseBars(text), mode: 'major' }, 0)

// Plays it all, with some bars their own way.
function played(
  text: string,
  how: Record<number, Playing>,
  rhythm: RhythmId = 'straight-beat',
) {
  const play = new PlayThrough(rhythm, chart(text), 60, 0)
  pressAll(
    play.run,
    play.run.bars.flatMap((bar) => keysFor(bar, how[bar.index - 1])),
  )
  play.advance(1e6)
  const worst = play.heldBack
  return (
    worst && {
      ...worst,
      from: courseChordLabel(worst.from),
      to: courseChordLabel(worst.to),
    }
  )
}

const LATE = { off: 280 }
const FOUR = Array.from({ length: 4 }, () => 'I | vi | IV | V').join(' | ')

describe('the change that held a play back', () => {
  it('is none when nothing slipped', () => {
    expect(played(FOUR, {})).toBeNull()
  })

  it('is the one landed badly most often, and how', () => {
    expect(played(FOUR, { 2: LATE, 6: LATE, 14: LATE, 3: LATE })).toEqual({
      from: 'Am',
      to: 'F',
      kind: 'late',
      slips: 3,
      times: 4,
    })
  })

  it('says no one thing when it went wrong in different ways', () => {
    const missed = { hands: [] }
    expect(played(FOUR, { 2: LATE, 6: missed })).toMatchObject({
      to: 'F',
      kind: null,
      slips: 2,
    })
  })

  it('knows a change where only one hand was late', () => {
    const left: Playing = {
      as: ({ hand }) => (hand === 'lh' ? [] : [60, 65, 69]),
    }
    expect(played(FOUR, { 2: left })).toMatchObject({
      to: 'F',
      kind: 'missed',
      times: 4,
      slips: 1,
    })
  })

  it('knows the right chord in another shape than was asked', () => {
    const bars = inNearestShapes(chart(FOUR), 'root')
    const play = new PlayThrough('straight-beat', bars, 60, 0)
    const another: Playing = {
      as: (note) =>
        notesToPlay(note).map((key, i) =>
          note.hand === 'rh' && i === 0 ? key + 12 : key,
        ),
    }
    pressAll(
      play.run,
      play.run.bars.flatMap((bar) =>
        keysFor(bar, [3, 11].includes(bar.index) ? another : {}),
      ),
    )
    play.advance(1e6)
    expect(play.heldBack).toMatchObject({
      from: { shape: 'backwards' },
      to: { shape: 'middle' },
      kind: 'shape',
      slips: 2,
      times: 4,
    })
  })

  it('is none when the slips were all on chords already there', () => {
    expect(played('I | I | I | V', { 1: LATE })).toBeNull()
  })

  it('takes a wrong key for the change only next to a first note', () => {
    // On the right hand's first chord, which comes after the bass.
    const onFirst: Playing = {
      as: (note) => [...notesToPlay(note), ...(note.at === 1 ? [61] : [])],
    }
    expect(played(FOUR, { 2: onFirst }, 'left-note-right-chord')).toMatchObject(
      { to: 'F', kind: 'wrong', slips: 1 },
    )
    // On the second of eight, when the chord is there already.
    const after: Playing = {
      as: (note) => [...notesToPlay(note), ...(note.at === 0.5 ? [61] : [])],
    }
    expect(played(FOUR, { 2: after }, 'straight-beat-eighths')).toBeNull()
  })

  it('counts a change inside a bar', () => {
    const half: Playing = {
      as: ({ at, hand }) =>
        at >= 2 ? [] : hand === 'lh' ? [48] : [60, 64, 67],
    }
    expect(played('I V | I V', { 0: half })).toMatchObject({
      from: 'C',
      to: 'G',
      kind: 'missed',
      slips: 1,
      times: 2,
    })
  })

  it('is found in a pattern of single notes, by each hand’s first', () => {
    const late = (count: number): Playing => ({
      as: (note) => (note.at === count ? [] : notesToPlay(note)),
    })
    const slip = { to: 'F', kind: 'missed', slips: 1 }
    // The left hand's root, and the right hand's second after two and a half.
    expect(played(FOUR, { 2: late(0) }, '1-5-123')).toMatchObject(slip)
    expect(played(FOUR, { 2: late(1.5) }, '1-5-123')).toMatchObject(slip)
    // Its third comes later, when the chord is there.
    expect(played(FOUR, { 2: late(2) }, '1-5-123')).toBeNull()
  })

  it('is found where the left hand plays alone', () => {
    const song = 'I | I | IV | IV | V | V | I | I'
    expect(played(song, { 2: LATE }, 'left-hand-split')).toMatchObject({
      from: 'C',
      to: 'F',
      kind: 'late',
      slips: 1,
    })
  })

  it('begins with the note that leads into the chord', () => {
    const blues = 'I | I | IV | IV | I | I'
    const without = (count: number): Playing => ({
      as: (note) => (note.at === count ? [] : notesToPlay(note)),
    })
    // The F before its bar, on the last half beat of the C's.
    expect(played(blues, { 1: without(3.5) }, 'blues-brothers')).toMatchObject({
      from: 'C',
      to: 'F',
      kind: 'missed',
      slips: 1,
    })
    // The same note, before a bar of the same chord.
    expect(played(blues, { 0: without(3.5) }, 'blues-brothers')).toBeNull()
    // A wrong key there is the change's too, and one before it isn't.
    const wrong = (count: number): Playing => ({
      as: (note) => [
        ...notesToPlay(note),
        ...(note.hand === 'lh' && note.at === count ? [49] : []),
      ],
    })
    expect(played(blues, { 1: wrong(3.5) }, 'blues-brothers')).toMatchObject({
      to: 'F',
      kind: 'wrong',
    })
    expect(played(blues, { 1: wrong(1.5) }, 'blues-brothers')).toBeNull()
  })
})

describe('two chords round and round', () => {
  // How many bars it takes, and the tempo at the end, when these bars go wrong.
  function go(
    bad: (bar: number) => boolean,
    rhythm: RhythmId,
    tempo = 80,
    // Keys of a tune over it, on the second count of each bar.
    over: (bar: number) => readonly number[] = () => [],
  ) {
    const [first = [], second = []] = chart('I | IV')
    const [from, to] = [first[0], second[0]]
    if (!from || !to) throw new Error('no chords')
    const loop = new ChangeLoop(
      rhythm,
      [from, to],
      tempo,
      0,
      tuneNotes(0, 'major'),
    )
    const done = new Set<number>()
    for (let now = 0; now < 1e6 && !loop.isOver(now); now += 50) {
      for (const bar of loop.run.bars) {
        if (done.has(bar.index) || bar.at > now + 500) continue
        done.add(bar.index)
        pressAll(loop.run, [
          ...keysFor(bar, bad(bar.index) ? LATE : {}),
          ...over(bar.index).map((note) => ({
            note,
            at: bar.at + bar.countMs * 1.5,
          })),
        ])
      }
      loop.advance(now)
    }
    const { bars } = loop.run
    return { bars: bars.length - 1, tempo: bars.at(-1)?.beatsPerMinute, loop }
  }

  it('is over after 3 clean passes, and the bar begun by then', () => {
    const { bars, tempo, loop } = go(() => false, 'straight-beat')
    expect(bars).toBe(2 * CLEAN_PASSES + 1)
    expect(tempo).toBe(80)
    expect(loop.run.bars.map(({ chords }) => chords[0]?.root.letter)).toEqual([
      undefined,
      ...['C', 'F', 'C', 'F', 'C', 'F', 'C'],
    ])
  })

  it('starts the count again after a slip', () => {
    // In the third pass.
    expect(go((bar) => bar === 5, 'straight-beat').bars).toBe(3 * 2 + 7)
  })

  it('gets slower after two bad passes, but never below the start', () => {
    expect(go((bar) => bar <= 4, 'straight-beat').tempo).toBe(75)
    expect(go((bar) => bar <= 40, 'straight-beat', 62).tempo).toBe(60)
  })

  it('gives a rhythm of two bars its two bars', () => {
    expect(go(() => false, 'oom-pah-pah').bars).toBe(4 * CLEAN_PASSES + 1)
  })

  it('welcomes the key’s notes over a left hand alone, and no others', () => {
    const loop = (note: number) =>
      go(
        () => false,
        'left-hand-split',
        90,
        (bar) => (bar <= 4 && bar > 0 ? [note] : []),
      ).bars
    expect(loop(74)).toBe(2 * CLEAN_PASSES + 1)
    expect(loop(73)).toBe(2 * CLEAN_PASSES + 1 + 4)
  })

  it('starts again after a wrong key in a bar left to a tune', () => {
    const loop = (note: number) =>
      go(
        () => false,
        'improvising-1-5-123',
        60,
        // The second bar of the F in the first pass.
        (bar) => (bar === 4 ? [note] : []),
      ).bars
    expect(loop(74)).toBe(4 * CLEAN_PASSES + 1)
    expect(loop(73)).toBe(4 * CLEAN_PASSES + 1 + 4)
  })

  it('leads into the first chord while it counts in, as into the others', () => {
    const { bars, loop } = go(() => false, 'blues-brothers', 90)
    expect(bars).toBe(4 * CLEAN_PASSES + 1)
    const leads = loop.run.bars.slice(0, 5).map(({ notes }) =>
      notes
        .filter((n) => n.at === 3.5)
        .map(({ chord }) => courseChordLabel(chord))
        .join(),
    )
    expect(leads).toEqual(['C', 'C', 'F', 'F', 'C'])
  })
})

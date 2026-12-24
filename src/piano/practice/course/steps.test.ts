import { describe, expect, it } from 'vitest'
import { namedChord, spellingOf } from '../../theory'
import { notesToPlay } from './hands'
import type { RhythmId } from './patterns'
import type { PlacedBar } from './run'
import { FIRST_CHORDS } from './sitting'
import { chordLoop, CLEAN_FOR_DONE, HandByHand, rhythmLoop } from './steps'
import { startTempo, TARGET_TEMPO } from './tempos'
import { keysFor, type KeyPress } from './testing'

const [C, ...others] = FIRST_CHORDS
if (!C) throw new Error('no chords')
const CHORDS = [C, ...others] as const

type How = 'right' | 'both' | 'bad' | 'none'

// Plays bar after bar, `how` saying what of each one, until `bars` are over.
function practice(
  how: (bar: PlacedBar) => How,
  bars: number,
  id: RhythmId = 'half-beat-bounce',
  reached: number | null = null,
) {
  const lesson = new HandByHand(rhythmLoop(id, CHORDS, reached), 0)
  playOn(lesson, how, bars)
  return { lesson, bars: lesson.run.bars.slice(0, bars) }
}

type Judged = NonNullable<HandByHand['lastBar']>

// Gives back each bar as it was judged.
function playOn(
  lesson: HandByHand,
  how: (bar: PlacedBar) => How,
  bars: number,
) {
  const queue: KeyPress[] = []
  const judged: Judged[] = []
  let queued = 0
  const last = () => lesson.run.bars[bars - 1]
  for (let now = -500; now < 1e7; now += 20) {
    const end = last()
    if (end && now > end.at + end.meter.counts * end.countMs + 300) break
    if (lesson.isOver(now)) break
    for (; queued < lesson.run.bars.length; queued++) {
      const bar = lesson.run.bars[queued]
      if (!bar) continue
      const kind = how(bar)
      if (kind === 'none') continue
      queue.push(
        ...keysFor(bar, {
          hands: kind === 'right' ? ['rh'] : ['rh', 'lh'],
          ...(kind === 'bad' && { off: 260 }),
        }),
      )
    }
    queue.sort((a, b) => a.at - b.at)
    while ((queue[0]?.at ?? Infinity) <= now) {
      const key = queue.shift()
      if (key) lesson.run.press(key.note, key.at)
    }
    const before = lesson.lastBar
    lesson.advance(now)
    if (lesson.lastBar && lesson.lastBar !== before) judged.push(lesson.lastBar)
  }
  return judged
}

const parts = (bars: readonly PlacedBar[]) =>
  bars.map(({ part }) => ({ none: '·', right: 'R', both: 'B' })[part]).join('')
const tempos = (bars: readonly PlacedBar[]) =>
  bars.map(({ beatsPerMinute }) => beatsPerMinute)

const asAsked = ({ part }: PlacedBar): How => (part === 'none' ? 'none' : part)

describe('hand by hand', () => {
  it('plays two bars, then hands over the right hand, then both', () => {
    const { bars } = practice(asAsked, 7)
    // Two clean bars settle it, and one more goes by with the change announced.
    expect(parts(bars)).toBe('··RRRBB')
    expect(tempos(bars)).toEqual([60, 60, 60, 60, 60, 60, 60])
  })

  it('never leaves a gap or an overlap between bars', () => {
    const { lesson } = practice(asAsked, 24)
    lesson.run.bars.forEach((bar, i) => {
      const before = lesson.run.bars[i - 1]
      if (!before) return
      expect(bar.at).toBeCloseTo(before.at + before.countMs * 4, 6)
    })
  })

  it('goes to both hands at once when they were there from the start', () => {
    expect(parts(practice(() => 'both', 5).bars)).toBe('··BBB')
    expect(
      parts(practice(({ index }) => (index < 2 ? 'none' : 'both'), 6).bars),
    ).toBe('··RRBB')
  })

  it('takes the left hand back after two bad bars, until it is steady', () => {
    const { bars } = practice(
      (bar) => (bar.index === 6 || bar.index === 7 ? 'bad' : asAsked(bar)),
      14,
    )
    expect(parts(bars)).toBe('··RRRBBBBRRRBB')
  })

  it('stays with both hands after one bad bar', () => {
    const { bars } = practice(
      (bar) => (bar.index === 6 ? 'bad' : asAsked(bar)),
      10,
    )
    expect(parts(bars)).toBe('··RRRBBBBB')
  })

  it('goes 5 faster after three clean bars, up to the target', () => {
    const { lesson } = practice(asAsked, 40)
    const all = [...new Set(tempos(lesson.run.bars))]
    expect(all).toEqual([60, 65, 70, 75, 76])
    expect(TARGET_TEMPO['half-beat-bounce']).toBe(76)
    expect(tempos(lesson.run.bars.slice(5, 14))).toEqual([
      60, 60, 60, 60, 65, 65, 65, 65, 70,
    ])
  })

  it('changes the chords once it is up to speed, and ends after a clean round', () => {
    const lesson = new HandByHand(
      rhythmLoop('half-beat-bounce', CHORDS, null),
      0,
    )
    playOn(lesson, asAsked, 200)
    const { bars } = lesson.run
    const roots = bars.map(({ chords }) => chords[0]?.root.letter)
    const first = roots.findIndex((letter) => letter !== 'C')
    expect(tempos(bars.slice(first - 1))).toEqual(
      bars.slice(first - 1).map(() => 76),
    )
    expect(roots.slice(first - 1, first + 3)).toEqual(['C', 'A', 'F', 'G'])
    expect(lesson.state.done).toBe(true)
    expect(bars.length - (first - 1)).toBe(5)
  })

  it('slows down when even the right hand slips, but never below the start', () => {
    const { bars } = practice(
      (bar) => (bar.part === 'none' ? 'none' : 'bad'),
      14,
      'half-beat-bounce',
      TARGET_TEMPO['half-beat-bounce'],
    )
    expect(tempos(bars)[0]).toBe(66)
    expect(tempos(bars).at(-1)).toBe(60)
    expect(Math.min(...tempos(bars))).toBe(startTempo('half-beat-bounce'))
  })

  it('slows down when both hands fail again at a tempo the right hand can do', () => {
    const { bars } = practice(
      (bar) => (bar.part === 'both' ? 'bad' : asAsked(bar)),
      34,
      'half-beat-bounce',
      TARGET_TEMPO['half-beat-bounce'],
    )
    const taken = bars.filter(
      ({ part }, i) => part === 'right' && bars[i - 1]?.part === 'both',
    )
    expect(tempos(taken)).toEqual([66, 61, 61, 60, 60])
  })

  it('starts 6/8 and 12/8 slower, since a beat is three counts there', () => {
    expect(startTempo('six-eight-split')).toBe(40)
    expect(startTempo('country-shuffle')).toBe(40)
    expect(startTempo('straight-beat')).toBe(60)
    expect(startTempo('oom-pah-pah')).toBe(60)
  })

  it('goes straight to the left hand where it is the only one', () => {
    const { bars } = practice(
      (bar) => (bar.index === 4 || bar.index === 5 ? 'bad' : asAsked(bar)),
      12,
      'left-hand-split',
    )
    // Taken back, it is heard for two bars, with the right hand free.
    expect(parts(bars)).toBe('··BBBBBRRRBB')
  })

  it('gives a two-bar rhythm its place in the pattern in every bar', () => {
    const { bars } = practice(asAsked, 6, 'improvising-1-5-123')
    expect(bars.map(({ freeFrom }) => freeFrom)).toEqual([
      2.5, 0, 2.5, 0, 2.5, 0,
    ])
  })

  it('ends a two-bar rhythm after one time through the chords too', () => {
    const id = 'improvising-1-5-123'
    const { lesson } = practice(asAsked, 100, id, 82)
    const { bars } = lesson.run
    const from = bars.findIndex(({ chords }) => chords[0] !== C)
    // C itself takes two of the eight, and one more bar was on its way.
    expect(bars.length - (from - 2)).toBeLessThanOrEqual(9)
    expect(lesson.state.done).toBe(true)
  })

  it('leads into the first chord again from the last', () => {
    const { bars } = practice(asAsked, 60, 'blues-brothers', 122)
    const roots = bars.map(({ chords }) => chords[0])
    const into = bars.map(
      ({ notes }) => notes.find(({ at }) => at === 3.5)?.chord,
    )
    const last = roots.findIndex((r, i) => r !== C && roots[i + 1] === C)
    expect(last).toBeGreaterThan(0)
    expect(into.slice(0, last + 1)).toEqual(roots.slice(1, last + 2))
  })

  it('hears a two-bar rhythm whole, with a chord for each two bars', () => {
    const lesson = new HandByHand(
      chordLoop('oom-pah-pah', [C, namedChord(spellingOf('F'), 'maj')]),
      0,
    )
    playOn(lesson, () => 'both', 5)
    const left = lesson.run.bars
      .slice(0, 4)
      .map(({ notes }) =>
        notes
          .filter(({ hand }) => hand === 'lh')
          .map((note) => ((notesToPlay(note)[0] ?? 0) + 120) % 12),
      )
    expect(left).toEqual([[0], [7], [5], [0]])
  })

  it('keeps new chords at the first tempo, and goes through all of them', () => {
    const chords = [...'CDEFGAB'].map((root) =>
      namedChord(spellingOf(root), 'maj7'),
    )
    const lesson = new HandByHand(chordLoop('straight-beat', chords), 0)
    playOn(lesson, () => 'both', 100)
    expect(lesson.state.done).toBe(true)
    expect(new Set(tempos(lesson.run.bars))).toEqual(new Set([60]))
    expect(lesson.run.bars.length).toBeGreaterThanOrEqual(2 + 7)
  })
})

describe('the end of a new lesson', () => {
  const SEVEN = [...'CDEFGAB'].map((root) =>
    namedChord(spellingOf(root), 'maj7'),
  )
  // The chords of the clean bars with both hands, from the last slip on.
  const cleanRun = (lesson: HandByHand, judged: readonly Judged[]) => {
    const both = judged.filter(({ part }) => part === 'both')
    const slip = both.findLastIndex(({ verdict }) => !verdict.both)
    return both
      .slice(slip + 1)
      .map(
        ({ verdict }) => lesson.run.bars[verdict.bar]?.chords[0]?.root.letter,
      )
  }

  it('is a clean run through every chord with both hands', () => {
    const lesson = new HandByHand(chordLoop('straight-beat', SEVEN), 0)
    // The right hand alone had three of the chords.
    const judged = playOn(lesson, asAsked, 200)
    expect(lesson.state.done).toBe(true)
    expect(new Set(cleanRun(lesson, judged))).toEqual(new Set('ABCDEFG'))
  })

  it('starts the run again after a slip', () => {
    const lesson = new HandByHand(chordLoop('straight-beat', SEVEN), 0)
    const judged = playOn(
      lesson,
      (bar) => (bar.index === 7 ? 'bad' : asAsked(bar)),
      200,
    )
    expect(lesson.state.done).toBe(true)
    expect(cleanRun(lesson, judged).length).toBeGreaterThanOrEqual(7)
  })

  it('takes every bar of a two-bar rhythm, after a slip too', () => {
    // At its target, so the chords change after three clean bars.
    const lesson = new HandByHand(rhythmLoop('oom-pah-pah', CHORDS, 130), 0)
    let slipped = false
    const judged = playOn(
      lesson,
      (bar) => {
        const onF = bar.chords[0]?.root.letter === 'F'
        if (slipped || bar.part !== 'both' || !onF) return asAsked(bar)
        slipped = true
        return 'bad'
      },
      200,
    )
    expect(lesson.state.done).toBe(true)
    expect(cleanRun(lesson, judged).length).toBeGreaterThanOrEqual(8)
  })

  it('shows as many clean bars as it takes', () => {
    const lesson = new HandByHand(chordLoop('straight-beat', SEVEN), 0)
    playOn(lesson, asAsked, 200)
    expect(lesson.needed).toBe(7)
    expect(lesson.state.clean).toBe(7)
    const four = new HandByHand(rhythmLoop('straight-beat', CHORDS, 130), 0)
    playOn(four, asAsked, 200)
    expect(four.needed).toBe(CLEAN_FOR_DONE)
    expect(four.state.clean).toBe(CLEAN_FOR_DONE)
  })
})

describe('what the app plays', () => {
  const heard = (bar: number, how = asAsked) => {
    const { lesson } = practice(how, 8)
    const placed = lesson.run.bars[bar]
    if (!placed) throw new Error('no bar')
    // Asked for afresh: the sounds of a run are given once.
    const again = new HandByHand(
      rhythmLoop('half-beat-bounce', CHORDS, null),
      0,
    )
    playOn(again, how, 8)
    return again.run
      .soundsUntil(Infinity)
      .filter(
        ({ at }) => at >= placed.at - 1e-6 && at < placed.at + 4000 - 1e-6,
      )
  }
  const midi = (bar: number) =>
    heard(bar).flatMap((sound) => (sound.kind === 'note' ? [sound.midi] : []))

  it('is both hands first, then the left, then only the click', () => {
    expect(midi(0)).toContain(64)
    expect(midi(0)).toContain(48)
    expect(new Set(midi(3))).toEqual(new Set([48]))
    expect(midi(6)).toEqual([])
    expect(heard(6).map((s) => s.kind === 'click' && s.accented)).toEqual([
      true,
      false,
      false,
      false,
    ])
  })

  it('gives each sound once', () => {
    const lesson = new HandByHand(rhythmLoop('straight-beat', CHORDS, null), 0)
    const first = lesson.run.soundsUntil(1000)
    expect(first.every(({ at }) => at < 1000)).toBe(true)
    expect(lesson.run.soundsUntil(1000)).toEqual([])
    expect(lesson.run.soundsUntil(1001).length).toBeGreaterThan(0)
  })
})

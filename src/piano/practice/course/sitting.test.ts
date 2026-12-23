import { describe, expect, it } from 'vitest'
import {
  getSong,
  parseBars,
  type OwnProgression,
  type PitchClass,
} from '../../theory'
import { courseChordLabel, notesToPlay } from './hands'
import { TARGET_TEMPO } from './tempos'
import { getRhythm, playsChords, type RhythmId } from './patterns'
import { PlayThrough } from './playThrough'
import {
  addSolidDay,
  EMPTY_COURSE,
  getLesson,
  isSolid,
  isWatched,
  learned,
  nextLesson,
  OPEN_LESSONS,
  unwatch,
  watch,
  watchedLessons,
  type CourseRecord,
} from './progress'
import { reviewed } from './reviews'
import {
  anotherPlay,
  chordsToLearnOn,
  minutesOf,
  piecesFor,
  piecesOf,
  planLesson,
  planSitting,
  type Piece,
  type Sitting,
} from './sitting'
import { keysFor, pressAll } from './testing'

const at = (id: string) => watch(EMPTY_COURSE, id)
const lesson = (id: string) => {
  const found = getLesson(id)
  if (!found) throw new Error(id)
  return found
}
const chordLesson = (id: string) => {
  const found = lesson(id)
  if (found.kind !== 'chords') throw new Error(id)
  return found
}
const chart = ({ bars }: Piece) =>
  bars.map((bar) => bar.map(courseChordLabel).join(' ')).join(' | ')

describe('the player’s place', () => {
  it('counts everything before it as watched', () => {
    const record = at('half-beat-bounce')
    expect(watchedLessons(record).map(({ id }) => id)).toEqual([
      'left-note-right-chord',
      'c-family',
      'straight-beat',
      'broken-chord-ballad',
      'half-beat-bounce',
    ])
    expect(nextLesson(record)?.id).toBe('1-5-123')
    expect(isWatched(record, 'broken-chord-ballad')).toBe(true)
    expect(isWatched(record, '1-5-123')).toBe(false)
    expect(record.fresh).toEqual(['half-beat-bounce'])
  })

  it('moves on with each lesson watched, and back again', () => {
    const two = watch(at('half-beat-bounce'), 'oom-pah')
    expect(two.fresh).toEqual(['half-beat-bounce', 'oom-pah'])
    const back = unwatch(two, '1-5-123')
    expect(back).toEqual(at('half-beat-bounce'))
    expect(unwatch(two, 'straight-beat')).toMatchObject({
      place: 'c-family',
      fresh: [],
    })
    expect(unwatch(two, 'left-note-right-chord').place).toBeNull()
  })

  it('goes on from the blues to the inversions, up to the last lesson', () => {
    expect(nextLesson(at('more-six-eight'))?.section).toBe(2)
    expect(nextLesson(at('blues-brothers'))?.id).toBe('inversions')
    expect(isWatched(at('inversions'), 'blues-brothers')).toBe(true)
    expect(nextLesson(at('clusters'))).toBeUndefined()
    expect(watchedLessons(at('clusters'))).toEqual(OPEN_LESSONS)
  })

  it('has nothing watched before there is one', () => {
    expect(watchedLessons(EMPTY_COURSE)).toEqual([])
    expect(plan(EMPTY_COURSE)).toBeNull()
  })

  it('is solid after two different days', () => {
    const id = 'half-beat-bounce'
    const once = addSolidDay(at(id), id, '2026-12-23')
    expect(isSolid(addSolidDay(once, id, '2026-12-23'), id)).toBe(false)
    const twice = addSolidDay(once, id, '2026-12-27')
    expect(isSolid(twice, id)).toBe(true)
    expect(addSolidDay(twice, id, '2026-12-28')).toBe(twice)
  })

  it('lists every lesson of sections 1 to 5, in the order of the pages', () => {
    const pages = OPEN_LESSONS.map(({ section, page }) => section * 1000 + page)
    expect(pages).toEqual([...pages].sort((a, b) => a - b))
    expect(OPEN_LESSONS).toHaveLength(45)
    expect(new Set(OPEN_LESSONS.map(({ section }) => section)).size).toBe(5)
    expect(OPEN_LESSONS.some(({ id }) => id === 'blues-brothers')).toBe(true)
    expect(OPEN_LESSONS.at(-1)?.id).toBe('clusters')
  })
})

describe('what there is to play', () => {
  it('uses only chords that were watched', () => {
    const names = (id: string) =>
      new Set(
        piecesFor('half-beat-bounce', watchedLessons(at(id)), null).flatMap(
          ({ bars }) => bars.flat().map(courseChordLabel),
        ),
      )
    expect(names('left-note-right-chord')).toEqual(
      new Set(['C', 'Am', 'F', 'G']),
    )
    expect(names('half-beat-bounce')).toEqual(
      new Set(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'B°']),
    )
    expect(names('d-e-a-b-flat')).toContain('B♭')
    expect(names('d-e-a-b-flat')).not.toContain('G7')
    expect(names('sevenths')).toContain('G7')
    expect(names('twist')).not.toContain('C/B')
    expect(names('slash-chords')).toContain('C/B')
  })

  it('opens a key once all of its chords were watched', () => {
    const keysOf = (record: CourseRecord) =>
      new Set(
        piecesFor('straight-beat', watchedLessons(record), null)
          .filter((piece) => piece.id === 'one-four-five')
          .map(({ key }) => key),
      )
    const keys = (id: string) => keysOf(at(id))
    expect(keys('inversions')).toEqual(new Set(['C', 'D', 'F', 'G', 'A']))
    expect(keys('b-chords')).toEqual(new Set(['C', 'D', 'E', 'F', 'G', 'A']))
    expect(keys('six-new-chords')).toContain('E♭')
    expect(keys('six-new-chords')).not.toContain('B')
    expect(keys('f-sharp-chords').size).toBe(12)
    // And closes it when the lesson is taken back.
    expect(keysOf(unwatch(at('last-minors'), 'six-new-chords'))).toEqual(
      keys('b-chords'),
    )
  })

  it('takes the shortcut wherever such a chord comes, once it was taught', () => {
    const bars = (id: string) =>
      piecesFor('straight-beat', watchedLessons(at(id)), null).flatMap(
        (piece) => piece.bars.flat(),
      )
    const dims = (id: string) =>
      bars(id).filter(({ chord }) => chord.type.id === 'dim')
    expect(dims('six-new-chords').length).toBeGreaterThan(0)
    expect(dims('six-new-chords').some((c) => c.alsoRight)).toBe(false)
    expect(dims('diminished').every((c) => c.alsoRight)).toBe(true)
  })

  it('is about 16 bars, each chord as long as the rhythm takes', () => {
    const pieces = (id: 'straight-beat' | 'oom-pah-pah') =>
      piecesFor(id, watchedLessons(at('oom-pah-pah')), null)
    const four = pieces('straight-beat').find(
      ({ id }) => id === 'one-six-four-five',
    )
    expect(four && chart(four)).toBe(
      Array.from({ length: 4 }, () => 'C | Am | F | G').join(' | '),
    )
    const three = pieces('oom-pah-pah').find(
      ({ id }) => id === 'one-six-four-five',
    )
    expect(three && chart(three).slice(0, 25)).toBe('C | C | Am | Am | F | F |')
    expect(three?.bars).toHaveLength(16)
  })

  it('takes a song only in its own meter', () => {
    const songs = (id: 'straight-beat' | 'oom-pah-pah' | 'six-eight-split') =>
      piecesFor(id, watchedLessons(at('more-six-eight')), null).map(
        (piece) => piece.id,
      )
    expect(songs('straight-beat')).toContain('auld-lang-syne')
    expect(songs('straight-beat')).not.toContain('silent-night')
    expect(songs('six-eight-split')).toContain('row-your-boat')
  })

  it('puts the chords of a lesson in the progressions', () => {
    const watched = watchedLessons(at('slash-chords'))
    const charts = (id: string) =>
      piecesFor('straight-beat', watched, chordLesson(id)).map(chart)
    expect(charts('sevenths').join()).toContain('Cmaj7 | Am7 | Fmaj7 | G7')
    expect(charts('sixths').join()).toContain('C6 | Am6 | F6 | G6')
    expect(charts('add-two').join()).toContain('Cadd2')
    expect(charts('slash-chords').length).toBeGreaterThan(0)
    expect(charts('slash-chords').every((text) => text.includes('/'))).toBe(
      true,
    )
    expect(charts('d-e-a-b-flat').join()).toContain('A | D | E | A')
  })

  const played = (id: string, version?: RhythmId) => {
    const own = lesson(id)
    if (own.kind !== 'rhythm') throw new Error(id)
    return piecesOf(own, version ?? own.rhythm, watchedLessons(at(id)))
  }

  it('plays the blues over the 12-bar blues, in C and in G', () => {
    for (const own of OPEN_LESSONS) {
      if (own.kind !== 'rhythm' || own.section !== 2) continue
      for (const version of [own.rhythm, ...own.versions]) {
        const pieces = played(own.id, version)
        const inG = 'G | G | G | G | C | C | G | G | D | C | G | G'
        const inC = 'C | C | C | C | F | F | C | C | G | F | C | C'
        expect(pieces.map(chart), version).toEqual(
          own.id === 'blues-brothers' ? [inG] : [inC, inG],
        )
      }
    }
    const roots = (id: RhythmId) => chordsToLearnOn(id).map(courseChordLabel)
    expect(roots('straight-eight-boogie')).toEqual(['C', 'F', 'G'])
    expect(roots('1-5-123')).toEqual(['C', 'Am', 'F', 'G'])
  })

  it('plays Greensleeves in three quarters or in six eighths', () => {
    const own = lesson('greensleeves')
    if (own.kind !== 'rhythm') throw new Error()
    for (const version of [own.rhythm, ...own.versions]) {
      const pieces = played('greensleeves', version)
      const names = new Set(pieces.map(({ name, key }) => `${name} in ${key}`))
      if (getRhythm(version).meter.counts === 12) {
        // Two of its bars would make one, and some have a chord each.
        expect(names.size).toBeGreaterThan(1)
        continue
      }
      expect(names, version).toEqual(new Set(['Greensleeves in Am']))
      expect(pieces[0]?.bars).toHaveLength(32)
    }
    const split = piecesFor(
      'six-eight-split',
      watchedLessons(at('twist')),
      null,
    )
    expect(split.some(({ id }) => id === 'greensleeves')).toBe(false)
  })

  it('plays the ballad round the circle, and the last one over Silent Night', () => {
    const circle = 'C | F | B° | Em | Am | Dm | G | C'
    expect(played('broken-chord-ballad').map(chart)).toEqual([
      `${circle} | ${circle}`,
    ])
    expect(played('1-5-123-three-four').map(({ id }) => id)).toEqual([
      'silent-night',
    ])
  })

  it('can be played clean, every progression in every rhythm on the list', () => {
    // One key each: a key changes no rhythm.
    const watched = watchedLessons(at('blues-brothers'))
    for (const own of watched) {
      if (own.kind !== 'rhythm') continue
      for (const id of [own.rhythm, ...own.versions]) {
        const all = piecesOf(own, id, watched)
        const pieces = all.filter(
          (piece, i) => all.findIndex((p) => p.id === piece.id) === i,
        )
        expect(pieces.length, id).toBeGreaterThan(0)
        for (const piece of pieces) {
          const play = new PlayThrough(id, piece.bars, TARGET_TEMPO[id], 0)
          pressAll(
            play.run,
            play.run.bars.flatMap((bar) => keysFor(bar)),
          )
          play.advance(1e7)
          const { clean, bars } = play.score
          expect(clean, `${id} ${piece.id} in ${piece.key}`).toBe(bars)
          expect(bars).toBeGreaterThan(0)
        }
      }
    }
  })
})

const TODAY = '2026-12-23'
const random = () => 0
const plan = (
  record: CourseRecord,
  more: { minutes?: number; own?: readonly OwnProgression[] } = {},
) => planSitting(record, { random, today: TODAY, minutes: 10, ...more })
const partsOf = (sitting: Sitting | null) =>
  sitting?.parts.map((part) => `${part.kind} ${part.lesson.id}`)
const playOf = (sitting: Sitting | null) => sitting?.parts.at(-1)
const solidOn = (record: CourseRecord, id: string, ...days: string[]) =>
  days.reduce((course, day) => addSolidDay(course, id, day), record)

describe('a sitting', () => {
  it('is the new lesson, what is due, and a progression', () => {
    const sitting = plan(at('half-beat-bounce'))
    expect(partsOf(sitting)).toEqual([
      'new half-beat-bounce',
      'review left-note-right-chord',
      'review c-family',
      'play half-beat-bounce',
    ])
    expect(sitting?.newMinutes).toBe(5)
    const pieces = sitting?.parts.slice(1).map(({ piece }) => piece.id)
    expect(new Set(pieces).size).toBe(3)
  })

  it('has no new part once the lesson is learned', () => {
    const record = learned(at('half-beat-bounce'), 'half-beat-bounce')
    expect(partsOf(plan(record))).toEqual([
      'review left-note-right-chord',
      'review c-family',
      'review straight-beat',
      'review broken-chord-ballad',
      'play half-beat-bounce',
    ])
  })

  it('is as long as the goal, with one review even in the shortest', () => {
    const record = at('more-six-eight')
    const minutes = (goal: number) => {
      const sitting = plan(record, { minutes: goal })
      const last = playOf(sitting)
      if (!sitting || !last) throw new Error('no sitting')
      const played = sitting.parts
        .slice(1)
        .reduce((sum, part) => sum + minutesOf(record, part), 0)
      return played + sitting.newMinutes + minutesOf(record, last)
    }
    for (const goal of [10, 20, 30]) {
      expect(minutes(goal)).toBeLessThanOrEqual(goal)
      expect(minutes(goal)).toBeGreaterThan(goal - 3)
    }
    expect(plan(record, { minutes: 1 })?.newMinutes).toBe(2)
    expect(plan(record, { minutes: 1 })?.parts).toHaveLength(3)
    // Everything once, and no more.
    expect(plan(record, { minutes: 1440 })?.parts).toHaveLength(29)
  })

  it('takes two new ones in turn', () => {
    const two = watch(at('half-beat-bounce'), 'oom-pah')
    expect(playOf(plan(two))?.lesson.id).toBe('half-beat-bounce')
    const next = learned(two, 'half-beat-bounce')
    expect(playOf(plan(next))?.lesson.id).toBe('oom-pah')
  })

  it('plays the latest lesson not yet solid', () => {
    const id = 'half-beat-bounce'
    const record = solidOn(learned(at(id), id), id, '2026-12-21', '2026-12-22')
    expect(partsOf(plan(record))).toEqual([
      'review left-note-right-chord',
      'review c-family',
      'review straight-beat',
      'play broken-chord-ballad',
    ])
  })

  it('puts new chords in a rhythm watched before', () => {
    const last = playOf(plan(at('d-e-a-b-flat')))
    expect(last?.lesson.kind).toBe('chords')
    expect(last?.rhythm).toBe('oom-pah')
    // A solid one is easier still.
    let record = solidOn(
      at('d-e-a-b-flat'),
      'straight-beat',
      '2026-12-01',
      '2026-12-02',
    )
    // But not one of single notes, solid or not.
    record = solidOn(record, '1-5-123', '2026-12-01', '2026-12-02')
    expect(playOf(plan(record))?.rhythm).toBe('straight-beat')
  })

  it('has something for every lesson on the list, and each version', () => {
    for (const own of OPEN_LESSONS) {
      const ids =
        own.kind === 'rhythm' ? [own.rhythm, ...own.versions] : [undefined]
      for (const id of ids) {
        const sitting = planLesson(at(own.id), own, { random }, id)
        expect(partsOf(sitting), `${own.id} ${id}`).toEqual([
          `new ${own.id}`,
          `play ${own.id}`,
        ])
        if (id) expect(playOf(sitting)?.rhythm).toBe(id)
      }
    }
  })

  it('puts chords and shapes in rhythms of chords only, with all of them solid', () => {
    const solid = OPEN_LESSONS.reduce(
      (record, { id }) => solidOn(record, id, '2026-12-20', '2026-12-21'),
      at('clusters'),
    )
    for (const own of OPEN_LESSONS) {
      if (own.kind === 'rhythm') continue
      const sitting = planLesson(solid, own, { random })
      const rhythm = getRhythm(playOf(sitting)?.rhythm ?? 'straight-beat')
      expect(rhythm.section, own.id).toBe(1)
      expect(playsChords(rhythm), own.id).toBe(true)
    }
  })

  it('keeps the course’s own pieces with every chord watched', () => {
    const watched = watchedLessons(at('clusters'))
    const keys = piecesOf(lesson('boogie-shuffle'), 'boogie-shuffle', watched)
    expect(keys.map(({ id, key }) => `${id} ${key}`)).toEqual([
      'twelve-bar-blues C',
      'twelve-bar-blues G',
    ])
    // A shape is asked for in none of its bars.
    expect(
      keys.every(({ bars }) => bars.flat().every((c) => c.shape === undefined)),
    ).toBe(true)
  })

  it('can be played clean, every lesson at the end of the list', () => {
    const record = at('clusters')
    for (const own of OPEN_LESSONS) {
      const versions =
        own.kind === 'rhythm' ? [own.rhythm, ...own.versions] : [undefined]
      for (const id of versions) {
        for (const chance of [0, 0.35, 0.7, 0.99]) {
          const options = { random: () => chance }
          const part = playOf(planLesson(record, own, options, id))
          if (!part) throw new Error(own.id)
          const { rhythm, piece } = part
          const play = new PlayThrough(
            rhythm,
            piece.bars,
            TARGET_TEMPO[rhythm],
            0,
            [],
            piece.tuneNotes,
          )
          pressAll(
            play.run,
            play.run.bars.flatMap((bar) => keysFor(bar)),
          )
          play.advance(1e7)
          const { clean, bars } = play.score
          expect(clean, `${own.id} ${rhythm} ${piece.name}`).toBe(bars)
        }
      }
    }
  })

  it('plays another progression than the last time', () => {
    const record = at('straight-beat')
    const first = playOf(plan(record))?.piece.id ?? ''
    const next = reviewed(record, 'straight-beat', TODAY, {
      clean: true,
      piece: first,
    })
    expect(playOf(plan(next))?.piece.id).not.toBe(first)
  })

  it('has the blues in review and in play, though it is one piece', () => {
    const id = 'straight-eight-boogie'
    let record = learned(at(id), id)
    // Only the blues is due.
    for (const { id: other } of watchedLessons(record)) {
      if (other !== 'triad-blues') {
        record = reviewed(record, other, TODAY, { clean: true, piece: 'x' })
      }
    }
    const sitting = plan(record)
    expect(partsOf(sitting)).toEqual(['review triad-blues', `play ${id}`])
    for (const { piece } of sitting?.parts ?? []) {
      expect(piece).toMatchObject({ id: 'twelve-bar-blues', isSong: false })
      expect(piece.bars).toHaveLength(12)
    }
  })

  it('goes on with another lesson while there is time', () => {
    const id = 'half-beat-bounce'
    const record = learned(at(id), id)
    const played = plan(record)?.parts.slice(-1) ?? []
    const next = anotherPlay(record, played, { random })
    expect(next).toMatchObject({ kind: 'play' })
    expect(next?.lesson.id).not.toBe(id)
    expect(next?.piece.id).not.toBe(played[0]?.piece.id)
  })
})

describe('the player’s own progressions', () => {
  const own = (bars: string, key: PitchClass): OwnProgression => ({
    id: 'own',
    name: 'Mine',
    mode: 'major',
    key,
    bars: parseBars(bars),
  })
  const pieces = (
    id: Parameters<typeof piecesFor>[0],
    place: string,
    song: OwnProgression,
  ) =>
    piecesFor(id, watchedLessons(at(place)), null, [song]).filter(
      (piece) => piece.id === 'own',
    )

  it('are offered in the key they were written in, bar for bar', () => {
    const [piece, ...more] = pieces(
      'oom-pah-pah',
      'oom-pah-pah',
      own('I | IV | V | I', 7),
    )
    expect(more).toEqual([])
    expect(piece && chart(piece)).toBe(
      Array.from({ length: 4 }, () => 'G | C | D | G').join(' | '),
    )
    expect(piece).toMatchObject({ key: 'G', isSong: true })
  })

  it('move to a key whose chords are known, or wait', () => {
    const song = own('I | vi | IV | V', 3)
    expect(pieces('straight-beat', 'straight-beat', song)[0]?.key).toBe('C')
    expect(pieces('straight-beat', 'straight-beat', own('I | IV7', 0))).toEqual(
      [],
    )
  })

  it('keep two chords in a bar where the rhythm can change there', () => {
    const song = own('I V | vi IV', 0)
    const [piece] = pieces('straight-beat', 'straight-beat', song)
    expect(piece && chart(piece).slice(0, 11)).toBe('C G | Am F ')
    expect(
      pieces('six-eight-split', 'six-eight-split', own('I V vi IV', 0)),
    ).toEqual([])
  })

  it('keep a bass of their own once slash chords are watched', () => {
    const song = own('I | V/7 | vi | V', 0)
    const text = (place: string) => {
      const [piece] = pieces('straight-beat', place, song)
      return piece && chart(piece).slice(0, 14)
    }
    expect(text('straight-beat')).toBe('C | G | Am | G')
    expect(text('slash-chords')).toBe('C | G/B | Am |')
  })

  it('go with the interludes, but not where the course has its own piece', () => {
    const song = own('I | vi | IV | V', 0)
    const offered = (id: string) => {
      const lesson = OPEN_LESSONS.find((l) => l.id === id)
      if (lesson?.kind !== 'rhythm') throw new Error(id)
      const { rhythm } = lesson
      return piecesOf(lesson, rhythm, watchedLessons(at(id)), [song]).some(
        (piece) => piece.id === 'own',
      )
    }
    expect(offered('1-5-123')).toBe(true)
    expect(offered('triad-blues')).toBe(false)
    expect(offered('greensleeves')).toBe(false)
  })

  it('are played for as long as they are', () => {
    const long = own(Array.from({ length: 40 }, () => 'I').join(' | '), 0)
    expect(pieces('oom-pah-pah', 'oom-pah-pah', long)[0]?.bars).toHaveLength(40)
  })
})

describe('tunes', () => {
  it('are counted as the rhythm counts them', () => {
    const greensleeves = getSong('greensleeves')
    const lesson = OPEN_LESSONS.find(({ id }) => id === 'greensleeves')
    if (!lesson) throw new Error()
    const [inThree, inSix] = (
      ['left-hand-split', '1-5-123-six-eight'] as const
    ).map((id) => piecesOf(lesson, id, watchedLessons(at('greensleeves')))[0])
    const first = greensleeves.tune?.[1]
    expect(inThree?.tune?.[1]?.start).toBe(first?.start)
    expect(inSix?.tune?.[1]?.start).toBe(2 * (first?.start ?? 0))
    expect(inSix?.tune?.at(-1)?.start).toBe(
      2 * (inThree?.tune?.at(-1)?.start ?? 0),
    )
    // Its own notes are among the ones a hand may play over it.
    for (const { midi } of inThree?.tune ?? []) {
      expect(inThree?.tuneNotes.has((midi % 12) as PitchClass)).toBe(true)
    }
  })

  it('go round with the song, and other progressions have none', () => {
    const all = piecesFor(
      'half-beat-bounce',
      watchedLessons(at('more-six-eight')),
      null,
    )
    const auld = all.find((p) => p.id === 'auld-lang-syne' && p.key === 'C')
    expect(auld?.bars).toHaveLength(16)
    const { tune = [] } = getSong('auld-lang-syne')
    expect(auld?.tune).toHaveLength(2 * tune.length)
    // The second pickup falls in the last bar of the first round.
    expect(auld?.tune?.[0]).toMatchObject({ start: -1, midi: 67 })
    expect(auld?.tune?.[tune.length]).toMatchObject({ start: 31, midi: 67 })
    // And isn't played on top of the last note.
    const last = auld?.tune?.[tune.length - 1]
    expect(last).toMatchObject({ start: 28, length: 3 })
    expect(auld?.tune?.at(-1)).toMatchObject({ start: 60, length: 4 })
    expect(all.filter(({ isSong }) => !isSong).some(({ tune }) => tune)).toBe(
      false,
    )
  })
})

it('keeps the left hand’s root and fifth below the right hand', () => {
  const pieces = piecesFor(
    'oom-pah',
    watchedLessons(at('more-six-eight')),
    null,
  )
  for (const piece of pieces) {
    const play = new PlayThrough('oom-pah', piece.bars, 100, 0)
    for (const { notes } of play.run.bars) {
      const of = (hand: 'rh' | 'lh') =>
        notes.filter((n) => n.hand === hand).flatMap(notesToPlay)
      if (notes.length === 0) continue
      expect(Math.max(...of('lh'))).toBeLessThan(Math.min(...of('rh')))
    }
  }
  expect(getRhythm('oom-pah').page).toBe(98)
})

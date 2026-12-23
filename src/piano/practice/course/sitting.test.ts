import { describe, expect, it } from 'vitest'
import { courseChordLabel, notesToPlay } from './hands'
import { TARGET_TEMPO } from './tempos'
import { getRhythm } from './patterns'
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
import { piecesFor, planSitting, type Piece } from './sitting'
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
      'half-beat-bounce',
    ])
    expect(nextLesson(record)?.id).toBe('oom-pah')
    // Not on the list yet, but behind the player all the same.
    expect(isWatched(record, 'broken-chord-ballad')).toBe(true)
    expect(isWatched(record, '1-5-123')).toBe(false)
    expect(record.fresh).toEqual(['half-beat-bounce'])
  })

  it('moves on with each lesson watched, and back again', () => {
    const two = watch(at('half-beat-bounce'), 'oom-pah')
    expect(two.fresh).toEqual(['half-beat-bounce', 'oom-pah'])
    const back = unwatch(two, 'oom-pah')
    expect(back).toEqual(at('half-beat-bounce'))
    expect(unwatch(two, 'straight-beat')).toMatchObject({
      place: 'c-family',
      fresh: [],
    })
    expect(unwatch(two, 'left-note-right-chord').place).toBeNull()
  })

  it('has nothing watched before there is one', () => {
    expect(watchedLessons(EMPTY_COURSE)).toEqual([])
    expect(planSitting(EMPTY_COURSE, { random: Math.random })).toBeNull()
  })

  it('is solid after two different days', () => {
    const id = 'half-beat-bounce'
    const once = addSolidDay(at(id), id, '2026-12-23')
    expect(isSolid(addSolidDay(once, id, '2026-12-23'), id)).toBe(false)
    const twice = addSolidDay(once, id, '2026-12-27')
    expect(isSolid(twice, id)).toBe(true)
    expect(addSolidDay(twice, id, '2026-12-28')).toBe(twice)
  })

  it('lists section 1, in the order of its pages', () => {
    const pages = OPEN_LESSONS.map(({ page }) => page)
    expect(pages).toEqual([...pages].sort((a, b) => a - b))
    expect(OPEN_LESSONS).toHaveLength(21)
    expect(OPEN_LESSONS.some(({ id }) => id === '1-5-123')).toBe(false)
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

  it('can be played clean, every progression in every rhythm on the list', () => {
    // One key each: a key changes no rhythm.
    const watched = watchedLessons(at('more-six-eight'))
    for (const own of watched) {
      if (own.kind !== 'rhythm') continue
      for (const id of [own.rhythm, ...own.versions]) {
        const all = piecesFor(id, watched, null)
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

describe('a sitting', () => {
  const random = () => 0
  const plan = (record: CourseRecord) => planSitting(record, { random })

  it('teaches the new lesson, then plays it', () => {
    const sitting = plan(at('half-beat-bounce'))
    expect(sitting?.lesson.id).toBe('half-beat-bounce')
    expect(sitting?.teach).toBe(true)
    expect(sitting?.rhythm).toBe('half-beat-bounce')
  })

  it('takes two new ones in turn', () => {
    const two = watch(at('half-beat-bounce'), 'oom-pah')
    expect(plan(two)?.lesson.id).toBe('half-beat-bounce')
    expect(plan(learned(two, 'half-beat-bounce'))?.lesson.id).toBe('oom-pah')
  })

  it('only plays once a lesson is learned, the latest not yet solid', () => {
    let record = learned(at('half-beat-bounce'), 'half-beat-bounce')
    expect(plan(record)).toMatchObject({ teach: false })
    expect(plan(record)?.lesson.id).toBe('half-beat-bounce')
    record = addSolidDay(record, 'half-beat-bounce', '2026-12-01')
    record = addSolidDay(record, 'half-beat-bounce', '2026-12-02')
    expect(plan(record)?.lesson.id).toBe('straight-beat')
  })

  it('puts new chords in a rhythm watched before', () => {
    const sitting = plan(at('d-e-a-b-flat'))
    expect(sitting?.lesson.kind).toBe('chords')
    expect(sitting?.rhythm).toBe('oom-pah')
    // A solid one is easier still.
    let record = at('d-e-a-b-flat')
    for (const day of ['2026-12-01', '2026-12-02']) {
      record = addSolidDay(record, 'straight-beat', day)
    }
    expect(plan(record)?.rhythm).toBe('straight-beat')
  })

  it('has something for every lesson on the list, and each version', () => {
    for (const own of OPEN_LESSONS) {
      const record = at(own.id)
      const ids = own.kind === 'rhythm' ? [own.rhythm, ...own.versions] : [null]
      for (const id of ids) {
        const only = { lesson: own, ...(id && { rhythm: id }) }
        const sitting = planSitting(record, { random, only })
        expect(sitting, `${own.id} ${id}`).not.toBeNull()
        if (id) expect(sitting?.rhythm).toBe(id)
      }
    }
  })

  it('doesn’t deal the same progression twice running', () => {
    const record = at('straight-beat')
    const first = plan(record)?.piece.id ?? ''
    const next = planSitting(record, { random, notId: first })
    expect(next?.piece.id).not.toBe(first)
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

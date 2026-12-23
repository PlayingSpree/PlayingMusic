import { describe, expect, it } from 'vitest'
import {
  chordPitchClasses,
  formatSpelling,
  getBuiltInVoicingRule,
  pitchClass,
  PROGRESSIONS,
  progressionInKey,
  SONGS,
  spellingOf,
} from '../../theory'
import {
  ALL_TWELVE_DRILLS,
  BLUFFED_CHORDS,
  DIMINISHED_SHAPES,
  FAMILY_DRILLS,
  SHAPE_VOICINGS,
  type CourseChord,
} from './chords'
import { layOut } from './layOut'
import { LESSONS } from './lessons'
import { RHYTHMS, type RhythmId } from './patterns'

const PAGES_IN_SECTION: Record<number, number> = {
  1: 355,
  2: 55,
  3: 162,
  4: 156,
  5: 43,
}

const pcs = (chord: CourseChord) =>
  new Set([
    ...chordPitchClasses(chord.chord),
    ...(chord.added ?? []).map((i) => pitchClass(chord.root.pc + i.semitones)),
  ])
const alsoRightPcs = (chord: CourseChord) =>
  new Set(
    (chord.alsoRight ?? []).map((i) => pitchClass(chord.root.pc + i.semitones)),
  )

describe('the lessons', () => {
  it('come in the workbook’s page order, each once', () => {
    const places = LESSONS.map(({ section, page }) => section * 1000 + page)
    expect(places).toEqual([...new Set(places)].sort((a, b) => a - b))
    expect(new Set(LESSONS.map(({ id }) => id)).size).toBe(LESSONS.length)
    for (const { section, page } of LESSONS) {
      expect(page).toBeLessThanOrEqual(PAGES_IN_SECTION[section] ?? 0)
    }
  })

  it('leave no pattern out, their versions on later pages', () => {
    const used = new Set<RhythmId>()
    for (const lesson of LESSONS) {
      if (lesson.kind !== 'rhythm') continue
      expect(lesson.versions).not.toContain(lesson.rhythm)
      used.add(lesson.rhythm)
      for (const id of lesson.versions) {
        used.add(id)
        // Greensleeves plays an earlier pattern again.
        if (id === '1-5-123-5-1') continue
        expect(RHYTHMS[id].page).toBeGreaterThanOrEqual(lesson.page)
        expect(RHYTHMS[id].section).toBe(lesson.section)
      }
    }
    expect(used).toEqual(new Set(Object.keys(RHYTHMS)))
  })

  it('play progressions and songs that exist, in bars that fit', () => {
    const known = new Map([...PROGRESSIONS, ...SONGS].map((p) => [p.id, p]))
    for (const lesson of LESSONS) {
      if (lesson.kind !== 'rhythm' || !lesson.plays) continue
      const progression = known.get(lesson.plays.id)
      expect(progression).toBeDefined()
      if (!progression) continue
      for (const key of lesson.plays.keys) {
        const bars = progressionInKey(progression, spellingOf(key).pc)
        expect(
          layOut(RHYTHMS[lesson.rhythm], bars).length,
        ).toBeGreaterThanOrEqual(bars.length)
      }
    }
  })

  it('teach all 24 major and minor chords by the end of section 4', () => {
    const triads = new Set(
      LESSONS.flatMap((lesson) =>
        lesson.kind === 'chords' && lesson.section < 5 ? lesson.chords : [],
      )
        .filter(({ added }) => !added)
        .map(({ chord }) => `${chord.root} ${chord.type.id}`)
        .filter((name) => /maj$|min$/.test(name)),
    )
    expect(triads.size).toBe(24)
  })
})

describe('the course’s own chords', () => {
  it('9, 11 and sus are the major chord two keys below, in every root', () => {
    expect(BLUFFED_CHORDS).toHaveLength(20)
    for (const chord of BLUFFED_CHORDS) {
      const below = chord.root.pc + 10
      expect(alsoRightPcs(chord)).toEqual(
        new Set([below, below + 4, below + 7].map(pitchClass)),
      )
    }
  })

  it('three shapes hold all twelve diminished chords', () => {
    const roots = DIMINISHED_SHAPES.flat().map(({ root }) => root.pc)
    expect(new Set(roots).size).toBe(12)
    for (const shape of DIMINISHED_SHAPES) {
      const held = alsoRightPcs(shape[0] as CourseChord)
      expect(held.size).toBe(4)
      for (const chord of shape) {
        expect(alsoRightPcs(chord)).toEqual(held)
        for (const pc of pcs(chord)) expect(held).toContain(pc)
      }
    }
  })

  it('goes round the circle a fourth up each time', () => {
    const names = (chords: readonly CourseChord[]) =>
      chords.map(({ root }) => formatSpelling(root)).join(' ')
    expect(names(FAMILY_DRILLS[0]?.chords ?? [])).toBe('C F B E A D G C')
    expect(names(ALL_TWELVE_DRILLS[0]?.chords ?? [])).toBe(
      'E A D G C F B♭ E♭ A♭ D♭ F♯ B',
    )
    expect(ALL_TWELVE_DRILLS).toHaveLength(6)
    for (const { chords, shapes } of ALL_TWELVE_DRILLS) {
      expect(new Set(chords.map(({ root }) => root.pc)).size).toBe(12)
      expect(shapes[0]).not.toBe(shapes[1])
      chords.slice(1).forEach(({ root }, i) => {
        expect(root.pc).toBe(pitchClass((chords[i]?.root.pc ?? 0) + 5))
      })
    }
  })

  it('names shapes the app already knows', () => {
    // Middle has the root in the middle, so the fifth is at the bottom.
    expect(getBuiltInVoicingRule(SHAPE_VOICINGS.middle)).toMatchObject({
      bass: { kind: 'chordTone', degree: 2 },
    })
    expect(getBuiltInVoicingRule(SHAPE_VOICINGS.backwards)).toMatchObject({
      bass: { kind: 'chordTone', degree: 1 },
    })
  })
})

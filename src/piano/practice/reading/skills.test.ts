import { describe, expect, it } from 'vitest'
import {
  spotsOf,
  spellInKey,
  spellMajorKeyTonic,
  type Score,
} from '../../theory'
import { generatePage } from './page'
import { READING_LEVELS } from './levels'
import {
  addSkills,
  hardSkills,
  skillShare,
  spotSkills,
  SKILL_IDS,
  type SkillId,
} from './skills'

const G = spellMajorKeyTonic(7)
const event = (ticks: number, ...midis: number[]) => ({
  ticks,
  notes: midis.map((midi) => spellInKey(midi, G)),
})

const score: Score = {
  signature: G,
  time: { beats: 4, beatValue: 4 },
  bars: [
    {
      // G, B (a skip), F♯ (a leap, from the key), F natural (written)
      rh: [event(12, 67), event(12, 71), event(12, 66), event(12, 65)],
      lh: [event(24, 43, 47), event(24, 40)], // a chord; a skip to E2, under the staff
    },
  ],
}

describe('spotSkills', () => {
  it('names what each spot asks to be read', () => {
    const asked = spotSkills(score, spotsOf(score)).map((skills) =>
      [...skills.keys()].sort(),
    )
    expect(asked).toEqual([
      ['bass', 'chords', 'together', 'treble'],
      ['skips', 'treble'],
      ['bass', 'leaps', 'ledger', 'signature', 'skips', 'together', 'treble'],
      ['accidentals', 'treble'],
    ])
  })

  it('finds every skill somewhere in the ladder', () => {
    const found = new Set<SkillId>()
    for (const { level } of READING_LEVELS) {
      for (let seed = 0; seed < 30; seed++) {
        const page = generatePage(level, seed).score
        for (const id of SKILL_IDS) if (skillShare(page, id) > 0) found.add(id)
      }
    }
    expect([...found].sort()).toEqual([...SKILL_IDS].sort())
  })
})

describe('hardSkills', () => {
  it('ranks the worst first, and needs more than one slip', () => {
    const hard = hardSkills({
      leaps: { tries: 8, right: 5 },
      signature: { tries: 9, right: 7 },
      bass: { tries: 30, right: 26 },
      treble: { tries: 60, right: 58 }, // fine
      ledger: { tries: 5, right: 4 }, // one slip
      chords: { tries: 3, right: 0 }, // too few to tell
    })
    expect(hard.map(({ id }) => id)).toEqual(['leaps', 'signature', 'bass'])
  })

  it('adds up', () => {
    expect(
      addSkills(
        { leaps: { tries: 2, right: 1 } },
        { leaps: { tries: 3, right: 3 }, bass: { tries: 1, right: 0 } },
      ),
    ).toEqual({ leaps: { tries: 5, right: 4 }, bass: { tries: 1, right: 0 } })
  })
})

describe('a page that leans', () => {
  it('has clearly more of what it leans on, and stays the same page', () => {
    const mean = (level: number, lean: SkillId | null, id: SkillId) => {
      let sum = 0
      for (let seed = 0; seed < 80; seed++) {
        sum += skillShare(generatePage(level, seed, { lean }).score, id)
      }
      return sum / 80
    }
    const cases: [number, SkillId][] = [
      [4, 'leaps'],
      [4, 'signature'],
      [6, 'ledger'],
      [7, 'dotted'],
      [8, 'accidentals'],
      [9, 'chords'],
    ]
    for (const [level, id] of cases) {
      expect(mean(level, id, id)).toBeGreaterThan(1.2 * mean(level, null, id))
    }
    expect(generatePage(6, 5, { lean: 'leaps' })).toEqual(
      generatePage(6, 5, { lean: 'leaps' }),
    )
  })
})

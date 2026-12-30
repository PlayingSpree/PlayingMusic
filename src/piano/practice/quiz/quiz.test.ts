import { describe, expect, it } from 'vitest'
import {
  answerGrade,
  getTopic,
  KEY_SIGNATURES,
  nextNew,
  openItems,
  openLabels,
  pickItem,
  RUN_LENGTH,
  SHOWN,
  topicGrade,
  withAnswer,
  worstMixUp,
  type AnswerRecord,
  type QuizItem,
  type TopicRecord,
} from '.'

const topic = KEY_SIGNATURES
const named = (name: string): QuizItem => {
  const item = topic.items.find((item) => item.name === name)
  if (item === undefined) throw new Error(`no ${name}`)
  return item
}
const names = (items: readonly QuizItem[]) => items.map(({ name }) => name)
const answered = (...recent: boolean[]): AnswerRecord =>
  recent.reduce(withAnswer, SHOWN)
const passed = answered(true, true, true)

// A generator with a fixed start, so a failure can be run again.
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return state / 2_147_483_648
  }
}

describe('the key signatures', () => {
  it('names the major and minor key of every one', () => {
    const byFifths = (ask: string) =>
      topic.items
        .filter((item) => item.ask === ask)
        .sort((a, b) => a.fifths - b.fifths)
        .map(({ answer }) => answer)
        .join(' ')
    expect(byFifths('Which major key?')).toBe(
      'C♭ G♭ D♭ A♭ E♭ B♭ F C G D A E B F♯ C♯',
    )
    expect(byFifths('Which minor key?')).toBe(
      'A♭ E♭ B♭ F C G D A E B F♯ C♯ G♯ D♯ A♯',
    )
  })

  it('opens the common keys first', () => {
    expect(topic.items.map(({ short }) => short).join(' ')).toBe(
      'C G F D B♭ A E♭ E A♭ ' +
        'Am Em Dm Bm Gm F♯m Cm C♯m Fm ' +
        'B G♯m D♭ B♭m F♯ D♯m G♭ E♭m C♯ A♯m C♭ A♭m',
    )
  })

  it('says how to work each out', () => {
    expect(named('E♭ major').rule).toContain('the one before the last')
    expect(named('F major').rule).toContain('by heart')
    expect(named('D major').rule).toContain('last sharp is C♯')
    expect(named('C♯ major').rule).toContain('last sharp is B♯')
    expect(named('C minor').rule).toContain('major key is E♭')
  })

  it('plays the home chord', () => {
    expect(named('C major').sound).toEqual([60, 64, 67])
    expect(named('A minor').sound).toEqual([57, 60, 64])
    for (const { sound } of topic.items) {
      expect(sound[0]).toBeGreaterThanOrEqual(55)
      expect(sound[0]).toBeLessThanOrEqual(66)
    }
  })

  it('has every answer on the pad once, and no id twice', () => {
    const labels = topic.pad.filter((label) => label !== null)
    expect(new Set(labels).size).toBe(labels.length)
    for (const { answer } of topic.items) expect(labels).toContain(answer)
    expect(topic.pad).toHaveLength(3 * topic.columns)
    expect(new Set(topic.items.map(({ id }) => id)).size).toBe(30)
    expect(getTopic('keys')).toBe(topic)
  })
})

describe('what is open', () => {
  it('starts with three, and each pass opens the next', () => {
    expect(names(openItems(topic, {}))).toEqual([
      'C major',
      'G major',
      'F major',
    ])
    const record = { [named('G major').id]: passed }
    expect(names(openItems(topic, record))).toEqual([
      'C major',
      'G major',
      'F major',
      'D major',
    ])
  })

  it('shows a new one before it is asked', () => {
    expect(nextNew(topic, {})?.name).toBe('C major')
    const record: TopicRecord = {
      [named('C major').id]: SHOWN,
      [named('G major').id]: passed,
      [named('F major').id]: SHOWN,
    }
    expect(nextNew(topic, record)?.name).toBe('D major')
    for (let i = 0; i < 50; i++) {
      expect(pickItem(topic, record, null, () => i / 50)?.name).not.toBe(
        'D major',
      )
    }
    expect(pickItem(topic, {}, null, () => 0)).toBeNull()
  })

  it('keeps every open letter lit, major or minor asked', () => {
    // All the common major keys passed: A minor is the first minor key.
    const record = Object.fromEntries(
      topic.items.slice(0, 9).map(({ id }) => [id, passed]),
    )
    expect(openLabels(topic, record).size).toBeGreaterThanOrEqual(9)
  })
})

describe('an answer', () => {
  it('passes on three right in a row, and stays passed', () => {
    expect(answered(true, true).passed).toBe(false)
    expect(answered(true, true, false, true, true).passed).toBe(false)
    expect(answered(false, true, true, true).passed).toBe(true)
    expect(answered(true, true, true, false, false).passed).toBe(true)
  })

  it('is graded by its last ten, from five on', () => {
    const run = (right: number, wrong: number) =>
      answerGrade(
        answered(
          ...Array<boolean>(wrong).fill(false),
          ...Array<boolean>(right).fill(true),
        ),
      )
    expect(answerGrade(undefined)).toBeNull()
    expect(run(4, 0)).toBeNull()
    expect(run(5, 0)).toBe('S')
    expect(
      [9, 8, 7, 6, 5].map((right) => run(right, 10 - right)).join(''),
    ).toBe('ABCDF')
    // The eleventh pushes the first out.
    expect(run(10, 1)).toBe('S')
  })

  it('makes the topic’s grade with the others that have one', () => {
    const good = answered(...Array<boolean>(10).fill(true))
    const poor = answered(
      ...Array<boolean>(4).fill(false),
      ...Array<boolean>(6).fill(true),
    )
    expect(topicGrade(topic, {})).toBeNull()
    expect(
      topicGrade(topic, {
        [named('C major').id]: good,
        [named('G major').id]: poor,
        [named('F major').id]: SHOWN,
      }),
    ).toBe('B')
  })

  it('give a topic whose answers all have one grade that grade', () => {
    for (const [right, grade] of [
      [6, 'D'],
      [7, 'C'],
      [8, 'B'],
      [9, 'A'],
      [10, 'S'],
    ] as const) {
      const recent = Array.from({ length: 10 }, (_, i) => i < right)
      for (let count = 1; count <= topic.items.length; count++) {
        const record = Object.fromEntries(
          topic.items
            .slice(0, count)
            .map(({ id }) => [id, { recent, passed: true }]),
        )
        expect(topicGrade(topic, record), `${count} at ${right}`).toBe(grade)
      }
    }
  })
})

describe('the questions', () => {
  it('never come twice running, and lean on what is being learned', () => {
    const record: TopicRecord = {
      [named('C major').id]: passed,
      [named('G major').id]: passed,
      [named('F major').id]: SHOWN,
    }
    const random = seeded(1)
    const counts = new Map<string, number>()
    let last: string | null = null
    for (let i = 0; i < 500; i++) {
      const item = pickItem(topic, record, last, random)
      expect(item?.id).not.toBe(last)
      last = item?.id ?? null
      counts.set(item?.name ?? '', (counts.get(item?.name ?? '') ?? 0) + 1)
    }
    expect(counts.get('F major')).toBeGreaterThan(counts.get('C major') ?? 0)
  })

  it('bring a passed one that went wrong back sooner', () => {
    const slipped = answered(true, true, true, false)
    const record: TopicRecord = {
      [named('C major').id]: slipped,
      [named('G major').id]: passed,
    }
    const random = seeded(2)
    const picks = Array.from({ length: 400 }, () =>
      pickItem(topic, record, null, random),
    )
    const share =
      picks.filter((item) => item?.name === 'C major').length / picks.length
    expect(share).toBeGreaterThan(0.65)
  })

  it('open every key in about eight runs to someone who knows them', () => {
    const runsFor = (seed: number) => {
      const random = seeded(seed)
      const record: Record<string, AnswerRecord> = {}
      let last: string | null = null
      let asked = 0
      while (openItems(topic, record).length < topic.items.length) {
        const fresh = nextNew(topic, record)
        if (fresh !== null) {
          record[fresh.id] = SHOWN
          last = fresh.id
          continue
        }
        const item = pickItem(topic, record, last, random)
        if (item === null) throw new Error('nothing to ask')
        record[item.id] = withAnswer(record[item.id] ?? SHOWN, true)
        last = item.id
        asked++
      }
      return asked / RUN_LENGTH
    }
    const runs = Array.from({ length: 40 }, (_, i) => runsFor(i + 1))
    const average = runs.reduce((a, b) => a + b, 0) / runs.length
    expect(average).toBeGreaterThan(5)
    expect(average).toBeLessThan(9)
  })
})

describe('the worst mix-up', () => {
  it('counts a pair either way round, and keeps major and minor apart', () => {
    const misses = [
      { item: named('D major'), tapped: 'G' },
      { item: named('E♭ major'), tapped: 'A♭' },
      { item: named('A♭ major'), tapped: 'E♭' },
      { item: named('C minor'), tapped: 'G' },
    ]
    const worst = worstMixUp(misses)
    expect(worst?.times).toBe(2)
    expect(worst?.item.name).toBe('A♭ major')
    expect(worst?.tapped).toBe('E♭')
    expect(worstMixUp([])).toBeNull()
  })
})

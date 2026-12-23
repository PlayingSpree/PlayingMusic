import { expect, it } from 'vitest'
import { getProgression, progressionInKey } from '../../theory'
import { keyRange, keysOf } from './hands'
import { getRhythm, RHYTHMS, type RhythmId } from './patterns'
import { layLoop } from './run'
import { ALL_TWELVE_DRILLS, FAMILY_DRILLS, SEVEN_MAJORS_DRILLS } from './chords'
import { inShapes } from './shapes'

const circle = progressionInKey(getProgression('circle-of-fifths'), 0).flat()

it('shows a bar’s keys by the hand that plays them first', () => {
  const [bar] = layLoop(getRhythm('1-5-123-5-1'), circle)
  // The left hand's second on 10 is a key the right hand has had.
  expect(keysOf(bar?.notes ?? [])).toEqual({
    lh: [48, 55, 60],
    rh: [62, 64, 67, 72],
  })
  const [shuffle] = layLoop(getRhythm('boogie-shuffle'), circle)
  expect(keysOf(shuffle?.notes ?? [])).toEqual({
    lh: [48, 55, 57],
    rh: [60, 64, 67],
  })
})

it('has room on the keyboard for every bar of every rhythm', () => {
  for (const id of Object.keys(RHYTHMS) as RhythmId[]) {
    const [low, high] = keyRange(getRhythm(id))
    for (let key = 0; key < 12; key++) {
      const chords = progressionInKey(
        getProgression('circle-of-fifths'),
        key,
      ).flat()
      for (const { notes } of layLoop(getRhythm(id), chords)) {
        const { lh = [], rh = [] } = keysOf(notes)
        expect(Math.min(...lh, ...rh), id).toBeGreaterThanOrEqual(low)
        expect(Math.max(...lh, ...rh), id).toBeLessThanOrEqual(high)
      }
    }
  }
  expect(keyRange(getRhythm('straight-beat'))).toEqual([41, 76])
  expect(keyRange(getRhythm('oom-pah'))).toEqual([29, 76])
  expect(keyRange(getRhythm('broken-chord-ballad'))).toEqual([41, 96])
})

it('has room for every shape of the drills, in every rhythm', () => {
  const drills = [
    ...FAMILY_DRILLS,
    ...SEVEN_MAJORS_DRILLS,
    ...ALL_TWELVE_DRILLS,
  ]
  for (const id of Object.keys(RHYTHMS) as RhythmId[]) {
    const rhythm = getRhythm(id)
    const [low, high] = keyRange(rhythm, true)
    for (const { chords, shapes } of drills) {
      for (const { notes } of layLoop(rhythm, inShapes(chords, shapes))) {
        const keys = Object.values(keysOf(notes)).flat()
        expect(Math.min(...keys), id).toBeGreaterThanOrEqual(low)
        expect(Math.max(...keys), id).toBeLessThanOrEqual(high)
      }
    }
  }
})

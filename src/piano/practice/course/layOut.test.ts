import { describe, expect, it } from 'vitest'
import {
  formatSpelling,
  getProgression,
  namedChord,
  parseBars,
  progressionInKey,
  spellingOf,
  spellRoot,
} from '../../theory'
import { layOut, toneSpelling, type LaidNote } from './layOut'
import { RHYTHMS, type RhythmId, type Tone } from './patterns'

const lay = (id: RhythmId, bars: string, key = 0) =>
  layOut(
    RHYTHMS[id],
    progressionInKey({ bars: parseBars(bars), mode: 'major' }, key),
  )

const note = ({ play, or, hand, chord }: LaidNote) => {
  if (typeof play === 'string') {
    return `${formatSpelling(chord.root)} ${play}${or ? `/${or}` : ''}`
  }
  return play.map((t) => formatSpelling(toneSpelling(t, chord, hand))).join('+')
}

const hand = (laid: readonly LaidNote[], which: LaidNote['hand']) =>
  laid
    .filter((n) => n.hand === which)
    .map((n) => `${n.at} ${note(n)}`)
    .join(', ')

describe('a rhythm over a progression', () => {
  it('brings the new root when the chord changes inside a bar', () => {
    expect(hand(lay('straight-beat', 'I vi | IV'), 'lh')).toBe('0 C, 2 A, 4 F')
    expect(hand(lay('oom-pah', 'I vi | IV'), 'lh')).toBe('0 C, 2 A, 4 F, 6 C')
    expect(hand(lay('half-beat-bounce', 'I vi'), 'lh')).toBe(
      '0 C, 1.5 C, 2 A, 3.5 A',
    )
    expect(hand(lay('more-six-eight', 'IV V'), 'lh')).toBe('0 F, 2 F, 3 G, 5 G')
  })

  it('goes to the fifth only while the chord stays', () => {
    expect(hand(lay('oom-pah-pah', 'I | I | I | V | V'), 'lh')).toBe(
      '0 C, 3 G, 6 C, 9 G, 12 D',
    )
  })

  it('starts a two-bar left hand over on a new chord', () => {
    const blues = progressionInKey(getProgression('twelve-bar-blues'), 0)
    const left = layOut(RHYTHMS['extended-boogie'], blues).filter(
      (n) => n.hand === 'lh',
    )
    const bar = (b: number) =>
      left
        .filter((n) => Math.floor(n.at / 4) === b - 1)
        .map(note)
        .join(' ')
    expect(bar(4)).toBe('B♭ A G E')
    expect(bar(6)).toBe('E♭ D C A')
    // Bars 9 and 10 have a chord each, so only half the pattern.
    expect(bar(9)).toBe('G B D E')
    expect(bar(10)).toBe('F A C D')
    expect(bar(12)).toBe('B♭ A G E')
  })

  it('takes the split chord whole or without its lowest note on a change', () => {
    const laid = lay('split-chord', 'I V | V | I')
    const at = (count: number) =>
      laid.filter((n) => n.hand === 'rh' && n.at === count).map(note)
    expect(at(0)).toEqual(['C chord'])
    expect(at(2)).toEqual(['G chord/upper'])
    expect(at(4)).toEqual(['G chord'])
    expect(at(8)).toEqual(['C chord/upper'])
    expect(hand(laid, 'lh')).toBe('0 C, 2 G, 4 G, 8 C')
  })

  it('plays a free rhythm’s chord once, however long it lasts', () => {
    const laid = lay('static-broken-chord', 'I | I | IV V')
    expect(hand(laid, 'rh')).toBe('0 C chord, 8 F chord, 10 G chord')
    expect(hand(laid, 'lh')).toBe('0 C, 8 F, 10 G')
  })

  it('leads into the next chord with the bass before it', () => {
    const laid = lay('blues-brothers', 'I | I | IV | IV', 7)
    expect(hand(laid, 'lh')).toBe(
      '-0.5 G, 1.5 G, 3.5 G, 5.5 G, 7.5 C, 9.5 C, 11.5 C, 13.5 C, 15.5 C',
    )
    expect(hand(laid, 'rh').split(', ').slice(0, 8)).toEqual([
      '0 G+B+D',
      '1 G+B+D',
      '2 G+C+E',
      '3 G+C+E',
      '4 G+D+F',
      '5 G+D+F',
      '6 G+C+E',
      '7 G+C+E',
    ])
  })

  it('puts the note after a slash in the left hand', () => {
    expect(hand(lay('half-beat-bounce', 'I I/7 | vi I/5'), 'lh')).toBe(
      '0 C, 1.5 C, 2 B, 3.5 B, 4 A, 5.5 A, 6 G, 7.5 G',
    )
  })

  it('writes the ballads’ notes as the pages do', () => {
    expect(hand(lay('1-5-123', 'vi'), 'rh')).toBe('1.5 B, 2 C, 2.5 B')
    expect(hand(lay('1-5-123-5-1', 'IV'), 'rh')).toBe(
      '3 G, 4 A, 5 C, 6 F, 7 C, 8 A',
    )
    // The diminished chord's own fifth, not a perfect one.
    expect(hand(lay('broken-chord-ballad', 'vii°'), 'rh')).toBe(
      '0.5 B, 1 D, 1.5 F, 3.5 B, 4 D, 4.5 F',
    )
  })
})

describe('the tones of every root', () => {
  it('are the plain second and sixth and the flat seventh, spelled so', () => {
    const tones = (name: string) =>
      (['second', 'fourth', 'sixth', 'flatSeventh'] as Tone[])
        .map((tone) =>
          formatSpelling(
            toneSpelling({ tone }, namedChord(spellingOf(name), 'maj'), 'rh'),
          ),
        )
        .join(' ')
    expect(tones('C')).toBe('D F A B♭')
    expect(tones('E')).toBe('F♯ A C♯ D')
    expect(tones('A♭')).toBe('B♭ D♭ F G♭')
    for (let pc = 0; pc < 12; pc++) {
      const chord = namedChord(spellRoot(pc), 'min')
      const above = (tone: Tone) =>
        (toneSpelling({ tone }, chord, 'rh').pc - pc + 12) % 12
      expect(above('second')).toBe(2)
      expect(above('sixth')).toBe(9)
      expect(above('flatSeventh')).toBe(10)
      expect(above('third')).toBe(3)
      expect(above('fifth')).toBe(7)
    }
  })
})

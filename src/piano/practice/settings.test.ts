import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRACTICE_SETTINGS,
  MAX_DELAY_MS,
  MAX_SONG_TEMPO_BPM,
  MIN_SONG_TEMPO_BPM,
  sanitizeSettings,
  scaleHandsOf,
  chordHandsOf,
} from './settings'

describe('sanitizeSettings', () => {
  it('returns defaults for non-object input', () => {
    for (const junk of [undefined, null, 42, 'settings', []]) {
      expect(sanitizeSettings(junk)).toEqual(DEFAULT_PRACTICE_SETTINGS)
    }
  })

  it('keeps valid fields and drops unknown ones', () => {
    const result = sanitizeSettings({
      strictExtraNotes: false,
      judgmentDelayMs: 250,
      legacyField: 'ignored',
    })
    expect(result).toEqual({
      ...DEFAULT_PRACTICE_SETTINGS,
      strictExtraNotes: false,
      judgmentDelayMs: 250,
    })
    expect('legacyField' in result).toBe(false)
  })

  it('falls back to defaults for wrong-typed fields', () => {
    expect(
      sanitizeSettings({
        allowOctaveDoubling: 'yes',
        strictExtraNotes: 0,
        judgmentDelayMs: '500',
        autoAdvanceMs: NaN,
      }),
    ).toEqual(DEFAULT_PRACTICE_SETTINGS)
  })

  it('clamps and rounds delays', () => {
    expect(sanitizeSettings({ judgmentDelayMs: -50 }).judgmentDelayMs).toBe(0)
    expect(sanitizeSettings({ autoAdvanceMs: 1e9 }).autoAdvanceMs).toBe(
      MAX_DELAY_MS,
    )
    expect(sanitizeSettings({ judgmentDelayMs: 333.4 }).judgmentDelayMs).toBe(
      333,
    )
  })

  it('keeps the daily split on its chips, else the even split (§5.3)', () => {
    expect(sanitizeSettings({ dailyChordShare: 0 }).dailyChordShare).toBe(0)
    expect(sanitizeSettings({ dailyChordShare: 0.75 }).dailyChordShare).toBe(
      0.75,
    )
    // Absent in settings written before the split existed, off-list, or junk.
    expect(sanitizeSettings({}).dailyChordShare).toBe(0.5)
    expect(sanitizeSettings({ dailyChordShare: 0.6 }).dailyChordShare).toBe(0.5)
    expect(sanitizeSettings({ dailyChordShare: '1' }).dailyChordShare).toBe(0.5)
  })

  it('round-trips already-valid settings unchanged', () => {
    const valid = {
      allowOctaveDoubling: false,
      strictExtraNotes: false,
      judgmentDelayMs: 750,
      autoAdvanceMs: 1200,
      dailyCapMinutes: 15,
      dailyChordShare: 0.25,
      staffEnabled: false,
      staffKeyEnabled: true,
      randomRootNames: true,
      chimeEnabled: false,
      pianoSoundEnabled: false,
      chordNameSize: 'sm',
      unlockByFifths: true,
      learningAtOnce: 5,
      holdNewUnlocks: false,
      songTempoBpm: 90,
      songProgression: 'twelve-bar-blues',
      songKey: 10,
      songKeyMoves: false,
      songChordCount: 3,
      songShowExample: false,
      chordHand: 'lh',
      scaleHand: 'both',
      scaleFingeringShown: false,
    }
    expect(sanitizeSettings(valid)).toEqual(valid)
  })

  it('keeps the usual names in settings from before they could be random', () => {
    expect(sanitizeSettings({ staffEnabled: true }).randomRootNames).toBe(false)
    expect(sanitizeSettings({ randomRootNames: 1 }).randomRootNames).toBe(false)
  })

  it('defaults the staff and chime toggles on and coerces junk', () => {
    // Added within schema v1 (Phase 8) — pre-existing persisted states have
    // neither field, so the sanitizer must fill both.
    expect(sanitizeSettings({})).toMatchObject({
      staffEnabled: true,
      staffKeyEnabled: false,
      chimeEnabled: true,
    })
    const result = sanitizeSettings({ staffEnabled: 0, chimeEnabled: 'off' })
    expect(result.staffEnabled).toBe(true)
    expect(result.chimeEnabled).toBe(true)
    expect(sanitizeSettings({ chimeEnabled: false }).chimeEnabled).toBe(false)
  })

  it('defaults the piano-sound toggle on and coerces junk', () => {
    // Added alongside the chime — same added-within-v1 sanitizer-defaulting
    // convention, so pre-existing persisted states fill in cleanly.
    expect(sanitizeSettings({}).pianoSoundEnabled).toBe(true)
    expect(
      sanitizeSettings({ pianoSoundEnabled: 'off' }).pianoSoundEnabled,
    ).toBe(true)
    expect(
      sanitizeSettings({ pianoSoundEnabled: false }).pianoSoundEnabled,
    ).toBe(false)
  })

  it('clamps the song tempo and rejects junk', () => {
    expect(sanitizeSettings({}).songTempoBpm).toBe(60)
    expect(sanitizeSettings({ songTempoBpm: 39 }).songTempoBpm).toBe(
      MIN_SONG_TEMPO_BPM,
    )
    expect(sanitizeSettings({ songTempoBpm: 141 }).songTempoBpm).toBe(
      MAX_SONG_TEMPO_BPM,
    )
    expect(sanitizeSettings({ songTempoBpm: 72.6 }).songTempoBpm).toBe(73)
    expect(sanitizeSettings({ songTempoBpm: '80' }).songTempoBpm).toBe(60)
  })

  it('fills in what Song plays, and keeps random chords as null', () => {
    // Saves from before real progressions have none of the three.
    expect(sanitizeSettings({ songChordCount: 3 })).toMatchObject({
      songProgression: 'one-five-six-four',
      songKey: 0,
      songKeyMoves: true,
      songChordCount: 3,
    })
    expect(
      sanitizeSettings({ songProgression: null }).songProgression,
    ).toBeNull()
    // Two chords in a bar over a slash bass: not one Song can play.
    for (const junk of ['nope', 'bass-run-down', 4]) {
      expect(sanitizeSettings({ songProgression: junk }).songProgression).toBe(
        'one-five-six-four',
      )
    }
    // One of the player's own is looked up when it is played.
    expect(
      sanitizeSettings({ songProgression: 'progression-abc123' })
        .songProgression,
    ).toBe('progression-abc123')
    for (const junk of [-1, 12, 2.5, '3', null]) {
      expect(sanitizeSettings({ songKey: junk }).songKey).toBe(0)
    }
  })

  it('restricts the song chord count to 2-4 and defaults the example toggle on', () => {
    expect(sanitizeSettings({}).songChordCount).toBe(4)
    for (const count of [2, 3, 4]) {
      expect(sanitizeSettings({ songChordCount: count }).songChordCount).toBe(
        count,
      )
    }
    expect(sanitizeSettings({ songChordCount: 5 }).songChordCount).toBe(4)
    expect(sanitizeSettings({ songChordCount: '3' }).songChordCount).toBe(4)
    expect(sanitizeSettings({}).songShowExample).toBe(true)
    expect(sanitizeSettings({ songShowExample: 'off' }).songShowExample).toBe(
      true,
    )
    expect(sanitizeSettings({ songShowExample: false }).songShowExample).toBe(
      false,
    )
  })

  it('defaults the circle-of-fifths unlock order off and coerces junk', () => {
    expect(sanitizeSettings({}).unlockByFifths).toBe(false)
    expect(sanitizeSettings({ unlockByFifths: 'on' }).unlockByFifths).toBe(
      false,
    )
    expect(sanitizeSettings({ unlockByFifths: true }).unlockByFifths).toBe(true)
  })

  it('keeps the learning window on its chips, else three (§5.1)', () => {
    expect(sanitizeSettings({}).learningAtOnce).toBe(3)
    for (const junk of [0, 6, 2.5, '2']) {
      expect(sanitizeSettings({ learningAtOnce: junk }).learningAtOnce).toBe(3)
    }
    expect(sanitizeSettings({ learningAtOnce: 1 }).learningAtOnce).toBe(1)
  })

  it('defaults holding mid-session unlocks on and coerces junk', () => {
    expect(sanitizeSettings({}).holdNewUnlocks).toBe(true)
    expect(sanitizeSettings({ holdNewUnlocks: 0 }).holdNewUnlocks).toBe(true)
    expect(sanitizeSettings({ holdNewUnlocks: false }).holdNewUnlocks).toBe(
      false,
    )
  })

  it('defaults the chord name size and rejects unknown values', () => {
    expect(sanitizeSettings({}).chordNameSize).toBe('lg')
    for (const size of ['sm', 'md', 'lg', 'xl']) {
      expect(sanitizeSettings({ chordNameSize: size }).chordNameSize).toBe(size)
    }
    expect(sanitizeSettings({ chordNameSize: 'huge' }).chordNameSize).toBe('lg')
    expect(sanitizeSettings({ chordNameSize: 3 }).chordNameSize).toBe('lg')
  })

  it('defaults scales to the right hand with fingering shown', () => {
    expect(sanitizeSettings({})).toMatchObject({
      scaleHand: 'rh',
      scaleFingeringShown: true,
    })
    for (const hand of ['rh', 'lh', 'both']) {
      expect(sanitizeSettings({ scaleHand: hand }).scaleHand).toBe(hand)
    }
    expect(sanitizeSettings({ scaleHand: 'off' }).scaleHand).toBe('rh')
    expect(
      sanitizeSettings({ scaleFingeringShown: 'no' }).scaleFingeringShown,
    ).toBe(true)
  })

  it('splits the old fingering hand into a hand and a fingering toggle', () => {
    expect(sanitizeSettings({ scaleThumbHand: 'lh' })).toMatchObject({
      scaleHand: 'lh',
      scaleFingeringShown: true,
    })
    expect(sanitizeSettings({ scaleThumbHand: 'off' })).toMatchObject({
      scaleHand: 'rh',
      scaleFingeringShown: false,
    })
    // The new fields win once written; the old one is dropped.
    const next = sanitizeSettings({
      scaleThumbHand: 'off',
      scaleHand: 'both',
      scaleFingeringShown: true,
    })
    expect(next).toMatchObject({ scaleHand: 'both', scaleFingeringShown: true })
    expect(next).not.toHaveProperty('scaleThumbHand')
  })

  it('says no hand for chords until one is picked, whatever scales use', () => {
    expect(sanitizeSettings({ scaleHand: 'lh' }).chordHand).toBe('any')
    expect(sanitizeSettings({ scaleThumbHand: 'lh' }).chordHand).toBe('any')
    for (const hand of ['any', 'rh', 'lh', 'both']) {
      expect(sanitizeSettings({ chordHand: hand }).chordHand).toBe(hand)
    }
    expect(sanitizeSettings({ chordHand: 'left' }).chordHand).toBe('any')
    expect(chordHandsOf('any')).toEqual([])
    expect(chordHandsOf('lh')).toEqual(['lh'])
    expect(chordHandsOf('both')).toEqual(['rh', 'lh'])
  })

  it('deals one hand, or both', () => {
    expect(scaleHandsOf('rh')).toEqual(['rh'])
    expect(scaleHandsOf('lh')).toEqual(['lh'])
    expect(scaleHandsOf('both')).toEqual(['rh', 'lh'])
  })
})

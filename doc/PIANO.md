# Chords and Scales — Design Document

The piano side of PlayingMusic, formerly the app PlayingChord: practicing piano chords
and scales with a MIDI keyboard. The app shows a random chord or scale from a chosen
preset, the user plays it on their connected MIDI keyboard, and the app validates the
input and moves on to the next one. **Reading** (§6.8), **Pieces** (§6.9), **Course**
(§6.11) and **Theory** (§6.12) stand beside the two, each with a tab and rules of its own.

[DESIGN.md](DESIGN.md) covers what the whole app shares — Home's frame, the daily goal
and streak, saved data, platform — and carries the spec version. "The app" below means
this side. Version numbers below are PlayingChord's own, in
[its changelog](history/PIANO-CHANGELOG.md). This document describes only what the side
*is* today; build sequencing is intentionally left outside it.

**Key decisions:**
- Stack: React + TypeScript + Vite + Zustand, client-side only (no accounts/server).
- The **chord name is the prompt**; grand-staff notation (VexFlow) shows one *example*
  voicing whenever the staff setting is on — in both Learn and Practice, from the first
  prompt, not gated on mode or miss count — optionally spelled in the chord root's major
  key with a key signature (a separate setting, §3.5). Staff-off stays first-class — the
  keyboard highlight carries Learn mode without notation.
- Chords are matched against a **voicing rule**: a composable spec (bass-note constraint,
  span, doubling policy). Matching is always rule-based — any voicing satisfying the rule
  counts, never only the notes drawn on the staff.
- Judging is **instant**: the attempt is correct the moment the held notes satisfy the
  rule; a miss latches only when the attempt can no longer succeed or stalls (§6.2).
- On a wrong attempt: **retry until correct**, with **progressive hints** — early misses
  only mark the wrong played keys; the expected keys are revealed from the 3rd miss.
- **Session flow**: the app opens on **Home**; a session is configured in a sheet
  (preset, mode, **length**: 10/20/40/∞ prompts or 5/10/15/∞ minutes) and always
  ends in a full-screen
  **Report** — session grade, trend deltas, passed/shaky chords (§7).
- **Session modes**: **Learn** (a *loop*: pick a few chords, drill them with the
  example voicing shown until each grades D on the session's own reps; §5.4 —
  stats-neutral, so it unlocks nothing), **Free** (default: a preset, its
  unlock gate and its narrows, to a chosen length) — and **Song**
  (a real progression in a key, or 2–4 random chords from the active preset's pool, looped
  to a metronome — the bar boundary judges, not the player's success; §6.5) — and **Ear** (a passed chord is
  played, not named, and the player plays it back; §6.7), **Songs by ear** (a hidden song
  found chord by chord; §6.7) — and **Smooth** (each passed
  chord in the inversion nearest to the last; §6.10). Free practice keeps a
  **worst chords only** toggle (replacing the old review mode) — plus subtle
  miss-weighting always.
- **The practice routine** puts a whole session together, 10 or 20 minutes built around what the
  player is working on, so that sitting down asks for no choices (§6.13). What was passed in any
  preset comes back in it, as an easy start (§5.3).
- **Chord unlocking**: flashcard-style progression per preset — start with 3 chords,
  and each pass (grade D or better, §5.1) unlocks the next, so a set number of
  chords is always being learned until the pool is open (§5). Gates Learn and free-practice generation only; Song isn't gated
  and an easy start draws its own (§5.3).
- **Goals & streaks**: a daily practice-*time* goal with streak tracking, persisted
  locally alongside the existing stats history.
- Sound: a **correct chime**, plus an optional **key-press piano tone**
  (the user's own playing, velocity-sensitive, default on) — misses are
  always visual-only.
- Extended chords (9th/11th/13th) stay in the library and are matched **literally**
  (every chord tone present, two hands allowed); omission/shell/rootless voicings are
  explicitly out of scope.
- A MIDI keyboard is **required** — no fallback input mode when none is connected. Theory
  (§6.12) alone is answered by tapping.
- **Scales** are the app's second kind of drill (§3.6): a scale named, recalled and
  played as a **run** (1–3 octaves, up or up-and-down) or a **block** (every note at
  once). They reuse the whole chord machinery — presets, unlocking, grades,
  weighting, Learn / Free, the Report — with their own theory, judging
  (§6.6) and display. Home's switch keeps the two apart (§7.1): each side has its own
  presets, modes, pool and progress. Major and minor **arpeggios** live on the Scales
  side as scale types of their own (§3.6).

---

## 1. Goals

- Connect to a MIDI keyboard in the browser and read played notes in real time.
- Generate random chords from a user-selected preset (e.g., "major triads", "seventh
  chords", "2nd inversion drills").
- Support the full **voicing** spectrum: any voicing, root position, specific inversions,
  closed/open position, and user-defined custom voicing rules — all built from the same
  composable model (see §3.3).
- Prompt with the chord **name** front and center; in Learn mode, show one example
  voicing to copy (keyboard highlight, plus the grand staff when the staff setting is on).
- Give feedback that doesn't rely on color alone (shape/icon cues), revealed
  progressively so recall is exercised before the answer is shown.
- Bias chord selection toward recently-missed chords (weighted repetition), offer a
  worst-chords-only Practice setting for explicit review, and persist stats across
  sessions.
- Practice runs as explicit sessions — a chosen number of prompts or of active
  minutes, started from Home — each ending in a report with a session grade and
  trend deltas (§7.4).
- Take the choosing out of sitting down to practice: one Start leads through what a session
  should hold (the **routine**, §6.13).
- Simulate playing a real song: loop a progression real songs use, or one of the player's
  own, in any key, or random chords from the selected preset, against a fixed tempo,
  training chord *transitions* under time pressure (Song mode, §6.5).
- Train playing by ear: single chords known by sound, and hidden songs found chord by chord
  (§6.7).
- Track a **daily practice-time goal and streak** to encourage regular practice.
- Drill **scales** the same way chords are drilled — the name is the prompt, the notes
  are recalled, and recall is graded on accuracy and time (§3.6, §6.6) — with the
  standard fingering shown alongside as a reference, and each hand's runs tracked
  on their own so a lagging hand is dealt, graded and seen as such.
- Be of use away from the piano too: name what is written on a staff, by tapping on a phone
  (Theory, §6.12).
- Be the practice companion to a piano course the player watches elsewhere: its rhythms
  and chords in its own order, learned hand by hand in time and then played over whole
  progressions (Course, §6.11).

### Non-goals

- No user accounts or server-side storage — everything (presets, custom voicing rules,
  stats history, goals/streaks) runs client-side, persisted in the browser. Moving
  it between browsers is a manual JSON file: a library export for presets (§4) and a
  full backup for everything (§8). There is no automatic sync.
- No melody training here — that is the Melodies side ([MELODIES.md](MELODIES.md)).
- Scales are *recall* (knowing the notes of a key), not technique: fingering is shown but
  can't be seen over MIDI, so it is never judged, and neither is evenness (§3.6). Reading
  and Course do judge rhythm (§6.8, §6.11), because there it is part of what is asked.
- No library of songs, and no editing of scores: the player brings the file (§6.9), and
  whatever wrote it is where it gets changed.
- No hand-split drills (e.g. "left hand plays the root, right hand plays the chord") — a
  single chord played anywhere on the keyboard. Which hand plays is never checked: a
  chord's or a run's hand is *declared* by the player and kept apart in the stats
  (§3.3, §3.6). Hands-together scales are out of scope. Reading (§6.8), Pieces (§6.9) and
  Course (§6.11) are the exceptions: their music is for both hands, though none checks
  which one plays.
- No omitted-tone voicings (shell voicings, rootless voicings) — extended chords are
  drilled with all chord tones present (resolved, §9).
- No non-MIDI input fallback, for anything that is played (Theory, §6.12, is not) — with no MIDI device connected the app shows a blocking
  "connect a keyboard" screen (§6.1); unsupported browsers get a blocking message (§2).

---

## 2. Tech Stack

React + TypeScript + Vite, Zustand for state, Tailwind, VexFlow for notation, Web
Audio for sound, Vitest for tests — `package.json` is the authority on what's
actually installed. Two choices worth recording: **Zustand** over context, because
held notes change on every MIDI event and context re-renders too broadly; and
**native Web MIDI** with no library, behind a wrapper module, so the whole app is
testable and developable without hardware.

**Browser support:** Web MIDI works in Chrome, Edge, and Opera; Firefox 108+ with
permission; **not Safari**. Elsewhere a session can't start and says why — no degraded
fallback input mode. Installing, offline use and updates are the whole app's
(DESIGN.md §5).

---

## 3. Domain Model

**Terms.** Six words name the layers of what the app deals, broadest first. The
spec and the code mean exactly these by them. The UI never says *item*: it says
"chord" or "scale", for whichever side it is on (`components/sides.ts`).

- **Side** — the app's two halves, chords and scales, switched on Home (§7.1). The
  daily counters, the active preset and the best streak are kept per side.
- **Kind** — the `chord` / `scale` tag a combo, prompt or preset carries, which is
  how the code that cares tells them apart (§3.4).
- **Item** — one chord (root + chord type, §3.2) or one scale (root + scale type,
  §3.6; an arpeggio is a scale type): an entry in a preset's pool. It is what unlocks, passes, is
  set aside and is picked for a learn set (§5.1–§5.4).
- **Combo** — an item played one way: `(root, chord type, voicing rule)`, with a hand
  if the player named one (§3.3), or `(root, scale type, shape, hand)`, one per voicing — or per shape and hand dealt —
  its preset lists. A chord asked **by ear** (§6.7) is a combo of its own beside the
  one asked by name, as each hand is for a scale. Stats, grades and weights are kept
  per combo (§5); an item's grade is its worst combo's (§5.1).
- **Prompt** — one combo dealt on the Stage, with its display name and example
  (§3.4).
- **Rep** — one prompt played, from shown to its ✔, misses and retries included
  (§6.2). It is what gets recorded — once, the moment its ✔ lands — and what the
  feedback pill reports on (§7.3). An *attempt* is one try within a rep.

Reading (§6.8) has three of its own, and none of the above:

- **Page** — one made-up piece of sheet music, 4 or 8 bars, played once. Never a *piece*,
  which is music somebody wrote.
- **Spot** — the notes on a page that start together, across both hands: what the player
  plays next.
- **Level** — how hard its pages are, 1 to 10.

Pieces (§6.9) shares *spot*, and has six:

- **Piece** — music somebody wrote, added as a file and there to be played again. Never a
  *song*, which is a mode (§6.5).
- **Pass** — once through the bars being practiced, from the first to the last. In Pieces
  only: a chord or scale that *passes* is something else (§5.1).
- **Mark** — on a bar that went wrong, until it goes right three passes in a row. One to a
  bar, whichever hand played it.
- **Trouble note** — a note of a piece that has gone wrong three times, until it goes right three
  times in a row (§6.9).
- **Bar map** — every written bar of a piece, by whether it is clean, marked or not played
  yet.
- **Finger number** — 1 to 5 at a note of the score, from its file or put in by the player.
  *Fingering* is what a scale has (§3.6): the app's, and the same for everybody.

And Course (§6.11) has four:

- **Lesson** — one thing the course teaches, at its workbook page: a rhythm or a group of
  chords.
- **Rhythm** — which part of a chord each hand plays on which count. It fits any chord, and
  a lesson may have several **versions** of one.
- **Progression** — chords by the bar, written as degrees in a key. A traditional song is one
  with a meter of its own.
- **Moment** — a count on which something is to be played, by one hand or both. What a spot
  is to a page.

Theory (§6.12) has three:

- **Topic** — one kind of thing to name, with a card on Home. Key signatures is the first.
- **Answer** — one thing a topic can ask for, such as E♭ major. It opens, passes and has a grade.
- **Run** — 20 questions of one topic.

Where a rule is about chords alone — voicings, inversions, Song mode — the spec says
*chord*; where it holds for both kinds it says *item*.

### 3.1 Notes

- Internally everything is MIDI note numbers (60 = middle C).
- `PitchClass` = 0–11 (C=0 … B=11). A chord's identity is a set of pitch classes; a
  *voicing* is a concrete set of MIDI notes.
- Pitch classes alone can't drive notation — see §3.5 (spelling).

### 3.2 Chord

A **chord type** is an id, a display name, and its intervals from the root; a
**chord** is a root pitch class plus a type (`theory/chordTypes.ts`). Each interval
carries its scale **degree** alongside the semitone count — that's what lets a ♯5
spell as ♯5 rather than ♭6 (§3.5); semitones alone can't decide it.

Built-in chord types: `maj`, `min`, `dim`, `aug`, `sus2`, `sus4`, `maj6`, `min6`, `add9`,
`maj7`, `min7`, `dom7`, `dim7`, `m7b5`, `maj9`, `min9`, `dom9`, `dom11`, `dom13`.
The list is developer-extensible — new types are data (id/name/intervals + spelling info,
§3.5) in a source file. Chord types are **not** user-editable in the UI; import/export
(§4) covers presets and custom voicing rules only.

**Extended chords (resolved, §9):** 9th/11th/13th chords are matched *literally* — every
chord tone must be present (octave doubling per the active rule). They're legitimately
hard and may need two hands; that's accepted. Presets should pair them with permissive
rules (`any`, `open`) — the preset maker warns when a chord type can't satisfy a rule
(e.g. a 5+-tone chord vs. `closed`'s span ≤ 11; see §4).

**Pitch-class identities:** some chords share pitch-class sets (Csus2 ≡ Gsus4) or are
symmetric (`dim7`, `aug`), so the matcher — which operates on pitch classes — accepts
either reading, and inversion labels for symmetric chords are nominal. Accepted as
harmless; presets mixing sus2 and sus4 just drill the same shapes under two names.

### 3.3 Voicing

Voicing rules are **composable and reusable**, stored the same way chord types are — as
named, id'd data — so new voicings (for you as developer, or for a user via the builder
UI in §7) don't require touching matcher code. A rule is one of two kinds
(`theory/voicingRules.ts`).

A **constraint rule** describes properties any satisfying voicing must have:
a **bass** constraint (unconstrained, or "the lowest note is chord tone *n*" —
index 0 = root position, 1 = 1st inversion, …), an optional **span** in semitones
between lowest and highest held note, and a **doubling** policy (`allowed` or
`exact` — whether octave doubles of a chord tone are permitted).

Built-in library:

| id | bass | span | doubling |
|---|---|---|---|
| `any` | any | — | allowed |
| `root-position` | chordTone 0 | — | allowed |
| `first-inversion` | chordTone 1 | — | allowed |
| `second-inversion` | chordTone 2 | — | allowed |
| `closed` | chordTone 0 | max: 11 | exact |
| `open` | any | min: 12 | exact |

> `open` uses `exact` doubling deliberately: with doubling allowed, a closed voicing plus
> an octave double (C4 E4 G4 C5) would span ≥ 12 and wrongly count as "open".

Users can define additional rules (any combination of bass/span/doubling) through the
voicing builder (§7); custom rules join the same library and can be referenced by any
preset.

**Pattern rules** are the second kind, for shapes a bass/span/doubling constraint
can't express — an arbitrary two-hand voicing, spelled out as chord degrees from the
bottom of each hand (LH `1-5`, RH `1-2-5`). A degree resolves against the specific chord being drilled (`theory/pattern.ts`):
1/3/5/7 (root/third/fifth/seventh) come only from the chord's own quality — a triad has
no 7th, so a pattern degree 7 is unsatisfiable on it, the same "incompatible pairing"
the preset maker already warns about for constraint rules. 2/4/6 (the "color" degrees,
also spelled 9/11/13) use the chord's own tone when it has one (a dom9's 9th) and
otherwise fall back to the plain major scale above the root, so e.g. `1-2-5` (an add-2
shape) is satisfiable over an ordinary triad. Degrees above 7 fold to 1-7 an octave up.
Matching is exact — held notes, sorted ascending, must equal the resolved
left-hand-then-right-hand pitch-class sequence — but octave placement is free (§6.3).

Omitted-tone primitives (`omittedDegrees` etc.) are **out of scope** — resolved in §9.

**Hand.** A chord can be practiced for one hand, *declared, never checked*, as a run is
(§3.6). The **Chord hand** setting is Any / RH / LH / Both, default **Any**: no hand said,
nothing kept apart, and so nothing to pick for a player who doesn't care. Naming one makes
the hand part of the combo: C maj for the left hand has its own stats, grade and weight,
the prompt says which hand it wants (§7.3), and *Both* asks each chord once per hand, so
the slower one comes up more.

- **Records that name no hand stay just that.** Every one from before hands could be named
  is one of them, and it is what Any goes on using. A hand starts with no history, and the
  old results are never copied to it. A right-hand run took over the old scale records
  because the fingering shown then was the right hand's; for chords nobody ever said, and
  either hand would be a guess.
- **Passing, unlocking and setting aside stay per chord.** What is passed stays passed
  whichever hand is picked. A chord still new passes on the hands being dealt, as a scale
  does (§5.1). An unlock queue per hand would mean passing everything again.
- **A voicing one hand can't hold has no hand**, and is asked once whatever the setting
  says: a pattern, which spells out both hands already, a rule wider than an octave
  (`open`), and a chord of more than five notes.
- **Learn, Free and an easy start (§5.3) ask for the hand; Song, the two by ear and Smooth don't.** In a song
  the hands share the work, so a hand picked for a drill would file its bars wrongly (§6.5).
  Ear and Songs by ear are about the sound, and Smooth is about the shape (§6.10). All four
  record as they do on Any.

### 3.4 Prompt (what the user is asked to play)

A prompt (`practice/prompts.ts`) is the chord being drilled, the voicing rule it's
matched against, a **display name** and an **example** voicing.

The display name is root/type only — "C maj7". The voicing being drilled is shown
separately ("2nd inversion"), never folded into a misleading slash-chord name.

The example is one concrete set of MIDI notes satisfying the rule, deterministic per
prompt — `realizeVoicing(chord, rule)` in `theory/` picks a playable one near middle
C. It is overlaid on the keyboard from the start in Learn mode, drawn on the staff
whenever that setting is on (§7), and revealed as the Practice-mode miss-3 hint
(§6.4). It is illustrative only: the **name is the prompt** and matching is always
against the rule, never against these notes.

A prompt is either a chord prompt (above) or a **scale prompt** — a scale, a shape and
the same name / example pair (§3.6). The two are one union with a `kind`, so the
lifecycle, stats and screens that don't care which it is handle both unchanged.

### 3.5 Spelling (for notation)

Grand-staff rendering needs letter names and accidentals, which pitch classes don't
carry (the third of B major is D♯, not E♭). A small spelling module in `theory/`:

- **Root spelling:** default policy `C C♯ D E♭ E F F♯ G A♭ A B♭ B` (conventional mixed
  sharps/flats). The diatonic preset (§4) spells roots from its key instead — in its
  own sessions only: an easy start mixes every preset's chords (§5.3), so it names them all by
  the default policy, whichever preset is active. A real progression (§6.5) is spelled
  by its key whatever any setting says: in E♭ the IV is A♭, never G♯.
- **Random sharp or flat names** (a setting, off by default): a chord on a black key is
  asked by its sharp name one time and its flat name another, *D♯ min* or *E♭ min*, at
  even odds. Music uses both, and a chord known by one name alone is only half known.
  Both are the same combo, so one record, grade and unlock.
  - A name counts only if every note of the chord can be written with **at most one
    sharp or flat**. D♯ maj would need F𝄪, so it is always E♭ maj; E♭ dim would need
    B𝄫, so it is always D♯ dim. Every chord on a black key has at least one such name.
    White keys keep theirs: E♯ and C♭ are chords of a key, not second names to learn.
  - The name is drawn as the chord joins the preview (§7.3) and **stays with that deal**:
    preview, prompt, staff, grade-up notice, and the Report's *passed* and *Still shaky*
    lists, where a chord missed under both names has one line, by the first. Anywhere a chord is
    listed as an item rather than asked (In play, unlocks, the learn set, stats), it has
    its usual name.
  - It holds where chords are asked one at a time by name: Learn, free practice, an easy start and
    **Smooth**, whose chain is no progression in a key (§6.10).
    A **diatonic** preset's own sessions keep the key's names, and **scales** theirs
    (§3.6), since there the key decides. **Song** keeps the usual names, as neighbours in
    one progression shouldn't be spelled from different keys. **Ear** does too: the name is
    the answer there, and its bass note must be spelled one way (§6.7).
- **Chord-tone spelling:** derived from the root's letter plus the interval's degree
  (each `ChordType` interval carries a degree so a ♯5 spells as ♯5, not ♭6). The root
  is the one in the prompt's name, so the staff always agrees with the name above it.
- **Key signature option** (a staff setting, off by default): renders the grand staff in
  the chord's root as a major key — a VexFlow key signature next to the clefs. The key
  is the root as named: C♯ maj sits under C♯ major's seven sharps, since D♭'s five
  flats would contradict both the name and the notes. In a real progression (§6.5) it is
  the progression's key for every chord, as in print: C minor's G maj sits under three
  flats, its B with a natural. A root whose major key isn't
  written at all (D♯, G♯, A♯, E♯, from the diatonic preset) gets no signature, and its
  accidentals are written out. A tone whose letter+accidental already matches
  what the key signature implies gets no glyph; a plain (natural) tone whose letter the
  key signature alters gets a courtesy natural; anything else keeps its own sharp/flat as
  usual. Off, the staff always uses the fixed root/chord-tone spelling above.

### 3.6 Scales and shapes

Scales are the second kind of drill. What they train is **knowing the notes of a
key** — can you play E♭ major without hunting for the black keys — which is recall,
the thing the rest of the app already measures for chords: a name shown, notes
recalled, accuracy and time graded. Technique is deliberately not the point. MIDI
can't see fingers, and grading evenness would turn a recall drill into a
metronome one.

A **scale type** is an id, a display name, its intervals from the root (each with
its degree, as chord intervals carry, §3.2) and its fingering (below), kept as data
in `theory/scaleTypes.ts` beside the chord types. Built-in: `major`, `natural-minor`,
`harmonic-minor`, `melodic-minor` (ascending form — the descending form is the
natural minor, and drilling a scale that changes on the way down is a technique
exercise, not a recall one); `major-pentatonic`, `minor-pentatonic` and `blues`
(the minor pentatonic with a ♭5); and the five modes that aren't the major or natural
minor scale already: `dorian`, `phrygian`, `lydian`, `mixolydian`, `locrian`. A **scale**
is a root plus a type, exactly as a chord is.

**Arpeggios** are scale types too: `major-arpeggio` and `minor-arpeggio` carry a
triad's intervals and degrees (root, 3rd, 5th) and its major or minor tonality. An
arpeggio is that triad played as a run, so it is the same recall drill on a chord's
tones: it is named, spelled, keyed, judged and graded exactly as a scale is ("E♭
major arpeggio", §6.6). That is why it is a scale type rather than a third side or
a chord voicing. The run machinery already plays any list of intervals, while the
Chords side judges notes held together. Every scale type is either a scale or an
arpeggio, and an arpeggio differs in only two places: it fingers differently
(below), and it has no `block` shape, because held at once it is the triad itself,
which the Chords side already drills. The UI keeps the side's noun, so it counts
arpeggios as "scales" too. The sevenths `maj7`, `dom7`, `min7`, `m7b5` and `dim7` have
arpeggios as well, named as their chords are. Arpeggios that start on the 3rd or 5th
are out, because a run starts on its root (§6.6).

A **shape** is the scale's counterpart of a voicing rule (§3.3): *how* the scale is
played, and like a voicing a separate axis of the drill. It is a fixed built-in
library — there is no shape builder, because the space is small and every point in
it is already listed:

| id | plays | notes | grade × |
|---|---|---|---|
| `up-1` | 1 octave up | 8 | 2 |
| `updown-1` | 1 octave up and down | 15 | 4 |
| `up-2` | 2 octaves up | 15 | 4 |
| `updown-2` | 2 octaves up and down | 29 | 7 |
| `up-3` | 3 octaves up | 22 | 6 |
| `updown-3` | 3 octaves up and down | 43 | 11 |
| `block` | every note at once, within an octave | 7–8 | 2 |

The note counts and multipliers are a seven-note scale's; any other type's follow from
how many notes it has in an octave. A triad's arpeggio has three: `up-1` is 4 notes
(×1), `updown-2` is 13 (×3) and `updown-3` is 19 (×5).

The first six are **runs**, judged as a sequence (§6.6); up-and-down plays the top
note once (C…C′…C). `block` is a set of held notes and is judged exactly like a
chord (§6.2). Three octaves is the ceiling: four need 49+ keys, more than the
on-screen keyboard draws and more than many controllers have.

The **grade multiplier** (×) is what lets one grade table serve both a two-hand
chord and a 43-note run. A scale combo scales the whole §5 speed ramp — every grade
second and the §6.2 ceiling — by its multiplier, so a letter always costs the
same *fraction* of the run instead of a flat second that a 29-note scale would
burn through by its third note. It is a quarter-second per note: the rep's note
count over four, rounded, and at least 1. That is the table's column for a scale,
and it gives an arpeggio's shorter runs smaller multipliers. An S therefore means
roughly four notes a second including the start, hard but reachable, as the top of
the scale is meant to be (§7.5). The multiplier depends on both the shape and the
type, so it is worked out from the combo and never stored.

A **scale combo** is `(root, scaleType, shape, hand)` — a shape changes both the
time a rep takes and what it tests, so "D major, 2 octaves up and down" and "D
major, 1 octave up" have separate stats, grades and weights, just as two voicings of
one chord do (§5).

**Hand.** A run is played with one hand, and the two hands learn a key separately —
the left hand's fingering is the right's mirrored, not repeated — so the hand is
part of the combo: "E♭ major, LH" has its own stats, grade and weight beside "E♭
major, RH". MIDI can't see hands, so the hand is **declared, never checked**: the
player picks which hand runs are dealt for with the **Scale hand** setting — RH /
LH / Both, default RH (§6.6) — and the prompt names the hand it wants (§7.3).
*Both* deals every run once per hand, so the §5 weighting leans on whichever hand
is weaker without any rule of its own, and since an item's grade is its worst
combo's over the combos dealt (§5.1), a scale passes only once **both** hands reach
D. A hand not yet played counts against it too — the one exception to §5.1's rule
that combos with no history don't — or two clean runs of the right hand would pass
it before the left was dealt; until then the scale reads *pending* (§7.5), not F.
That is what makes a lagging hand hold the unlock queue until it catches up —
the push to practice it. One hand dealt, the other's record stands aside rather
than counting against the item. `block` — every note at once, which no one hand can
hold — has no hand, and expands once whatever the setting says. The hand is a
combo, not an item: unlocking, passing, setting aside and the learn set stay per
scale (§5.1–§5.4).

**Spelling.** A scale is spelled strictly by degree, so
harmonic and melodic minor can need a double sharp (G♯ harmonic minor's F𝄪), which
the staff draws. Every type says which major key it is **written in**: its own for major,
the relative major for minor, the major scale it is taken from for a mode (D Dorian: C).
Pentatonics go with their major or minor scale, blues with minor. A seventh's arpeggio
goes with the key its chord belongs to: `dom7` as the 5th's, `m7b5` as the major 7th
degree's, `dim7` as the one on harmonic minor's raised 7th (B dim7: C minor). From that
one fact come three things:

- **The root's name** is the one whose key has fewer accidentals: D♭ major over C♯, but C♯,
  F♯, G♯ and B♭ minor. Six against six goes to the root's usual name (§3.5): F♯ major, E♭ minor,
  A♭ Dorian. White keys keep their names.
- **The key signature**, with that setting on. Harmonic and melodic minor's
  raised degrees then appear as accidentals — which is how a player meets them in print.
  Two arpeggios, C and F dim7, belong to a key nobody writes, so theirs are written out.
- **The unlock order** (§5.1).

The **blues** scale's blue note is both a ♭5 and a ♯4, so it has no degree of its own to keep:
it takes the name with fewer accidentals, the ♭5 on a tie, as blues charts print it. A blues is
A C D E♭ E G; F, B♭ and E♭ blues have B, E and A rather than C♭, F♭ and B𝄫. It shares a line
with the 5 or the 4 beside it, and the staff puts a natural on the second of the two.

**Fingering** is shown, never judged: the standard (ABRSM) fingering per root, scale
type, hand and octave count, as data on the scale type. Minor forms that finger
differently from the natural minor carry their own entry. `block` has none — there
is no standard one. Neither do the pentatonics, the blues scale, the modes and the
`maj7`, `min7` and `m7b5` arpeggios: published charts disagree on them or leave keys
out, and showing one as *the* fingering would teach a guess. For those the Stage shows
no fingering line and no thumb marks, whatever the setting says. `dom7` and `dim7` have
the exam fingering. An arpeggio's fingering is stored as two octaves, the form it is
printed in, because a run of leaps crosses where the scale rule for stepwise runs
can't work it out. The crossing finger on the inner root is in the data, and one or
three octaves drop or repeat the middle octave. The thumb stays off the black keys
except where an arpeggio has no white key (F♯ major, E♭ minor). Where the keyboard
shows a run, it also marks the keys the
**thumb** plays (§6.6), for the prompt's hand — the two thumbs land on different
keys. The fingering names each note under its finger, so it can be hidden to keep a
run pure recall (*Show fingering*, §6.6).

**Example.** A scale prompt's example is its full run from a root near middle C (for
`block`, the one octave), used by the keyboard overlays exactly as a chord's example
is (§6.4). The staff always draws the **one-octave ascending line**, whatever the
shape: the spelling is what the staff is for, and a 29-note line would not fit.

---

## 4. Presets

A preset defines the pool the random generator draws from. Because some pools (e.g.
diatonic triads) are *pairs* of root+quality — not a full cross product — the pool has
variants:

- **product** — a cross product of roots × chord types.
- **explicit** — an exact list of root/type pairs.
- **diatonic** — a major key, expanded to I ii iii IV V vi vii° as triads.

A preset is an id, a name, one such pool, and references into the shared
`VoicingRule` library (§3.3) — never inlined rules, so a rule edit reaches every
preset using it (`practice/presets.ts`).

**Built-in presets** (all use the `any` voicing rule unless noted):

1. Major triads — all 12 roots
2. Minor triads — all 12 roots
3. Major + minor triads mixed
4. Seventh chords (maj7, min7, dom7)
5. All triad qualities (maj, min, dim, aug, sus2, sus4)
6. Diatonic triads in a key — `diatonic` pool; user picks a **major** key
7. Inversion drills — a triad/root product matched against `first-inversion` /
   `second-inversion` rules instead of `any`

**Scale presets.** A preset is either a chord preset or a **scale preset**, never
both. Its pool is a product of roots × scale types, and where a chord preset lists
voicing-rule ids a scale preset lists **shape** ids (§3.6), each pool scale expanding
to one combo per shape. Mixing kinds was rejected: one unlock queue holding chords
and scales makes "pass one to unlock the next" mean nothing, and the Home
switch (§7.1) keeps the two apart everywhere else anyway. Built-in scale presets,
all 12 roots:

8. Major scales — `up-1`
9. Natural minor scales — `up-1`
10. Harmonic minor scales — `up-1`
11. Melodic minor scales — `up-1`
12. All minor forms (natural, harmonic, melodic) — `up-1`
13. Major scales · 2 octaves ↕ — `updown-2`
14. Minor scales · 2 octaves ↕ — all three forms, `updown-2`
15. Major block scales — `block`
16. Major arpeggios — `up-1`
17. Minor arpeggios — `up-1`
18. Major + minor arpeggios · 2 octaves ↕ — `updown-2`
19. Pentatonic + blues scales (major and minor pentatonic, blues) — `up-1`
20. Modes (the five of §3.6) — `up-1`
21. Seventh-chord arpeggios (all five) — `up-1`

The longer shapes get a couple of built-ins so they are reachable without the
maker, not a copy of every preset per shape; any other combination is a custom
preset. An arpeggio's `block` combo doesn't exist (§3.6). A preset that pairs them
drops it at expansion, as unsatisfiable chord combos are dropped, and the maker
warns about it.

**Validation:** the preset maker warns when a chord type in the pool can't satisfy one
of the preset's voicing rules (e.g. 5+-tone extended chords vs. `closed`'s span ≤ 11).

**Custom presets:** made, copied from any other, edited and deleted on the Presets page
(§7.7); stored in `localStorage`, referencing built-in or user-defined voicing rules. A new
one is of the side that is open; a scale preset is roots × scale types × shapes, with no
voicing references.
**Import/export**: presets and any custom voicing rules they depend on serialize to
JSON for backup/transfer across browsers or machines. Importing **merges**: new items
are added, and on an id collision the local version wins, so it is safe to repeat. A
preset exported before scales existed carries no kind and loads as a chord preset. To
move *everything*, stats included, use the full backup instead (§8).

---

## 5. Random Generation

- A preset's pool expands to **combos** of (chord × voicingId). Stats are keyed per combo
  — `(root, typeId, voicingId)`, plus the hand if one is named (§3.3) — so missing "C maj7, 2nd inversion" doesn't up-weight
  root-position C maj7 (§8). A scale preset's pool expands the same way, to
  `(root, scaleType, shape, hand)` combos — each run shape once per hand the Scale
  hand setting deals, `block` once (§3.6). Everything below — score, window,
  weighting, queue, narrows — reads a combo only through its key, so it applies to
  scale combos unchanged; where a rule holds for both kinds it speaks of *items*
  (§3).
- **Combo score**: a combo's recent accuracy times a **speed factor** — the
  piecewise-linear ramp defined by the §7.5 grade seconds: full credit (1) at or under
  **1 s**, then **0.2 lower per second** — 0.8 at 2 s, 0.6 at 3 s, 0.4 at 4 s, 0.2 at
  5 s — running down to **0** at the §6.2 recording ceiling (10 s). The two axes
  multiply, so being fast can't offset being wrong or vice versa — which is also
  what makes this score fit to gate §5.1's pass. Because the ramp's cut points *are* the grade thresholds,
  a flawless recent window grades exactly on those round seconds (§7.5). Combos with no
  time samples (Song-mode-only, or no history) get full speed credit, and a combo with
  no recent history *at all* scores at the uniform baseline (1) — the same score a clean,
  S-speed combo earns, so drilling a combo to an S never makes it crowd out an
  untouched one. Drives both weighted pick below and the §7 chord stats grade.
  A **scale combo's** ramp is the same ramp with every second — the cut points and
  the ceiling — multiplied by its grade multiplier (§3.6): a scale's `up-1` runs full
  credit to 2 s, D at 10 s, zero at 20 s.
- **Recent window**: the last **10** outcomes, the most ever kept per combo (§8).
  Ten is a multiple of the five grade bands, so every cut point lands exactly on a
  bucket of the window and a letter takes **two** misses to move — one rep can no
  longer flip a grade.
- **Evidence floor**: once a combo has *any* history, its accuracy is divided by
  **5** until the window holds that many — the reps it hasn't played yet count as
  misses. A combo is unproven rather than flawless or hopeless: one clean rep is
  1/5, not 1/1. This is what keeps a single lucky rep from grading S and passing an
  item on its own (§5.1), and a single miss from reading as a settled F. The floor
  is half the window, the same shape as the time window in §7.5, and it applies
  wherever the score does — grade, weighting and pass alike, so they can't disagree.
- **Weighted pick**: combos with a lower combo score are more likely to be selected —
  so both a higher recent-miss rate and a slower recent average time-to-correct pull a
  combo toward the front. Combos with no history get a uniform baseline weight, so a
  fresh preset behaves as uniform-random; a new preset containing already-practiced
  combos inherits their history.
- **No immediate repeat**: the last `min(3, poolSize − 1)` combos are excluded, so small
  custom pools (≤ 3 combos) still generate. Ear alone allows repeats (§6.7).
- **Upcoming preview**: generation keeps a queue of the next 4 combos, dealt in
  order — the Stage displays only the first 2 (§7.3); the rest exist for the
  duplicate-exclusion below. One new combo is appended after each advance, picked with the
  then-current weights. Combos already queued join the no-immediate-repeat
  exclusion (extending it beyond the played-history window above) so the
  preview and the current prompt stay duplicate-free whenever the pool is
  large enough; a pool too small for 4 distinct combos repeats within the
  preview rather than leaving slots empty. The queue is rebuilt from scratch
  whenever what can be dealt changes (preset, key, mode, worst-only, the learn
  set, an item set aside or opened, a library edit), and a session starts with
  none. The played history behind the no-repeat rule survives a narrowing and
  goes only when the pool itself is replaced (another preset or key, a
  progress wipe, a new unlock order) or a session starts.
- **Worst chords only** (a free-practice setting, §7.2) inverts the emphasis: it draws
  only from the selected preset's weak spots instead of gently biasing the normal
  stream — its **worst combos** (worst-ranked first, so the ranking still leads the
  weighted draw) *plus* its **not-yet-passed items** (§5.1). An item that has never
  been passed belongs in a weak-spots drill even with a clean record: most likely it
  has barely been played, and excluding it would leave the toggle able to revisit old
  mistakes but never the gaps. Only when every unlocked item is passed and nothing
  was ever missed does it fall back to the whole unlocked pool.
- Only practice-mode attempts are recorded — **free practice and an easy start alike** (§5.3, §7):
  Learn mode feeds neither the per-combo stats nor the weighting (§7), though its
  active time still counts toward the daily goal. It does grade *itself*, over a
  stat source that lives and dies with the session (§5.4) — nothing it grades
  outlives the Report.
- **Ear** draws the preset's passed chords that share a bass note, weighted by their
  results by ear, and records under those alone (§6.7).
- **Smooth** draws its passed chords of up to four notes, weighted by their results there,
  and records under those alone (§6.10).
- **Song mode** generates differently: it builds a whole *progression* up front rather
  than dealing from the weighted queue (§6.5). Its bar results do feed the per-combo
  stats, so Song-mode misses raise those combos' weights in Practice.

### 5.1 Unlocking (flashcard progression)

Every preset tracks its own **unlock progress**, so learning proceeds a few
items at a time, flashcard-style, instead of the whole pool at once:

- **Unlock order** is the pool's own order: chromatic-root order for `product` pools,
  scale-degree order (I → vii°) for `diatonic`, declared order for `explicit`/custom.
  A chord whose every combo is unsatisfiable (rule/type mismatch, §4) is skipped —
  it can never be attempted, so it must never occupy an unlock slot.
- **Circle-of-fifths order** (setting, default off): `product` pools unlock roots
  along the circle of fifths (C → G → D → A …) instead of chromatically — the
  classic pedagogy order; a root's chord types keep their relative pool order.
  Diatonic and explicit pools keep their own deliberate order regardless. Toggling
  carries every such preset over by item: the passes stay on their chords, or an easy
  start would deal chords never played, and the first chords not passed open in the new
  order, as many as were waiting. A chord set aside before it was passed goes back
  among the locked ones if its new place isn't reached.
- **Scale presets** always unlock roots by **accidental count**, alternating sharp
  and flat keys — major: C G F D B♭ A E♭ E A♭ B D♭ F♯; minor starting on A: A E D
  B G F♯ C C♯ F G♯ B♭ E♭ — whatever the circle-of-fifths setting says, and a root's
  scale types and shapes keep their pool order. Any other type goes by the key it is
  written in (§3.6), so the modes open with the five on the white keys, D Dorian to B
  Locrian. Each new key adds at most one
  accidental over what is already open, which is the order scales are taught in;
  the true circle would hold F major (one flat) back behind six-sharp F♯, and
  chromatic order would make the second scale C♯/D♭. The setting stays a chord
  setting.
- A fresh preset starts with the **first 3** items unlocked (clamped to the pool),
  or as many as the learning window below, if that is wider.
- An item is **passed** by a free-practice attempt after which its **grade is D or
  better** (§7.5) — every letter but F. The pass bar is therefore the grade the
  player already reads everywhere else rather than a private threshold: "passed"
  means the recent window of reps is no longer failing, not real mastery, hence
  the word — one word for it everywhere, on the Stage, Home and the Report
  alike (10.12.0 retired *learned* as a second name for the same state).
  (9.2.0 replaced the original bar — one first-try success under 2000 ms —
  because a single lucky rep passed a chord the stats still graded F,
  and because a steady-but-unhurried player could never unlock anything at all.)
  With the §5 evidence floor the bar is **about two clean reps** at an ordinary
  pace rather than one — one rep is 1/5 of a window, which only clears D if it
  also lands inside S's second, where a single rep is unambiguous evidence.
  An item spanning several combos — voicings, or shapes and hands — takes the
  **worst** combo's grade, the same figure Home's In play row shows, so an item
  can't read red there and pass
  here; combos with no history yet don't count against it (save a scale's second
  hand, §3.6), and only the combos
  the preset deals are folded: of the hands, those its hand setting deals (§3.3, §3.6). Passing is a **latch** —
  an item whose grade later falls back to F stays passed and its unlock stays
  open, since the unlock queue is a ratchet and the live grade is reported
  elsewhere anyway. Learn-mode prompts, Song-mode bars, Ear, Smooth and an easy
  start never pass anything — the first two record no self-paced outcome, and
  the others deal only items that are passed already (§5.3, §6.7, §6.10). The one other way to
  pass an item is to show it is known (§5.5).
- **Each pass unlocks the next item.** The **learning window** (setting *New
  items at once*, 1–5, default **3**) is how many unlocked items wait on their
  pass at once; whenever fewer are waiting, the next items in the unlock order
  open to fill it, until the whole pool is open — after which generation
  behaves exactly as above. In the steady state that is one item per pass, the
  moment it is earned. Set-aside items don't count as waiting (§5.2). The gate
  is a state, not an event: however the record gets there — a pass, setting
  aside an item still waiting (§5.2), a custom preset's pool growing under the
  record, the setting being raised — the window fills then. Otherwise nothing
  could fill it, since an item already passed never passes again. Lowering the
  setting closes nothing (the queue is a ratchet); items opened by hand (§5.2)
  can likewise leave more than the window waiting, and nothing more opens until
  passes bring it back under.
  (Until 10.17.0 the gate was a batch: pass *every* unlocked item, then the next
  2 open. One stubborn item held the whole queue, and new material arrived in
  lumps; the rolling window keeps the amount being learned constant.)
- **A mid-session unlock waits for the next session** (setting, default on). The
  item is opened, saved, toasted and listed on the Report the moment it is earned,
  but nothing deals it until a session starts: the drill in progress keeps the pool
  it started with, and the new items get a session of their own — Home's In play
  row shows them as *new* (§7.1) and Learn's default set picks them up (§5.4) in
  the meantime. Dropping unknown items into a drill that is going well
  changes its difficulty under the player — with an unlock on every pass, it
  would change on every pass. It holds however the item opened — a pass,
  setting aside an item still waiting (§5.2), a library edit growing the pool,
  a raised window — except an item opened by hand (§5.2), which the player
  asked for now. With the setting off, new items join the upcoming preview as
  it refills: the part on screen (§7.3) stays, since an unlock lands on the ✔
  and the flash is showing it as what comes next, and the unseen rest of the
  queue is redrawn, so new items can follow straight after it.
- **Scope:** the gate applies to Learn and free-practice generation
  (worst-chords-only, free-only, and the learn set, Learn-only — §5.4 — each
  narrowing *within* the unlocked set; see the §7.2 session sheet). **Song mode is
  deliberately not gated** — random chords draw from the preset's full pool, and a real
  progression from its key (§6.5); revisit if that proves confusing. An **easy start** isn't gated by it either: it is drawn
  from what the gate has already let through, in every preset at once (§5.3).
- **Persistence:** one record per preset id — the unlocked count plus the passed
  items as *indices into the unlock order*, not item identities, so the diatonic
  preset's progress means "scale degree N" and survives a key change. A custom
  preset's pool is different: an edit to it — or to a voicing rule that leaves
  one of its chords unplayable — can move every item's place, so at the edit
  the record is carried over **by item**: passed and set-aside marks follow
  their items, every item that was unlocked stays unlocked (the frontier
  reaches the furthest of them, opening anything the edit put in front of it,
  not passed), and a removed item takes its marks with it. A **copy** of a preset
  starts with the original's marks in the same way: built-in presets can't be edited, so a copy is
  how one is changed, and a player who passed twelve chords shouldn't start at three again for
  taking one out. It starts fresh only if it asks for a voicing or shape the original doesn't,
  since that was never shown. A custom diatonic
  pool keeps positional carry-over, like the built-in one. A pool shrinking
  under its saved record also reconciles (clamps) on load.
  Items passed ahead of the first locked one (§5.5) are indices of their own beside
  these, and join them once the unlocking reaches their place.
  Progress can be reset on the preset's own page (§7.7). (The persisted field is still named
  `masteredIndices` in the JSON schema — a wording-only rename isn't worth a schema
  migration, §8.)

### 5.2 Setting items aside (by-hand pool control)

The queue above decides *when* items arrive. This decides *which* of them the
player is willing to carry right now — a tap on an item on its preset's page
(§7.7) and the offer the Report makes (§7.4).

- **Set aside** takes an unlocked item out of play: nothing deals it in Learn
  or in practice — an easy start included (§5.3) — and both narrows
  inherit that (they draw from the already
  filtered pool, so "worst chords only" can't resurrect it). Its stats and its
  grade are untouched — it stops being asked, not forgotten. Song is
  ungated (§6.5) and so is unaffected either way.
- **A set-aside item is held out of the unlock gate too**, not just the pool.
  This is the whole point of the feature: an item that is never dealt can never
  be passed, so counting it as outstanding would stall the queue permanently —
  the opposite of what benching an item you can't play is for. The debt is
  carried in the open instead, on the In play row, where a set-aside item sits
  in its own dimmed state with its grade still on it. Setting aside an item
  still waiting on its pass therefore leaves the learning window a place short,
  and the next item opens on the spot (§5.1) — outside a session, so the next
  session deals it. An item passed ahead (§5.5) is set aside and brought back like any
  other, still passed.
- **The floor:** setting one aside must leave at least **3** items in play —
  the same number a fresh preset opens with, so a preset can never be whittled
  below its own starting width, and a drill always has something to alternate
  between. There is otherwise **no cap**: the floor is the only limit, and a
  pool at or under three items simply has nothing to spare. Setting aside is
  *triage*; permanently curating which items you practice is what a custom
  preset is for (§7.7).
- **Opening an item** is the one inverse action, whichever way the item is
  closed. A set-aside item comes straight back. A not-yet-reached item drags
  the unlock frontier forward to cover it — and with it every item before it,
  because the frontier is a prefix (§5.1) — which the page says as it does
  it, with Undo beside it. Newly opened items are unlocked and *not* passed,
  so they take places in the learning window and the next automatic unlock
  waits on them too; passing is never granted by hand.
- **Where:** the preset's page and the Report only, both outside a live session. (Until the page
  existed Home's row did it, behind an *Edit pool* toggle that kept a stray click from benching a
  chord. Undo keeps it now, and the row on Home is only read.) Mid-drill
  re-locking would take the pool out from under the prompt on screen, and the
  Stage has no mouse affordances by design (§7.3). A change made while a session
  is paused redeals the live prompt, like every other pool change.
- **Persistence:** `setAsideIndices` on the same per-preset record, indices into
  the unlock order like the passed ones, so a diatonic key change carries it.
  Absent in records written before this existed, where it reads as empty (§8);
  reconciliation clamps it to the pool and restores whatever the floor requires.
  Reset progress clears it with everything else.

### 5.3 Known chords and known scales (the cross-preset maintenance pool)

Everything above is scoped to *one* preset: its unlock queue, its narrows, its
benched items. Two of the routine's easy starts (§6.13) are the one pool that isn't: what is
known already, kept that way (`practice/daily.ts`). In the code and on the saved record the mode
is still called `daily`, after the drill it was until 1.30.0 (§9.12).

- **One kind at a time**, chords or scales: a mixed drill would put a two-second chord beside a
  twenty-second run in one weighted queue, and the two are practiced for different reasons.
- **The pool is every item already passed, in every preset** (built-in and
  custom), deduplicated by combo — the same item played the same way (voicing
  or shape) is one drillable thing however many presets happen to contain it, which is
  also how the stats are keyed (§5).
- **Set-aside items are out of it** (§5.2), in whichever preset they were
  benched. The bench is a statement about playing the item, not about one
  preset.
- **Nothing in it can pass, so it never moves the unlock queue.** Every item
  it deals is passed already and passing is a latch (§5.1) — so nothing can
  unlock mid-session, and the mode needs no rule of its own to say so. Learning
  stays in Learn and free practice; this is where passed items go
  to stay passing. It records per-combo stats exactly like free practice does,
  which is what makes it maintenance rather than a rehearsal: an item that
  rots shows up in its grade and gets weighted back to the front (§5).
- **It has no length and no cap.** The routine plans the minutes and shows them, and the player
  ends it with Next (§6.13).
- **No preset, no narrows, no key picker, and no way in but the routine.** A preset picker would
  look like it was choosing the pool when it wasn't. For the same reason it is no mode *beside*
  the preset on Home or in the sheet (§7.1, §7.2).
- **Left out until something is passed** of its kind, as there is nothing to maintain. The
  Report's set-aside offer (§7.4) is likewise free-practice-only — an offer made after a
  cross-preset session would act on whichever preset happened to be selected.

### 5.4 The learn loop (Learn mode)

Free practice is where an item is *proved*; an easy start is where it is *kept*.
Learn is where it is first got under the fingers, and it is a **loop** rather than
a browse: pick a few items, drill them with the example on screen from
the first rep (§6.4), and the session ends when every one of them has come up to
the pass bar (`practice/learnLoop.ts`).

- **The set** is chosen in the session sheet (§7.2) from the items **in play** —
  unlocked and not set aside, so §5.2's bench holds here like everywhere else. It
  opens pre-ticked with the in-play items **not yet passed**: "learn the new
  ones" is what the mode is for, and picking them by hand every time would be
  busywork. When everything in play is already passed there is nothing waiting, so
  it falls back to the three most recently reached items rather than leaving the
  mode unstartable. The set is session-only, like every other narrow, and Start is
  unavailable with none picked — a loop with nothing to finish would end on its
  first rep. It **reopens on that default whenever the unlock record moves** — a
  pass, an unlock, a by-hand open or set-aside (§5.2), a reset — so an item that
  just unlocked in free practice joins it and one that just passed leaves it;
  a hand pick holds only until then. Keeping the old pick
  would leave Learn drilling items already passed while the new ones waited.
- **At least three items are dealt.** A short set is padded with items already
  **passed** (§5.1), most recently passed first — the ones that sit
  nearest to what is being learned now. The floor is §5.2's and it is the same
  number for the same reason: a drill needs something to alternate between, and
  the no-immediate-repeat exclusion is `min(3, pool − 1)`, so a one-item set
  would otherwise be the same prompt over and over. Only *passed* items pad. An
  unselected item not yet passed is one the player just declined to
  work on, and dealing it anyway would make the selection a suggestion. A preset
  with too few passed items to reach the floor simply deals a narrower pool.
- **A selected item is `rehearsed`** once its grade reaches **D or better** — the
  §5.1 bar, so "good enough to move on" means one thing across the app. The
  session ends the moment every selected item is rehearsed. Padding items are
  graded too (it costs nothing) but never counted: rehearsing the company proves
  nothing about the work.
- **The grade is the session's, not the record's.** Learn writes to a stat source
  created at Start and discarded at the Report, so an item's letter here reflects
  only the reps just played — which is what makes "until you can play these three"
  a coherent goal, and why a set rehearsed yesterday must be rehearsed again
  today. Nothing reaches the persisted per-combo records, the weighting, or the
  §7.5 grades.
- **Rehearsed is not passed.** The loop moves no unlock queue, opens nothing and
  adds nothing to what is known (§5.3) — it is the one mode where the answer is
  on screen from the first rep, so a pass won here would be worth less than one
  won in Practice, and letting it ratchet the pool open would quietly devalue
  every unlock. The two words are kept apart wherever both could appear: the Stage
  says `✓ rehearsed` where Practice says `★ passed` (§7.3), and the Report lists
  *Rehearsed* where Practice lists *Chords passed*, with a line pointing at free
  practice as where these items actually unlock (§7.4).
- **No length.** Learn's end condition is its set, so the §7.2 length picker
  doesn't apply to it (as it doesn't to Song or an easy start); the End button is
  the way out of a set that isn't going well.

### 5.5 Show what I know

A player who already knows their triads shouldn't have to pass a new preset three chords at a
time. *Show what I know* asks its items one after another, and each one played right counts as
passed (`practice/known.ts`). It takes two minutes at most, and it can only give: what isn't
known stays exactly as it was.

- **Known** is right at the first try before the item's time is up: **4 seconds**, C's second
  (§7.5), times a scale's multiplier. An item with several combos (two inversions, both hands)
  needs each of them right; the hand asked for is the one picked for practice (§3.3, §3.6). The time starts once the last item's keys are off. An item that is
  wrong or late just gives way to the next: *↷ later*, never a ✘. A scale run already under way
  is not cut off, or its last notes would land on the next one, but late it doesn't count. For the
  same reason the next one waits while the player is still playing what was let go.
- **Only what was played counts.** *Find my level* (§6.8) works out the levels it skips, because
  levels are a ladder. An unlock order isn't one, and a player may know chords from anywhere in it.
- **What is asked**: every item not yet passed and not set aside, those with the **fewest black
  keys** first, and the chord types taking turns. A type is **let go after two misses in a row**,
  since its easiest came first, and all of it ends when the first four are missed. So a type nobody
  taught the player costs two chords, not twelve.
- **A slip comes back once**, after three others, if something of its type was right. Of a type
  that was let go only the first comes back; if that is right, the type is open again.
- **Known items pass where they stand.** The unlocked items were always the first ones in the order,
  but the known ones can be anywhere. Opening everything up to the furthest would hand a
  player who knows C and B ten new chords at once. So an item can be **passed ahead**: in play and
  among the known chords (§5.3) while the ones before it stay locked. The learning window (§5.1) then fills with the
  first items that were *not* known, which is the edge the player wanted to get to.
- **No stats, grades or misses are recorded**, and the streak of right answers doesn't move. One
  try can't grade an item (§5's evidence floor would make it an F), and the low score would have
  practice deal the known items instead of the new ones. An item passed this way has no letter
  until it is practiced. The minutes count, like any playing (§7.6).
- **Each one is saved on its ✔.** On the result, any of them can be tapped out again, or all at
  once, and what they had opened closes with them. After that a pass stays, like any other (§5.1).
- **It is offered, never asked.** While a preset has no progress it is a line on Home (§7.1) and in
  the session sheet (§7.2); from then on, also when nothing turned out to be known, a small button
  beside *In play*. The preset's own page (§7.7) has it as well. It isn't there at all when no more is
  left than the learning window holds, or three: practice gets through those as fast. So a very small
  preset never has it. Custom and scale presets do.

---

## 6. Input Handling & Matching

### 6.1 MIDI layer

- `midi.ts` module wraps Web MIDI: device enumeration, hot-plug events, note-on/note-off
  → a reactive "currently held notes" set (`Set<number>` of MIDI note numbers).
- Device picker UI when more than one input exists; last device remembered. While that
  one is off, another connected input stands in without being remembered, and gives way
  when it comes back: an audio interface's always-present port must not take the
  keyboard's place for good.
- **No device connected:** a blocking "connect a MIDI keyboard" screen replaces the
  **Stage** (§7.3) — Home, Progress, and Settings stay browsable without a device;
  starting a session without one shows the gate instead, and hot-plug resumes
  practice automatically. An unplug mid-session doesn't lose it: the session stays
  live behind the gate and **resumes at its own count** when the device returns
  (§7.2). The gate also offers a way back to Home, ending the session like the
  Stage's End button — with no Report when none had started yet — so it is never a
  dead end. There is no mouse/QWERTY fallback
  input (non-goal). MIDI is simulated in development/tests via the wrapper.

### 6.2 Attempt lifecycle

Judging is **instant** — correct the moment the rule is satisfied — with a defined
lifecycle per prompt. It judges the *set* of held notes, so it serves chords and
`block` scales (§3.6); scale runs are a sequence and have their own lifecycle
(§6.6).

1. **Arm:** an attempt arms only once the prompt is displayed **and** all keys are
   released. Notes still held from the previous prompt are never judged against the new
   one. Smooth alone lets the notes both chords have stay down, here and after a miss
   (§6.10).
2. **Evaluate on every held-set change:**
   - Held set **satisfies the rule** (§6.3) → **correct** ✔: the rep is recorded
     there and then, and the flash + reaction time + optional chime show what it
     did; auto-advance follows after a configurable delay (default 800 ms). Notes
     pressed during the advance window are ignored; the next prompt arms per (1).
   - Held set is **definitively unsatisfiable** → **miss** ✘, immediately. Definitive
     means no additional key press could fix it: a non-chord pitch class is held (with
     Strict extra notes on), the span max is exceeded, or doubling is violated under
     `exact`.
   - **Stall:** the held set has at least the chord's tone count, doesn't satisfy the
     rule, and hasn't changed for the *judgment delay* (default 500 ms, configurable) →
     **miss**. This catches attempts that are technically extendable but clearly wrong
     (e.g. root position played in an inversion drill).
3. **Retry until correct:** after a miss, the same prompt stays and a hint is shown per
   the current hint stage (§6.4). Releasing all keys starts a new attempt. Releasing all
   keys *before* any judgment abandons the attempt silently (self-correction isn't
   punished, and doesn't advance hint stages).

**Recorded on the ✔.** A rep lands the moment it is judged correct, not when the
next prompt is dealt: its combo record, any pass and unlock it earns (§5.1), the
session's count and tallies and the Report log (§7.4) all move while its ✔ is on
screen. So everything the flash says — the pace, a grade-up, `★ passed`, an
unlock toast (§7.3) — is read back from what was just written rather than
predicted ahead of it, and whatever cuts the advance window short (End, a pause, a
preset switch) finds the rep already counted. A prompt is only ever left by
answering it or ending the session (§7.3), so there is no ✔ that could later turn
out not to count.

**Time-to-correct ceiling.** A recorded time-to-correct is clamped to **10 000 ms**.
A prompt left sitting — a pause to think, a distraction, a walk away from the
keyboard — is not a 47-second recall, and one of them would otherwise drag the
combo's recent average, and so its weighting (§5) and grade (§7.5), for the whole
window after. The clamp is applied once, where the rep is recorded on its ✔, so
per-combo stats, unlock progress, the session tallies, the Report log and the day's
summed time all see the same capped value; past it the feedback pill reads `10.0s+`
(§7.3). The ceiling sits well above the §7.3 slow bar, so a clamped rep is always
already flagged slow — the clamp only decides *how far* past it counts. The §7.3
ready gate handles the other end of the same problem — the walk-up before the
*first* prompt. A scale prompt's ceiling is 10 000 ms times its grade
multiplier (§3.6) — 20 s for a one-octave scale run, 110 s for a three-octave round
trip — for the same reason the whole ramp scales.

A rep that *reaches* the ceiling enters the **grade** window as a miss, even
though the right keys eventually went down. Ten seconds of hunting is not recall,
and letting it through as a first-try success left the accuracy axis reading
flawless while only the speed axis — already at zero there — disagreed, so a
stalled combo could still grade well above what it had shown. The demotion is
for grading alone (the per-combo recent window behind §5 weighting and the §7.5
letter): everywhere the player is simply told what they played — lifetime
accuracy, the session tallies and their grade, the Report log, the daily figures
(§7.6), the §7.3 combo streak — the prompt still counts as the first-try success
it was.

### 6.3 Matching rules

Given the active `VoicingRule`:

1. Held notes' pitch-class set must satisfy the chord's pitch classes, subject to the
   rule's `doubling`. `"exact"` = exactly one held note per chord tone. `"allowed"` =
   octave doubles of any chord tone are fine.
2. Any held note whose pitch class is **not** in the chord is a miss, unless the
   **Strict extra notes** setting (below) is off.
3. `bass`, if not `"any"`, must hold: the lowest held note's pitch class equals the
   specified chord tone.
4. `span`, if present, constrains the semitone distance between lowest and highest held
   note.

**Settings:**
- **Allow octave doubling** — default **on**. When off, every `VoicingRule`'s doubling
  behaves as `"exact"` regardless of the rule's own setting.
- **Strict extra notes** — default **on** (extra non-chord-tone notes always cause a
  miss). When off, extra notes are tolerated as long as all required chord tones are
  present (a more forgiving practice mode).

A **`block`** scale (§3.6) matches when every pitch class of the scale is held exactly
once, the lowest note is the root, and the span is within an octave — the root an
octave up may be added on top (7 or 8 notes, span ≤ 12). A foreign pitch class, a
second copy of a scale tone below the top root, or a span past 12 is a definitive
miss; the doubling and strict-extra-notes settings don't apply, as they don't to
pattern rules.

A **pattern** rule (§3.3) is exact by nature — 1-4 and the doubling/strict-extra-notes
settings don't apply. It matches when held notes, sorted ascending, have the same count
and pitch-class sequence as the rule's resolved left-hand-then-right-hand degrees;
octave placement is free. A held set that can never complete the sequence by adding more
notes (a foreign pitch class, too many notes, or an unrecoverable ordering) is a
definitive miss — for a pattern of *n* notes this covers every full-sized wrong attempt,
so pattern misses are always instant, never a stall-timer wait.

### 6.4 Progressive hints

The **keyboard's** answer overlay escalates progressively; the **grand staff**, when its
setting is on, is a separate, always-visible reference from the first prompt (§3.4) — it
doesn't wait for a miss. Misses on the same prompt escalate the keyboard's hint level —
recall first, answer later:

- **Miss 1–2:** played keys that don't belong are marked (color + icon). If every played
  key *is* a chord tone (e.g. right notes, wrong inversion), the failed constraint is
  named as text instead ("bass must be the 3rd", "span too narrow"). For a pattern rule,
  a held note whose pitch class isn't anywhere in the pattern is marked the same way;
  otherwise the notes are all valid members but mis-ordered or excessive ("too many
  notes for this pattern", "notes out of order for this pattern").
- **Miss 3+:** the expected keys — the prompt's `example` voicing (§3.4) — are overlaid
  on the keyboard (color + icon).

The escalation above describes **Practice mode**. In **Learn mode** the example is
overlaid on the keyboard from the start, so the miss-3 reveal stage doesn't exist
there — misses never escalate past the miss 1–2 hints, which still apply.

Scale runs (§6.6) escalate the same way, counted per missed position: misses 1–2
mark the wrong key, and from miss 3 the **rest of the run** is overlaid. Throughout
a run the keyboard shows how far it has got — the notes already played correctly —
without previewing the next one; Learn previews it (§6.6).

All overlays use color **and** a shape/icon distinction, never color alone.

**What you play instead.** A wrong note that keeps coming back is named: *C maj: you play E♭
where E belongs. That's C min.* The mark on the key is gone in a second, and *Still shaky*
says which chord, never what goes wrong in it (`practice/wrongNotes.ts`).

- **A wrong note** is a key within a whole step of a right note that is missing, with
  something of the right answer beside it. A key pressed next to a right one that is also
  down was brushed, and a key on its own is a hunt; neither counts. Two or more at once count
  if they make a chord the app knows (C min7 for C maj7). In a run it is the first key tried
  at a position, and only one outside the scale: a note of the scale is a step skipped, not a
  note taken wrongly. One with the right key down within the quarter second below was brushed.
- **Only the first miss of a chord or block** is read: after it the player is searching. The ✘
  lands on the first wrong key, before the rest of the hand, so the keys of the next quarter
  second are read with it. A run is read until its reveal.
- **Three times** makes a habit, and **three right answers since** the last time end it. No
  dates, and a slip now and then never adds up. It is counted on the ✔, like the rep, and per
  chord or scale, since the same wrong note in another voicing, shape or hand is the same
  mistake.
- **Two wrong notes are named together only when they are played together.** E and G in one
  C dim are C maj; on different days they are two habits and no chord. A note counts as made
  whether it was alone or with another.
- **Three roots of one type** with the same note off are one habit of the type: *maj chords:
  you play the 3rd a half step low.*
- **Where it is said.** Under the ✘ as it happens again (*You keep playing E♭ here*), without
  the note that belongs there, as the reveal still waits for the 3rd miss. In the Report
  (§7.4). On the next *Ready?* panel (§7.3). On Progress, all of them (§7.5). **Never at the
  prompt itself**: that would answer it, and lift the grade by doing so.
- **Free practice and an easy start (§5.3) only.** Learn shows the answer, Song's clock leaves no whole shape to read,
  Ear and Songs by ear have their own *Mixed up* (§6.7), and Smooth is about the way to a
  chord already known (§6.10). Grades, passes and weighting (§5) are untouched: a
  missed chord comes up more already.

### 6.5 Song mode

Song mode simulates playing a real song: a chord progression looped against a metronome,
either a real one in a key or random chords drawn from the active preset. Where Learn/Practice are **self-paced** (the attempt lifecycle of
§6.2 waits for the player), Song mode is **clock-paced** — the bar boundary judges, and
the music moves on whether the chord landed or not. The skill trained is *transitioning
between chords in time*, not precision striking. §6.2 does not apply here: no arming on
key release, no stall timer, no definitive-miss latching, no retry-until-correct, no
progressive hint escalation.

**Real progressions.** The default: the common ones of the shared list in `theory/`
(§8), I V vi IV and ii V I, their minor counterparts, the 12-bar blues. The preset has no
say in one, nor do its unlocks: the key brings the chords, and a progression with the
unfamiliar ones left out would be another progression. *Show example* carries a chord
that isn't known yet. One that needs two chords in a bar or a slash bass isn't offered,
since a Song bar is one chord and the bass isn't judged.

The progression, its key and *Move through the keys* are saved Song settings; out of the
box it is I V vi IV in C, moving. **Moving**, the key goes up a fifth after each phrase,
the order chords unlock in along the circle (§5.1), and the key reached is saved, so the
next session goes on from there and short sittings still get to the far keys. Random keys
were turned down: a key that went badly wouldn't come round again for a long time, and a
leap leaves one count-in to find it. Not moving, the key stays where it was put.

Everything is named by the key (§3.5), and each chord carries its Roman numeral, the part
that is the same in every key. Numerals count from the major scale in minor too (♭VI).

**A progression of your own** is one line of text with two ways into it: typed as on a song
sheet (`Am F C G`), or played, each chord written at the end as it is let go. One text,
so a slip in the sixth chord is a word to fix and not a reason to play all of it again. It is
saved as degrees in a key, in the shape of the shared list and with no limit on how many,
for every mode that plays a progression.

- *Typed*: every chord type the app has (§3.2), in the spellings in use. Each chord is a bar,
  until a line has bar lines; then a bar is what stands between two. `%` is the bar before
  again, `x2` after a line is the line again, and both are saved written out, up to 64
  chords. A word that is no chord is marked in its place among the others, with the reason and,
  when the start of it is a chord, that chord to take instead (G7 for G7sus4). It can't be
  saved until every word is read: a song with a chord left out is another song.
- *Played*: a chord is done when the first of its keys goes up, so one can lead into the
  next with fingers left down. The same chord again is another bar of it. An inversion is
  the plain chord, since the hand takes the nearest one whatever the song says. Notes that
  make no chord are named and add nothing.
- *The key* is guessed, shown and there to be changed: the one that leaves the fewest of the
  triads' notes out, with weight on the first chord, the last, on having its own
  chord at all, and most on coming home: both starting and ending on it. A wrong guess
  changes numerals and the names of black keys, never a note. A chord of the key is named by
  it; one from outside keeps the sharp or flat it was written with.
- *Kept, but simplified by Song*: a slash bass and two chords in a bar. Song plays the
  chord without its bass and gives each a bar, and says so while it is written. They are
  kept because Course has a use for both.
- *Its name* is its first four numerals unless the player gives one. Picked from the list it
  starts in the key it was written in. Deleting asks first, and leaves the chords' stats.

**Random chords.** These come from the **active preset's chord pool** — the
same selection the other modes practice (§4). A
progression is **2–4 chords** (a Song-mode setting, default 4), contains no repeated
chord, and is clamped to the pool's distinct chords when the pool is smaller. A
**diatonic** pool keeps its musical shape: the progression always **starts on I** and
**excludes vii°**, with the rest uniform-random; any other pool is drawn
uniform-random throughout. Voicing, here and in a real progression, is always the `any`
rule regardless of the preset's voicing rules, and of no hand (§3.3) — voicing constraints under tempo are out of scope for now. The weighted
queue of §5 is not used.

**Timing.** One chord per bar, fixed at **4 beats**; tempo is a BPM setting (default
60, range 40–140). A metronome click (accented beat 1) runs throughout — a small
addition to `src/audio/` beside the chime. Every new progression starts with a
**one-bar count-in**. If the clock stood still for a bar or more — the computer slept —
the song counts in afresh and the bars it missed aren't judged: nobody could have
played them.

**Judging — land it anywhere in the bar.** A bar is a **hit** if at any moment during
it the held notes satisfy the chord under the `any` rule (§6.3, with the global
doubling / strict-extra-notes settings applying as usual); otherwise it is a **miss**
when the bar ends. The held set is evaluated continuously — holding a chord across its
whole bar, releasing early, or changing chords legato (notes still down from the
previous bar) are all fine. A stricter "down by beat 1" variant is deliberately
deferred.

**Phrase structure.** The progression repeats **4 times** as one *phrase*, or **twice**
when it is longer than four bars — about 60–100 s at default tempo either way. One longer
than 16 bars is a song's length and goes round once. At the end of a phrase a brief
hit/miss summary is shown, one figure per chord however many bars it has, then the next
progression counts in: the same one, moved to its next key or not, or newly drawn random
chords. Endless until the user ends the session — the §7.2 length picker doesn't apply to Song — and ending
shows the Report like any other mode.

**Example voicing.** A Song-mode setting, **Show example** (default **on**), overlays
each bar's example voicing on the keyboard Learn-style (and the grand staff still
follows its own global setting, §3.4). Off, the keyboard shows only live held notes.
There is no miss-3 reveal — the next loop of the progression is the retry. In either
state, wrong held keys are marked with the miss-1 styling (§6.4), without escalation.

**Stats.** Each **change of chord** records into the existing per-combo stats keyed
`(root, typeId, "any")` (§5/§8), and plays the chime when it lands. A bar that keeps the
chord of the bar before it, coming round to the start included, is judged and stamped but
records nothing: four bars of C7 are one thing done, and counting each would fill C7's
recent window (§5) in one time round a blues. A hit is an attempt with a first-try success, a miss
is an attempt without one. No time-to-correct samples are recorded — there is no
"prompt shown → correct" span in a clock-paced bar. Active minutes count toward the
daily goal as in the other modes.

**Deferred:** rhythm variety (chords shorter than one bar), honoring the preset's voicing
rules instead of `any`, and the stricter down-by-beat-1 judging variant.

### 6.6 Scale runs

A run (§3.6) is a sequence of single notes, which §6.2's held-set judging can't
express — single notes release constantly, so "arm when every key is up" and "judge
the held set" would fire on every note. Runs get their own attempt machine
(`practice/`), which reports the **same state** §6.2's does — phase, time-to-correct,
miss count, hint — so the feedback pill, stats recording, callouts and Report take a
run exactly as they take a chord.

- **Note-ons are the input.** Only a key going down is judged; releases, and keys
  still held from the previous note, are ignored — legato is fine, overlapping
  notes are fine.
- **The first note must be the root**, in any octave whose run stays on an 88-key
  piano (A0–C8); that note fixes where the run is judged — the keyboard keeps drawing it where it was shown (§7.3). After it, each note-on must be the **exact next MIDI note** of the run — the
  scale's notes upward, and for up-and-down shapes back down, the top note played
  once. Anything else is a miss.
- **A miss doesn't end the attempt.** The run waits on the expected note and
  continues from there once it's played: a slip on note 20 of 29 costs the rep its
  first-try success, not the nineteen notes before it, and time keeps running
  (retries included, as for chords). Several wrong notes before the right one at
  the same position are **one miss** — a fumble is one mistake, and counting each
  key would race the hint to its reveal on a single bad spot. A wrong first note is
  a miss too, and the run waits for the root.
- **Starting over is free.** Replaying the run's exact starting note while it isn't
  the expected one restarts the run from the top, with no further miss and the
  clock still running. It is the natural recovery after a slip, and punishing it
  would train players out of it. It can't be confused with the end of an
  up-and-down run, where that note *is* the expected one. While only the first note
  has been played, the root in another octave starts the run there too: one begun
  too high for the keyboard could otherwise never be finished nor begun again lower,
  and with one note played there is nothing to lose. Further in, it is a miss.
- **Correct** is the last note of the run: ✔, reaction time (prompt shown → last
  note), optional chime, auto-advance — §6.2's advance window and the §6.2 ceiling
  (scaled, §3.6) apply unchanged.
- **No stall.** A pause mid-run is thinking, and is already paid for on the clock.
- The note that dismisses the §7.3 Ready panel is not the run's first note.
- **Learn** overlays the whole run from the start and marks the **next expected
  key** as the run advances — the example, followed along. Practice shows only the
  progress so far and escalates per §6.4.
- **The hand is never judged.** Every rule above holds whichever hand plays; the
  prompt's hand (§3.6) decides only which combo the rep is recorded under and whose
  fingering is shown.
- **Thumb marks.** Wherever the run is overlaid — all of it in Learn, the rest of it
  after a Practice reveal — the keys the prompt's hand's thumb plays carry a `1`
  (§3.6 fingering), on top of whatever other mark the key shows. Never before the
  run is shown: marking a key before then would give away a note being recalled.
- **Two settings**, both persisted preferences set in the session sheet on the
  Scales side and in Settings (§7.2, §7.6), each applied as it's picked:
  **Scale hand** — RH / LH / Both, default RH — which hands' runs are dealt
  (§3.6); and **Show fingering** — on by default — the prompt's fingering line
  (§7.3) and these thumb marks. Off hides both: the line names every note under its
  finger, so turning it off is how a run stays pure recall. (Before 10.14.0 one
  *Fingering hand* setting — Off / RH / LH — did both jobs; `LH` carries over as
  the left hand and `Off` as fingering hidden.)

### 6.7 Ear

Ear trains knowing chords **by sound**: the app plays one, and the player plays it back.
The bass note is given, so what is trained is the chord's quality and not hunting for
its root. *Songs by ear*, below, is the other half: a progression, with the bass unnamed.

**What it deals.** The selected preset's **passed** chords (§5.1), set-aside ones left
out — a chord not yet known by name can't be told by ear — and of those only the ones
**sharing a bass note with another**. With the bass named, a chord alone on its bass
needs no listening. The bass is the note the voicing puts there, not the root: C major's
1st inversion shares E with A major's 2nd. Two chords that sound the same on one bass
(C6, and Am7 in 1st inversion) count as one. A line on Home and in the sheet says what it
will play (*9 passed chords · on C, C♯ and D*). When there is nothing, the chip is dimmed
but still opens, and the line says why: the preset has one chord per bass note, or more
of it has to be passed first.

- **The same chord may come twice running.** On a small pool the usual no-repeat rule
  (§5) would make the next chord predictable.
- **Weak chords come up more**, judged by their results by ear.
- No *worst chords only*, and not on the Scales side.

**One prompt.** The card shows the bass and hides the rest: *C ?*. The staff and the
upcoming chords are hidden throughout. The bass sounds alone for half a second, then the
whole chord with the bass in it, and the clock starts when the chord sounds.

- **One octave per bass note**, C3–B3. The example's usual centring (§3.4) would put
  C♯ min7 an octave above C♯ maj7, and the height alone would answer.
- **One spelling per bass note**, for the same reason.
- **A voicing is named only when it asks for more than the bass** (closed, open, a
  pattern). *1st inversion* over a given E would name the root.
- The chord **waits for the previous one's keys** to come up, so it is never heard
  through them.
- With nothing played for **4 s** the bass and chord sound again, so a session never
  needs the mouse. After 8 of those it waits for a key, rather than play to an empty
  room.

**Right** is the given bass as the lowest note and the voicing rule satisfied; order and
spread above are free unless the rule says otherwise. Without the bass, C6 and Am7 would
answer for each other. An extra note is always wrong here, whatever **Strict extra notes**
says (§6.3): it makes another chord, which is the thing being asked. A match stands once
no further key joins it for a moment (60 ms), since the keys of a C7 pass through C major
on their way down.

**Wrong** is judged on a **whole chord held still** — as many keys as the chord has, for
the judgment delay (§6.2) — never on the first foreign key: the player is feeling for a
sound, and half a chord isn't an answer yet.

- The pill says what was played (*You played C dom7*), or only that it was wrong when it
  is no chord the app knows. No wrong key is marked.
- Once the keys are up the **hidden chord alone** plays again. The player's own was heard
  as they pressed it, so it isn't repeated.
- From the **2nd miss** the name and the keys are shown, one earlier than by name (§6.4),
  since there are no marks to work from. The chord is still played to go on.
- On the ✔ the name appears.

**Learning the sounds.** Dealing chords tests an ear without telling it what to listen for,
so the sounds are also named, before a session and after it:

- Before, the **Ready? panel** plays each chord type of the session once, by name, all on
  one bass note (*C maj7, C min7, C dom7*). On one bass, only the type changes.
- After, the **Report** says how often each type was heard first try and which were taken for
  each other (§7.4), and **Progress** keeps the first-try share (§7.5).
- **An inversion is a sound of its own** in all three: over a given E, *maj 1st inversion* and
  *maj 2nd inversion* are different chords to tell apart. Spread and doubling aren't.
- A **mix-up** is a wrong whole chord that the app knows, on the given bass. A slip onto
  another bass, or the right notes voiced against the rule, says nothing about hearing, and
  neither does a wrong chord once the name is shown. Where the chord played has two names over
  that bass (C maj6 is A min7's 1st inversion), it goes by the one the session deals.

**Results are kept apart** (§8), because knowing a chord by name and by sound are two
skills: Home's letters, the chord stats and the rest of Progress stay for chords by name. Every
grade second counts **double** (§7.5) — S within 2 s, D within 10 s, a ceiling of 20 s —
as the chord has to be found before it is played. Ear passes and unlocks nothing, and
neither adds to nor breaks the combo streak (§7.3). Its minutes count toward the daily
goal like any others.

**Sound.** The hidden chord plays at the app's **Note volume** (DESIGN.md §2) and
whatever *Piano sound on key press* says, which is about the player's own keys.

#### Songs by ear

A hidden song of four chords in a key, found chord by chord at the player's own pace. It is
what Ear is for: playing songs one hears. A **mode of its own**, because it shares neither of
Ear's terms, a preset's passed chords and a bass that is named; as a switch inside Ear it
would also be one more click every day.

**The key is named and heard.** Its name stays on the card and its home chord sounds before
the song. Without the name the hunt would be among twelve keys before any listening
started, and a drone, as in Melodies, blurs under whole chords. A key lasts **two songs**,
then goes up a fifth, and is saved: long enough to use what the first song taught of it,
short enough that a chord is known by its place in the key and not by its pitch.

**One song.** Home, then the song once in time, a chip per chord lighting as it sounds. Then
the first chord by itself, its bass alone first. While the song plays nothing is wrong, so
the player can look for it on the keys, and a right first chord already counts. Not while
home sounds, though: it is named, so playing it along would answer every song that begins
with it. A hidden tab pauses the song, as the sheet does.

- **Single keys are free.** The bass has to be hunted for, and hunting is trying keys. When a
  key played alone comes up, the app answers with the bass it was looking for, so the two
  can be compared by ear. The bass itself gets a tick, and its name on the card (*C ?*): it
  is what everything after it is built on, and trying all seven is slower than listening.
- **Right** is the chord's notes and no others, in **any inversion** and any doubling. Unlike
  Ear's C6 and Am7, no two chords here share their notes, and a right hand takes the
  inversion that is near.
- **Wrong** is a whole chord held still with a note from outside, as in Ear. When every note
  is in the chord and one is missing (G for G7) it says so, and that is no miss.
- A miss says what was played and its numeral (*You played F maj · IV*), and once the
  keys are up the hidden chord plays again. The **2nd** names the bass, the **3rd** shows the
  chord; when the bass was found already, the 2nd does.
- **With no key played for 4 s** the chord comes again after the one before it, since the way
  from one to the other is what tells it. The time after that, the whole song. So a longer
  wait gets more help, and nothing needs the mouse.
- Found, a chord shows its numeral and name. After the last one the song plays through with
  its names lit, deaf to the keys, so it can be played along with. Then the next one.

**It grows by itself**, in five steps: I IV V, then vi, ii and iii, minor keys, sevenths. The
next opens after five songs with at most four chords missed among them, and says so. Half
the songs are from the newest step and half from before it, leaning on the numerals that go
wrong. It never steps back: the older songs that keep coming are the easier ones. The sheet
has the steps as chips, for whoever wants to start further on. The songs are common
four-chord progressions kept as data (`practice/hiddenSongs.ts`), more of them than the
shared list has, since six would soon be known by heart. The player's own
progressions (§6.5) aren't among them, because one that was typed in is no secret.

**The sound gives nothing away by its height.** The bass has one place per note, as in Ear.
The chord over it takes the inversion nearest one fixed spot, so all of them lie in one band
and move little, as a pianist would play them. In time, bass and chord take turns, so
the bass is heard alone in every bar.

**Results** are by numeral and first tries only: with the song at the player's own pace,
time says nothing. They are kept apart from chords by name and from Ear, pass nothing and
touch no streak. The minutes count.

---

### 6.8 Reading

New pages of sheet music, one after another, at the player's level. It exists because a
page that comes back stops being read: a player who memorizes quickly learns the piece and
no longer looks at the notes. So **no page returns** once it is left, and the Stage
shows no keyboard: the page is the only thing to look at.

**Reading stands beside Chords and Scales, not inside them.** It has its own tab on Home
(§7.1), and no preset, unlocking or combo. It changes no chord or scale grade,
pass or streak of right answers. Its minutes count toward the goal like any playing (§7.6).

**Pages** are made, not stored: from a level and a seed, the same page every time
(`src/piano/practice/reading`). Each is a small tune over a chord progression, in phrases
that rest and end on the key note, so it reads like music and not like dice. Whatever the
level: every bar is full, both hands stay on a **49-key** keyboard, no hand stretches past
an octave or crosses the other.

**Every page shows what its level adds**, short ones too: a draft without it is thrown away.
New kinds of note (a leap, a ledger line, a chord, sixteenths) are all on it. A page has only
one key, so a level that adds keys deals only the new ones: at level 6 a minor key *or* two
♯ or ♭, as just two keys are both. New **time signatures** are the exception and take turns
with 4/4, since a level all in 3/4 or 6/8 would have pages too much alike.

**Ten levels**, each adding one or two things to the one before: from one hand on five
notes, through hands taking turns, hands together, key signatures, accidentals and 6/8, to
sixteenth notes over broken chords in four or more sharps or flats. They are data
(`levels.ts`). There are two ways to a level, on the first visit and under *Change*:

- **Find my level**: five short pages, not graded and not recorded. Each is harder or
  easier by how the last one went, in shrinking steps, which is enough to land on any of
  the ten. A page can be skipped as *too hard*, since waiting at every note of one is no
  way to find that out.
- **By eye**, from a real sample of each: *pick the hardest one you can read*.

**The app never moves the player.** When four of the last five pages at a level got a B or
better, the Report offers the next one; when four got a D or an F, the one below. Changing
level starts that count over. Being ready is something the player feels as well as the
numbers do, and a level that changed by itself would make the next page a surprise.

**Following the player** (`practice/follow.ts`). By default there is no beat to keep:
the clock starts at the first note, and the page waits at every spot.

- A spot is done once all its notes are down, in any order and by either hand, in the
  **written octave**. Notes let go within a quarter second of the last still count, since
  no hands are perfectly together. A note held over from before has to be played again.
- A wrong key is marked ✕ on the staff **where it was read**, and the pill says how far off
  it was (*One note too high*, *Look at the key signature*), never which note is right:
  that is the question. After the **3rd slip** at a spot its notes are named.
- However many wrong keys a spot takes, it is **one mistake**. Wrong keys pressed at once
  are one slip.

**Rhythm is judged at the player's own pulse** (`practice/rhythm.ts`), which is read out of
the notes around each one. Slow and steady is in rhythm; a tempo that drifts is too. Only
when notes *start* counts, never when they are let go. A note passes from about two thirds
to one and a half times its written length, wide enough that hands which wobble are never
marked and narrow enough to tell a dotted note from a plain one. The wait after a wrong key
is left out, also when it came in the middle of a chord, since that mistake is already
counted. A wait of two and a half times the length or more is called a stop.

**A page's grade** is two thirds notes right first time and one third notes in rhythm: S
for all of it, A from 95%, B from 90%, C from 80%, D from 70%. That is stricter than a
chord's letters (§7.5), as one note in five wrong isn't good reading. **Pace** is shown and
costs at most one letter, below 25 beats a minute, so nobody is rushed into guessing.

**The graded page stays up** with its mistakes on it: the keys played, the notes held too
long or short, the stops. *Listen* plays it as written, at the Note volume.

**Any piano key goes on, once the player has stopped playing**: the hands have been off the
keys for half a second since the grade came up. A key tried too soon doesn't make that
longer at the player's own speed, where no note is left to come. Whoever is behind a beat
may still be playing when it does, so until the page's last two notes have been played it
takes two beats of rest, as long as any wait near a page's end. One press is enough however
the hands got there, and the button says *any key* only while it is true. Keys pressed
within a quarter second of that press are part of it, so none of them is read as the next
page's first note or starts its count.

**Hard to read.** Every spot asks for some reading skills (`skills.ts`): a leap, a sharp of
the key, a ledger line, the bass staff, a dotted note. A mistake counts against the ones on
the hand it was made in. The Report names the three worst over the level's **last five
days**, long enough to mean something and short enough that a thing learned drops out. The
next pages **lean** on them: each picks one of the three and is the best of six pages for
it. Choosing among whole pages keeps everything a page promises, and a skill needs a few
tries and more than one slip before it counts as hard. Every note is on one **staff** or the
other, so a staff would be there whenever anything is; it counts only when it is misread at
least twice as often as the other one.

**Four switches** on the level card, all off at first and remembered. They stack.

- **Bars vanish** — each bar goes as its first notes are played, so the eyes have to be
  ahead of the hands. The staff and the band stay, and the whole page is back for the grade.
- **One more go** — the key after the grade starts the same page again, once, and the second
  result shows beside the first. Only the **first** is saved and counts for the session: the
  second is no longer sight-reading. Its minutes count. It can be passed over.
- **No marks** — no blue band, no green or red notes, no ✕ and no word about a wrong key until the
  page is graded, so nothing but the music says where to look. The graded page has all of it.
  A page that waited at a wrong note without a sign would leave the player stuck, so at their own speed it
  **reads on** (`practice/readOn.ts`): a wrong key is taken for the note it was meant to be.
  - Which note that was often shows only in the keys after it, so all the keys played are laid along
    the written notes in the way that needs the fewest mistakes. A wrong key put right is one mistake, and
    so is a note left out, and the page finds the player's place again after either.
  - The page ends with its last note, right or wrong. Where the count says that a note is still to
    come though the last ones were played, it ends after 4 seconds without a key, and a last chord
    that lacks a note after 2. A key pressed well before a chord's others may have put right the note
    before it, so it doesn't end the page.
  - **Grade it now** ends it anywhere, with the rest missed, for who lost their place: the page
    can't show it.
  - Finding a level keeps its marks.
- **Keep the beat** — a metronome that doesn't wait, at 40 to 100 beats a minute (60 at
  first; a dotted quarter in 6/8). The page stands still until a key is pressed, so there is
  time to look it over, and then one bar is counted in. A note is **right** when its key
  comes near its moment and **on the beat** within 0.2 s of it; a key on the beat for two
  notes is the earlier one's, as a repeated note played steadily a little late is behind,
  not ahead. A note that goes by turns
  red and the band moves on. There is no pace to grade, as the tempo was the app's. A
  computer that slept starts the page's count over.

**What follows the player knows only a list of notes**, never the drawing, so anything else
that shows written music can use it. Pieces does, waiting and to a beat, and every tolerance
of the two is in one file (`practice/tolerances.ts`), since they are tuned by feel.

### 6.9 Pieces

Music somebody wrote, from a file, practiced on its own score. Where Reading never shows a
page twice, a piece is meant to come back. It has its own tab on Home (§7.1), and like
Reading no preset, unlocking or combo. It gives **no grade**: its minutes count
toward the goal (§7.6), and beside them only which bars go wrong is kept.

**A piece is a MusicXML file** (`.mxl`, `.musicxml`, `.xml`), which MuseScore and most other
programs export. A MuseScore file or a PDF is answered with how to export one; anything else
is refused and adds nothing.

- It is **named after its file**. The title inside is *Untitled score* more often than not.
- A second file of the same name asks whether to replace the first. What was picked for the
  piece, and its marks, stay when the number of bars does.
- With several instruments the piano's is asked for, once, and the others aren't drawn.
- Bars go by the numbers printed on the score, where a pickup is often bar 0. A bar the file
  leaves out of its count, such as the second half of one split by a repeat, goes by the number
  before it. Where the numbers don't count up, as with a second movement from 1 again, they are
  counted from 1 through the file.

**A file is somebody else's data.** The score library takes text that is no XML for a web
address and fetches it, which would send a file's contents out of the browser, and it draws
notes in any color the file names, an address included. So only XML reaches it
(`practice/pieces/file.ts`), and the colors are taken out first (`components/engrave.ts`).
Opening a file never causes a request. The app also unpacks an `.mxl` itself
(`practice/pieces/mxl.ts`) and stops at the size of any score, since a small zip can hold
gigabytes.

**It waits for the player**, unless it is played in time (below). A blue band marks the notes to play now, in both hands, and
moves on once all of them are down (`practice/pieces`, over the follower of §6.8). There is
no clock, and the first key played is already the first note.

- The **written octave**, in any order, by either hand. How long a note is held isn't
  judged, nor is the pedal.
- A wrong key is a slip: an ✕ lands on the staff where that key would be written, and the
  band stays. The **3rd slip** at a spot lights the right keys on the on-screen keyboard, as
  on a scale run (§6.4). Played notes turn green.
- A **tied** note needs no second press, nor does one tied into a second ending from the
  bar before the first.
- A **quarter tone** is the nearest key, and a bar written as a repeat of the one before (%) is
  drawn as its notes.
- **Grace notes and trills** are drawn, not required, and playing them is no slip. A trill's
  keys are free from its note to the one it runs into, a whole tone either way.
- A chord **wider than an octave** in one hand, or marked to be rolled, may be let go as it
  is rolled: with the pedal down nobody holds it.
- Every bar comes **once, in the order of the page**, unless *Repeats* is on (below).

**Notes past the keyboard.** Reading keeps to 49 keys; a piece somebody wrote may not, and
the band would wait for a key that isn't there. The first piece to go past C2–C6 asks how many
keys the player has. Notes beyond those are drawn, not required, and the app plays them like
a hand left out. The answer is the keyboard's, not the piece's, and can be changed on Home.

**Hands, bars and pace** are what there is to pick, on the Stage and at any time. Each piece
remembers them; a new one opens on both hands and all bars, and waits.

- **Left, Both or Right.** The right hand has the top staff and the left what is under it,
  which is all a score says. The hand left out turns grey and the app plays it: what is
  written together sounds with the player's note, and what comes in between follows **at the
  player's pace**, read out of their last few notes. At the written tempo it would run off
  and then wait at every note. Its keys are no slip when played all the same. Changing hands
  goes on from the bar the band is in.
- **All bars, or a loop**, picked by tapping its first and last bar on the score. It goes
  around until stopped, with a second's pause before each repeat. Playing its first note ends
  the pause early, as there is no beat to wait for. Where the hand in play comes in late, the
  app plays up to it.
- **Either end of a loop can be dragged to a note**, for a pickup above all: a phrase that begins
  on the last beat of a bar can't be practiced from a bar line. Bars are tapped first, since that
  is quick and mostly enough, and the ends then have a handle each, there as long as the loop is.
  - It goes from note to note and bar line to bar line, both hands together, and the rest of the
    bar is faded. The loop starts over when it is let go. The arrow keys move it too.
  - The handles hang outward under the staves, so they cover neither the notes nor one another,
    and only they keep a finger from scrolling the page.
  - A loop the map suggested becomes the player's own by it.
  - What the map suggests stays whole bars, as marks are of bars.
- **Waits for me, or In time.** With no keyboard there is nothing to pace, and it isn't shown.

**In time** a metronome clicks, the band moves on without waiting, and the app's hand keeps
the beat instead of following the player.

- The **speed** is in percent of the written tempo: 60 on a new piece, from 20 to 120 in steps
  of 5. In percent because a piece can change tempo, inside a bar too, and each change is
  scaled alike. Without a tempo in the file, 80 beats a minute is 100%.
- The score **stands still until a key is pressed**, as in Reading, and that key is no note.
  Then **one bar is counted in**, with its numbers on the screen for who has the sound off. In
  a loop the count-in takes the place of the pause and stays on the beat, so the loop never
  loses its pulse; an option (below) leaves it out. Picking hands, pace or speed stands still again, in the same bar.
- **Clicks follow the meter.** A click to each quarter, or to each group of eighths: two in
  6/8, four in 12/8, three in 3+3+2/8 as the score divides it (5/8 is 3+2 and 7/8 is 2+2+3
  where it doesn't say). Uneven groups can only be counted by what is between them, so there
  the other eighths click too, faintly. The count-in has the meter and tempo of the bar it
  leads to. A pickup is the end of a bar: the count-in is what comes before it, and a bar more
  where that is less than half a bar. A loop that starts inside a bar is counted in as a pickup is.
- **A loop cut inside a bar goes around in whole bars**, and so does one that begins with the piece's own
  pickup bar or ends with a short one. The beats it is short of are clicked, and
  counted on the screen, before it starts again: ahead of the count-in the rest of the bar it ended
  in, and without one only those up to its first note. From a pickup to just before the next one
  none are missing, and it goes straight on. Otherwise the pickup would fall on another beat each
  time, which is the one thing about it there is to learn.
- A note counts when it is pressed **within 0.2 s of its moment**, the same as Reading's *on the
  beat*. Notes closer together than 0.4 s share the time between them, or a smear of keys
  would be a run, but none has less than 0.06 s.
- **A note that goes by, or a wrong key, is a slip.** The note turns red with an ✕ on it, and
  its bar gets its mark. A note played up to a second out of its time is one slip in its own
  bar, not a second one where it landed; a wrong key is one where it was played, though the
  next bar may have that note. It counts or it doesn't;
  how early or late it was is an option (below) and marks nothing.
- **Whoever gets lost joins back in anywhere.** What went by is marked once they play on. Who
  stops for good isn't marked for the bars after, and a pass without a single key marks
  nothing and stands still, or a loop would click on in an empty room.
- **A rolled chord is judged by its first note.** The rest have a second and a half, or until
  the next note.
- **A fermata stops the beat until the player goes on.** How long to hold it is the one thing about it
  the score leaves to them, and a beat running on would mark the bars after it for playing it right.
  The clicks stop with the last note before it is over and the band goes to the next one, which
  is on time whenever it comes, and the beat goes on from there.
  - It may come before the hold is over as written, but not before what is held has been played. Any
    other key is a slip, as elsewhere.
  - Fermatas that sound together are one, over with the first of them. The left hand often has the
    longer note, under a pickup that already goes on. So are one over a note and one over the rest
    after it, as a single key goes on from both.
  - Where the app has the next note, or a loop is over, nobody is there to end it, so it lasts
    **twice as long** as written and the beat goes on by itself. *Listen* holds all of them so.
  - One over a rest is held too. Where a rest comes after one, the next note still ends it.
- **What is heard is the clock.** Clicks and the app's hand are set ahead on the audio clock,
  and a page that stops drawing for a moment doesn't stop them. Keys are compared with the
  sound coming out of the speaker, which may be a fifth of a second later over Bluetooth. A
  computer that slept, sound that stopped or a keyboard unplugged stands still again in the
  same bar, with nothing marked.

How long notes are held isn't judged here either.

**Four options in time**, off at first and remembered per piece. They take effect at once,
without stopping the music.

- **Speed climbs.** In a loop, three clean passes in a row make it 5% faster, up to 100%. The
  speed it has climbed to belongs to that loop and **is not saved**: other bars, the other hand,
  or the piece opened tomorrow start at the speed picked, which is the one the player chose
  cold. Changing the speed by hand goes on from the one shown, and that is a choice. A loop the
  map suggested is over at full speed and three clean passes there, not when its marks are
  gone: who turns this on wants the bars up to speed. That can be many passes, so each
  count-in says how far along it is (*65% · 2 of 3 clean*), and **End** leaves with the marks
  that are gone already gone. The faster count-in is on
  the beat too, without its first click: the next speed isn't known before the last note.
- **Loop without count-in.** The first bar follows the last one on the beat, for who wants to
  play the loop as music and not wait a bar each time round. It is offered only in a loop.
  - It is still counted in when it **starts**, when it **counts back in** after a stall, and when
    **Speed climbs** has made it faster: a new tempo has to be heard before it can be played.
  - The loop's last note and its first are neighbors like any two: the time between them is
    shared, and a first note a little early is the new pass's, not a wrong key in the last bar. A last
    note that comes late is one slip, in its own bar.
  - What the count-in gave time for goes with it: the ◂ ▸ of the last notes are soon gone, and
    how far along a climbing loop is isn't said until it is faster.
- **Early and late.** A ◂ or a ▸ under a note says that it was rushed or dragged, from 0.06 s
  off; closer says nothing. A chord goes by its worst note and a rolled one by its first. It
  **never marks a bar**. In a loop the signs stay while the next pass is counted in, which is
  when there is time to look.
- **Wait when I stall.** A whole bar gone by without a key stops the music, and it counts back
  in from that bar. A bar with some of its notes missed, or only wrong ones, is no stall, and neither is
  a part of a bar, a pickup or the end of a cut loop, which may be a single note. The
  bar isn't marked, since it is about to be played; what was missed before it is, once the
  player goes on. It counts back in **once**. Who isn't there for that has left, and it stands
  still for a key.

**Repeats** is a switch beside the bars, there only for a score that has a repeat, for either
pace, and off at first. On, the piece is played as written: repeats, their endings, D.C. and
D.S. *Listen* does the same.

- **A loop ignores it**, and so the switch isn't there in one: what is looped is a stretch of the
  page.
- **The map keeps one cell to a written bar.** A bar that comes twice in a pass was still played
  in one pass: slips of both times add up in its mark, and it is one clean pass of the three
  that clear it, if it was clean each time.
- Going back **starts the page afresh** from there: what lies ahead turns black again, a first
  ending passed over too. Beside the bar's number it says which time it is.
- **The bars to come are shown early** where the music goes to a line that is out of sight: a
  small card with the next bar, or two, drawn as on the page. A page that only turns when they
  are due can't be read ahead, at just the moment that is hard. It is there from the bar before
  the jump, in the room above or below the line being played and never over it, and stays for
  the first bar after, while the page moves and the eye goes back to it. The page itself isn't
  scrolled early, since that would move the notes being played. A loop that waits has it at its
  end too, for who goes straight on, and so has one in time without a count-in; with one, that is
  there to look at the first line.
- Back in a bar, the tempo is what it was there. After an ending it goes on as it was, whatever
  the ending passed over did, unless it has a tempo mark of its own, though it be the same as the
  bar's above it. A repeated pickup is the end of its bar each time.

It is played out into a longer piece without repeats (`practice/pieces/repeats.ts`), so nothing
that follows, times or counts knows about them; only the page and the marks go back to the
written bars. A file that asks for a bar without end is played without its repeats.

**Marks.** A slip marks its bar with a small ✕ over it, there for the next time too. **Three
clean passes in a row** clear it, in a loop or in the whole piece; a slip starts the count
again. A bar has one mark, whichever hand or pace it was played with, since a wrong key can't
be tied to a hand. Its count is of spots that went wrong, however many wrong keys each took,
as in Reading. Bars not played yet are told apart from clean ones: half a piece played isn't
half a piece wrong. A bar left half way is no clean pass, and neither is one that a loop has only
a part of: a slip there marks it, but it takes the whole bar to clear it.

**Trouble notes** is a switch beside the pace, for either one, off at first and remembered per piece. A
bar's ✕ is the same after one slip as after ten and doesn't say where in the bar it was; this shows which
notes go wrong **often**.

- A note has a red patch behind it once it has gone wrong **three times**, darker and a little larger from
  **six**. **Three times right in a row** clears it, as with a bar. One slip is no habit, and a page with
  a patch for each would show nothing.
- **What counts** is a note left out, and a wrong key for the written note nearest to it, which is a guess
  but mostly the right one. It is one slip a pass, however many wrong keys it took, also for a key two voices
  share and for a note of a repeated bar that goes wrong both times. A note has one count,
  whatever pace it was played at.
- **It counts while it is off** too, so turning it on shows something at once. It touches neither the marks nor what the map
  suggests.
- The patches are only on what the player has to play: the hand in play, as far as the
  keyboard goes. Under the blue band they have an edge, since the
  blue takes the red out of them.
- A note is known as by a finger number (below), so its count goes along into a new file of the same name.

**Finger numbers** are put in by the player, at the notes of the score. A fingering for a hard bar is
worked out at the piano, and has to be kept where it is read.

- **Tapping a note** puts an orange ring on it, and the keyboard at the foot makes room for **1 to
  5**, ✕, ◂ ▸ and *Done*, with the note's name over them. A number is saved at once and the ring goes
  on to the **same hand's next note**, a chord's from the lowest up, so a run is a tap to a note. It passes
  over grace notes and notes only tied over, and ✕ takes a number away.
- **Nothing played counts while it is open**, since the fingering is being tried out. It stands *In
  time* still in the same bar and stops *Listen*. Only *Done*, or a tap on an empty part of the page,
  closes it, and the band is where it was. Choosing a loop, or *End*, does too.
- There is no button for it and no hint. While a loop is picked a tap is for a bar.
- It works without a keyboard connected.
- The page stays where it is, though a number can make a line taller.
- **They are always there**, in either pace, larger than the score library would have them, since they are read
  from a piano bench. The numbers of a hand left out are grey as its notes are; the band, the ends
  of a loop and the card with the bars to come make room for them. A bar that is repeated has them
  once.
- **Numbers in the file** are drawn too. The player's takes the place of the file's at the same note,
  and ✕ hides that one; the file itself is never changed.
- **They outlive the file.** Who writes their own scores exports them again and again, so a new file
  of the same name keeps every number whose note is still there: the same pitch, in the same
  hand, at the same place in its bar. The bars are lined up by their notes first, so one put in or taken out
  loses nothing around it. What is lost is said at the foot until playing starts, and nothing is
  when all are kept. The loop and the marks go by the number of bars, as above.
- Which finger was used can't be told over MIDI, so nothing judges it, and the app suggests none.

**The bar map** comes where other sessions have their Report: after the last bar, and on
**End** if anything was played. It says how many bars are clean and gives no letter. And it
suggests what to do next, which is the point of it: **a loop of the marked bars that sit
together and have the most slips**, four at most, of those the hands in play have notes in.

- **Any piano key starts it**, once all keys have been up, and neither that key nor the rest
  of its chord is the loop's first note. The hands never have to leave the piano.
- When the loop's marks are gone the map comes back by itself, with the next worst bars or
  the whole piece (later where the speed climbs). A loop the player picked goes on until they stop it.
- What is suggested is never saved as the player's choice: *Play it again* goes back to that.

***Listen*** plays the bars being practiced as written, both hands, at the piece's own tempo
whatever the speed picked (80 where the file has none) and the Note volume, until it is over, stopped, or a key goes down. A trill sounds as its plain note.

**The library** is OpenSheetMusicDisplay, for this alone: Reading draws its own pages with
VexFlow (§2), but laying out any score there is takes a program of its own. It is 1.5 MB and
fetched when the tab is opened. What it knows is read out once into a plain list of notes, so
nothing else depends on it.

### 6.10 Smooth changes

Smooth trains getting **from one chord to the nearest inversion of the next**, so the hand
barely moves. It is a chain: the shape just played is where the next change starts, so every
chord is both an answer and the next question.

**What nearest means** (`theory/nearest.ts`). A **shape** is an inversion as one hand plays
it: every note of the chord once, within an octave. The nearest is the one the fingers
travel least to: pair the notes of the two shapes from the bottom up, and add up the
semitones each one moves.

- **A note both chords have stays where it is** because that costs nothing. It is not the
  rule: every inversion can keep it, on one finger or another.
- **Two shapes can be as near**, and either is right. That is anything within 2 semitones of
  the least, all fingers together, which no hand feels. After a whole step or a tritone there
  are nearly always two, one up and one down. Between other triads there is mostly one, and the
  rest are clearly farther.
- **Between chords of three and four notes** one finger's note splits in two, or two join.
- Round the circle of fifths the nearest shapes go root, 2nd inversion, 1st inversion, and
  climb. Holding the hand in place with **two shapes in turn**, as the course's drills do, takes
  the nearest shape and the next nearest alternately. So those drills name the shape they ask;
  the rule alone doesn't produce them.

**What it deals.** The selected preset's **passed** chords (§5.1), set-aside ones left out,
of three or four notes; whatever voicings the preset lists, each chord comes once. A chord not
yet known by name can't be the easy half of the question. It needs three of them, and
otherwise its chip is dimmed and the line under it says why, as for Ear.

- Never the notes already under the hand, so C maj6 isn't followed by A min7.
- **The hand stays where the chain began**, its middle within a fifth: that is the player's
  choice, so it works for either hand and on a short keyboard. The next chords are picked for
  it, whichever of two near shapes the player takes.
- **Every chord keeps coming up.** Left to that pick alone, a few passed chords shrink to the two
  that keep the hand in place, and the others are silently never asked. So a chord without a
  change to it for twice as many changes as there are chords is next.
- **Where a change would lead too far, the chain starts again**: *back to the middle, in the shape
  shown*. That chord is shown on the keyboard and only places the hand, like the first one,
  so it isn't counted, and it still waits for a change to it. It has to be that shape: starting
  again wherever the hand has got to would walk off the keyboard. With three chords it can be one
  prompt in seven, with five or more one in fifty.
- Not on the Scales side, and no *worst chords only*.

**One change.** The first chord may be any shape. It only places the hand, so it isn't
timed, counted or recorded, and there is no *Ready?* panel before it. From then on the card
says *from C maj, in the nearest shape*, and **the keys last played stay marked** on the
keyboard. They are the question; the answer isn't shown, so the staff stays off.

- **Right** is the chord in a nearest shape. With *Allow octave doubling* on, chord notes may
  lie below it, as a left hand's bass does.
- **The notes both chords have may stay down** from one chord to the next, and from one try to
  the next. The others have to come up. Notes only kept down are never judged wrong, however
  many there are.
- **The right chord in a farther shape** is asked again, but isn't called wrong: the pill is
  amber and says a nearer shape is there. It does cost the first try. Letting it pass with a
  remark was turned down: the remark is gone in under a second, and the smooth change is never
  played. It is judged as a stall (§6.2), since a bass may go down before the shape does.
- **A wrong chord** gets the marks it gets by name, and the 3rd miss shows the shape (§6.4).
- **Once shown, the shape counts in any octave**, and the chain goes on from there. The keyboard
  may end before the keys asked for, and nothing says where it does.
- After a pause the hand has left the keys, so the chain starts over.

**Results are kept apart** (§8), as by ear: Home's letters and the rest of Progress are for
chords by name. They are kept per chord **reached**; a record per pair of chords would be
hundreds, each played once. Every grade second counts **double** (§7.5), since the shape has to
be found as well as the chord. Smooth passes and unlocks nothing, and neither adds to nor
breaks the combo streak. Its minutes count toward the daily goal.

### 6.11 Course

The practice side of a piano course the player watches elsewhere. The app knows the lessons'
order, their workbook pages and what each one plays; explaining them is the course's job.
Like Reading it stands beside Chords and Scales: a tab of its own, no preset, unlocking
or combo, and no effect on any chord or scale record. Its minutes count (§7.6).

**The player says how far they are; the app plans the practice.** The first time, a tap on the
last lesson watched sets the **place**, and everything before it counts as watched. After that
the next lesson has a button, *I've watched it*, which can be pressed before the current one
is solid. A place is one spot in the list, not a mark per lesson, so taking a lesson back takes
back the ones after it, and a lesson the app gains later is on the right side of it by itself.
What was played is never thrown away by it. No new lesson starts until its button is pressed.

**The list is sections 1 to 5**: the rhythms and chords, the melodic interludes between them, the
blues, then the inversions, the circle of fifths and the remaining chords.

**Start plays a sitting in three parts**, planned beforehand and shown on Home
(`practice/course/sitting.ts`): **New**, the lesson just watched; **Review**, older ones from
memory; **Play**, a whole progression. It moves on by itself, so the hands can stay on the
piano: a chart counts itself in after a few seconds, and any key does it at once. The keys have
to have been up, and just after the music ends they don't count, since the hands are still in it.
Four bars without a key mean nobody is there: the play counts for nothing, and the chart waits for
a key. That goes for four bars from the start and for the last four of a play. In between a
player may only have lost the place, so it goes on. A bar that asks for nothing isn't one of the
four, since resting there is right. A tune is played to its end even with no key
at all, since it can be listened to on purpose.

It is **as long as the daily goal**, whatever was practiced today already. In the routine it is as
long as the routine gives it, and Play goes on until Next (§6.13). New gets half of it.
When that is up it stops at a bar line, and the lesson stays new and goes on the next time.
New chords stop after the one in hand and go on from there, or a long lesson would begin at
its first chord every day and never end.
Reviews take what is left beside Play, and there is always one when any is due, or a short
goal would never get to them. When Play is over and there is time left, another one follows, on
another lesson. With nothing new the sitting is Review and Play, and Play is on the latest lesson
that isn't solid.

A lesson can also be picked from the list, and there one of its versions: that lesson, then a
progression on it, and no more.

**New, a rhythm: the music never stops** (`practice/course/steps.ts`).

1. The app plays two bars with both hands, on C, with a click. The screen has a row for each
   hand over the counts, and the beat lights up, so it works with the sound off.
2. The player takes the right hand and the app keeps the left.
3. After two clean bars the left hand is the player's too. Playing both from the start goes
   straight there.
4. Two bad bars in a row, and the app takes the left hand back. Two more bad ones with the
   right hand alone make it 5 beats a minute slower, and so does losing the left hand twice
   at one tempo, or a tempo that had got too high would be a trap.
5. Three clean bars with both hands make it 5 faster, up to the rhythm's target. Then the
   chords change, C Am F G, or C F G for a blues. A clean run through all of them with both
   hands, and at least four bars, ends the lesson; a slip, or the left hand taken back,
   starts the run over.

A pattern for the left hand alone, under a tune, has no step 2: after the two bars it is the
player's, and when the app takes it back it is heard again. The keyboard on the screen shows every
key of the bar with the hand that plays it first, and is as wide as the rhythm needs.

**Every change is announced one bar ahead.** A bar's verdict can only fall once its last note
can no longer come, which is in the next bar already. Dropping a hand out from under the player
at that point would cost a bar, so the bar being played finishes as it began, the screen says
what is coming, and that bar counts for neither side.

It starts at 60 beats a minute, and at 40 in 6/8 and 12/8, where a beat is three counts. A
rhythm played before starts 10 below where it had got to.

**New, chords:** each one is shown on the keyboard with a letter for the hand that plays it,
and waits until both hands hold it. Then they go round in a rhythm from an earlier lesson, at its
first tempo: one new thing at a time. A solid rhythm is preferred. Chords that are the same keys
come once, with the names they share under them.

**Shapes** (`practice/course/shapes.ts`). The course calls a triad with its root in the middle
*middle* and one with its root on top *backwards*; the app shows those names, *F (middle)*, and
beside them the usual ones, 2nd and 1st inversion. Only two kinds of lesson ask for a shape, and
there it is the one that counts, with all three notes. Everywhere else in Course any inversion does.

- **Inversions**: every chord in its three shapes. Then a progression on triads in the *nearest*
  shapes (§6.10), beginning with a different one from time to time. Nearest shapes alone
  carry the hand off along the keyboard, so as in Smooth it stays within a fifth of where it began.
- **The circle of fifths**: the course's drills, two shapes in turn. These are the course's own,
  often not the nearest. New is one round of a drill; Play and Review are a drill too, another one
  each time. It has no key, so it is named by the chord it starts from.

The right chord in another shape is said as just that, *another shape*, not as a missed chord.

**Review** is a play from memory, on something else than the lesson was played on last. Two slipped
bars in a row bring the beat grid back, for the rest of it. A bar left to a tune in between
changes nothing, unless a wrong key was in it. What comes when
(`practice/course/reviews.ts`):

- A lesson that isn't solid is due **every day**, and these come up most: two of them to each
  solid one. So a lesson watched before Course was first opened is due at once, and how it is
  played sorts it out. A clean review goes half the way up to the target tempo instead of 5
  beats, since ten plays to find a tempo the hands already know would be ten days.
- A solid one is due **2 days** after it became solid, then after 4, 8 and so on. A slip brings it
  back **tomorrow**, and then after half as long as it had been left alone, so one bad day doesn't
  start a well-known rhythm from the beginning.
- Play on a lesson counts like a review of it. Playing a solid one before it is due doesn't put
  it off any further. One that is further off than it was ever left alone for was played while the
  clock was wrong, and is due.

**Play:** a progression of about 16 bars as a chord chart, without the grid. One bar is counted in,
and then it never stops: a slipped bar gets
a ✕, and the player joins back in anywhere. It ends in a count, *13 of 16 bars clean*. A clean one
is 5 faster the next time, one with less than half its bars clean 5 slower. It draws only on
chords already watched, and always on C Am F G, which every rhythm is learned on. A song is
taken only in its own meter. A lesson the course teaches on one piece is played on that one: the
blues on the 12-bar blues in C and in G, the broken chord ballad round the circle of fifths,
Greensleeves on itself, in three quarters or as six eighths, which are as long. The version in
twelve would change chords inside its bar there, so it takes any other progression. Such a piece
comes in Review too, there being no other, and each of its bars is played once. New chords, and
shapes, go into a rhythm of section 1 that plays chords, never into single notes or a blues. Plain
progressions have no sixths or added notes, so a lesson on those puts its own chords on the same
roots. That is also how keys open up: once B♭m, B and Bm are watched, so are E major and
B minor, and after section 4 every key is. A lesson's own piece stays in the course's keys.

**The change that held you back.** After Play the screen names the change of chords that was landed
badly most often, and how: *The change to F held you back: late 3 of 4 times*
(`practice/course/heldBack.ts`). Landing is each hand's first note of the new chord, and a wrong key
nearer to it than to the note after. A note that leads into the chord from the bar before is the
first of it. **Any key
starts a loop** of the two chords, until three times round are clean in a row, and then the song
comes once more. Two bad rounds in a row make it 5 slower, and four bars without a key lead back to the
song, which waits. A tune may be played over the loop as over the song, in its key. With no change
slipped there is nothing to loop.

**Songs and their tunes.** About every other Play is a song, where one fits. On a traditional one
the app plays the **tune** while the player plays the chords, like backing a singer. It follows the
clock and goes on through slips, so the ear hears where to join back in. The *Tune* switch is on at
first and remembered. A song whose tune isn't certain has none, and a plain progression never
gets a made-up one.

**The player's own progressions** (§6.5) are among the songs, bar for bar as they were written and in
their own key, or in the first key whose chords have all been watched. Two chords in a bar stay
together, so such a song is only played in rhythms that can change there. A bass of its
own is played once slash chords have been watched, and until then the root. A lesson with a piece of
the course's own keeps to that one.

**What counts as right** (`practice/course/judge.ts`).

- A bar is **clean** when every note was there and in time, with no wrong key and no extra one.
  A chord tone doubled where the chord is played isn't wrong; a chord on a beat that has none is.
- The right hand's chord counts in **any inversion, with or without its root**, since the left
  hand has it: a C7 is B♭ E G over a C. Over another bass the root is needed. The Chords side
  wants every tone (§6.3), which is why Course has a judge of its own.
- **9, 11 and sus** are played as the course teaches them: the major chord two keys below the root,
  over the root. C9, C11 and Csus4 are all B♭ over C. That shape is right for each of them, and so is
  the full chord. A **diminished** chord is right as its three notes or as the four-note shape it lies
  in, of which there are only three. Both are Course's own rules; the Chords side still
  wants the chord it names.
- The left hand's note counts in **any octave** below the right hand.
- A **split chord** is the lowest note of the shape in hand and then the rest of it. After the
  whole chord it has to be that chord's lowest note; otherwise any inversion may begin. Where a
  shape is asked for, that says which note is the lowest.
- **MIDI doesn't say which hand pressed a key**, so notes are judged by pitch and time alone. A
  chord that fits one hand and lacks its root without its lowest note is a right hand with no
  left, not the other way round. So C E G close above a B is C/B, with both hands.
- Pedal and note lengths aren't judged.
- In a free rhythm (the static broken chord) only the chord and its bass are asked for, and
  any other note of the chord is welcome.
- **Single notes** are the ones named, in any octave, so a short keyboard is enough. Two at
  once in the left hand are both needed, within an octave and with the root at the bottom, or a
  note of the other hand could pass for one of them. A shape the course writes out (Blues
  Brothers) isn't right turned round.
- **Where a hand is left to a tune**, any note of the key is welcome at any time, in minor both
  sixths and both sevenths, and the chord's own. What is asked for still has to come. A bar
  that asks for nothing counts only when a wrong key was in it, and what is only suggested to the
  left hand there is never late. The app can't tell whose note it heard, so a note of the
  tune can stand in for the left hand's own if it falls right on it.
- What leads into the first bar falls in the bar that counts in. It may be played and costs
  nothing.

**In time is within 0.2 s**, as in Reading, and less where notes come fast: 45% of the way to
the next moment, so no key is on time for two. A little further off it is *early* or *late*,
and beyond that missed. A key between two beats is late for the first if that one is still
waiting for it, and a very late one costs its own bar, not the next. A rolled chord has half a
second. All of it is in `practice/course/timing.ts`, to be tuned by playing. On time, early,
late and missed differ in shape as well as color, and the last bar's slips are put in words.

**Sound and judging share one clock** (`audio/playClock.ts`), because a player follows what they
hear. Sounds are scheduled ahead on the audio device's own time, so a slow frame can't make a
beat uneven, and a key's own time stamp is compared with what was *coming out of the speakers*
just then. That is some tens of milliseconds behind what the device was given, and a few
hundred over Bluetooth, which would otherwise make everyone late. Without sound the page's clock carries on alone. After a
gap, such as a computer that slept, the music starts over from its count, and the time away is
no part of the sitting. A hidden page is silent at once.

**Solid** is a whole progression with 9 of 10 bars clean at the target tempo, on **two
different days**, since one good day can be luck. It counts for the lesson and for the rhythm it
was played in. Another version of a rhythm has a tempo of its own and says nothing about the
lesson.

### 6.12 Theory

Short quizzes for a few spare minutes with only a phone: something is shown on a staff, and the
player taps its name. It is the one part of this side that isn't played, so it needs no MIDI,
never asks for it, and works on an iPhone. Like Reading it stands beside Chords and Scales: a tab
of its own, no preset or combo, and no effect on any chord or scale record. What it
asks is data (`practice/quiz`), a list per topic, and everything below is the same for each.

**Key signatures** is the first topic: the 15 that are written, each asked for its major and
its minor key. A signature has two names, so the question says which.

**A tap on the topic starts 20 questions.** No sheet, as there is nothing to pick. Nothing counts
down: this is about knowing, and a clock would have people guess.

- **The pad never changes.** Seven letters across, sharps above and flats below, so the thumb
  learns the places. Answers not open yet are dimmed. Every open letter is lit whether the major or the
  minor key is asked, since with one minor key open, lighting only that one would answer.
- **Right** goes on by itself. **Wrong** waits, with the right answer and the rule that finds it
  (*Flats: the one before the last names the key*). The rule is the point: a miss that only said
  no would teach nothing.
- After either the key's home chord sounds, at the Note volume (DESIGN.md §2).

**Answers open as others pass**, like chords (§5.1), but faster. Three not yet passed are open at
a time. **Three right in a row** passes one, and the next opens at once, in the middle of the run.
Much of a topic may be known already, and that has to go by quickly: someone who knows every key
has them all open in about eight runs. A pass is kept, and a slip later shows in the grade alone.
The common keys come first, major and then minor up to four sharps or flats, then the rest.

**A new answer is shown once before it is asked**, with its name and rule, so no first question is a
guess. Answers still being learned come up most, then passed ones that went wrong lately, and
never the same one twice running, a new answer shown in between or not.

**The Report** has the score, what opened, the two answers taken for each other most, and the
grade of every open answer. Quitting early keeps what was answered. An answer's **grade** is how many of its
last ten were right, from five on: S for all, A from 90%, B from 80%, C from 70%, D from 60%. Speed
has no part in it. The topic's own, on its card, is the average over its open answers.

**Minutes** count toward the goal (§7.6), from tap to tap.

### 6.13 The practice routine

One Start for a whole session. Sitting down used to begin with choosing: which tab, which mode,
how long. Each choice is small, and together they are a reason not to start. So the player says
once **what they are working on**, and the app puts a session together around it
(`practice/routine.ts`).

**Terms.** The **goal** is what the player is working on: the course, or one of their pieces. A
**session** is **Short** or **Normal**. It holds one or more **things**, each played on the screens
of its own mode for a planned number of minutes.

| | Easy start | The goal | Your pick |
|---|---|---|---|
| **Short**, 10 min | | 10 | |
| **Normal**, 20 min | 5 | 10 | 5 |

The lengths are fixed, with no setting. They are a choice and not a finding: nothing studied says 5
and 10. Normal is picked every time Home opens, so that one short day doesn't make the next one
short.

- **The goal.** The course is a sitting (§6.11) planned for these minutes, not for the daily goal.
  A piece begins with its marked bars as a loop, the worst first, and is the whole piece when none
  is marked (§6.9). It waits at its first note.
- **The easy start** is something already known, to get going on: **known chords** (§5.3),
  **Reading** (§6.8), **known scales** (§5.3), **songs by ear** (§6.7), taking turns in that order.
  What isn't set up is left out: a kind with nothing passed, or Reading without a level. Songs by
  ear needs nothing, so there is always one. The turn moves on by session and not by day, so a
  missed day skips nobody. It is taken once a key was played in it, or Next passed it over: a session
  opened by mistake costs no turn.
- **Your pick** says *Just play. Anything counts.* and nothing else. It judges nothing and keeps only the
  minutes. It is what the app would never plan: playing for its own sake.

**Today**, the card on Home (§7.1), has the goal, how far it is, and the first thing with its minutes
and **why it was picked**: *6 bars slipped, the worst first*, *New lesson*, *You have passed 24 chords*. The
reason says only what is saved, never a guess about the player. The others are named in one line.
A list of everything to come would be one more thing to weigh up.

**The goal is asked for on the card itself**, and *Not now* folds the question to one line. There
is no switch in Settings to look for. A piece can be added, and the lesson reached in the course
picked, right there. A goal is never taken away for being reached: with every bar clean the card says so
beside **Change**, and what comes next is the player's to say. Only a piece that was removed is asked
about again.

**A bar on top** of every thing says which one it is and how far the **whole session** is, *Normal, 2 of
3* and *8 of 20 min*, and has **Next**. Along its foot is a stretch for each thing, as long as its share, which
fills as it is played. When a thing's minutes are up it gets a tick, and Next stands out and names what
follows: in words, never by color alone (§6.4).

- **Minutes past a thing's plan count toward the session.** Up to 1.30.0 the bar counted only the thing
  that was on, so 25 minutes on the goal left *0 of 5 min* still to play, and a session planned for 20
  was not done after 40.
- **When the session's minutes are up** it says *✓ 20 min done* and has **Finish**, whichever thing is on.
  Finish shows that one's usual end and then goes Home. Next is still beside it, for who wants the rest.
- **No other count of minutes stands under it.** The Stage's own bar and the day's goal, and
  Reading's pages, are left out in a session.

- **Nothing ends by itself.** Being cut off in the middle of a good run is worse than two minutes too
  many, and so the bar only tells.
- **No key on the piano means Next.** Every one of them is music, and one played at the wrong moment
  would end the thing.
- **Minutes are active minutes** (§7.6): thinking at the music stand is part of it, the phone isn't.
- **Next ends the thing and shows its usual end**, the Report, the bar map or Course's last chart, with
  the bar still there. Next there goes on. With nothing played there is no end to show, and it goes straight on.
  Two presses, because a result nobody sees is no result. It works before the time is up.
- **The next thing waits** until the player starts it. Most modes do that by themselves. Course's music
  would begin under hands still on the phone, so after another thing it waits for a key.
- The last thing has only **Finish**: its usual end with *Session done, 21 min* in the
  bar, then Home. Your pick has no end of its own, so that line stands alone.
- **End, then Home, leaves the session**, as it leaves the mode, and nothing asks whether it is meant.
  The minutes are kept. There is no going on with it later: a new session is one press away.

**It borrows the modes and changes nothing of theirs.** Reading's own length, the preset, mode and side
on Home, the chords picked for Learn and the session length are as they were.
Inside a session the Stage's label opens no sheet
(§7.2), since the session has decided that. Course still goes from chart to chart by itself.

It needs Web MIDI, so without it there is no card. Theory and Melodies aren't in it.

---

## 7. UI / Screens

The app runs as explicit **sessions**: Home is the entry screen, a session sheet
configures preset/mode/length, the Stage runs the session, and a full-screen
Report ends it.

```
Home ──(Start / session sheet §7.2)──▶ Stage ──(length reached or End)──▶ Report
 ├──(Show what I know §5.5)──▶ its result ──▶ Free practice / Home
 ├──▶ Presets §7.7 ──▶ a preset's page / the maker  Report ──▶ Go again / Home
 ├──▶ Progress ──▶ Chord stats
 └──▶ Settings
```

The modes differ at a couple of dozen small decision points — whether a rep
moves the unlock queue (§5.1), which stats it lands in, whether the ✔ pill may
announce a pass (§7.3). Those differences are carried as **data**: one row per
mode in `MODE_POLICY` (`src/practice/session.ts`), read by both the store and the
screens, rather than restated as a condition at each point. Choosing which engine
drives a session — Song's clock (§6.5) beside the self-paced attempt machine
(§6.2) — is not among them; that is a fork, not a trait, and it names Song
outright. The same holds for scale runs (§6.6) and chords by ear (§6.7): which machine
judges a prompt follows from the prompt, not from the mode. So does what answers a smooth
change (§6.10), which the attempt machine judges like any chord.

**Reading** runs the same way from its own card, with a Stage and Report of its own (§6.8):
no sheet, mode or preset. **Pieces** has a Stage, and the bar map for a Report (§6.9);
**Course** has a Stage alone (§6.11), and **Theory** a Stage and a Report in a phone's width
(§6.12). The **routine** (§6.13) leads through several of these, each on its own screens under a
bar that takes a line at the top. The rest of this section is about Chords and Scales.

**Two sides.** The app is split at the top into **Chords** and **Scales** by a switch
on Home (§7.1). Every screen below that shows a pool, a preset, a mode or a record
shows the switched-to side's: the other kind is not hidden behind a tab on each
screen but absent. Merging them — one preset picker with two groups, a kind tab on
Progress — was tried in design and read as confusing: a
kind question asked on every screen instead of once. Shared across both sides are
only the things that are about *time*, not kind — the daily goal, the streak, the
goal calendar, and the routine (§6.13), which picks the kind itself — and Settings. On the Scales side the UI says *scale* wherever it
says *chord*.

**Visual language** (reference mock: `doc/Prototype.dc.html`): dark navy surface,
green primary action color, cards and buttons as chunky 2px-bordered rounded
panels with a hard offset shadow, display typeface Bricolage Grotesque —
**self-hosted** (the app is client-side; no runtime font CDN). Feedback still
never relies on color alone (§6.4).

### 7.1 Home

The entry screen — the app boots here, not into practice. The no-device gate
(§6.1) doesn't block Home/Progress/Settings; it appears when a session starts.

- **The frame is the app's** (DESIGN.md §2): the top bar, the goal card with the streak
  and the last 14 days, and the **Chords | Scales | Reading | Course | Pieces | Melodies |
  Theory** switch, in two rows on a phone. The switch's
  Chords and Scales are this side's: persisted, so Home reopens on the one last used,
  and each remembers **its own active preset**, so switching is never a preset change
  in disguise. It lives on Home only: a session runs on one side, the sheet stays on
  it, and changing side means going back Home.
- **Today** (§6.13) stands between the goal card and the switch, the same on every tab: what the
  player is working on with **Change**, Short | Normal, the first thing with why it was picked, and
  **Start**. Without a goal it asks for one, and *Not now* folds it to a line. With MIDI but no
  keyboard, Start says what is missing. In a browser without Web MIDI it isn't there.
- **Continue card** (primary): the active preset's name with **Change**, which opens
  the Presets page (§7.7); unlock progress —
  `N/total chords unlocked`, a bar, and what the next unlock waits on —
  `pass 1 more to unlock the next`: one pass in the steady state, more while
  items opened by hand crowd the learning window (§5.1);
  an **In play** chip row — every unlocked chord with its letter grade (chord
  score §5 → S–F, or `pending` where the evidence floor hasn't been reached, §7.5),
  folded over the active preset's own combos only — the pass's figure (§5.1), so
  a voicing drilled in another preset, or one whose rule was deleted, doesn't
  color it — not-yet-passed chords tagged *new* instead of lettered at all, played or not —
  an item is new until it passes, so the unlock story has two states rather than
  three (a *new* / *learning* split by first rep was tried in 10.5.0 and read as
  one distinction too many) — chords
  set aside by hand dimmed beside them (§5.2), plus one
  `🔒 N locked` chip. The row is only read: *All chords →* beside it, and the 🔒 chip, open the
  preset's own page (§7.7), which has every chord in order and the §5.2 controls.
  With a chord hand named (§3.3) the row is headed by it (*In play* `LH`), since its letters
  are then that hand's: a passed chord that hand hasn't played shows none. While one graded before does, a
  line under the row says so, and that what was passed and graded before is kept: on the first
  pick every letter goes at once, which reads as progress lost. Where no chord of the preset
  is asked of a hand, neither shows.
  *Show what I know* (§5.5) is a small button beside it, and on a preset with no progress a
  line of its own above the row instead.
  Then the **mode selector** (Learn /
  Free / Song / Ear / Songs by ear / Smooth — the Scales side has only the first two, as the
  others are about chords, §6.5, §6.7, §6.10)
  — configuration only, like everything else outside a session
  (§7.2) — and beside it **Options**, which opens the session sheet and says the length that is
  set. With Song selected, a line under it says what will play, since a real
  progression has nothing to do with the preset above: *I V vi IV in C major · on to G
  major after 4 times round*; with Songs by ear, their key, their chords and what comes
  next. Then the **Start** button,
  labeled per mode. Known chords and scales are not among the modes: they ignore the preset
  (§5.3), and a chip beside it read as though the preset governed them.
- **Reading** has one card instead of the ones below: the level with a sample of it and
  **Change**, how many new pages (3/5/10/∞, default 5), the four switches, and **Start**. Before
  a level is picked, *Find my level* and the picker stand there instead (§6.8). Under it is
  Reading's own **Progress**.
- **Course** has a card with today's three parts, how long they take and **Start**, and under it the
  lessons in the
  course's order, each with its workbook page and how it stands: *solid*, *learning*, *you are
  here* or *not yet*, and whether it is *due*. The next one has *I've watched it*. A tap on a lesson opens it: its
  versions, how close it is to solid or when it comes back, *Practice this*, and the way to take it back. Before there
  is a place, the list alone is shown and a tap sets it (§6.11). It opens without MIDI; playing
  says what is missing.
- **Pieces** lists the player's pieces (§6.9): the one played last on top with **Continue**,
  the others below with **Open**, and behind ⋯ on each **Remove**, which asks first. Once
  played, each shows its bar map in small and how many bars are clean. **Add a
  piece** picks a file, as does dropping one anywhere on the page, and its score opens
  straight away. No sheet and no length: a piece is as long as it is.
- **Theory** has a card per topic (§6.12): how many of its answers are open, and its grade. A tap
  starts a run. It asks for no keyboard, and the top bar shows no device.
- **Progress button**: opens Progress (§7.5); shows this week's first-try
  accuracy on the switched-to side with a delta vs the prior week — per side,
  because a combined figure would move with how much of each kind a week
  happened to hold.

### 7.2 Session sheet & length

A session runs **only between Start and its end** (the length, the End button,
or the gate's way back). Outside one — on Home, or in the sheet — the mode and
preset controls are pure configuration: nothing is dealt, judged, recorded or
counted, and Song's clock stays silent until the Stage opens.

A modal sheet — opened from Home and from the Stage's session label — holding
everything that defines a session. Opened over a running session it **pauses**
it, and its picks are a draft: **Start** applies them to a new session, while
closing (✕ / Escape / backdrop) resumes the paused session unchanged, at its own
count. Song's settings (the progression, its key, tempo and the rest) are the exception —
persisted preferences that apply from the next beat or progression (§7.3), not
session config, so they take effect as they're set.

- **Preset**: its name, which puts the Presets page's list (§7.7) in the sheet's place to
  pick from — the switched-to side's presets only (§7.1). *Diatonic triads in a key* has its key
  beside it; a custom one in a key keeps its own. Under a drafted preset with no progress yet,
  *Show what I know* (§5.5)
  starts on that preset, in place of a session.
- **Mode**: Learn / Free / Song / Ear / Songs by ear / Smooth, segmented (only the first two on the
  Scales side). Known chords and scales aren't drafted here: they have no preset, and only the
  routine opens them (§6.13), whose sessions open no sheet.
  Each mode's sub-settings
  (§7.3) appear under the row while that mode is selected: Learn's *Chords to
  learn*, Free's *Worst chords only*, Song's *Play* / *Key* / *Move through the
  keys* / *Tempo* / *Show example*, with *Chords per progression* in the key rows' place
  for random chords. Under *Play*, *+ Your own* and *✎ Edit* put the editor for a
  progression of the player's own (§6.5) in the sheet's place, which the drafted picks wait
  behind. Ear and Smooth have none, only their line of what they
  will play (§6.7, §6.10); **Start** is unavailable while they can't run. Songs by ear has
  *Songs with*, a chip per step, saved as it is picked.
  Learn and Free have a *Hand* row (Any / RH / LH / Both, §3.3), with a line on what the
  pick means once it isn't Any, or that the preset's chords take both hands.
  On the Scales side a *Hand* row (RH / LH / Both) and a *Show fingering* toggle
  (§6.6) sit under the mode in every mode — like Song's settings persisted
  preferences, set as they're picked.
- **Chords to learn** (Learn, §5.4): a chip per chord in play in the drafted
  preset, the not-yet-passed ones pre-ticked and tagged *new* as on
  Home's In play row (§7.1), with a line saying what the loop
  will deal — how many chords must reach D, and which passed chords come along
  to make three. Read of the *drafted* preset like *Worst chords only*, and reset
  to that preset's default when the preset or key changes: the keys name chords in
  a pool that is no longer the one being configured. **Start** is unavailable with
  none ticked.
- **Length**: a **unit** — prompts or minutes — and a value: **10 / 20 / 40 / ∞
  prompts** (default 20) or **5 / 10 / 15 / ∞ minutes**; session-only, resets on
  reload. A unit switch rather than one long row of chips: the two answer
  different questions ("give me 20 reps" / "give me 10 minutes") and mixing them
  reads as neither. Switching unit keeps ∞ but not a number — 20 prompts is not
  20 minutes. Minutes count **active** time (§7.6), so a session can't run out
  while nobody is playing, and a length is only ever checked between prompts, so
  it never cuts a rep off mid-attempt. Songs by ear counts chords and plays the song out.
  Applies to free practice, both modes by ear and Smooth, which
  show the count on the Stage (§7.3); it is hidden in Song, which runs until
  ended, and in Learn, which runs until its set is rehearsed (§5.4). In the routine it is set
  aside, since Next ends a thing there (§6.13). The minute
  option restores what the Draft-v5 timer offered, now beside the prompt count
  rather than instead of it.

Reaching the length — or the Stage's **End** button, any
mode, any time — ends
the session and shows the Report (§7.4); ending with zero prompts played
returns Home instead. Leaving the Stage without ending it (the sheet, the
no-device gate §6.1) only pauses: the session keeps its count, tallies and
recorded prompts, and returning resumes it with a freshly dealt prompt (Song
counts a new progression in).

### 7.3 Stage (the in-session screen)

```
┌─────────────────────────────────────────────────────┐
│ [Seventh chords · ▶ Free ▾]      ▓▓▓░░ 12/20  [End] │ ← session label opens the
├─────────────────────────────────────────────────────┤   sheet; center varies by mode
│    D min7 — 2nd inv     (G maj)  (A min)            │ ← prompt + next 2 inline
│    𝄞 (grand staff, if staff setting on)             │
│              [ ✔ Correct! 1.2s ]                   │ ← feedback pill
├─────────────────────────────────────────────────────┤
│  🎹 on-screen keyboard (~3 octaves)                 │ ← live held keys; overlays
└─────────────────────────────────────────────────────┘   escalate per §6.4
```

- **Ready gate** (free practice, an easy start, and Ear): the Stage opens on a **Ready?** panel instead
  of a prompt — the first chord is dealt by a tap on the panel or by any note
  played, and only then does its time-to-correct clock start (§6.2). Otherwise
  the walk-up to the keyboard lands in the first sample, dragging the combo's
  grade — and with it the §5.1 pass — for no musical reason. It gates the *first* prompt
  of every Stage entry, a resume (the sheet, the §6.1 gate) included, and any
  pool change arriving while it's still up leaves it up. While the session is paused
  (the sheet is open over it) nothing answers the gate and no setting raises it: the
  first prompt waits for the sheet to close. Learn is stats-neutral
  (§5) and Song counts itself in (§6.5), so neither gates. The on-screen
  keyboard stays live behind the panel for warming up.
  - **By ear** the panel names the session's chord types and plays each once, lighting the
    one that sounds (§6.7), then waits in silence. They are on the bass note most of them
    share in the session; a type never dealt on it is moved there. The same note or tap
    that starts the session stops them, so nobody has to sit through it, and every Stage entry
    plays them again.
  - **Watch for**: with wrong notes that keep coming back (§6.4) among what the session can
    deal, the panel names up to three (*C maj: E, not E♭*). It is the one moment ahead of the
    mistake with no clock running.
- **Top bar, per mode**: the session label (preset + mode) opening the sheet —
  in the routine it is plain text, and an easy start, which has no preset, names its pool
  instead: `Known chords` —
  an
  **End** button, and in the center — the practice modes: a progress bar
  with `done / length`, or `⏱ 3 / 10 min` when the length is timed; ∞ keeps the count but has no length to fill, so its bar and
  readout track **today's goal minutes** instead (`🔥 6 / 10 min`, then
  `🔥 Streak safe` — §7.6), the only thing still pacing an endless session. It
  advances as active time flushes, so it moves only while playing. A counted
  length ticks on each rep's ✔ (§6.2). **Learn** fills
  the same bar with its set instead (`✓ 1 / 3 rehearsed`, §5.4) — the thing that
  actually ends it — beside a chip per selected chord, ticked as it comes up, and
  a compact `🔓 N/total` unlock count; Song: key (of a real progression), tempo
  and `loop 2 / 4` chips, with the progression's name in the preset's place (the length doesn't apply). The old
  always-visible unlock chip is gone — Home's In play row carries the per-chord
  breakdown — but the transient unlock **toast** ("🔓 New chords unlocked:
  A, E") still fires at the mid-session unlock moment — the ✔ that earned it —
  adding `· from next session` while unlocks are held (§5.1) so the player isn't
  left waiting for them.
- **Grade-up notice**: a combo's grade rides a *recent* window (§5), so it can
  climb mid-session; when it does, a line under the feedback pill says so
  ("📈 C maj grade up: D → C"), rather than leaving the news for the player's
  next visit to the chord stats page (§7.5). It belongs to the rep that earned
  it, so it is decided on the same judgment edge as the `passed` callout and
  lasts exactly as long as that rep's ✔ flash — a toast on a window of its own
  arrived after the prompt it was about had already gone. The **`★ passed`**
  callout (§5.1) shares this line rather than the pill above it: both are the
  same news at two scales — this combo climbed a letter, this chord is no longer
  failing — and they almost always land on the same rep, so splitting them left
  one grade announcement above the reaction time and one below it. Both grades must rest
  on at least the most-improved evidence floor (§7.5's 5 attempts) — below that
  a letter swings on one rep and the notice would be noise. Each letter is news
  **once per session per combo**: a moving window means a combo hovering on a
  cut point re-crosses it every few reps, and B → A → B → A would announce the
  same A over and over. The repeat is silent; the next *new* letter (the S after
  it) still fires. Practice only: Learn's letters are session-local (§5.4), so a
  climb there would announce something no record will hold, and Song's bar
  chips already report themselves. Learn has its own callout on the same line —
  **`✓ rehearsed`**, when a rep takes a selected chord to the pass bar (§5.4) —
  worded apart from `★ passed` because it is a different claim: nothing was
  unlocked by it.
- **Session modes**:
  - **Learn**: the prompt's `example` voicing is shown from the start — highlighted on
    the on-screen keyboard, and drawn on the grand staff when the staff setting is on
    (§3.4) — for the user to copy (any voicing satisfying the rule still counts).
    Attempts are excluded from stats and weighting (§5); active minutes still
    count toward the daily goal. It runs as a loop over a chosen set of chords
    and ends when each has reached D on the session's own reps (§5.4), so it has
    no length; its one setting (in the session sheet, §7.2) is that set:
    - **Chords to learn**: which of the preset's in-play chords this loop is
      for, defaulting to the ones not yet passed (§5.4).
  - **Known chords, known scales** (an easy start, §5.3): free practice's screen exactly —
    voicing hidden, staff per its setting, stats recorded — over the cross-preset passed pool,
    under the routine's bar (§6.13).
  - **Free** (default): the voicing is hidden from the keyboard — recall from the
    name, keyboard hints escalate per §6.4 — but the grand staff (if its setting is on)
    is visible from the first prompt, independent of misses. Runs to the session
    length (§7.2). Free-practice setting (in the session sheet):
    - **Worst chords only**: drills the selected preset's worst combos and its
      not-yet-passed chords (§5). Off and unavailable when that pool comes out
      empty — everything unlocked is passed with nothing ever missed, so the
      toggle would only fall back to the whole pool. Availability is read from
      the persisted records for the preset *currently drafted in the sheet*, so
      it holds on a fresh load, before a session has generated anything.
  - **Song**: a looped progression against a metronome —
    clock-paced judging per §6.5. For random chords the preset picker (and, for the
    diatonic preset, its key picker) works exactly as in the other modes; switching
    mid-song rebuilds the progression with a fresh count-in.
    Song-mode settings (in the session sheet):
    - **Play**: *Random chords*, or a real progression from the list, major and minor
      apart (default I V vi IV), the player's own first.
    - **Key** and **Move through the keys** (default on), for a real progression.
    - **Tempo**: BPM, default 60, range 40–140 — ± in 5 bpm steps or typed in
      directly (committed on blur).
    - **Chords per progression**: 2 / 3 / 4 (default 4), for random chords.
    - **Show example**: default on — each bar's example voicing overlaid on the
      keyboard, Learn-style (§6.5).

    Display: the upcoming-preview chip row becomes the **progression display** — the
    whole progression as chips (`C — G — Am — F`) with Roman numerals underneath
    (`I — V — vi — IV`) when the key is known (a real progression, or a diatonic pool;
    other pools show no numerals), four bars to a row when it is longer than four and three rows at
    a time, following the music, the current chord's chip highlighted and pulsing on the beat, and a
    hit/miss icon stamped on each chip as its bar completes. The current chord's name
    stays the large primary prompt as usual. The staff stands beside the chips where
    there is room, so that the keyboard with its example stays on the screen.
  - **Smooth**: free practice's screen with the last shape marked on the keyboard and no
    staff (§6.10). Runs to the session length, like Free.
  - **Ear**: the bass and a hidden type, no staff and nothing upcoming (§6.7). Runs
    to the session length, like Free.
  - **Songs by ear**: the key, what is known of the chord being looked for (*?*, *C ?*), and the
    song as four chips that fill in with numeral and name (§6.7). No staff.
- **Prompt area**: chord name large and readable from a distance, size configurable in
  settings (small/medium/large/extra-large, default large); the voicing being drilled
  as a text label (omitted for the `any` rule), led by a **hand** tag (`RH` / `LH`) when the
  chord is asked of one (§3.3), and every label of it elsewhere ends in the hand too ("C maj
  — LH"); the `example` voicing on a grand staff
  (§3.4) whenever the staff setting is on, in either mode — optionally in the chord
  root's key (key signature setting, §3.5) — off by default keeps name+keyboard-only
  practice first-class for users who don't read notation. Beside the name, the
  **next 2** upcoming combos in dealing order (§5) render inline at decreasing
  sizes and muted colors, each labeled like the worst-chords list (name, plus
  voicing unless it's the `any` rule) but with the voicing — or a scale's shape —
  on a smaller line under the name rather than trailing it, so a preview is only
  as wide as its name. On that line each hand, shape and voicing has a **color of
  its own** (`components/tagColors.ts`), so that a change of hand or shape is seen
  coming before it is read; the word stays, as color is never the only sign, and
  green and red stay right and wrong. Song mode's progression display (§6.5)
  keeps a left-to-right row instead, since it reads in time. Both scale with the
  chord-name size setting so they stay readable from the same distance as the name.
- **Scale prompts**: the name large as ever ("E♭ major"), the shape as the text
  label where a chord shows its voicing ("2 octaves ↕", "block"; omitted for
  `up-1`, as `any` is for chords) led by a small *scale* tag and, for a run, a
  **hand** tag (`RH` / `LH`, §3.6) — on that line, not beside the name, so the
  name row stays name + preview and the tags stand alone there for `up-1`. The
  hand tag shows whether or not the fingering does: with both hands dealt it is
  half of what the prompt asks. Under it the **fingering**, the ascending fingers
  of the prompt's hand (§6.6: `1 2 3 1 2 3 4 5` for RH, `5 4 3 2 1 3 2 1` for LH)
  — never judged (§3.6), and absent for `block`, for a type that has none, or with
  *Show fingering* off: one hand's line is the one being played, and the other's would
  only crowd it. Each finger
  sits over the name of the note it plays, spelled by degree as on the staff, and
  every `1` is filled like the keyboard's thumb mark, so the thumb crossings read at
  a glance. The staff, when on, draws the one-octave
  ascending line in the treble clef near middle C, spelled by degree (§3.6). The
  upcoming preview labels scales the same way, and every scale label outside the
  prompt — preview, lists, stats, Report — adds a run's hand after its shape
  ("D major — 2 octaves ↕ · LH", "D major — RH"): unlike the `up-1` shape it is
  never omitted, since the two hands are two different records.
- **Keyboard visual**: shows currently held notes live; in Practice, after misses,
  overlays escalate per the hint stages (§6.4), always color + shape/icon; Learn mode
  overlays the example voicing from the start instead. When a note falls outside the
  drawn ~3-octave range (custom two-hand voicings can place a left-hand note below it,
  §6.3), its whole note set octave-shifts together into view — held + wrong-key marks
  as one shape, the answer overlay as another — so the voicing's shape stays intact; a
  shape wider than the drawn range folds the leftover notes per note. A **scale
  run** never folds — folding would scramble the very order being drilled — so a
  three-octave shape (37 keys) widens the drawn keyboard to fit it instead. A run
  stays drawn in the octave it was **shown** in even when it's played in another:
  its progress and marks, and the held keys, map back into it, so the keyboard
  never jumps mid-rep. Runs also show the run's progress and, in Learn, the next
  key, and a shown run's thumb keys carry a `1` (§6.6).
  On a screen too narrow for it the keys narrow, so that no marked one is ever off the edge.
- **Feedback**: a pill under the prompt — correct flash + reaction time + optional
  chime, auto-advance (default 800 ms). A Practice-mode answer past the **slow
  bar** turns the flash amber and adds a **`· slow`** chip. The bar is not a
  number of its own: it is **D's second (5 s)**, the last one that still grades
  (§7.5) — so one rep earns the chip exactly when a window of such reps would
  grade the combo F on speed alone, and the in-the-moment feedback can't drift
  from the letter it feeds. An answer at or under **A's second (2 s)** is the
  mirror image — the flash turns blue with a **`· fast`** chip, marking the reps
  that hold an A on speed alone. Between the two bars the pill is plain green: a
  perfectly ordinary answer says nothing extra. For a scale both bars — and the
  `10.0s+` ceiling readout — are multiplied by the combo's grade multiplier
  (§3.6), for the reason they are grade seconds in the first place. Both chips follow the number
  displayed, so a slow answer after a retry gets it too
  (time-to-correct includes retries), and past the §6.2 ceiling the pill reads
  `10.0s+` — what was actually recorded. Learn shows the answer from the start
  and Song is clock-paced, so neither grades speed. When a rep takes a chord that
  was still new (§5.1: unlocked, not yet passed) to a passing grade,
  **`★ passed`** joins the grade-up line beneath the pill — the one moment that
  word is news. It is the pass §5.1 records, which lands on the rep's ✔ (§6.2),
  so the flash announcing it is still on screen. Misses are always **visual-only** (§9). There is **no skip**: a prompt
  is left only by answering it or by ending the session. A way out that costs
  nothing is taken on exactly the chords the drill exists for, and the weighting
  (§5) can only work from reps that happened — a skipped chord looks untouched
  rather than hard, so it comes back no more often than any other. A **combo
  streak** (consecutive first-try correct prompts, reset by any miss) rides the
  same flash once it reaches 10 ("🔥 10 combo"). Both edges
  land on the judgment itself: the ✔ counts itself (so the 10th first-try
  correct is the one that says 10), and a miss drops the streak the instant the
  ✘ lands — silently, with no lost-combo callout, and whether or not the prompt
  is later completed. **Switching mode** ends the run too: only
  Practice can break a streak — Learn records no outcome and Song is
  clock-paced — so a detour would otherwise park the count and hand it back
  intact. Session-only —
  not shown elsewhere — but the longest streak ever reached is tracked lifetime
  (§7.5 Progress), **per side**: ten chords in a row and ten scales in a row are
  not the same feat. There is no separate live stats panel — session stats surface in
  the Report.

- **Pieces' Stage** (§6.9) is the score, the bar it has got to, *Start over*, *Listen* and
  **End**, one line with the hands, the bars, the pace to practice and *Trouble notes*, in time with the speed
  and its options beside it, and the on-screen keyboard at the foot, as wide as the piece needs and never
  folded. The score scrolls itself, a line at a time, since a page that moves with every note
  can't be read. In a loop what is outside it is faded, and its ends have handles; with one hand the band is on its
  staff alone. In time a card low on the score says that any key starts, then counts in.
  Nothing of the file's title or composer is drawn, for the height they take.
  No device blocks it (§6.1): the score opens and *Listen* plays, and what playing needs
  stands where the keyboard would. A tapped note has its finger number put in there too, in place of either.

**Show what I know** (§5.5) has a Stage of its own: it waits for the first note, then shows one
name after another, each with a bar that runs out, and the ones got right gather under it. No
staff, which would give the answer, and no upcoming items. Losing the keyboard, or hiding the tab,
ends it on its result, where *Show more* goes on; so does the two minutes running out. The result lists what is
known, what there is to learn now, and leads to free practice.

### 7.4 Report (end of session)

Every session ends here, full-screen (replacing the Draft-v5 summary modal), but for a
piece's (§6.9): with nothing graded there is nothing to report, so its end is the **bar map**,
with the bars to go on with, *Play it again* and **Home**. **End** goes there too, or straight
Home when nothing was played.
Stat definitions carry over unchanged: *accuracy* = prompts answered correctly
on the first attempt ÷ prompts (Learn-mode prompts excluded);
*time-to-correct* = prompt shown → correct match, retries included; Song bars
count as prompts, a hit being a first-try success (§6.5).

- **Reading's Report** keeps the layout: the grade by §6.8's rule over every note of the
  session, then notes right, in rhythm, pace and pages read, the first three against the
  30 days before that had pages at the **same level**; the offer of another level, if any;
  *Hard to read lately* (§6.8); and the goal line. A page left unfinished isn't counted, and
  ending without a finished one goes back Home. *Find my level* ends in the level it found
  instead. What follows is about Chords and Scales.
- **Course has no Report.** Its last screen is the chart that was just played with its slips
  still marked, the count of clean bars, then the change that held it back, or what the count means
  for the next tempo or for solid. Under that are the goal line and *Next*, with what is next, or
  *Once more* when the sitting is over (§6.11). What a review came to is said on the chart after it.
- **Session grade** (S–F): the session's first-try accuracy and average
  time-to-correct fed through the §5 chord-score formula — accuracy scaled by
  the speed ramp — mapped to the same letter thresholds as the chord-stats
  grade, so session and per-chord grades mean the same thing, and a session's
  letter reads on the same round seconds (§7.5). Note the top of the scale is
  literal: an S session is a flawless one averaging under a second. In a scale
  session each prompt's time is divided by its combo's grade multiplier (§3.6)
  before averaging, so a session of mixed shapes grades on the same footing its
  combos do; the *Avg time-to-correct* card still shows plain seconds. Song sessions have no time samples → full speed credit, exactly
  as §5 scores such combos. Learn sessions are stats-neutral (§5): no grade, no
  accuracy/speed cards — just prompts played, active time, and the goal line.
- **Headline**: the line beside the badge follows that letter rather than a
  threshold of its own, so the words and the grade can't disagree — praise at the
  top of the scale ("Flawless session!" for an S), encouragement at the bottom
  ("Tough one — come back at it"). A hollow "Nice session!" over a D is worse than
  nothing, and the weak session is the one that most needs a reason to start
  another. Ungraded sessions (Learn, or nothing recorded) keep their plain line.
- **Stat cards**: session *First-try accuracy* and *Avg time-to-correct*, each
  with a **delta vs the trailing baseline** — the mean over the last **30
  practiced days** (days with ≥ 1 counted prompt, from the daily records,
  excluding today); no baseline data → no delta shown. Plus lifetime **Total
  prompts** and **Total time**, each with this session's increment. Every judged
  prompt ticks the day's count, Song bars included, so a session's increment and
  the lifetime total it sits beside describe the same population. The avg-time
  baseline divides the day's summed time by its **timed** prompts (§8) rather
  than by all of them, so clock-paced bars — which contribute no time — can't
  drag it toward zero; a day of nothing but Song bars counts toward the accuracy
  baseline and sits out the time one. Every session is one kind (§7), and both
  baselines and **Total prompts** are that kind's — a scale session is measured
  against scale days, never against a chord average it could not be compared
  with; **Total time** is shared, like the goal it feeds. An Ear session is likewise
  measured against earlier Ear days alone, and its **Total prompts** are Ear's. The same
  goes for Smooth.
- **Unlock banner**: when the session unlocked chords — names them and shows
  pool progress toward the next unlock (§5.1).
- **Chords passed** this session (§5.1 passes) and **Still shaky** — chords
  missed this session, with miss counts. **Learn shows neither**: it passes
  nothing and records no misses. In their place it lists **Rehearsed** and
  **Still to go** (§5.4) — the second non-empty only when the loop was ended
  part-way — under a line saying that rehearsing is not passing and pointing at
  free practice as where these chords actually unlock. The headline follows the
  same split: `Set rehearsed!` when the loop finished, `Learning paused` when it
  was ended early, since a finished loop and an abandoned one are different news.
- **What you play instead** (§6.4), below them: up to three habits that came up in this
  session, and as *Fixed* the ones it ended. Absent when there is neither.
- **Heard first try** and **Mixed up** take those two places after an **Ear** session, which
  passes nothing and trains the type rather than the chord. The first counts each chord type's
  prompts and first tries over all its bass notes. The second names the three pairs most often
  taken for each other (*min7 ↔ dom7 ×3*), as Melodies draws it, counting both ways round:
  min7 heard as dom7 and dom7 heard as min7 are one thing to learn. Neither is saved: a pair is
  news about this session, and the lasting figure is Progress's.
- After **Songs by ear** the same two are by numeral, and a mix-up keeps its way round (*ii taken
  for IV ×2*), since that says which chord to listen for. *Songs found* stands in for the avg
  time, and a step that opened is named. The delta is against earlier days of songs by ear alone.
- **Landed by key** takes the place of *Chords passed* after a Song session on a real
  progression, since Song passes nothing: the progression, and for each key played how
  many changes landed (*G major 13 of 16*). Not saved, like Ear's two above. *Still shaky*
  stays, its chords named by the key.
- **First answers** and **Changes to go over** take them after a **Smooth** session (§6.10). The
  first counts what each change's first answer was: the nearest shape, the right chord farther
  off, or a wrong chord. Knowing the chord but not its inversions and not knowing the chord
  need different practice. The second names the changes that took more than one try, both
  chords of each (*C maj → A min*), as the chord alone isn't what was shaky.
- **Set-aside offer** (§5.2): a card in the flow — not a modal over it — when
  the session graded **F** *and* some chord it played is **currently** graded F
  too, naming the one missed most and offering to set it aside. Both halves
  matter: a session can grade F on pace alone with every chord at C, and naming
  a scapegoat there would be a lie; an unproven chord reads `pending`, not F (§7.5),
  and needs reps rather than a bench. Free practice only — Learn is stats-neutral,
  Song isn't gated by unlocks at all, and an easy start draws across every preset
  (§5.3), so an offer after one would act on whichever preset happened to be
  selected rather than on the pool just played. The mirror runs on a session graded **A or
  better** while something is set aside: a benched chord gets no reps to prove
  itself with, so the only way back is an offer. Deliberately narrow enough to
  need no "don't show this again" memory — acting is one click, ignoring is
  none. A modal was rejected: an F session already gets an encouraging headline
  by design, and a dialog demanding a decision on top of it reads as the app
  telling you to give up.
- **Goal line**: today's state after the session ("🔥 Streak safe — 10/10 min
  done today", or the minutes left to keep the streak, or to start one).
- **Go again** (a fresh session with the same sheet config) / **Home**. A Learn
  Report offers **Free practice** in Go again's place — a free-practice session on
  the same preset. The loop's own line already says free practice is where its
  items unlock (§5.4), and a finished set has nothing left to repeat; the rare
  second loop is a Start away on Home. In the routine **Go again** is the quieter
  button, as the bar above has what comes next (§6.13); **Home** leaves the session.

### 7.5 Progress & chord stats

**Progress** (formerly *History*; reached from Home) — persisted trends across
all sessions, for the side Home is switched to (§7.1), titled *Chord progress* or
*Scale progress* so the side is never a guess:

- **Reading has a page of its own**: the picked level alone, with notes right, in rhythm and
  pace over 30 days, and the whole *Hard to read* list (§6.8). The rest is Chords and Scales.
- **Header stat cards**: current & best streak, total practice time, days
  practiced — shared, since they come from the shared goal and active minutes —
  and total prompts, the side's own. Everything below the header is the side's
  own too, chord stats included.
- **By hand** (once something has been played for a hand): a card per hand, RH
  beside LH — how many of that hand's chords or runs grade D or better out of how many it
  has played, and the first-try share of their recent reps. Side by side is the
  point: the gap between the hands is what a player can't see from one list of
  combos, and what a hand setting's *Both* is there to close (§3.3, §3.6).
  What names no hand isn't counted.
- **By ear** (Chords only, once an Ear prompt has been played): the first-try share of each
  chord type's recent reps, over all its bass notes (§6.7). The one place on the page for
  chords by ear: the header's Total prompts, the charts, the lists and the chord stats
  below stay for chords by name, as the two would blur each other's trend.
- **What you play instead** (§6.4), while there is any: every wrong note that keeps coming
  back. Not in the chord stats, whose rows are per voicing.
- Accuracy over time and time-to-correct trend (30 days), the goal/streak
  calendar (12 weeks), most-improved / needs-work chords, goal history, and the
  lifetime **best combo streak** (the longest run of consecutive first-try
  prompts ever reached, across all sessions). The accuracy trend divides by the
  day's prompts, the time trend by its **timed** prompts (§8); a day with
  prompts but no time samples (Song only) is a gap in the time chart, not a zero.
- **The grade (S–F)**, used here, on Home's In play row and in the session
  report, is the §5 combo score in letters. The learn loop (§5.4) uses the same
  math on its own session-local reps — same letters, same D-or-better bar,
  different evidence — and the word for clearing it there is **rehearsed**, not
  *passed*: that is earned on the persisted record, and only it moves the
  pool. Both of its axes are stated in the
  units the player reads and both step one letter at a time, so the letter is
  predictable rather than the output of a curve — **a second costs a letter, and
  so does a miss**:
  - **Speed** — at flawless recent accuracy: **S ≤ 1 s, A ≤ 2 s, B ≤ 3 s,
    C ≤ 4 s, D ≤ 5 s**, F beyond. Faster than 1 s is never a bonus.
  - **Accuracy** — the recent window is 10 outcomes (§5), so the evenly spaced cut
    points land on its buckets two at a time: **10/10 → S, 8/10 → A, 6/10 → B,
    4/10 → C, 2/10 → D**, 0/10 → F. Since the score multiplies the axes, accuracy
    alone caps the letter: one miss in the window can't grade S however fast the
    answers were.
  - **Color**, one tier map behind every grade surface: **S blue** (the top of
    the scale, deliberately rare), **A/B green**, **C/D neutral**, **F red**.
    Red is F alone, because D is the §5.1 pass — a letter that unlocks the next
    chords can't read the same as the one that doesn't. The §7.3 slow flash sits
    at the same F boundary but stays **amber**, deliberately: one rep is a
    warning about pace, while the red letter is a verdict on a window of them.
  - **`pending`** replaces the letter where a combo would grade F but hasn't reached
    the §5 evidence floor — a below-floor F is arithmetic, not a verdict, and the
    missing reps are what produced it. Neutral, never red, for that reason. Only
    the F is hidden: a below-floor **D still shows its letter**, because passing is
    its own proof (§5.1) and the badge must never contradict the `★ passed`
    callout (§7.3). Display only — the score underneath is the floored one, so §5
    weighting keeps drilling the combo and the pass gate keeps reading the real
    letter. A chord folds to `pending` only when nothing *proven* is failing: one
    proven F still reads red however many unproven combos sit beside it.
  - **Scales** grade on the same table with every second multiplied by the combo's
    grade multiplier (§3.6): a one-octave scale run is S ≤ 2 s … D ≤ 10 s. The letter
    means the same across kinds — a fixed share of the drill per letter — rather
    than the same number of seconds.
  - **Chords by ear** (§6.7) and **smooth changes** (§6.10) double every second. Their
    letters show only in their own sessions' Reports.
  - So an **S means flawless and inside a second** — the top of the scale is
    literal and deliberately hard, with A as the ordinary "doing well" letter.
    §5's no-history baseline sits at that same top score (an untouched combo is
    treated as S-equivalent, neither penalized nor favored); a combo that has been
    played but not yet to the floor sits below it, since its unplayed reps count
    against it.
- A **chord stats** drill-down (its own screen, linked from Progress)
  lists every practiced combo — not just the top-3 worst/most-improved — with a letter
  **grade** (S–F, from the combo's score, §5), attempts, lifetime and recent
  accuracy, and lifetime and recent avg time-to-correct, sortable by any column. Both
  *recent* windows are the last 10, though they are capped independently (§5 outcomes,
  §8 time samples) and need not stay equal. The accuracy *column* reports the plain
  ratio over reps actually played — the evidence floor shapes the grade, not the
  percentage beside it. Sorting the grade column sorts on the score behind it, so a
  `pending` row sits where its real number puts it.

### 7.6 Goals, streaks & settings

- **Goals & streaks** are the whole app's (DESIGN.md §3): chords, scales, reading, Course,
  pieces, theory and melodies meet one goal and keep one streak. What this side counts as **active minutes** is any
  playing: the gaps between held-note changes, up to 30 seconds each, in a session or
  not. In Theory (§6.12) it is the gaps between taps. Shown on Home, in the Report's goal line, and detailed in Progress.
- **Settings** (a tab of the app's Settings, grouped into cards: Sound / Notation /
  Matching & timing / Unlocks; the daily goal and the backup sit above the
  tabs, DESIGN.md §2): doubling toggle, strict-extra-notes
  toggle, chord name size (small/medium/large/extra-large, default large), staff
  on/off, staff key signature on/off (chord root as key, §3.5; a scale's own key,
  §3.6), random sharp or flat names on/off (§3.5, default off), correct-chime on/off, piano sound on key press on/off (§9; Ear's chords play
  either way, at the app's Note volume, §6.7), judgment delay, auto-advance delay,
  new items at once 1–5 (§5.1's learning window, default 3),
  circle-of-fifths unlock order on/off (§5.1), new unlocks wait
  for the next session on/off (§5.1, default on), chord hand Any / RH / LH / Both (§3.3;
  also in the session sheet), scale hand RH / LH / Both and
  show scale fingering on/off (§6.6; both also in the session sheet). (Mode sub-settings —
  worst-chords-only, the learn set, everything of Song's — live in the session sheet, §7.2, not the settings panel; the
  session length lives there too.) Doubling and strict extra notes are chord
  settings: scale matching is exact (§6.3), so neither touches a scale prompt. The
  judgment delay serves chords and `block` scales alike — a block is judged by the
  §6.2 machine, and without the stall a full block over the wrong bass would never
  miss — while runs have no stall at all (§6.6). Circle-of-fifths order is a chord
  setting (§5.1).
- **Theory** has a tab of its own there, with one thing on it: starting a topic over, which asks
  first. Its minutes stay.

### 7.7 Presets

Where a preset is found, looked into and made, opened from Home's **Change**. It took the place of
the sheet's dropdown, *Edit pool* on Home, and the voicing, preset and library lists in Settings:
picking gave a player nothing but names, seeing how far they were in a preset took starting it, and
making one was a screen away behind ⚙.

- **The list** has the open side's presets (§7.1) under what they teach, easiest first, with
  **Yours** on top (`practice/presetGuide.ts`). Each has a line on what is in it and how far the
  player is: *9 of 24 passed* with a bar, or only how many chords it has before the first pass. The
  session sheet picks from the same list (§7.2).
- **A tap picks** the preset and goes Home, where the mode, the length and **Start** are. **→** beside
  it opens the preset's own page without picking it. A tap that opened the page was turned down:
  every pick would then go through a page that repeats Home.
- **A preset's page** has every item in the order they open, each with its letter, *new*, 💤 or 🔒,
  and the hand the letters are for as on Home (§7.1). A tap does the one thing that item has (§5.2): sets it aside, brings it back or opens it. A line
  says what came of it, and has **Undo**. At the floor of three it says that instead. *Diatonic
  triads in a key* has its key here. **Start** picks the preset and runs it in Home's mode, or
  Free when that mode wouldn't play this preset's chords: too few are passed for it, or it has its
  own, as Songs by ear and a real progression in Song do; *Show what I know* (§5.5) picks it too. Below are
  **Edit** and **Delete** for the player's own, a copy of any, and **Reset progress**.
- **Undo, not a question first**, for a tap, a reset and a delete. It gives back exactly the progress
  there was. It doesn't when another window has practiced or edited the preset since.
- **The maker** makes a preset of the side that is open, so no kind is asked. Chords come in one of
  three ways:
  - **By chord**: one line of text, typed or played in, as for a progression (§6.5). Each chord is
    in once, and the order written is the order they open in. A tap on one moves it or takes it out,
    for a thumb. The bass after a slash is left out, since inversions are a voicing.
  - **By type**: chord types × roots.
  - **By key**: the triads of one key.

  Going to *By chord* writes the other two out as a list, so a copy of *Major triads* can lose its
  F♯. Scales are roots × types × shapes. Wherever there are roots to pick, a key pressed on the
  keyboard adds its root or drops it.
- **Voicings** are ticked in the maker, and custom ones (§3.3) are built and edited right there:
  only presets use them. One that a preset uses can't be deleted. Editing one reaches every preset
  that uses it, so the passed chords it takes out of each are named before it is saved. A preset left
  with nothing that can be played says so in the list and on its page, and can't be picked, only
  edited or deleted.
- **A name is optional**: without one a preset is called by what is in it, *Am F C G*, and goes on
  following it.
- **Saving a new one or a copy picks it** and goes Home, as it was made to be played. An edit goes
  back to the preset's page. Progress follows the chords (§5.1), and the maker names the passed
  ones an edit takes out before it is saved.
- **Your presets as a file**: export and import (§4), both sides' at once. The import says what it
  added and on which side.

---

## 8. Project Structure

The one architectural rule: **`theory/`, `practice/`, and `storage/` are pure
TypeScript with no DOM or MIDI dependencies.** All matching, weighting, goal/streak
and persistence logic lives there and is unit-tested directly; only `midi/`,
`audio/`, `components/` and `store/` touch the platform, and MIDI input is simulated
for development without hardware. `ls src/` is the authority on what modules exist.

Progressions and songs are one list in `theory/`, as degrees in a key and free of any
mode, so that everything that plays one plays the same ones. Course's content
(`practice/course`) is data in the same way: a rhythm names chord parts on counts, never
notes, so it fits any chord, and one function lays it over a progression. The
repository is public, so the content is rhythm patterns, common or traditional
progressions, traditional tunes and workbook page numbers. The course's own text,
pictures, lyrics and song progressions stay out of it.

The persisted shapes, which the sections above depend on:

Per-combo stat record (keyed `(root, typeId, voicingId)`, §5): attempts, first-try
successes, recent-miss window (the last **10** outcomes), time-to-correct samples
(the last 20). The outcome window widened from 5 to 10 in 9.5.0 without a schema
bump: records written under the narrower one are short, not invalid, and simply
fill up from there. Daily record: date, active
minutes, prompts (every judged prompt, Song bars included), first-try successes,
**timed prompts** (those carrying a time sample, i.e. prompts minus the day's Song
bars) and the day's summed time-to-correct ms — the Progress trends (§7.5) and the
Report's trailing-30-practiced-day baselines (§7.4) read these. `timedPrompts` was
added within schema v2: absent in earlier states, where every counted prompt was
self-paced, so it defaults to that day's `prompts` and no migration is needed.
Preset progress record (keyed by preset id,
schema v2, §5.1): unlocked count + passed chord indices (still `masteredIndices` in the
JSON, §5.1), and where there are any, the indices passed ahead (§5.5) in an optional field
that no record from before has. Best combo streak (schema v2, §7): a single lifetime integer, raised
whenever a session's live streak beats it. The learn loop adds **nothing** here —
its chord set and its grades are session-only by design (§5.4), so the schema is
untouched by it.

Scales (10.0.0) extend these without a migration:

- **Scale combo stats** share the per-combo record and its store; their keys carry a
  scale prefix (`s:<root>:<scaleType>:<shape>`), so every chord key — and the stats
  under it — is unchanged, and a stale scale key parses to nothing like a stale
  chord key does.
- **Daily record**: the existing counters (prompts, first-try successes, timed
  prompts, summed time) now count **chord** prompts — which is all any record
  written before 10.0.0 holds — and an optional **`scales`** bucket carries the same
  four counters for scale prompts. Absent reads as zero scales. Active minutes stay
  one figure, since the goal is about time, not kind. Summed scale time is plain
  seconds, so the scale time trend (§7.5) moves with the mix of shapes played; the
  grades don't, because they scale per combo.
  An optional **`dailyMinutes`** map is left from before 1.30.0, when passed items had a drill
  with a daily cap (§9.12). It is kept as it was saved and no longer read, like
  the cap and the split in the settings.
- **Presets** gain a kind; a stored or imported preset without one is a chord
  preset. Preset progress records (§5.1) are keyed by preset id as before.
- **Settings** gain the switched-to side, an active preset per side (the existing
  one becomes the chord side's), and the best combo streak becomes per side (the
  existing integer becomes the chord side's).

Hands (10.14.0) extend them again without a migration:

- **Left-hand scale stats** take a `:lh` suffix (`s:<root>:<scaleType>:<shape>:lh`).
  A right-hand run keeps the unsuffixed key, so every run recorded before hands
  existed reads as the right hand's — RH was the default fingering hand it was
  played under — and nothing is rewritten. A `block` key never carries a hand; a
  suffix on one, or any suffix but `lh`, parses to nothing.
- **Settings** replace the one `scaleThumbHand` (Off / RH / LH) with `scaleHand`
  (RH / LH / Both) and `scaleFingeringShown`, derived from it on load when absent
  (§6.6).

Ear (app version 1.3.0) extends them once more without a migration:

- **Ear stats** take an `e:` prefix on the chord's key (`e:<root>:<typeId>:<voicingId>`).
  A prefix, because a voicing id may hold colons.
- **Daily record**: an optional **`ear`** bucket with the same four counters as
  `scales`. Absent reads as none.

Songs by ear (§6.7) add two things, without a migration: a field with the step and key reached,
the misses of the last songs at that step and each numeral's last ten results, and an optional
**`songsByEar`** bucket in the daily record, like Ear's.

Chord hands extend them the same way:

- **Chords asked of a hand** take an `rh:` or `lh:` prefix on the chord's key
  (`lh:<root>:<typeId>:<voicingId>`). A key without one names no hand (§3.3), as all did
  before, so nothing is rewritten. Unlike a run's, the right hand is spelled out too.
- They count in the day's **chord** counters, like any chord by name.
- **Settings** gain `chordHand`; absent reads as Any.

The player's own progressions (§6.5) are a list beside the custom presets, absent reading as
none, again without a migration. A broken one is dropped whole and the rest stay. The picked
one is an id among Song's settings; when it is gone, Song plays the default. They are in the
full backup, not in the presets' export file.

Smooth extends them the same way: an `n:` prefix on the chord's key, always with the `any`
voicing, and an optional **`smooth`** bucket on the daily record.

Reading (app version 1.4.0) adds one field of its own, again without a migration: the level
and length last picked, the four switches and the tempo, the last five grades at this level, and
per day and level the sums its figures come from (pages, spots, right, judged for rhythm, in
rhythm, beats, time, and tries and right answers for each reading skill). By level, because a page at 3 and one at
8 have nothing to compare. Sums rather than grades, so any span can be graded again. Absent
reads as never having read a page.

**Wrong notes** (§6.4) add another such field: per chord or scale, up to four mistakes, each
as the wrong notes made together (semitones above the root, right and played) with how often
and the right answers since. A fixed one is dropped, so it stays small. Absent reads as none.

Course adds one more, without a migration: the place, the lessons watched since then and not
yet learned, the tempo each rhythm was last played at, and per lesson the first two days it was
played up to speed. Later came when each lesson is due again, how long it was left alone and what it
was played on last, the Tune switch, and how many of an unlearned lesson's new chords were
played. Absent, a lesson not yet solid is due, a solid one
counts from its second day, and tunes are on. **Lessons and rhythms are saved by id, so an id is never renamed.** An
unknown one is dropped on load, and the rest is kept. Absent reads as never opened.

All of these came within schema v2, so a window still on an older build saved the state back
without them. **Schema v3** (app version 1.26.0) is that v2 under a new number, and any field
added since moves the version (DESIGN.md §4). **Schema v4** (app version 1.28.0) adds Theory's
(§6.12): per topic and answer, the last ten results and whether it has passed. An answer without a
record was never shown. What is open and every grade follow from these. **Answers are saved by id, so an
id is never renamed**, and an unknown one is dropped on load. A v3 state has none practiced.
**Schema v5** (app version 1.30.0) adds the routine's (§6.13): the goal, which easy start was last,
and whether the question about a goal is folded. A v4 state has no goal, so the card asks. A goal that is a
piece is saved by the piece's id, and a restore, which gives the pieces new ones, moves it along.
**Schema v6** (app version 1.31.0) adds Reading's *No marks* (§6.8), off in a v5 state.

**Pieces** (§6.9) are saved apart from all of this, in a key of their own with its own
version: each one's name, number of bars and instrument, when it was last opened, the hands,
bars, pace, speed and options picked, its marks, and the keyboard's size. Choices and marks
came after the first pieces, then pace and speed, then the options, all within version 1: absent
reads as a new piece's. Version 2 is that version 1 under a new number, for the same reason as
schema v3, and version 3 (app version 1.29.0) adds *Loop without count-in*, off in an older
save. Version 4 (app version 1.32.0) adds how far into its first and last bar a loop starts and
ends; an older save has neither, which is whole bars. Version 5 (app version 1.33.0) adds the finger numbers, by
bar, place in it, hand and pitch, and those of the file that are hidden; an older save has none. Version 6 (app version 1.34.0) adds the notes that have gone
wrong, each with its slips and the times right since, and *Trouble notes*, off in an older save. The files are in IndexedDB (DESIGN.md §4). Playing one touches nothing here
but the day's active minutes.

**Backup and restore** are the whole app's (DESIGN.md §4), and what follows is why this
side's part of the file works as it does. *Back up everything* saves the whole persisted
state as one JSON file. *Restore backup* shows
what the file holds and asks first, because a restore **replaces** this browser's
state outright rather than merging it like the library import (§4). Two stats
histories have no meaningful union, and a backup that gets merged would no longer
be a backup. The one exception is the last MIDI device: it stays this machine's own,
since a device id from another computer means nothing here. The file goes through
the same migration and cleanup as a `localStorage` load, so an older backup
restores fine. A backup from a *newer* schema is refused. Silently resetting to
defaults is the right answer for a stale blob in storage, but not for a file the
user just picked. After a restore the page reloads, because the stores took their
copies of the state at startup.

---

## 9. Resolved Questions

Build sequencing (what gets implemented in what order) is intentionally **not**
specified in this document — track it separately (e.g. an issue tracker).

1. **Voicing omissions** — *resolved: out of scope.* Extended chords (9th/11th/13th)
   are drilled literally with all chord tones present (§3.2); shell/rootless voicings
   and an `omittedDegrees` primitive are non-goals. Revisit only if literal extended
   drills prove unusable in practice.
2. **Sound feedback** — *resolved: chime plus a key-press piano, misses stay silent.*
   A chime plays on correct (single on/off toggle, default on). A velocity-sensitive
   oscillator piano synth additionally voices the user's own key presses (its own
   toggle, default on) — this is the player's own playing, not feedback, so it doesn't
   change the resolution: misses are still always visual-only. No buzz exists, so
   retry-until-correct can't get audibly fatiguing. Ear (§6.7) keeps this: after a
   miss it plays the hidden chord again, which is the question and not a verdict.
3. **Arbitrary two-hand voicings** — *resolved: pattern rules (§3.3).* A user asking to
   drill a specific shape like LH 1-5 / RH 1-2-5 shouldn't have to approximate it with
   bass/span/doubling. Pattern rules spell the shape out directly as degrees per hand
   and match exactly (§6.3); constraint rules remain for "any voicing satisfying a
   property." This doesn't reopen omitted-tone primitives (#1 above) — every pattern
   degree still names a real chord tone or the plain scale step above the root.
4. **Scales** — *resolved: in scope as recall, as a second side of the app.* The
   original "chords only" non-goal is narrowed to melody training. Scales
   train knowing a key's notes — the same recall the chord drill grades — so they
   reuse its machinery rather than growing a technique trainer: fingering is shown
   but not judged, and hands are never checked (§3.6, §6.6). They sit behind a
   top-level Chords | Scales switch rather than mixed into chord screens (§7),
   and a preset is one kind or the other (§4).
5. **Per-hand progress** — *resolved: the hand is a declared combo axis (§3.6).* A
   player whose left hand lags needs the app to see it, but MIDI can't tell hands
   apart, and guessing from register would file some reps under the wrong hand.
   So the player declares the hand (the Scale hand setting), each hand's runs are
   their own combos, and the existing machinery does the encouraging: *Both* lets
   the weighting deal the weaker hand more, the pass waits for both hands, and
   Progress sets them side by side (§7.5). Chords follow on the same axis, but with
   *no hand said* as the default (§3.3): most chord practice doesn't care, and the records
   from before hands belong to neither. This doesn't reopen hand-split drills (§1): a hand
   says who plays the whole run or chord, not how it is divided.
6. **Chords by ear** — *resolved: a mode of the Chords side (§6.7).* It was a non-goal
   while practice was only about notation. Playing songs by ear needs chords known by
   sound, and the keyboard, the pools and the grades to train that were already here.
   It is a mode rather than a side because it draws on what a preset has passed, and its
   results are a combo axis of their own, like the hand's, so neither skill can hide
   the other. Whole songs by ear are a second mode, with an unnamed bass and songs of its own.
7. **Sight-reading** — *resolved: a tab of its own, with made-up pages (§6.8).* Real pieces
   get memorized, and then nothing is read, so the pages have to be new every time and
   none is kept. It grades rhythm where scales don't grade evenness: a scale has no written
   rhythm to miss, and a page does. The player's own pulse rather than a metronome, because
   a first reading has to be allowed to be slow. Practicing music somebody wrote is a
   different thing, where the piece is meant to come back: Pieces (§6.9).
8. **Practicing a piece** — *resolved: a tab of its own that waits for the player and grades
   nothing (§6.9).* Only a file has notes in it, so a PDF or a photo is out, and MusicXML is
   what every notation program writes. No letter grade, because a piece isn't sampled like a
   chord or a page: it is played until it goes well, and the player hears when that is. It
   is never an easy start (§6.13), which is something already known.
9. **Smooth changes** — *resolved: a mode of the Chords side, as a chain (§6.10).* Song trains
   changing chords in time and takes any voicing; this trains the shape, at the player's own
   pace. A switch in free practice was turned down: it would have to switch off the preset's
   voicings, its passes and its grades.
10. **A course companion** — *resolved: a tab of its own, with rules of its own (§6.11).* The
    course explains and the app drills, so the app keeps only the order, the page numbers and
    what is played. Hands are learned one at a time here, where chords elsewhere are played
    with either: these rhythms are about how the hands share a bar. The player says what they
    have watched, since the app can't know, and the app decides what to practice from it.
11. **Practice away from the piano** — *resolved: a tab of quizzes answered by tapping (§6.12).*
    The player wanted something to do with only a phone, as musictheory.net has. Nothing played
    gets a tapped stand-in by it: Chords by tapping would train another skill under the same
    grades. Intervals, scales and single notes were left out by choice, and so were a mixed run,
    asking misses again and a timer.
12. **What to practice today** — *resolved: a session put together around one goal (§6.13).* Until
    1.30.0 this was *Daily*: passed chords, then passed scales, to a time cap, from a card on Home.
    It kept what was known and never touched what the player had sat down for, and everything
    else was left to choose. Its pool lives on as an easy start (§5.3). Its length, its split and its *Keep going*
    went with it, as the routine plans the minutes and only Next ends a thing.

# Changelog

Spec versions, mirrored by `package.json`. A behavior change is a MINOR entry;
wording-only changes are a PATCH.

Before the merge each side had its own history:
[PlayingChord](history/PIANO-CHANGELOG.md) up to 10.17.0 and
[PlayingMelodies](history/MELODIES-CHANGELOG.md) up to 0.21.0. Version numbers quoted
in PIANO.md, MELODIES.md and code comments below `src/piano` and `src/melodies` are
those.

## 1.35.0 — 2027-01-01 — Seventeen fixes from a bug hunt

- **Pieces, in time**: a fermata on a note and another on the rest after it are ended by one key. The beat
  never came back from them (PIANO.md §6.9).
- A loop that begins with the piece's own **pickup bar**, or ends with a short bar, goes around in whole
  bars, as one cut inside a bar does.
- **Wait when I stall** no longer stops for a single missed note in a pickup or in the bar a loop is cut
  in, and that note gets its mark. With *Loop without count-in* it sees a silent last bar.
- *Loop without count-in*: the first note after a count-in has its full 0.2 s, and a last note that comes
  late is one slip, not two.
- A note tapped for its finger number right after the last bar no longer loses the bar map.
- **Trouble notes**: a note counts once a pass, also in two voices or in a repeated bar. A note tied over the
  start of a repeat gets its patch, and one past a smaller keyboard has none. Counts from before stay as they are.
- A file's two finger numbers at one note are both grey with their hand left out.
- **Reading, No marks**: a wrong key put right just before the last chord is one mistake, where the page
  ended too early with two (PIANO.md §6.8). A page whose last two notes are the same ends by itself
  with one of them left out. Switching No marks in another window leaves the page being played as it is.
- **Practice routine**: the chords picked for Learn are still picked after it, and a goal piece removed in
  another window is passed over (PIANO.md §6.13).
- **Theory**: the same question no longer comes twice running around a new answer, and a reset in another
  window no longer leaves a question without its right answer (PIANO.md §6.12).

## 1.34.0 — 2027-01-01 — Fermatas and trouble notes

- Pieces, in time: a **fermata** stops the beat until you play the next note, however long you hold it
  (PIANO.md §6.9). Before, the beat ran on and marked the bars after it.
- Where the app has the next note, or a loop is over, it lasts twice as long as written. So it does in
  *Listen*.
- Pieces: **Trouble notes**, a switch on the Stage, puts a red patch behind each note that has gone wrong
  three times, darker from six. Three times right in a row clears it. Counting starts with this version,
  with the switch on or off.
- The saved pieces are version 6 (PIANO.md §8).

## 1.33.0 — 2026-12-31 — Finger numbers

- Pieces: **tap a note** on the score to put in its finger number (PIANO.md §6.9). Each one is saved at
  once, and the next note of that hand is up. Nothing played counts until *Done*.
- They are always shown, and larger than numbers from a file were so far. Yours takes the place of the file's, and ✕
  hides that.
- Replacing a piece's file keeps the numbers of every note that is still there, and says how many
  are gone.
- The saved pieces are version 5 (PIANO.md §8).

## 1.32.0 — 2026-12-31 — Loops from a pickup

- Pieces: a loop can **start and end on a note** (PIANO.md §6.9). Tap its bars as before, then drag the
  handle at either end.
- In time the count-in leads into that note, and the loop goes around in whole bars: beats it is
  short of are clicked before it starts again.
- A bar the loop has only a part of can get a mark, but isn't cleared by it.
- The saved pieces are version 4 (PIANO.md §8).

## 1.31.0 — 2026-12-31 — What the first routine showed

- The routine's bar shows the **whole session**, *8 of 20 min*, with a stretch for each thing (PIANO.md
  §6.13). Minutes past a thing's plan count toward it, and once they are up **Finish** is there
  whichever thing is on. Nothing ends by itself, as before.
- In a session the mode's own progress bar, the day's goal and Reading's page count are left out.
- Reading has a fourth switch, **No marks**: no blue band and nothing about mistakes until the page is
  graded (PIANO.md §6.8). At the player's own speed such a page doesn't wait at a wrong note but reads
  on, and *Grade it now* ends it anywhere.
- On Chords and Scales the hand, shape and voicing of the next two items have a color each (PIANO.md §7.3).
- The piano side's saved state is schema v6 (PIANO.md §8).

## 1.30.0 — 2026-12-30 — The practice routine

- **Today**, a card on Home, asks what you are working on, the course or a piece, and puts a session
  together around it (PIANO.md §6.13, DESIGN.md §2). **Short** is 10 minutes of that. **Normal** is 20,
  with an easy start before it and 5 minutes of your own pick after.
- The easy starts take turns: known chords, Reading, known scales, songs by ear.
- A bar on top of every mode shows the minutes played and has **Next**. Nothing ends by itself.
- A piece opened this way begins with its marked bars as a loop, the worst first. Course is planned for
  the minutes it has there, and goes on until Next.
- **Daily is gone**: its card, its length and split in Settings, and *Continue daily* on the Report
  (PIANO.md §5.3). What you passed comes back as an easy start. Melodies' own Daily length stays.
- The piano side's saved state is schema v5, with the goal in it (PIANO.md §8).

## 1.29.0 — 2026-12-29 — Loop without count-in

- Pieces, in time: **Loop without count-in** has a loop's first bar follow its last one on the
  beat (PIANO.md §6.9). It is off at first, remembered per piece, and there only in a loop.
- The loop is still counted in when it starts, after a stall, and when Speed climbs has made it
  faster.
- Where a loop goes back to a line out of sight, the card with the next bars shows it early.
- The saved pieces are version 3 (PIANO.md §8).

## 1.28.0 — 2026-12-25 — Theory, away from the piano

- A seventh tab, **Theory**: quizzes answered by tapping, with no MIDI keyboard and none asked
  for (PIANO.md §6.12, DESIGN.md §2).
- Its first topic is **Key signatures**, major and minor. A miss says how to work the key out, three
  right in a row opens the next, and 20 questions end in a Report.
- On a phone Home's switch is a row of four over a row of three.
- Settings has a Theory tab, to start a topic over.
- The piano side's saved state is schema v4, with Theory's answers in it (PIANO.md §8).

## 1.27.0 — 2026-12-24 — Nine smaller fixes

- **Course**: a slash chord played with both hands close together counts, where its bass was
  taken for the right hand's (PIANO.md §6.11).
- **Pieces**: with Repeats on, a coda or an ending keeps its own tempo mark when the bar above it
  has the same one (PIANO.md §6.9).
- Pieces: one bar without a number of its own no longer takes the printed numbers from the
  whole piece (PIANO.md §6.9).
- Pieces: a tempo given by words is kept when another comes later in the same bar.
- **Restore** puts everything back when it can't save it all, also with storage nearly full, and
  succeeds where the parts only fit together (DESIGN.md §4).
- With three windows open, closing the one in use leaves one in use rather than two
  (DESIGN.md §3).
- **Home** left open over midnight shows the new day (DESIGN.md §2).
- **Melodies**: after a single Speed timeout, listening counts as active time again
  (MELODIES.md §5).
- Melodies: a preset reset in one window stays reset when a session in another goes on
  (DESIGN.md §4).

## 1.26.0 — 2026-12-24 — Nine fixes from a bug hunt

- **Reading, Keep the beat**: a repeated note played steadily a little late is no longer given
  to the next one, which marked the first missed and a later one wrong (PIANO.md §6.8).
- **Course**: a New lesson ends on a clean run through all its chords with both hands. Bars
  with the right hand alone, and bars before a slip, counted toward it until now (PIANO.md
  §6.11).
- **Scales** dealt for both hands no longer pass on the right hand alone: a hand not yet
  played holds the scale back, shown as *pending* (PIANO.md §3.6).
- Switching the circle-of-fifths order leaves a chord set aside where its new place is open,
  rather than dealing it again (PIANO.md §5.1).
- A scale run begun too high for the keyboard can be begun again in another octave straight
  after its first note, and one that would leave an 88-key piano isn't begun (PIANO.md §6.6).
- **Pieces**: with Repeats on, a note tied into a second ending needs no second press. In
  time's clicks and the app's hand go on when the page stops drawing for a moment (PIANO.md
  §6.9).
- **Melodies**: a pause made while the phone has interrupted the sound still cuts the notes and
  the drone, so nothing old plays on after Resume (MELODIES.md §6).
- A window left open on an older version stops saving, where it dropped what newer versions
  had added, and an older version refuses a newer backup. The piano side's saved state is
  schema v3 and the pieces' version 2, both the same data under a new number. 1.25.0 started
  on it would reset it, so don't publish that again over this one (DESIGN.md §4).

## 1.25.0 — 2026-12-23 — Passes stay on their chords

- Switching the circle-of-fifths order keeps every pass on its chord. Until now passes stayed
  at their place in the order, so other chords counted as passed and Daily could deal ones
  never played (PIANO.md §5.1).

## 1.24.2 — 2026-12-23 — The staff without a network

- Without a network, Reading shows its pages and Chords and Scales their staff again. The
  music fonts come with the app and are no longer fetched from another site.

## 1.24.1 — 2026-12-23 — Small disagreements between the parts

- The restore text says that Course's progress is replaced too.
- The Report's unlock line says the same rule as Home, *each pass opens the next*, and *all
  open* when nothing is left (PIANO.md §7.4).

## 1.24.0 — 2026-12-23 — Course: inversions and the remaining chords

- **Course** goes on to sections 3, 4 and 5: ten more lessons (PIANO.md §6.11).
- **Inversions**: each chord in its three shapes, by the course's names root, middle and
  backwards. Then a progression in the nearest shapes. The shape asked for is the one that
  counts, and the right chord in another shape is said as that. A long lesson stops when its
  time is up and goes on there the next day.
- **Circle of fifths**: the course's drills, two shapes in turn, first with seven chords and
  later with all twelve.
- The last chords of section 4. New keys open for Play as their chords are watched, until all
  twelve are.
- **9, 11 and sus** as the course plays them: B♭ over C is C9, C11 and Csus4. The full chord
  is right too. **Diminished** chords in the three shapes that cover all twelve. **Clusters**.

## 1.23.0 — 2026-12-23 — Course: ballad patterns and blues

- **Course has section 1's melodic interludes and section 2's blues**, 14 more lessons in the
  course's order, learned and played as the others. A lesson that falls before the player's
  place counts as watched (PIANO.md §6.11).
- The blues is learned on C F G and played over the 12-bar blues, in C and in G. Greensleeves
  is played on itself, the broken chord ballad round the circle of fifths.
- Single notes count in any octave. Two notes at once in the left hand are both needed, the
  root at the bottom. Where a hand is left to a tune, any note of the key is welcome, and a
  wrong key gets a cross.
- They come up in Review and Play too. The two-chord loop lets you play a tune over it, and
  resting in a bar left to a tune isn't taken for nobody being there.
- The keyboard on the screen shows every key of the bar and which hand plays it. A long chart
  has eight bars to a line on a wide screen.
- A left-hand note come late is no longer taken for the lowest note of the next chord.

## 1.22.0 — 2026-12-23 — Course: the planned sitting

- **Course plans the sitting.** Start plays New, then Review, then Play, moving on by itself
  or on any key, for about as long as the daily goal. Home shows the three parts beforehand.
  A play whose last four bars had no key doesn't count (PIANO.md §6.11).
- **Review**: lessons come back from memory, with the beat grid hidden and on another
  progression. Ones not yet solid come back every day, solid ones after 2 days, then 4, 8
  and so on, and after a slip tomorrow, then after half the wait. Two slipped bars bring the
  grid back. The lesson list says which are due.
- **The change that held you back** is named after Play. Any key loops its two chords until
  three clean rounds in a row, then the song comes once more. Four bars without a key and it
  goes back to the song.
- **Tunes**: on a traditional song the app plays the tune while you play the chords. The
  switch is remembered.
- Your own progressions are offered in Course too, with their slash basses and two chords in
  a bar.
- A lesson that got solid is no longer new, also when learning it was skipped.

## 1.21.0 — 2026-12-23 — Pieces: options and repeats

- Pieces, in time: **Speed climbs** makes a loop 5% faster after three clean passes in a row,
  up to 100% (PIANO.md §6.9).
- **Early, late** puts a sign under each rushed or dragged note. It never marks a bar.
- **Wait when I stall** stops the music after a whole bar without a key and counts back in
  from that bar.
- **Repeats**, for a score that has any: played as written, with endings, D.C. and D.S. The
  bar map keeps one cell per written bar. Before a jump to a line out of sight, a small card
  shows the bars to come.

## 1.20.0 — 2026-12-23 — Course: rhythms hand by hand

- **Course**, a new tab: the practice side of a piano course watched elsewhere. Its section 1
  rhythms and chords in the course's order, each with its workbook page and how it stands
  (PIANO.md §6.11).
- A rhythm is learned while the music never stops: the app plays it, keeps the left hand
  while the player takes the right, hands it over after two clean bars and takes it back
  after two bad ones. It gets faster as it gets steady, and slower when both hands keep
  failing.
- Then a whole progression from a chord chart, made of chords already watched. It ends in how
  many bars were clean. Two clean days at the target tempo make a lesson *solid*.
- Any inversion counts, with or without the root. Early, late and missed show per note,
  measured against the sound as it is heard, so a slow speaker or Bluetooth doesn't make
  everyone late.
- Home's switch is Chords | Scales | Reading | Course | Pieces | Melodies (§2). Course minutes
  count toward the goal; it touches no chord or scale record.

## 1.19.2 — 2026-12-23 — Stages fit a phone

- On a phone, Learn's **End** is back on the screen, the on-screen keyboard shows all of its
  keys, and long scale names no longer run off the sides (PIANO.md §7.3).

## 1.19.1 — 2026-12-23 — Smooth asks every passed chord

- **Smooth** keeps every passed chord coming up. With three or four chords it could settle
  on two and never ask the rest. When a change would lead the hand too far, the chain now
  starts again in the middle with a shown chord that isn't counted (PIANO.md §6.10).

## 1.19.0 — 2026-12-23 — Presets page and maker

- **Change** on Home opens the new **Presets** page: every preset under what it teaches,
  with a line on what is in it and how many of its chords are passed. A tap picks it, so
  picking one and starting is three clicks, one fewer than before (PIANO.md §7.7).
- **→** beside a preset, or **All chords →** on Home, opens the preset's own page: all its
  chords in the order they open, with letters, new, set aside and locked. Tap one to set it
  aside, bring it back or open it. This replaces *Edit pool*. Start and *Show what I know*
  are there too.
- **+ Your own** makes a preset from chords you play or type (`Am F C G`), by chord type and
  root, or by key. No name needed. Pressing a key picks a root, for scales too. Any preset
  can be copied and changed, and the copy keeps what you have passed.
- Setting a chord aside, resetting a preset's progress and deleting a preset can be undone.
- Editing a voicing says which passed chords it takes out of your presets.
- Settings no longer lists presets and voicings: custom voicings are made in the maker, and
  export and import are at the bottom of the Presets page. The session sheet, now under
  **Options** on Home, picks from the same list.

## 1.18.0 — 2026-12-23 — Pieces in time

- Pieces: **In time** beside *Waits for me*. One bar is counted in, a metronome clicks, and
  the band and the app's hand go on without waiting. A missed note, crossed out on the
  score, or a wrong key marks the bar (PIANO.md §6.9).
- A speed in percent of the written tempo, 60% on a new piece, 20 to 120 in steps of 5,
  remembered per piece.
- Clicks and count-in follow the meter, 6/8, 12/8, 3+3+2/8 and pickups included. A loop
  counts in on the beat instead of pausing.
- *Listen* follows a tempo change inside a bar; it used to play the whole bar at the last
  tempo in it.
- Picking hands before the first note no longer skips the bars that hand rests in.

## 1.17.0 — 2026-12-23 — What you play instead

- **What you play instead**: when the same wrong note comes back a third time, the app says
  so. Under the ✕: *You keep playing E♭ here*. In the Report: *C maj: you play E♭ where E
  belongs. That's C min.* Three right answers later it is gone, and the Report says it is
  fixed (PIANO.md §6.4).
- Three chords of one type with the same note off are named as one habit: *maj chords: you
  play the 3rd a half step low.* Scales too: *A harmonic minor: you play G where G♯ belongs.*
- The *Ready?* panel names up to three to **watch for** among what the session can deal, and
  Progress lists them all (§7.3, §7.5).
- Free and Daily only. Grades, passes and what gets dealt don't change.

## 1.16.0 — 2026-12-23 — Show what I know

- **Show what I know**: a preset you already know part of no longer starts from its first
  three chords. It asks them one by one, and each one played right within 4 seconds is
  passed. Two minutes at most (PIANO.md §5.5).
- Known chords can be anywhere in the preset. The ones before them stay locked, and the
  next three to learn are the first three you didn't know.
- Nothing is marked wrong or graded, and what you don't know stays as it was. Any chord can
  be taken out again on the result.
- It is offered on Home and in the session sheet while a preset has no progress, and is a
  small button beside *Edit pool* after that. Scale and custom presets have it too.

## 1.15.0 — 2026-12-23 — Pieces: the hard bars

- **Hands and loops** in Pieces: practice Left, Both or Right, and all bars or a loop
  picked by tapping its first and last bar. The app plays the hand left out, at the
  player's own pace. Each piece remembers both (PIANO.md §6.9).
- A slip **marks its bar** with an ✕ over it, saved with the piece. Three clean passes in a
  row clear it, in a loop or in the whole piece.
- **The bar map** ends a piece where other sessions have their Report: every bar, how many
  are clean, and the worst bars next to each other as a loop that any piano key starts.
  When their marks are gone it comes back with what is next (§7.4).
- The Pieces tab shows each piece's bar map in small.
- *Listen* plays the bars being practiced.

## 1.14.0 — 2026-12-23 — Smooth chord changes

- **Smooth**, a new mode on the Chords side: a chain of a preset's passed chords, each
  played in the inversion nearest to the shape just played, whose keys stay marked. A right
  chord in a farther shape is asked again without being called wrong (PIANO.md §6.10).
- Its Report counts the first answers (nearest shape, right chord farther off, wrong chord)
  and names the changes to go over. Results are kept apart from the grades by name
  (PIANO.md §7.4, §8).

## 1.13.0 — 2026-12-23 — A hand for chords

- **Hand** for chords: Any, RH, LH or Both, in the session sheet and in Settings. It starts
  on Any, where nothing changes (PIANO.md §3.3).
- With a hand picked, the prompt names it and its results are kept on their own: Home's
  letters, the lists, the chord stats and the Report. Both asks each chord once per hand.
  Home says so while a passed chord has no letter from that hand.
- What is passed, unlocked or set aside stays so, whichever hand is picked. Results from
  before stay under Any and count for neither hand.
- Learn, Free and Daily ask for the hand. Song, Ear and Songs by ear don't, nor does a
  voicing that takes two.
- Progress shows the two hands side by side for chords too (§7.5).
- A hand picked in another window, for chords or scales, is asked for here too, and *Worst
  chords only* follows the hand just picked.

## 1.12.0 — 2026-12-23 — Songs by ear

- **Songs by ear**, a new mode on the Chords side: a hidden song of four chords in a named
  key, found chord by chord at your own pace. Single keys are never wrong, so you can hunt
  for the bass, and the app answers them with the bass it plays (PIANO.md §6.7).
- It starts with I, IV and V and grows by itself: vi, then ii and iii, minor keys,
  sevenths. The session sheet can jump ahead (§6.7, §7.2).
- Its Report shows each numeral's first tries and which was taken for which, *ii taken for
  IV* (§7.4).

## 1.11.0 — 2026-12-23 — Your own progressions

- **Song** plays a progression of your own: *+ Your own* in the session sheet takes chords
  typed as on a song sheet (`Am F C G`, sevenths and the rest too) or played on the
  keyboard, each added as it is let go. The key is guessed and can be changed, and it
  moves through the keys like the others (PIANO.md §6.5).
- A chord the app can't read is marked in its place, with a close one to take instead.
- Songs of up to 64 chords. The Stage shows three rows at a time and follows the music;
  over 16 bars, once round is a phrase (§6.5, §7.3).
- Keys played while a session is paused count for the day's goal only, not for the
  session's time.

## 1.10.0 — 2026-12-23 — Pieces

- **Pieces**, a new tab: add a MusicXML file and play it from its own score. A band marks
  the notes to play now and waits until they are all down; wrong keys show on the staff,
  and the third slip lights the right keys (PIANO.md §6.9). Its minutes count toward the
  goal; it gives no grade and touches no chord or scale record.
- *Listen* plays the piece as written. Notes past the player's keyboard are drawn, and the
  app plays them.
- Without MIDI the score still opens and can be listened to.
- The backup file holds the pieces with their files. It is version 2: older files still
  restore and leave the pieces here alone, and older versions of the app refuse the new
  one (§4). If the browser won't hand the pieces over, everything else is still backed up,
  and the app says so.
- Home's switch is Chords | Scales | Reading | Pieces | Melodies (§2).
- The licenses of the libraries and fonts the app is built with are linked beside the
  version on Home (§5).

## 1.9.0 — 2026-12-23 — Reading, steadier

- After a page to the beat, a player who is behind sees the grade: any key goes on only
  once they have stopped playing. It takes one press, and keys pressed along with it no
  longer land on the next page (PIANO.md §6.8).
- A wrong key inside a chord is one mistake, not a rhythm mistake as well.
- Every page shows what its level adds: a ♯ or ♭ at level 4, a ledger line at 6, broken
  chords at 10. New time signatures still take turns with 4/4.
- *Hard to read* names a staff only when it is misread clearly more than the other one.
- The Report no longer speaks of keeping a streak when there is none.
- A key let go while another window was in use counts again when it is next pressed.

## 1.8.0 — 2026-12-23 — Pentatonic, blues, modes and seventh arpeggios

- New scales: major and minor **pentatonic**, **blues**, and the modes **Dorian, Phrygian,
  Lydian, Mixolydian** and **Locrian** (PIANO.md §3.6). The blue note is written as ♭5 or
  ♯4, whichever is plainer.
- New arpeggios: **maj7, dom7, min7, m7b5** and **dim7**.
- Three presets to reach them: *Pentatonic + blues scales*, *Modes*, *Seventh-chord
  arpeggios* (§4).
- Fingering is shown for the dom7 and dim7 arpeggios. The other new types have no agreed
  one, so none is shown.

## 1.7.0 — 2026-12-23 — Sharp or flat names at random

- **Random sharp or flat names**, a setting, off by default: a chord on a black key is
  asked as *D♯ min* one time and *E♭ min* another. Both are one record, grade and unlock
  (PIANO.md §3.5).
- The staff, the preview and the Report's lists use the name the chord was asked by.

## 1.6.0 — 2026-12-23 — Real progressions in Song

- **Song** plays real progressions: I V vi IV, ii V I, their minor counterparts, the
  12-bar blues and more, in any key. It starts on I V vi IV in C; *Random chords* from the
  preset is the first choice in the same list (PIANO.md §6.5).
- The key moves up a fifth after each phrase and the next session goes on from there, or
  stays where it is put. The key names every chord, and the key-signature setting shows
  that key (§3.5).
- Only a change of chord is recorded and chimes; a bar that keeps the chord is just
  stamped. A progression longer than four bars goes round twice instead of four times.
- After one, the Report shows **Landed by key** in place of Chords passed (§7.4).
- In Song the staff stands beside the chords, so the whole keyboard fits on a laptop
  screen (§7.3).

## 1.5.0 — 2026-12-23 — Learning the sounds

- **Ear** names the sounds it asks for: the *Ready?* panel plays each chord type of the
  session once, by name, all on one bass note. Any note or tap starts the session
  (PIANO.md §6.7, §7.3).
- After an Ear session the Report shows **Heard first try** by chord type and the three
  pairs most **Mixed up**, in place of Chords passed and Still shaky (PIANO.md §7.4).
- Progress has a **By ear** card with each chord type's recent first-try share (PIANO.md
  §7.5).

## 1.4.0 — 2026-12-23 — Reading

- **Reading**, a new tab: endless new pages of sheet music at one of ten levels, followed
  as they are played at the player's own speed, then graded on notes and rhythm (PIANO.md
  §6.8). Its minutes count toward the goal; it touches no chord or scale record.
- *Find my level* reads five short pages to pick one; after a good run the Report offers the
  next. It also names what is hard to read, and the next pages have more of it.
- Three switches: bars vanish as they are entered, one more go at each page, and a beat that
  doesn't wait.
- Home's switch is Chords | Scales | Reading | Melodies (§2).
- A session's last seconds of practice are saved as it ends, for Reading as for the others.

## 1.3.0 — 2026-12-23 — Chords by ear

- **Ear**, a new mode on the Chords side: the app plays a bass note, then a chord on it,
  and the player plays the chord back. It deals a preset's passed chords, and keeps its
  results apart from the grades by name (PIANO.md §6.7).
- One **Note volume** for Ear and Melodies, in the settings both sides share. It takes
  over the level Melodies had (§2, §4).

## 1.2.0 — 2026-12-22 — The staff agrees with the name

- The staff spells a chord from the root in its name, and its key signature is that
  root's: *D♯ min* is no longer drawn as E♭ min, nor C♯ maj under D♭'s flats
  (PIANO.md §3.5).
- Daily names chords by the default spelling whichever preset is active (PIANO.md
  §3.5).
- Nothing is dealt behind an open session sheet (PIANO.md §7.3).
- *← Home* on the no-keyboard screen no longer shows the last session's Report
  (PIANO.md §6.1).
- Updating in one window no longer reloads another mid-session (§5).

## 1.1.0 — 2026-12-22 — Progress that stays put

Fixes to what is saved and counted, from a bug hunt after the merge.

- Several open windows no longer overwrite each other's progress, settings or goal
  (§4), and the keyboard plays only into the one used last (§3).
- Restoring an old app's backup brings its daily goal, so its streak survives (§4).
- Melodies: listening counts as practice, so long, slow melodies no longer lose their
  time (MELODIES.md §5).
- Playing after a Daily session no longer counts towards its legs (PIANO.md §5.3).
- A stand-in MIDI device no longer replaces the remembered keyboard (PIANO.md §6.1).
- Song counts in again after the computer sleeps instead of recording misses
  (PIANO.md §6.5).

## 1.0.0 — 2026-12-22 — One app

PlayingChord 10.17.0 and PlayingMelodies 0.21.0 become PlayingMusic.

- One Home with a Chords | Scales | Melodies switch, and one Settings (§2).
- One daily goal and streak, adding up minutes from both sides (§3).
- First launch takes over both apps' saved progress; one backup file holds
  everything, and files from either old app still restore (§4).
- MIDI is asked for when the piano side opens rather than at startup (§2).
- The piano side gains Home's *Update ready* card; Melodies gains the 14-day view.
- The unlock notice shows on the Stage only; it used to follow onto other screens.
- Dropped: reading PlayingChord's saves from before its first versioned schema.
  PlayingChord upgrades those itself when opened.

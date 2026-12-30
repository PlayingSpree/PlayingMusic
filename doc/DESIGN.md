# PlayingMusic — Design Document

One web app for learning music. **Chords**, **Scales**, **Reading**, **Course** and
**Pieces** are practiced on a MIDI keyboard; **Melodies** trains the ear and **Theory** quizzes,
both by tapping on any phone. One daily goal and one streak count all of it.

Spec version: **1.30.0** (2026-12-30). Revision history lives in
[CHANGELOG.md](CHANGELOG.md).

This document covers what the whole app shares. Each side has its own spec:

- **[PIANO.md](PIANO.md)** — Chords, Scales, Reading, Course, Pieces and Theory, formerly
  PlayingChord.
- **[MELODIES.md](MELODIES.md)** — Melodies, formerly PlayingMelodies.

Where a side's spec and this one disagree, this one wins.

---

## 1. Goals

- Be the one place to practice, whichever skill is up today, with one habit to keep.
- Keep each side as good as it was alone. They share a Home, not a session flow: a
  piano session is read from a music stand and a Melodies session is thumbed on a
  phone, and one flow for both would suit neither.

### Non-goals

- **No backend or accounts.** Everything persists in the browser; moving it is a
  backup file (§4). So the streak only adds up minutes from the *same* browser:
  piano on a computer and Melodies on a phone are two streaks until there is a sync.
- **No shared grades or progress.** A chord's grade and a degree's grade measure
  different things, so nothing averages them.

---

## 2. Home, Settings and the shell

```
Home ─┬─ Today ──▶ a session of several of these (PIANO.md §6.13) ──▶ Home
      ├─ Chords | Scales ──▶ piano session (PIANO.md §7) ──▶ Report ──▶ Home
      ├─ Reading ──▶ reading session (PIANO.md §6.8) ──▶ Report ──▶ Home
      ├─ Course ──▶ new, review, play (PIANO.md §6.11) ──▶ Home
      ├─ Pieces ──▶ a piece (PIANO.md §6.9) ──▶ Bar map ──▶ Home
      ├─ Melodies ──▶ Melodies session (MELODIES.md §7) ──▶ Report ──▶ Home
      ├─ Theory ──▶ a run of questions (PIANO.md §6.12) ──▶ Report ──▶ Home
      └─ Settings
```

**Home** holds, top to bottom:

- the name, the **build tag** (the spec version, plus the branch when it isn't
  `master`, since previews deploy to the production URL), the MIDI device where
  one is played, and Settings;
- **Update ready**, when a new version is waiting (§5). Only Home shows it, so it
  never interrupts a session;
- the **goal card** (§3): streak, today against the goal, the last 14 days. Home left open
  over midnight opens on the new day, as a home-screen app is resumed rather than opened;
- **Today**, the practice routine (PIANO.md §6.13): what the player is working on, and one Start for a
  whole session. The same on every tab, since it is about the day and not about the tab. Not
  in a browser without Web MIDI, which could open almost none of it;
- the **Chords | Scales | Reading | Course | Pieces | Melodies | Theory** switch, then that
  one's own Home.

**One switch for all, not a switch inside a switch.** A phone fits five in a row, so the seven
stand in rows of four and three there. Piano | Ear with Chords | Scales under it
stacks two switches to answer one question. "Ear" would also mean two things once
chords are practiced by ear, which happens on the piano side.

**Which one opens.** The last one picked. Before any pick: Melodies in a browser
without Web MIDI (every iPhone), or where only Melodies was ever practiced;
otherwise Chords.

**Reading, Course and Pieces belong to the piano side** (their code, their settings tab) but
aren't Chords or Scales, so on Home each is a tab like them. **Theory** is the piano side's code
too, since it asks about the same chords and keys, but it is played without a keyboard, and so
has a settings tab of its own: the piano side's asks for one.

**MIDI is asked for when the piano side opens**, not at startup, so a player of
Melodies and Theory alone never sees the browser's permission prompt. Without MIDI the piano side can
still be looked at — progress, settings, a piece's score — and starting a session says what's
missing and that Melodies and Theory work.

**Settings** opens with what is the whole app's, the daily goal, the note volume and the
backup (§4), then a tab for each side's own and one for Theory. It opens on the one Home was on.

**One note volume** covers the notes the app plays itself: Melodies' test notes, the
chords and songs by ear (PIANO.md §6.7), Reading's *Listen* (PIANO.md §6.8), Pieces' with
the hand left out (PIANO.md §6.9), the hand or tune Course plays along with (PIANO.md §6.11), and Theory's
home chords (PIANO.md §6.12).
They are one voice,
and set differently on each side it would only have to be set twice. The player's own piano keys aren't part of it.

**Visual language** (reference mock: `doc/Prototype.dc.html`): dark navy surface,
green primary action, chunky 2px-bordered cards with a hard offset shadow, Bricolage
Grotesque, self-hosted. Feedback never relies on color alone.

---

## 3. The daily goal and the streak

- One goal, in **active minutes** (default 10), and one streak: consecutive local
  days that met it. A today that hasn't met it yet doesn't break the streak.
- **Minutes from both sides add up.** Six on scales and four on melodies meet a
  ten-minute goal.
- Each side keeps its own rule for what counts as active (PIANO.md §7.6, MELODIES.md
  §5), and its own daily records; the total is always derived, never stored, so it
  can't disagree with them.
- **No minute counts twice.** Piano keys played during a Melodies session sound, but
  add nothing: that session is already counting. With the app open in several windows
  the keyboard plays into the one used last, since all of them hear it. When that one closes,
  it plays into the one used before it, and into no other.
- Melodies' *Daily* length (MELODIES.md §7.2) runs for what is left of this goal,
  piano minutes included. The routine's sessions (PIANO.md §6.13) have lengths of their own and
  are not affected by it.

---

## 4. Saved data

Four keys in `localStorage`: one per side, each with its own schema version and
migrations, one for the list of pieces (PIANO.md §6.9) with a version of its own, and one for the
goal, the note volume and the open side. Separate keys keep one's migration from ever touching
another's data.

**The pieces' files are in IndexedDB**, by the piece's id. `localStorage` holds a few megabytes
in all, and once it is full progress stops being saved; a few scores must not do that.

**Several windows share them.** Each window works from its own copy, so before saving
it takes over what another has saved since, and a running session carries on from the
combined records. A session whose preset was reset meanwhile, so that its mode isn't open any
more, plays out without saving to that preset, or the reset would be undone. A window left open across an update that changed a schema stops
saving rather than resetting data it can't read, or dropping fields it doesn't know.

**Any field added to a key moves its version**, with a migration, even one that defaults
when absent: the version is all an older build can tell a newer state by, in storage or in a
backup. The price is that an older build *started* on newer data resets it, so a published
version isn't taken back by publishing the one before it.

**First launch takes over the separate apps' progress.** PlayingChord and
PlayingMelodies are served from the same origin, so their saved state is readable.
Each side copies its predecessor's while it has none of its own.

- The old state is **only read**. The old apps keep working from their own copy, and
  what is practiced there afterwards doesn't come over; a backup file from them does.
- Where the two goals differ, **the lower one** is kept. Any day that met either goal
  alone still meets it, so neither streak gets shorter. An app that was opened but
  never practiced in has no say.
- An iPhone home-screen app has storage of its own, so there the way over is a backup
  file exported from the old app.

**The note volume was Melodies' own until 1.3.0.** Without a shared one yet, the app takes
over the level saved there, and an older Melodies backup still sets it.

**One backup file** holds the goal, the note volume, both sides, each in the format its own app
wrote, and the pieces with their files. Files from either old app therefore restore too, replacing that side alone and
bringing their goal by the first launch's rule: the lower one where the other side was
practiced, else the file's. A
restore replaces rather than merges, says what it will replace, and asks first; it
lands on everything or nothing. This machine's MIDI device is kept, and so is its keyboard's
size. Files from a newer version are refused rather than reset.

The file is **version 2** since it holds pieces, so that an app from before them refuses it
instead of dropping them without a word. Version 1 files still restore, and leave the pieces
already here alone, as a file from either old app does. So does a version 2 file without
pieces, which is what is saved when the browser won't give them up: progress still gets its
backup, and the app says what is missing from it.

---

## 5. Platform

- **Chords, Scales, Reading, Course and playing a piece** need Web MIDI: Chrome, Edge, Opera,
  or Firefox with permission; not Safari. **Melodies** and **Theory** need only Web Audio, iPhone Safari
  first-class.
- **Installable and offline.** A service worker precaches the whole build. The app
  asks for persistent storage, since the browser has the only copy of the stats and the
  pieces.
- **The licenses of what the app is built with** are served with it (`public/licenses.txt`),
  linked beside the version on Home: the built site is a copy of those libraries and fonts,
  and most of their licenses ask for their notice to come along. A new one goes in there.
- **Updates never land mid-session.** A new version waits; Home's card switches to
  it, or it takes over once every window has closed. Switching in one window switches
  them all, so another reloads as well — once it is on Home, never from under a
  session. The app looks for one on launch
  and on returning to the foreground, since iOS resumes an installed app rather than
  relaunching it.
- **Audio** goes through one shared context, unlocked by the first tap. On iOS it is
  declared as playback, so the silent switch doesn't mute it.

---

## 6. Structure

`src/piano` and `src/melodies` **never import each other**. Both may use
`src/shared`; only `src/app` knows both. Within a side, `theory/`, `practice/` and
`storage/` stay pure TypeScript, tested directly.

The screens are tested only as a whole: a smoke run per screen (`e2e/`) drives the
production build in a browser, with a stand-in for a MIDI keyboard on the piano side and
Safari's engine at phone size for Melodies. It answers "does this screen still open,
take input and end", which a player would otherwise find first; how well a mode judges
stays in the unit tests and in playing it. They run in CI but don't hold up a deploy, so
a flaky run can't keep a fix off the site.

Same-named files on the two sides (`dealer`, `progress`, `stats`, `session`) are
deliberately not merged: they solve different problems with the same words. Something
moves to `shared/` when both sides need it to *be* the same, as the streak does, not
because it looks alike.

---

## 7. Resolved Questions

1. **One app, or two?** — *One.* They were split because Melodies needs iPhone Safari
   and PlayingChord blocked browsers without MIDI. That block only ever stood in front
   of a session, so inside one app it can stand in front of the piano sessions alone.
2. **A launcher, one Home, or one merged flow?** — *One Home with a shared goal.* A
   launcher is still two apps; one flow would need a session that suits both a music
   stand and a thumb.

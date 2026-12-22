# Changelog

Spec versions, mirrored by `package.json`. A behavior change is a MINOR entry;
wording-only changes are a PATCH.

Before the merge each side had its own history:
[PlayingChord](history/PIANO-CHANGELOG.md) up to 10.17.0 and
[PlayingMelodies](history/MELODIES-CHANGELOG.md) up to 0.21.0. Version numbers quoted
in PIANO.md, MELODIES.md and code comments below `src/piano` and `src/melodies` are
those.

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

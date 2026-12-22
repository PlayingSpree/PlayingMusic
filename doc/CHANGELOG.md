# Changelog

Spec versions, mirrored by `package.json`. A behavior change is a MINOR entry;
wording-only changes are a PATCH.

Before the merge each side had its own history:
[PlayingChord](history/PIANO-CHANGELOG.md) up to 10.17.0 and
[PlayingMelodies](history/MELODIES-CHANGELOG.md) up to 0.21.0. Version numbers quoted
in PIANO.md, MELODIES.md and code comments below `src/piano` and `src/melodies` are
those.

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

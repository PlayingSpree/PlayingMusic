# Designing a feature in PlayingMusic

The project side of the global `design-feature` skill (`~/.claude/skills/design-feature/SKILL.md`),
which reads this file first. It was this project's own skill until 2026-12-23; that version is in
git: `git log -- .claude/skills/design-feature`.

## The words

- A sitting is a **practice sitting**: Home → session sheet → Stage → Report on the piano side; the
  tap pad over a drone on Melodies. Reading, Pieces and Course each have their own shape.
- `doc/PIANO.md` §3 has the terms (use side, kind, item, combo, prompt, rep exactly).
- **Two or three options** after a draft: the user cuts scope and dislikes a battery of
  sub-decisions. Prefer a setting over a mode, and a default over a setting.

## What to read

- The open tasks on the 🎹PlayingMusic list that touch the same screen or data (ids under The
  brief). Several features are designed and built at once here, so look for what two of them
  share: tabs on Home, words, counts such as "3 clean passes", the beat and its timing allowance,
  chord progressions.
- The side's spec (`doc/PIANO.md` or `doc/MELODIES.md`) and `doc/DESIGN.md` for what is shared.
- `doc/CHANGELOG.md` and `doc/history/` for an earlier version of the same thing: what was tried
  and why it changed. Older notes from play are in git: `git log -p -- doc/FEEDBACK.md`.
- **Past decisions** (non-goals, Resolved Questions, IDEA.md › Decided against) were made for the
  other modes. In two of the first three interviews the user stopped the session for raising them:
  "Ignore the app past decisions. It is for other mode". Write a new mode's exception into the spec
  at build time, without making it a question.

## What use shows

The user's account of a sitting is the main source: the app keeps no log of clicks or sessions.
The second is a *Back up everything* file from Settings, which holds per-combo stats (attempts, the
last 10 outcomes, the last 20 times), daily records and unlock progress. Ask for one only when a
figure in it would change the design, and never commit it.

## Mockups

Use the app's own look: the color tokens in `src/index.css`, the language in `doc/DESIGN.md` §2, the
current component's layout, and real notation where a score shows. When a choice is one to hear
(a tune, a beat), a short playable demo beats a drawing.

## Extra checks

The silent check has these rows beside the skill's:

- Hands on the piano: does it need the mouse mid-session?
- Both kinds: what it does on Scales when it was drawn on Chords, and the reverse.
- Each mode in `MODE_POLICY` (`src/piano/practice/session.ts`).
- Stats: which combos it records to, and what it does to grades, passes and unlocking.
- What the user's own keyboard has: its range, and notes a score asks for beyond it.
- Feedback that does not rely on color alone, and sound off.
- An existing `localStorage` state and an older backup: what each loads as.
- iPhone Safari: Melodies is first-class there; the piano side cannot be played, only read.

## The practical round

One message, once, every line with a recommended answer. It also covers the stats key, any schema
change and new words for PIANO.md §3.

## The brief

The brief is the `content` of the feature's TickTick task, in the list **🎹PlayingMusic** (project
id `6b2b77848f089cbd0b87c9c5`): a designed feature goes to **Ready** (`6b2b77938f081393044b5357`),
and one still to be designed waits in **Design first** (`6b2b77958f0803c1c78ae2e7`).

- One task per part (`Reading 2/3: …`), each ending in something the user can practice with. A part
  that waits opens with `After: [title](url) · played`. Tag `piano` or `melodies`.
- It names the spec sections to update in the same commit. The version is the next free number when
  the part is done, so the brief does not promise one (CHANGELOG.md has the rule).
- Done-when: the unit tests in the pure layers, and the sitting as numbered steps to walk with
  `?midi=sim` (the `verify` skill), naming any step that needs the real keyboard.
- Write "item 3", never a hash sign before a word or number.

## How it has gone

Three interviews on 2026-12-23, read from the session logs: Reading (sight-reading), Pieces (the
user's own sheet music) and Course (a piano course's rhythms). All three were being built the same
day.

- **Four to six moments, then one round** that closed on "All good" or one changed line.
- **Answers are short**: "The draft", "the draft + A B as a switch", "Own speed + beat switch". The
  user often wants the options too, as switches that start off.
- **"Why?" found a hole.** Asked why repeats are not followed, the session saw that first and
  second endings would play wrong, and a Repeats switch came out of it.
- **The cross-check was asked for each time**: with the other plans and the TickTick list, near the
  end. It found the shared tabs, words and counts late; done first, it feeds the drafts. A check
  for other design *sessions* running at the same time was offered and declined ("its rare").

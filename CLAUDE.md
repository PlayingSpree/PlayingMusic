# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

PlayingMusic: a client-side-only web app for learning music. React + TypeScript +
Vite + Zustand + Tailwind; no backend, everything persists to `localStorage`. It is
two apps merged with their git histories, now two sides of one:

- **piano** (`src/piano`, was PlayingChord) — Chords, Scales and Reading on a MIDI keyboard.
  Needs Web MIDI (Chrome/Edge/Opera; no Safari); deliberately no mouse/QWERTY
  fallback.
- **melodies** (`src/melodies`, was PlayingMelodies) — relative-pitch ear training on
  a tap pad over a drone. Phone browsers, **iPhone Safari first-class**.

They share one Home, one Settings, one daily goal and streak, and one backup file.
Players hold real saved state, so a schema change old data can't load needs a version
bump and a migration (each side's `storage/migrate.ts`).

## The specs

| File | Covers | Cited from |
|---|---|---|
| [doc/DESIGN.md](doc/DESIGN.md) | what the whole app shares; wins where they disagree | `src/app`, `src/shared` |
| [doc/PIANO.md](doc/PIANO.md) | Chords, Scales and Reading | `src/piano` |
| [doc/MELODIES.md](doc/MELODIES.md) | Melodies | `src/melodies` |

**A bare `§6.2` in a comment means the spec of the folder it's in.** Name the file when
citing another one.

Read the sections a change touches before coding; don't re-decide things they already
resolve (each ends in Resolved Questions). When a change intentionally alters product
behavior, update the spec in the same commit.

They record **decisions and their rationale**, not type declarations: for shapes they
describe what they mean and point at the source file. Don't paste `interface` blocks,
directory trees, dependency lists or build sequencing into them. Those drift
unnoticed; the prose is what can't be recovered by opening the code.

One version covers all three: [CHANGELOG.md](doc/CHANGELOG.md) holds the history and
`package.json` and DESIGN.md mirror it. A behavior change adds a MINOR entry and bumps
them in the same commit; wording-only changes are a PATCH. Version numbers in older
comments (9.x, 10.x, 0.x) are the separate apps'. Don't date code comments by hand;
only comment a version where current behavior must be read against a previous one
(migrations, schema notes).

[doc/IDEA.md](doc/IDEA.md) is the order of what's next.

## Commands

Local `npm` is buggy on this machine: use `npx npm@11 …` for installs
(`npx npm@11 install -D pkg`). `npm run …` scripts work.

```sh
npm run dev                              # dev server (http://localhost:5173)
#   …?midi=sim                           # dev-only simulated MIDI, played via QWERTY (A=C4…, Z/X octave)
npm test                                 # all tests, single run
npm test -- src/piano/theory/foo.test.ts # single test file
npm test -- -t "name"                    # tests matching name
npm run test:watch                       # vitest watch mode
npm run lint                             # oxlint (not ESLint)
npm run format                           # prettier --write (md files ignored)
npm run build                            # tsc -b typecheck + vite build
```

CI (GitHub Actions) runs lint → format:check → test → build; run these locally before
committing.

## Architecture ([DESIGN.md](doc/DESIGN.md) §6)

- **`src/piano` and `src/melodies` never import each other.** Both may import
  `src/shared`; only `src/app` knows both.
- **`theory/`, `practice/` and `storage/` are pure TypeScript** with no DOM, MIDI or
  audio dependencies, on both sides, and unit-tested directly. Only `midi/`, `audio/`,
  `components/` and `store/` touch the platform.
- `src/shared` — days/goal/streak arithmetic, the app store (goal, open side), the
  `localStorage` wrapper, the audio context, the UI kit, the service worker.
- `src/app` — the shell: which screen shows, Home's frame, Settings' frame, backup.
- Same-named files on the two sides (`dealer`, `progress`, `stats`, `session`) solve
  different problems. Share something when both sides need it to *be* the same, not
  because it looks alike.

Piano: a **Chord** is root pitch-class + `ChordType` (interval data); a **VoicingRule**
is data — composable constraints (bass / span / doubling) or a two-hand degree pattern
— and matching held MIDI notes is always against the *rule*, never against the example
voicing drawn on the staff; stats and weighted generation are keyed per **combo**
`(root, typeId, voicingId)`.

Melodies: the session runner (`practice/session.ts`) is a pure state machine that emits
audio and timer effects, which the store carries out. Audio sits behind one interface
(`audio/sound.ts`).

## Conventions

- TypeScript is `strict` **plus `noUncheckedIndexedAccess`** — expect `T | undefined`
  from array indexing.
- Prettier: no semicolons, single quotes; `*.md` is ignored (docs stay
  hand-formatted). Line endings are LF, enforced via `.gitattributes`.
- New chord types and voicing rules, and Melodies' presets and unlock orders, are
  *data*, not logic changes.
- Degrees are always numbers with ♭/♯ (1, ♭2, 2 … 7), never note names.
- Never write the old apps' keys (`playingchord:state`, `playingmelodies:state`): they
  are read once and stay theirs.

## Git

Work happens on `dev`. `master` is the deployed branch (CI and the Pages deploy run on
pushes to it), updated by fast-forwarding it to `dev` (`git push origin dev:master`).
Commit and push only when asked. Origin is GitHub
(`github.com/PlayingSpree/PlayingMusic`), live at
https://playingspree.github.io/PlayingMusic/.

## Working with me

- **Clarify and confirm before acting.** Before making changes, restate how you
  understand the request (scope, approach, files touched) and wait for my
  go-ahead. If anything is ambiguous — unclear scope, more than one reasonable
  interpretation, or a detail the spec doesn't resolve — ask a short clarifying
  question instead of guessing and building the wrong thing.
- Exceptions: simple, unambiguous requests (a one-line fix, a rename, a typo) and
  read-only work (answering questions, exploring or explaining code, running
  tests) can proceed without confirmation.
- In design talks, recommend one shape rather than a battery of options.
- A feature whose shape is still open is designed with the global `design-feature` skill
  (`~/.claude/skills/design-feature/`). It reads [.claude/design-feature.md](.claude/design-feature.md)
  first: this app's sources, extra checks, where briefs go and how past interviews went. A
  lesson about this app goes there, one for any project into the skill.

## Task tracker (TickTick)

Open tasks live in TickTick (`ticktick` MCP server): list **🤖Claude Projects** (project
id `6abf47718f088b3af757530f`), columns **PlayingChord** (id `6abf477c8f089f3768f08dd7`)
for the piano side and **PlayingMelodies** (id `6ac1c9068f084dbfa89e41c5`). The user
edits it from the phone app, so re-read it instead of relying on what the session saw
earlier.

- "Add a todo" / "remind me to …" → create a task there. Keep the title short; put the detail in `content`.
- "What's left?" / "my tasks" → list both columns' open tasks.
- When you're confident the work a task covers is done, mark it complete and tell the user you did. At the end of a session, offer to log feature or idea follow-ups only; don't add tasks unasked.
- Don't write `#` followed by a word or number in titles or content: TickTick turns it into a tag. Write "item 3", not "#3".
- Keep secrets, credentials and vulnerability details out of task text; point to the local file instead.

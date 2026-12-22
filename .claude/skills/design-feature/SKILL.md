---
name: design-feature
description: Design a PlayingMusic feature with the user by interview - moments from a practice sitting, each with a draft or a mockup and a few lettered alternatives, then one practical round - and write the brief onto its TickTick task. Use when the user asks to design or be interviewed on a feature ("design this feature", "interview me on chord-by-ear"), picks up a task about feel or about what the app shows whose shape is still open, or types /design-feature.
---

# Design a feature

The user designs by **reacting**. A broad question ("how should ear mode work?") pulls out the
safe average; a concrete point in a sitting and a short draft pull out what they want. So every
question here is a **moment**: a point in a practice sitting (Home → session sheet → Stage →
Report), with a **draft** of how it goes with the feature in place.

- **The draft is the shape you recommend**: a mockup when it shows on screen, else three to eight
  lines of "you do X, the app does Y".
- **Two or three alternatives follow it**, lettered, one per line, each a real other way the same
  moment could go. Picks combine ("the draft + B"); "more" gets a fresh set.
- **One question ends the message**, pushing one level down. One moment per message.
- **Small choices are yours.** The user cuts scope and dislikes a battery of sub-decisions: decide
  them, list them under the draft as "Decided, say if not", and prefer the leaner shape (a setting
  over a mode, a default over a setting).
- **An answer past the alternatives is the best kind.** Take it in the user's words. When it is
  not the draft alone, the next moment replays it as a draft so they confirm it as it plays.
- **Every message stands on its own**: quote the spec line or task text you lean on beside its
  section number.

The user can say, at any point: **you decide** (draft it, say it plainly, ask keep or change),
**skip**, **back** (reopen the last moment), **sketch** (show it).

One feature a session. The session designs and writes the brief; it changes no code and no spec.

**Mockups** use the app's own look: the color tokens in `src/index.css`, the language in doc/DESIGN.md
§2, the current component's layout. Show them inline when the session has a tool for that;
otherwise write one HTML file in the scratchpad and open it in the browser. Made-up figures are
said to be made up.

## The sketch

Keep `<scratchpad>/<slug>-sketch.md` and update it after every answer; the write-back is checked
against it, and it survives a compaction. Sections: **Seed**; **How it is today** (file and line,
spec section); **What practice shows** (each figure with what it cannot say); **Moments** (the
draft and alternatives in a line each); **Answers**, numbered, in the user's words; **Decided**
(your own small choices); **Open**.

## 1. Context, before the first question

Read, without asking the user:

- The task whole, and the other open tasks in that side's column that touch the same screen
  or data (CLAUDE.md › Task tracker has the ids).
- The side's spec (`doc/PIANO.md` or `doc/MELODIES.md`) and `doc/DESIGN.md` for what is shared.
  In PIANO.md: §3 Terms (use side, kind, item, combo, prompt, rep exactly), the sections the
  feature touches, and §1 Non-goals and §9 Resolved Questions for anything it reopens.
- `doc/CHANGELOG.md` and `doc/history/` for an earlier version of the same thing: what was tried and why it changed.
  Older notes from play are in git: `git log -p -- doc/FEEDBACK.md`.
- The code as it is.

**What practice shows** has two sources. The user's account of a sitting is the main one: the app
keeps no log of clicks or sessions. The second is a *Back up everything* file from Settings, which
holds per-combo stats (attempts, the last 10 outcomes, the last 20 times), daily records and
unlock progress. Ask for one only when a figure in it would change the design, and never commit it.

Five checks come before the first moment:

- **The screen the first draft stands on.** Read its §7 section and its component, so the draft
  does not place a control in something that is not there.
- **The reason holds.** When the want gives a reason ("too slow", "I never see X"), test it
  against the code, the spec or a backup. A reason that fails goes to the user first, as one
  question: does the want stand for another reason?
- **Every control that makes it.** List each place that starts or changes the thing being designed
  (Home, the sheet, the Stage, Settings, an editor), with file and line.
- **How it is drawn today.** Read the component behind the first mockup and draw it as it is.
- **What it reopens.** A non-goal, a resolved question or a changelog entry it contradicts is
  quoted in the seed, with the reason it was decided.

Done when the sketch holds how it works today with file and line, and the result of the five checks.

## 2. Seed

Write back in a few lines: the want in the user's words (the task quoted), how it is today, what
it reopens. Then **moment 1 is the moment the want came from**. When the task does not say, ask
for it: "When did you last want this, and what were you playing?" That is moment 1's one question,
and its draft comes in the next message.

Done when the sketch holds that moment and the want in one line the user said yes to. A want that
splits becomes several features: design the first, and name the rest for tasks of their own.

## 3. Moments

No fixed list. Each next moment is the one the last answer opened, and the user can name one. A
message holds: the last answer in one line; where in the sitting this is and what happens there
today; the draft; the alternatives; the question.

While drafting:

- Count what the draft adds to every rep and to every session start, in clicks and in time.
- What follows from an answer is stated in the next draft as settled; only what is open is asked.
- A draft that rests on something untested carries one line: what would show it wrong.
- An answer that contradicts an earlier one or the spec: say so once, ask which wins.

**The silent check** runs when a moment opens nothing new. A row the feature reaches and nothing
has answered gets a moment when it has a visible side, else a line in the practical round.

1. The hundredth rep: is it still quick, or in the way?
2. Hands on the piano: does it need the mouse mid-session?
3. A miss, and a mistake in setup: how is each recovered?
4. Both sides: what it does on Scales when it was drawn on Chords, and the reverse.
5. Each mode: Learn, Daily, Free, Song (`MODE_POLICY` in `src/piano/practice/session.ts`).
6. Stats: which combos it records to, and what it does to grades, passes and unlocking.
7. Saved data: what an existing `localStorage` state and an older backup load as.
8. Feedback that does not rely on color alone, and sound off.
9. Turning it off.

Done when a moment opens nothing new and every row is answered or placed.

## 4. The practical round

One message, once. List what the moments left open, each with your recommended answer and a short
reason, so "all good" settles the round. It covers, where they apply: where the control lives and
its default; the stats key and any schema change; new words for §3 Terms; and the order of work
when it is more than one session, each part ending in something the user can practice with.

A choice the user cannot see (a field's name, a module's place) is decided and stated.

## 5. Write-back

Show, for the user's yes:

1. **What gets built**: every line maps to a numbered answer or to Decided. A line from neither is
   flagged.
2. **A sitting with it in place**: the user's gestures in order, against "new compared with today".
3. **What it changes in the spec**: each spec section, non-goal and resolved question, and
   the version bump (CHANGELOG.md has the rule).
4. **Left out**, on purpose.
5. **The weakest line**, and what in the build would show it wrong.

A yes that carries a change gets the changed lines shown before anything is written.

## 6. Write the brief

The brief is the TickTick task's `content`, and it stands on its own: a session that never saw
this conversation builds from it. Update the feature's own task, or create one in that side's
column when it has none. It holds:

- the want in the user's first words, under `Was:`;
- what gets built, with the user's own words where an answer shaped it;
- the files, and the spec sections to update in the same commit, with the version bump;
- done-when: the unit tests in the pure layers, and the sitting as numbered steps to walk with
  `?midi=sim` (the `verify` skill), naming any step that needs the real keyboard;
- what was left out, and `Designed: <date>`.

Re-read the task before writing, since the user edits from the phone. Write "item 3", never a hash
sign before a word or number. Read the task back after: the stored text is the check.

Then report the task, and in a line or two how the interview went: answers that went past the
alternatives, and any fact found late. Offer to add what went wrong to this skill.

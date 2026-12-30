# PlayingMusic

A web app for learning music: practice chords, scales, sight-reading, a piano
course's rhythms and your own scores on a MIDI keyboard, and train your ear for
melodies and learn to read key signatures on any phone. One daily goal and streak counts all of it.

**Live at https://playingspree.github.io/PlayingMusic/**

See **[DESIGN.md](doc/DESIGN.md)** for the design, with
[PIANO.md](doc/PIANO.md) and [MELODIES.md](doc/MELODIES.md) for each side.

> Created by an LLM (Claude Code).

## Requirements

- **Melodies and Theory:** any current browser, iPhone Safari included. Installable to the home
  screen and works offline.
- **Chords, Scales, Reading, Course and Pieces:** a **MIDI keyboard** and a browser with **Web MIDI** — Chrome,
  Edge, or Opera (Firefox 108+ with permission; not Safari).
- Node.js 24+ for development.

## Coming from PlayingChord or PlayingMelodies

Opened in the same browser, on the same site, PlayingMusic copies your progress from
both on first launch and leaves theirs alone. Anywhere else (another device, or an
iPhone home-screen app), export a backup in the old app and restore it in
PlayingMusic's Settings.

## Development

```sh
npm install
npm run dev        # start the dev server
npm test           # run unit tests (vitest)
npm run lint       # oxlint
npm run format     # prettier
npm run build      # typecheck + production build
```

No MIDI keyboard at hand? `http://localhost:5173/?midi=sim` (dev only) simulates one,
played from the QWERTY row (A = C4, W = C♯4, … ' = F5), with Z / X shifting it an
octave down / up for the longer scale runs.

Stack: React + TypeScript + Vite, Zustand, Tailwind CSS, VexFlow and
OpenSheetMusicDisplay (notation), Vitest. Client-side only — no accounts, no server;
everything persists in the browser (`localStorage`, and IndexedDB for the scores you add).

## Deployment

A fully static site: `npm run build` produces `dist/` with a **relative base path**, so
it runs from any static host or subdirectory unchanged.

**GitHub Pages** is wired up in `.github/workflows/deploy.yml`: every push to `master`
builds, tests, and publishes. One-time setup for a new remote: repo **Settings → Pages →
Build and deployment → Source: "GitHub Actions"**. To try an unreleased change on the
real site, run the Deploy workflow by hand on `dev`; there is one site per repo, so this
*replaces* the live build until it is run from `master` again (the `github-pages`
environment has to allow `dev`).

Progress carries over from the older apps only when PlayingMusic is served from the
**same origin** as they are (`https://<user>.github.io`).

The site is a PWA: an open or installed copy keeps running the build it started with
until Home's *Update ready* card is used or all its windows have closed. The build tag
on Home says which build that is. The service worker isn't active in `npm run dev`; use
`npm run build && npm run preview` to try install and offline behavior locally.

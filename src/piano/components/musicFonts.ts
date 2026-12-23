// The fonts the staff is drawn with. The vexflow/bravura entry holds them and
// starts loading them at import; drawing before they are in would misplace every
// glyph, so each draw waits for them. VexFlow.loadFonts would fetch them again,
// from a CDN, and draw nothing offline (§7; DESIGN.md §5).
export async function musicFontsReady(): Promise<void> {
  await Promise.all(
    ['Bravura', 'Academico'].map((font) => document.fonts.load(`1em ${font}`)),
  )
}

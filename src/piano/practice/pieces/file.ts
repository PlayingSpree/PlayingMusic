// What a file added as a piece turns out to be (PIANO.md §6.9). This stands in
// front of the score library, which takes text that is no XML for a web address
// and fetches it: that would send the file's text out of the browser. So only
// what looks like XML or a zip gets through. Pure.

export type ScoreContent =
  | { kind: 'xml'; text: string }
  | { kind: 'mxl'; bytes: Uint8Array<ArrayBuffer> }

// Far beyond any score; more would only freeze the page.
export const MAX_FILE_BYTES = 20_000_000

const ZIP = [0x50, 0x4b, 0x03, 0x04]

export function readScoreFile(
  bytes: Uint8Array<ArrayBuffer>,
): ScoreContent | null {
  if (bytes.length > MAX_FILE_BYTES) return null
  if (ZIP.every((byte, i) => bytes[i] === byte)) return { kind: 'mxl', bytes }
  const text = decode(bytes).trim()
  return text.startsWith('<') ? { kind: 'xml', text } : null
}

// Some programs write MusicXML as UTF-16. The decoder takes the byte order mark
// away.
function decode(bytes: Uint8Array<ArrayBuffer>): string {
  const [first, second] = bytes
  const encoding =
    first === 0xff && second === 0xfe
      ? 'utf-16le'
      : first === 0xfe && second === 0xff
        ? 'utf-16be'
        : 'utf-8'
  return new TextDecoder(encoding).decode(bytes)
}

// A piece is named after its file: the title inside is "Untitled score" more
// often than not.
export function pieceName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').trim() || fileName
}

const EXPORT_HOW =
  'In MuseScore, open the score, then File → Export → MusicXML, and add that file.'

// Why a file can't be a piece, when its name alone says so.
export function wrongKind(fileName: string): string | null {
  if (/\.msc[zx]$/i.test(fileName)) {
    return `“${fileName}” is MuseScore’s own format. ${EXPORT_HOW}`
  }
  if (/\.pdf$/i.test(fileName)) {
    return `“${fileName}” is a picture of the music, and notes can’t be read out of it. If you have the score itself: ${EXPORT_HOW}`
  }
  return null
}

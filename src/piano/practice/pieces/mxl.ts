// The score inside an .mxl, which is a zip (PIANO.md §6.9). Opened here rather than
// by the score library, which unpacks whatever a file holds to its end: two
// megabytes can hold gigabytes, and what a zip says of its size may be a lie. What
// comes out goes by the same rules as a file that was never packed. Pure.

import { MAX_FILE_BYTES, readScoreFile, type ScoreContent } from './file'

const END = 0x06054b50
const END_BYTES = 22
const ENTRY = 0x02014b50
const ENTRY_BYTES = 46
const LOCAL_BYTES = 30
const STORED = 0
const DEFLATED = 8

interface Entry {
  method: number
  size: number // packed
  at: number // of the header in front of its data
}

// The score's XML. Rejects a file that has none or is damaged.
export async function scoreText(content: ScoreContent): Promise<string> {
  if (content.kind === 'xml') return content.text
  const { bytes } = content
  const entries = listEntries(bytes)
  const container = entries.get('META-INF/container.xml')
  const named =
    container &&
    /<rootfile\b[^>]*\sfull-path\s*=\s*(["'])(.*?)\1/.exec(
      new TextDecoder().decode(await unpack(bytes, container)),
    )?.[2]
  const entry = entries.get(named ?? '') ?? likelyScore(entries)
  const score = entry && readScoreFile(await unpack(bytes, entry))
  if (score?.kind !== 'xml') throw new Error('No score in the file')
  return score.text
}

// For a file whose container names none, or one that isn't there.
function likelyScore(entries: ReadonlyMap<string, Entry>): Entry | undefined {
  const names = [...entries.keys()].filter(
    (name) => !/^(META-INF|__MACOSX)\//.test(name),
  )
  const name =
    names.find((n) => /\.musicxml$/i.test(n)) ??
    names.find((n) => /\.xml$/i.test(n))
  return name === undefined ? undefined : entries.get(name)
}

// What a zip lists at its end. Reading past the end of a damaged one throws.
function listEntries(bytes: Uint8Array<ArrayBuffer>): Map<string, Entry> {
  const view = viewOf(bytes)
  let end = bytes.length - END_BYTES
  while (view.getUint32(end, true) !== END) end--
  const entries = new Map<string, Entry>()
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== ENTRY) throw new Error('Damaged zip')
    const nameEnd = at + ENTRY_BYTES + view.getUint16(at + 28, true)
    const name = bytes.subarray(at + ENTRY_BYTES, nameEnd)
    entries.set(new TextDecoder().decode(name), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    })
    at = nameEnd + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return entries
}

async function unpack(
  bytes: Uint8Array<ArrayBuffer>,
  { method, size, at }: Entry,
): Promise<Uint8Array<ArrayBuffer>> {
  const view = viewOf(bytes)
  const from =
    at +
    LOCAL_BYTES +
    view.getUint16(at + 26, true) +
    view.getUint16(at + 28, true)
  const packed = bytes.subarray(from, from + size)
  if (method === STORED) return packed
  if (method !== DEFLATED) throw new Error('Packed in an unknown way')
  const reader = new Blob([packed])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > MAX_FILE_BYTES) {
      await reader.cancel()
      throw new Error('Too big for a score')
    }
    chunks.push(value)
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
}

const viewOf = ({ buffer, byteOffset, byteLength }: Uint8Array<ArrayBuffer>) =>
  new DataView(buffer, byteOffset, byteLength)

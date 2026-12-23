import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES, readScoreFile } from './file'
import { scoreText } from './mxl'

const SCORE = '<score-partwise/>'
const container = (path: string) =>
  `<?xml version="1.0"?><container><rootfiles><rootfile media-type="x" full-path="${path}"/></rootfiles></container>`

// A zip of these files. `claims` is the unpacked size it gives for each, true or not.
function zip(
  files: Record<string, string | Uint8Array>,
  { stored = false, claims = 7 } = {},
): Uint8Array<ArrayBuffer> {
  const local: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  const header = (length: number, fields: [number, 2 | 4, number][]) => {
    const view = new DataView(new ArrayBuffer(length))
    for (const [at, size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true)
      else view.setUint32(at, value, true)
    }
    return new Uint8Array(view.buffer)
  }
  for (const [path, content] of Object.entries(files)) {
    const name = new TextEncoder().encode(path)
    const plain =
      typeof content === 'string' ? new TextEncoder().encode(content) : content
    const data = stored ? plain : deflateRawSync(plain)
    const method = stored ? 0 : 8
    local.push(
      header(30, [
        [0, 4, 0x04034b50],
        [8, 2, method],
        [26, 2, name.length],
      ]),
      name,
      data,
    )
    central.push(
      header(46, [
        [0, 4, 0x02014b50],
        [10, 2, method],
        [20, 4, data.length],
        [24, 4, claims],
        [28, 2, name.length],
        [42, 4, offset],
      ]),
      name,
    )
    offset += 30 + name.length + data.length
  }
  const end = header(22, [
    [0, 4, 0x06054b50],
    [10, 2, Object.keys(files).length],
    [16, 4, offset],
  ])
  return new Uint8Array(Buffer.concat([...local, ...central, end]))
}

const read = async (bytes: Uint8Array<ArrayBuffer>) => {
  const content = readScoreFile(bytes)
  if (content === null) throw new Error('Not let through')
  return scoreText(content)
}

describe('scoreText', () => {
  it('finds the score the container names, packed or not', async () => {
    const files = {
      'META-INF/container.xml': container('music/score.xml'),
      'other.musicxml': '<other/>',
      'music/score.xml': `\ufeff${SCORE}\n`,
    }
    expect(await read(zip(files))).toBe(SCORE)
    expect(await read(zip(files, { stored: true }))).toBe(SCORE)
  })

  it('takes the likely one where the container is no help', async () => {
    for (const path of ['gone.xml', '../../a.xml', 'https://example.com/a']) {
      const files = {
        'META-INF/container.xml': container(path),
        'a.txt': 'hello',
        'a.xml': SCORE,
      }
      expect(await read(zip(files))).toBe(SCORE)
    }
    expect(await read(zip({ 'a.musicxml': SCORE }))).toBe(SCORE)
  })

  // The library would fetch such text as an address.
  it('refuses what is no XML inside either', async () => {
    for (const inside of [
      'https://example.com/score.xml',
      zip({ 'a.xml': SCORE }),
      '',
    ]) {
      await expect(read(zip({ 'a.xml': inside }))).rejects.toThrow()
    }
    await expect(read(zip({ 'a.txt': SCORE }))).rejects.toThrow()
  })

  it('stops unpacking past the size of any score, whatever the zip says', async () => {
    const bomb = new Uint8Array(MAX_FILE_BYTES * 3).fill(0x20)
    bomb[0] = 0x3c
    const packed = zip({ 'a.xml': bomb }, { claims: 100 })
    expect(packed.length).toBeLessThan(100_000)
    await expect(read(packed)).rejects.toThrow('Too big')
  })

  it('refuses a damaged zip', async () => {
    const whole = zip({ 'a.xml': SCORE.repeat(50) })
    const broken = whole.slice()
    broken.fill(0xff, 40, 50)
    for (const bytes of [whole.slice(0, 60), whole.slice(0, 4), broken]) {
      await expect(read(bytes)).rejects.toThrow()
    }
  })
})

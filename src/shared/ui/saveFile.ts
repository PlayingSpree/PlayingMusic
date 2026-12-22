// Saves a JSON file. On a phone the share sheet is the dependable way: an
// installed iOS web app can open an <a download> in a viewer with no way
// back. Elsewhere a plain download.
export async function saveFile(json: string, name: string): Promise<void> {
  const file = new File([json], name, { type: 'application/json' })
  const touch = window.matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

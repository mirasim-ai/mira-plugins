import { restoreElements } from '@excalidraw/excalidraw'

// A downloaded trial never borrows the surrounding page's file handle.
export const host = document.querySelector('meta[name=mira-trial]') ? null : window.space
const limit = 100 * 1024 * 1024
const fail = code => { throw Object.assign(new Error(code), { code }) }

export function parseScene(source) {
  if (!source.trim()) return { elements: [] }
  try {
    const data = JSON.parse(source)
    if (data.type !== 'excalidraw' || !Array.isArray(data.elements)) fail('invalid')
    const { gridSize, gridStep, gridModeEnabled, viewBackgroundColor } = data.appState ?? {}
    const appState = { gridSize, gridStep, gridModeEnabled, viewBackgroundColor }
    const files = data.files ?? {}
    for (const file of Object.values(files)) {
      if (!/^data:image\//i.test(file.dataURL)) fail('invalid')
    }
    // Check before replacing an unsaved scene. Never write back a partial
    // conversion if a newer editor introduced a shape we cannot restore.
    const live = data.elements.filter(el => !el.isDeleted)
    const elements = restoreElements(live, null, { repairBindings: true })
    if (elements.length !== live.length || elements.some(el => el.type === 'image' && !files[el.fileId])) fail('invalid')
    return { elements, appState, files, scrollToContent: true }
  } catch {
    fail('invalid')
  }
}

export async function readBoard(file) {
  if (file) {
    if (file.size > limit) fail('too_large')
    return { name: file.name, scene: parseScene(await file.text()) }
  }
  const api = host.artifact
  const { name, mode, size, hash } = await api.info()
  if (size > limit) fail('too_large')
  const bytes = new Uint8Array(size)
  for (let offset = 0; offset < size;) {
    const part = await api.read(offset, 512 * 1024)
    const binary = atob(part.base64)
    if (size !== part.size || !binary.length) fail('conflict')
    for (let i = 0; i < binary.length; i++) bytes[offset++] = binary.charCodeAt(i)
  }
  // Don't edit a mix of two revisions if the original changed mid-read.
  if (crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    if (Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('') !== hash) fail('conflict')
  } else if ((await api.info()).hash !== hash) fail('conflict')
  return { name, mode, hash, scene: parseScene(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
}

export async function writeBoard(source, baseHash, name) {
  const api = host.artifact
  const bytes = new TextEncoder().encode(source)
  if (bytes.length > limit) fail('too_large')
  const { writeId, chunkMax } = await api.writeBegin(bytes.length)
  for (let offset = 0; offset < bytes.length; offset += chunkMax) {
    const part = bytes.subarray(offset, offset + chunkMax)
    let binary = ''
    for (let i = 0; i < part.length; i += 8192) binary += String.fromCharCode(...part.subarray(i, i + 8192))
    const { received } = await api.writeChunk(writeId, offset, btoa(binary))
    if (received !== offset + part.length) fail('unavailable')
  }
  if (name) return api.commit({ writeId, as: 'newFile', name })
  // artifact.commit() in SDK v1 pins the initial hash. A second save must
  // use the hash returned by the preceding successful commit or reload.
  return host.call('artifact.commit', { handle: api.handle(), as: 'version', writeId, baseHash })
}

export function download(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}

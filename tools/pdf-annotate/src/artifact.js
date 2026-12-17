// Mira Artifact Workbench binary bridge (chunked base64 read/write + SHA-256 verification).
// Trial HTML includes <meta name="mira-trial"> and never touches window.space.
export const host =
  typeof document !== 'undefined' && document.querySelector('meta[name="mira-trial"]')
    ? null
    : (typeof window !== 'undefined' ? window.space ?? null : null)

const MAX_BYTES = 100 * 1024 * 1024
const READ_CHUNK = 512 * 1024

function fail(code) {
  return Object.assign(new Error(code), { code })
}

export function isPdfBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 5) return false
  // PDF header "%PDF-" may appear within the first 1024 bytes per spec.
  const end = Math.min(bytes.length - 4, 1024)
  for (let i = 0; i <= end; i++) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return true
    }
  }
  return false
}

export function bytesToBase64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

export function base64ToBytes(b64) {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

export async function readLocalPdf(file) {
  if (file.size > MAX_BYTES) throw fail('too_large')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isPdfBytes(bytes)) throw fail('invalid')
  return { name: file.name || 'document.pdf', mode: 'local', hash: null, bytes }
}

export async function readHostPdf() {
  const api = host?.artifact
  if (!api) throw fail('unavailable')
  const { name, mode, size, hash } = await api.info()
  if (size > MAX_BYTES) throw fail('too_large')
  const bytes = new Uint8Array(size)
  for (let offset = 0; offset < size;) {
    const part = await api.read(offset, READ_CHUNK)
    const binary = atob(part.base64)
    if (size !== part.size || !binary.length) throw fail('conflict')
    for (let i = 0; i < binary.length; i++) bytes[offset++] = binary.charCodeAt(i)
  }
  // Verify full-file SHA-256 so we never edit a torn mid-write revision.
  if (crypto.subtle && hash) {
    if ((await sha256Hex(bytes)) !== hash) throw fail('conflict')
  } else if (hash && (await api.info()).hash !== hash) {
    throw fail('conflict')
  }
  if (!isPdfBytes(bytes)) throw fail('invalid')
  return { name, mode, hash, bytes }
}

export async function writeHostPdf(bytes, baseHash, copyName) {
  const api = host?.artifact
  if (!api) throw fail('unavailable')
  if (bytes.length > MAX_BYTES) throw fail('too_large')
  const { writeId, chunkMax } = await api.writeBegin(bytes.length)
  const step = chunkMax || READ_CHUNK
  for (let offset = 0; offset < bytes.length; offset += step) {
    const part = bytes.subarray(offset, offset + step)
    const { received } = await api.writeChunk(writeId, offset, bytesToBase64(part))
    if (received !== offset + part.length) throw fail('unavailable')
  }
  if (copyName) {
    return api.commit({ writeId, as: 'newFile', name: copyName })
  }
  // SDK v1 artifact.commit() pins the initial handle hash; pass latest baseHash explicitly
  // via host.call so consecutive saves advance safely without false conflicts.
  return host.call('artifact.commit', {
    handle: api.handle(),
    as: 'version',
    writeId,
    baseHash,
  })
}

export function downloadPdf(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

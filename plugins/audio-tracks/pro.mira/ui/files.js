// The project's files, through the handle Mira gave this page (its folder, nothing outside it).
const Files = (() => {
  const api = space.artifact
  const CHUNK = 512 * 1024
  const SOUND = /\.(wav|mp3|m4a|aac|flac|ogg|oga|opus|aiff?)$/i
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const meta = () => api.meta()
  const dirName = (rel) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : '')

  function decode(b64) {
    const s = atob(b64), out = new Uint8Array(s.length)
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
    return out
  }
  function encode(bytes) {
    let s = ''
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768))
    return btoa(s)
  }

  async function patient(run) {
    for (let k = 0; ; k++) {
      try { return await run() } catch (e) {
        if (e.code !== 'rate_limited' || k > 60) throw e
        await wait(120 + 40 * Math.min(k, 10))
      }
    }
  }

  const info = (rel) => patient(() => api.at(rel).info())

  // The whole file, four pieces at a time.
  async function bytes(rel, size, onPart) {
    const out = new Uint8Array(size)
    let next = 0, done = 0
    const lane = async () => {
      while (next < size) {
        const at = next
        next += CHUNK
        const part = decode((await patient(() => api.at(rel).read(at, CHUNK))).base64)
        out.set(part.subarray(0, size - at), at)
        done += part.length
        onPart?.(Math.min(1, done / size))
      }
    }
    await Promise.all([lane(), lane(), lane(), lane()])
    return out
  }

  // Sound files of the folder and of the folders in it.
  async function sounds() {
    const found = []
    const look = async (dir) => {
      const { entries } = await patient(() => api.list(dir || '.'))
      for (const e of entries) if (e.kind === 'file' && SOUND.test(e.name) && !e.name.startsWith('.')) found.push(dir + e.name)
      return entries.filter((e) => e.kind === 'dir' && !e.name.startsWith('.'))
    }
    for (const d of (await look('')).slice(0, 20)) await look(d.name + '/').catch(() => [])
    return found
  }

  const text = () => patient(() => api.text())

  // Save the project over the version it was read from. Straight to the bridge: the SDK's own commit() keeps the hash
  // the page was opened with, and this page saves many times.
  async function saveText(body, baseHash) {
    const data = new TextEncoder().encode(body)
    const { writeId } = await api.writeBegin(data.length)
    await api.writeChunk(writeId, 0, encode(data))
    return space.call('artifact.commit', { handle: api.handle(), writeId, as: 'version', baseHash })
  }

  // Begun on the press, before the bytes exist: rendering may take longer than a press counts for.
  const beginExport = async () => (await api.writeBegin()).writeId
  async function finishExport(writeId, data, name) {
    let next = 0
    const lane = async () => {
      while (next < data.length) {
        const at = next
        next += CHUNK
        await patient(() => api.writeChunk(writeId, at, encode(data.subarray(at, at + CHUNK))))
      }
    }
    await Promise.all([lane(), lane(), lane(), lane()])
    return space.call('artifact.commit', { handle: api.handle(), writeId, as: 'newFile', name })
  }

  return { meta, info, bytes, sounds, text, saveText, beginExport, finishExport, dirName, onChange: (cb) => api.onChange(cb) }
})()

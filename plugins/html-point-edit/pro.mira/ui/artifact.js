const files = (() => {
  const maxBytes = 8 * 1024 * 1024
  const api = space.artifact

  async function read() {
    const meta = await api.info()
    if (meta.size > maxBytes) throw { code: 'too_large' }
    const data = new Uint8Array(meta.size)
    for (let offset = 0; offset < meta.size;) {
      const { base64, size } = await api.read(offset, 512 * 1024)
      const chunk = atob(base64)
      if (!chunk.length || size !== meta.size) throw { code: 'changed' }
      for (let i = 0; i < chunk.length; i++) data[offset++] = chunk.charCodeAt(i)
    }
    // Don't offer a mixed snapshot if someone wrote the file during a read.
    if (crypto.subtle) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
      const hash = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('')
      if (hash !== meta.hash) throw { code: 'changed' }
    } else if ((await api.info()).hash !== meta.hash) throw { code: 'changed' }
    try {
      // Keep the BOM in the string so TextEncoder writes it back.
      const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
      return { meta, source }
    } catch {
      throw { code: 'encoding' }
    }
  }

  async function save(source, baseHash, name) {
    const data = new TextEncoder().encode(source)
    if (data.length > maxBytes) throw { code: 'too_large' }
    const { writeId, chunkMax } = await api.writeBegin(data.length)
    for (let offset = 0; offset < data.length; offset += chunkMax) {
      const chunk = data.subarray(offset, offset + chunkMax)
      let binary = ''
      for (let i = 0; i < chunk.length; i += 8192) {
        binary += String.fromCharCode(...chunk.subarray(i, i + 8192))
      }
      const { received } = await api.writeChunk(writeId, offset, btoa(binary))
      if (received !== offset + chunk.length) throw { code: 'unavailable' }
    }
    if (name) return api.commit({ writeId, as: 'newFile', name })
    // The SDK's commit helper always supplies the hash at OPEN, even when
    // given a newer one. Use the bridge with the last read or saved hash.
    return space.call('artifact.commit', { handle: api.handle(), writeId, as: 'version', baseHash })
  }

  return {
    read, save, ready: space.me, info: api.info, watch: api.onChange,
    // Absent in Mira 0.0.918 and earlier: the note on the page stands in for it.
    decline: code => space.ui.decline?.(code),
    dirty: space.ui.dirty, visible: space.ui.visible, onSave: space.ui.onSave, onVisible: space.ui.onVisible
  }
})()

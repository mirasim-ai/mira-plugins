const files = (() => {
  const maxBytes = 24 * 1024 * 1024
  const api = window.space?.artifact
  const ui = window.space?.ui

  function inferMime(name, raw) {
    const m = String(raw || '').toLowerCase()
    if (m === 'image/png' || m === 'image/jpeg' || m === 'image/webp') return m
    if (m === 'image/jpg') return 'image/jpeg'
    const lower = String(name || '').toLowerCase()
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
    if (lower.endsWith('.webp')) return 'image/webp'
    return 'image/png'
  }

  function encodeBase64(bytes) {
    let binary = ''
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
    }
    return btoa(binary)
  }

  function decodeBase64(b64) {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  }

  function hostCall(action, args) {
    if (typeof window.space?.call === 'function') return window.space.call(action, args)
    if (typeof window.space?.host?.call === 'function') return window.space.host.call(action, args)
    return Promise.reject({ code: 'unavailable' })
  }

  async function read() {
    if (!api) throw { code: 'unavailable' }
    const meta = await api.info()
    if (meta.size > maxBytes) throw { code: 'too_large' }
    const data = new Uint8Array(meta.size)
    for (let offset = 0; offset < meta.size;) {
      const { base64, size } = await api.read(offset, 512 * 1024)
      const chunk = decodeBase64(base64)
      if (!chunk.length || size !== meta.size) throw { code: 'changed' }
      data.set(chunk, offset)
      offset += chunk.length
    }
    if (crypto.subtle && /^[0-9a-f]{64}$/i.test(String(meta.hash || ''))) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
      const hash = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('')
      if (hash !== meta.hash.toLowerCase()) throw { code: 'changed' }
    } else if ((await api.info()).hash !== meta.hash) {
      throw { code: 'changed' }
    }
    return { meta, bytes: data, mime: inferMime(meta.name, meta.mime) }
  }

  async function save(bytes, baseHash, name) {
    if (!api) throw { code: 'unavailable' }
    if (bytes.length > maxBytes) throw { code: 'too_large' }
    const { writeId, chunkMax } = await api.writeBegin(bytes.length)
    const step = Math.max(1024, chunkMax || 512 * 1024)
    for (let offset = 0; offset < bytes.length; offset += step) {
      const chunk = bytes.subarray(offset, offset + step)
      const { received } = await api.writeChunk(writeId, offset, encodeBase64(chunk))
      if (received !== offset + chunk.length) throw { code: 'unavailable' }
    }
    if (name) return api.commit({ writeId, as: 'newFile', name })
    return hostCall('artifact.commit', { handle: api.handle(), writeId, as: 'version', baseHash })
  }

  return {
    isTrial: false,
    inferMime,
    read,
    save,
    ready: () => (typeof window.space?.me === 'function' ? window.space.me() : Promise.resolve()),
    info: () => api.info(),
    watch: cb => (typeof api?.onChange === 'function' ? api.onChange(cb) : () => {}),
    dirty: on => ui?.dirty?.(!!on),
    visible: () => (typeof ui?.visible === 'function' ? ui.visible() : true),
    onSave: cb => (typeof ui?.onSave === 'function' ? ui.onSave(cb) : () => {}),
    onVisible: cb => (typeof ui?.onVisible === 'function' ? ui.onVisible(cb) : () => {})
  }
})()

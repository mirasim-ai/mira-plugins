// Standalone HTML page packer & Mira plugin validator for mirasim-ai/mira-plugins.
// Zero external dependencies (Node 24+ built-ins only), decoupled from the main mirasim repo.
// When `mirasim-publish` is available in PATH or ~/.mirasim/bin/mirasim-publish, checkPlugin()
// also runs `mirasim-publish plugin check` as the authoritative host check.

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access } from 'node:fs/promises'
import fsp from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const PACK_MAX_BYTES = 4 * 1024 * 1024
const PACK_MAX_FILES = 200
const IMPORT_DEPTH_MAX = 5

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  webm: 'video/webm',
  json: 'application/json',
  csv: 'text/csv',
  txt: 'text/plain',
}

const VALID_PERMS = new Set([
  'artifact:read',
  'artifact:write',
  'artifact:handoff',
  'artifact:folder',
  'session:read',
])

const VALID_SURFACES = new Set(['desktop', 'web', 'phone'])

const sha16 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i
const INERT = /^(?:data:|blob:|#|about:|javascript:|mailto:|tel:)/i
const ATTRS = `((?:[^>"']|"[^"]*"|'[^']*')*)`
const TAG_SOURCE = `<!--|<([a-zA-Z][a-zA-Z0-9:-]*)${ATTRS}>`

function attrOf(attrs, name) {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs)
  return m ? (m[1] ?? m[2] ?? m[3] ?? '').trim() : null
}

function dropAttr(attrs, name) {
  return attrs.replace(new RegExp(`(?:^|\\s+)${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+)`, 'i'), '')
}

function setAttr(attrs, name, value) {
  return `${dropAttr(attrs, name).replace(/\s*\/?\s*$/, '')} ${name}="${value.replace(/"/g, '&quot;')}"`
}

function localImports(code) {
  const out = []
  const re = /(?:\bimport\s*(?:[\w*${}\s,]+\bfrom\s*)?|\bexport\s*[\w*${}\s,]+\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"']+|\/[^"'/][^"']*)\1/g
  let m
  while ((m = re.exec(code))) out.push(m[2])
  return out
}

function networkImports(code) {
  const out = []
  const re = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])((?:https?:)?\/\/[^"']+)\1/g
  let m
  while ((m = re.exec(code))) out.push(m[2])
  return out
}

/**
 * Inline every local resource referenced by `entry` inside `root` into one self-contained HTML document.
 * Mirrors Mira's srcdoc packer rules (no external URLs, no relative module imports, no path traversal).
 */
export async function packPage(root, entry, opts = {}) {
  const maxBytes = opts.maxBytes ?? PACK_MAX_BYTES
  const maxFiles = opts.maxFiles ?? PACK_MAX_FILES
  const findings = []
  const say = (code, severity, message, file, fix) => {
    if (findings.length < 50 && !findings.some((f) => f.code === code && f.path === file && f.message === message)) {
      findings.push({ code, severity, message, path: file, ...(fix ? { fix } : {}) })
    }
  }
  const failed = () => ({ html: '', hash: sha16(''), bytes: 0, findings, files: [] })

  let realRoot
  try {
    realRoot = await fsp.realpath(root)
    if (!(await fsp.stat(realRoot)).isDirectory()) throw new Error('not a folder')
  } catch {
    say('page_missing', 'error', `the app's folder does not exist (${root})`, '')
    return failed()
  }
  const inside = (real) => real === realRoot || real.startsWith(`${realRoot}${path.sep}`)
  const rel = (abs) => path.relative(realRoot, abs).split(path.sep).join('/') || '.'

  const files = new Map()
  let bytes = 0
  const load = async (url, fromDir, by, code = false) => {
    let clean = url.replace(/[?#].*$/, '')
    try {
      clean = decodeURIComponent(clean)
    } catch {
      // keep raw
    }
    if (!clean) return null
    const abs = clean.startsWith('/') ? path.join(realRoot, clean) : path.resolve(fromDir, clean)
    let real
    try {
      real = await fsp.realpath(abs)
    } catch {
      say('resource_missing', code ? 'error' : 'warn', `${by} names "${url}", which is not in the app's folder`, by)
      return null
    }
    if (!inside(real)) {
      say('outside_folder', 'error', `${by} names "${url}", which is outside the app's folder`, by)
      return null
    }
    if (files.has(real)) {
      const held = files.get(real)
      return held ? { abs: real, data: held } : null
    }
    files.set(real, null)
    if (files.size > maxFiles) {
      say('too_many_files', 'error', `the page uses more than ${maxFiles} files`, by)
      return null
    }
    try {
      const st = await fsp.stat(real)
      if (!st.isFile()) throw new Error('not a file')
      if (bytes + st.size > maxBytes) {
        bytes = maxBytes + 1
        say('too_large', 'error', `the packed page is over ${Math.round(maxBytes / (1024 * 1024))} MB ("${rel(real)}" does not fit)`, by)
        return null
      }
      const data = await fsp.readFile(real)
      bytes += data.length
      files.set(real, data)
      return { abs: real, data }
    } catch (e) {
      say('resource_missing', code ? 'error' : 'warn', `${by} names "${url}", which could not be read (${e.message})`, by)
      return null
    }
  }
  const external = (url, by, what) => {
    say('external_resource', 'error', `${by} loads ${what} from the network ("${url.slice(0, 120)}")`, by)
  }
  const dataUri = (abs, data) => `data:${MIME[path.extname(abs).slice(1).toLowerCase()] ?? 'application/octet-stream'};base64,${data.toString('base64')}`

  const packCss = async (css, dir, by, depth) => {
    let out = ''
    let last = 0
    const re = /@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?([^;]*);|url\(\s*(["']?)([^"')]+)\4\s*\)/gi
    let m
    while ((m = re.exec(css))) {
      out += css.slice(last, m.index)
      last = m.index + m[0].length
      const imported = m[2]
      const url = (imported ?? m[5] ?? '').trim()
      if (!url || INERT.test(url)) {
        out += m[0]
      } else if (EXTERNAL.test(url) || /^https?:/i.test(url)) {
        external(url, by, imported ? 'a style sheet' : 'a file')
        out += m[0]
      } else if (imported) {
        const got = depth < IMPORT_DEPTH_MAX ? await load(url, dir, by, true) : null
        if (!got && depth >= IMPORT_DEPTH_MAX) say('import_depth', 'error', `${by} imports style sheets more than ${IMPORT_DEPTH_MAX} deep`, by)
        const inner = got ? await packCss(got.data.toString('utf8'), path.dirname(got.abs), rel(got.abs), depth + 1) : ''
        const media = (m[3] ?? '').trim()
        out += got ? (media ? `@media ${media} {\n${inner}\n}` : inner) : ''
      } else {
        const got = await load(url, dir, by)
        out += got ? `url("${dataUri(got.abs, got.data)}")` : m[0]
      }
    }
    return out + css.slice(last)
  }

  const page = await load(entry, realRoot, entry)
  if (!page) {
    const errors = findings.filter((f) => f.severity === 'error')
    findings.length = 0
    findings.push(...errors)
    if (!errors.length) say('page_missing', 'error', `the page "${entry}" is not in the app's folder`, entry)
    return failed()
  }
  const html = page.data.toString('utf8').replace(/^\uFEFF/, '')
  const pageDir = path.dirname(page.abs)
  const pageName = rel(page.abs)
  const lower = html.toLowerCase()

  let out = ''
  let at = 0
  const TAG = new RegExp(TAG_SOURCE, 'g')
  let m
  while ((m = TAG.exec(html))) {
    out += html.slice(at, m.index)
    at = m.index + m[0].length
    if (!m[1]) {
      const end = html.indexOf('-->', m.index + 4)
      const stop = end < 0 ? html.length : end + 3
      out += html.slice(m.index, stop)
      at = TAG.lastIndex = stop
      continue
    }
    const name = m[1].toLowerCase()
    let attrs = m[2] ?? ''

    if (name === 'script' || name === 'style') {
      const close = lower.indexOf(`</${name}`, at)
      const bodyEnd = close < 0 ? html.length : close
      const tagEnd = close < 0 ? html.length : Math.max(html.indexOf('>', close) + 1, close)
      let body = html.slice(at, bodyEnd)
      if (name === 'style') {
        body = await packCss(body, pageDir, pageName, 0)
      } else {
        const src = attrOf(attrs, 'src')
        const isModule = (attrOf(attrs, 'type') ?? '').toLowerCase() === 'module'
        let from = pageName
        if (src && !INERT.test(src)) {
          if (EXTERNAL.test(src) || /^https?:/i.test(src)) {
            external(src, pageName, 'a script')
          } else {
            const got = await load(src, pageDir, pageName, true)
            if (got) {
              body = got.data.toString('utf8').replace(/<\/(script)/gi, '<\\/$1')
              attrs = dropAttr(attrs, 'src')
              from = rel(got.abs)
            }
          }
        }
        if (isModule) {
          for (const dep of localImports(body)) say('module_import', 'error', `${from} imports "${dep}", and a packed page cannot load another file`, from)
          for (const dep of networkImports(body)) external(dep, from, 'a module')
        }
      }
      out += `<${m[1]}${attrs}>${body}${html.slice(bodyEnd, tagEnd)}`
      at = TAG.lastIndex = tagEnd
      continue
    }

    if (name === 'link') {
      const relAttr = (attrOf(attrs, 'rel') ?? '').toLowerCase().split(/\s+/)
      const href = attrOf(attrs, 'href') ?? ''
      if (relAttr.some((r) => r === 'icon' || r === 'apple-touch-icon' || r === 'mask-icon')) continue
      if (href && !INERT.test(href) && (EXTERNAL.test(href) || /^https?:/i.test(href))) {
        external(href, pageName, relAttr.includes('stylesheet') ? 'a style sheet' : 'a file')
        out += m[0]
        continue
      }
      if (relAttr.includes('stylesheet') && href && !INERT.test(href)) {
        const got = await load(href, pageDir, pageName, true)
        if (got) {
          const css = (await packCss(got.data.toString('utf8'), path.dirname(got.abs), rel(got.abs), 0)).replace(/<\/(style)/gi, '<\\/$1')
          const media = attrOf(attrs, 'media')
          out += `<style${media ? ` media="${media.replace(/"/g, '&quot;')}"` : ''}>${css}</style>`
          continue
        }
      } else if (relAttr.some((r) => r === 'preload' || r === 'modulepreload' || r === 'prefetch' || r === 'manifest')) {
        continue
      }
      out += m[0]
      continue
    }

    if (name === 'img' || name === 'source' || name === 'video' || name === 'audio' || name === 'track' || name === 'input') {
      for (const key of name === 'video' ? ['src', 'poster'] : ['src']) {
        const url = attrOf(attrs, key)
        if (!url || INERT.test(url)) continue
        if (EXTERNAL.test(url) || /^https?:/i.test(url)) {
          external(url, pageName, name === 'img' ? 'an image' : 'a file')
          continue
        }
        const got = await load(url, pageDir, pageName)
        if (got) attrs = setAttr(attrs, key, dataUri(got.abs, got.data))
      }
      if (attrOf(attrs, 'srcset')) say('srcset', 'warn', `${pageName} uses srcset, which is not packed`, pageName)
    }
    const style = attrOf(attrs, 'style')
    if (style && /url\(/i.test(style)) attrs = setAttr(attrs, 'style', await packCss(style, pageDir, pageName, 0))
    out += `<${m[1]}${attrs}>`
  }
  out += html.slice(at)

  const size = Buffer.byteLength(out)
  if (size > maxBytes && !findings.some((f) => f.code === 'too_large')) {
    say('too_large', 'error', `the packed page is ${(size / (1024 * 1024)).toFixed(1)} MB, over the ${Math.round(maxBytes / (1024 * 1024))} MB limit`, pageName)
  }
  const inlined = [...files].flatMap(([abs, data]) => (data ? [{ path: rel(abs), bytes: data.length }] : []))
  return { html: out, hash: sha16(out), bytes: size, findings, files: inlined }
}

/**
 * Lightweight standalone manifest check for `plugin.json` (`extensions["pro.mira"]`) and asset paths.
 */
export async function validateManifest(pluginDir) {
  const findings = []
  const err = (pathStr, message) => findings.push({ level: 'error', path: pathStr, message })
  const manifestPath = path.join(pluginDir, 'plugin.json')
  let manifest
  try {
    manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'))
  } catch (e) {
    err('plugin.json', `Cannot parse plugin.json: ${e.message}`)
    return { status: 'error', findings, manifest: null }
  }

  if (typeof manifest.name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(manifest.name)) {
    err('name', 'Plugin name must be lowercase alphanumeric/hyphen')
  }
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+/.test(manifest.version)) {
    err('version', 'Plugin version must be semver (e.g. 1.0.0)')
  }
  const mira = manifest.extensions?.['pro.mira']
  if (!mira || typeof mira !== 'object') {
    err('extensions["pro.mira"]', 'Missing extensions["pro.mira"] block')
    return { status: 'error', findings, manifest }
  }
  if (mira.apiVersion !== 1) err('extensions["pro.mira"].apiVersion', 'apiVersion must be 1')

  if (Array.isArray(mira.permissions)) {
    for (const p of mira.permissions) {
      if (!VALID_PERMS.has(p)) err('permissions', `Unknown permission: ${p}`)
    }
  }

  const checkRelAsset = async (field, relPath) => {
    if (typeof relPath !== 'string' || !relPath.startsWith('pro.mira/') || relPath.includes('..')) {
      err(field, `Path must stay under pro.mira/: ${relPath}`)
      return
    }
    try {
      const st = await fsp.stat(path.join(pluginDir, relPath))
      if (!st.isFile()) err(field, `Not a file: ${relPath}`)
    } catch {
      err(field, `Missing file: ${relPath}`)
    }
  }

  if (mira.cover) await checkRelAsset('cover', mira.cover)
  if (mira.icon) await checkRelAsset('icon', mira.icon)
  if (Array.isArray(mira.screenshots)) {
    for (let i = 0; i < mira.screenshots.length; i++) {
      await checkRelAsset(`screenshots[${i}].src`, mira.screenshots[i]?.src)
    }
  }

  const uiEntries = []
  const contributes = mira.contributes || {}
  for (const kind of ['viewers', 'panels', 'apps']) {
    for (const item of contributes[kind] || []) {
      if (!item.id || !item.ui) {
        err(`contributes.${kind}`, 'Entry must define id and ui')
        continue
      }
      if (Array.isArray(item.surfaces)) {
        for (const s of item.surfaces) {
          if (!VALID_SURFACES.has(s)) err(`contributes.${kind}.${item.id}.surfaces`, `Unknown surface: ${s}`)
        }
      }
      await checkRelAsset(`contributes.${kind}.${item.id}.ui`, item.ui)
      uiEntries.push(item.ui)
    }
  }

  return { status: findings.length === 0 ? 'ok' : 'error', findings, manifest, uiEntries }
}

async function resolveMirasimPublish() {
  const candidates = [
    process.env.MIRASIM_PUBLISH_BIN,
    path.join(homedir(), '.mirasim/bin/mirasim-publish'),
    'mirasim-publish',
  ].filter(Boolean)

  for (const bin of candidates) {
    if (bin.includes('/')) {
      try {
        await access(bin)
        return bin
      } catch {
        continue
      }
    }
    try {
      await execFileAsync('which', [bin])
      return bin
    } catch {
      continue
    }
  }
  return null
}

/**
 * Validate a plugin directory. Runs standalone manifest check first; if `mirasim-publish` is
 * installed on this machine, also invokes `mirasim-publish plugin check <pluginDir> --json`.
 */
export async function checkPlugin(pluginDir) {
  const local = await validateManifest(pluginDir)
  if (local.status !== 'ok') {
    throw new Error(`Invalid plugin.json: ${JSON.stringify(local.findings, null, 2)}`)
  }
  const bin = await resolveMirasimPublish()
  if (!bin) {
    return { mode: 'standalone', status: local.status, findings: local.findings }
  }
  const { stdout } = await execFileAsync(bin, ['plugin', 'check', pluginDir, '--json'])
  const report = JSON.parse(stdout)
  if (!report.ok || (report.findings && report.findings.length > 0)) {
    throw new Error(`mirasim-publish plugin check failed: ${JSON.stringify(report.findings, null, 2)}`)
  }
  return { mode: 'mirasim-publish', status: 'ok', findings: [], pages: report.pages }
}

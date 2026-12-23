// Run with Node 24: node tools/tile-2048/build.mjs [outDir]
// Validates plugin.json via mirasim-publish plugin check (with standalone fallback),
// packs standalone offline trial HTML, and builds the formal installable plugin ZIP.
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { checkPlugin, packPage } from '../_shared/mira-pack.mjs'

const execFileAsync = promisify(execFile)
const here = import.meta.dirname
const pluginDir = resolve(here, '../../plugins/tile-2048')
const outDir = resolve(process.argv[2] || tmpdir())

const manifest = JSON.parse(await readFile(join(pluginDir, 'plugin.json'), 'utf8'))
const { name, version } = manifest

// 1. Validate plugin.json & formal UI (uses mirasim-publish plugin check when installed).
const checkResult = await checkPlugin(pluginDir)

// 2. Pack formal UI via Mira's packPage().
const formalPacked = await packPage(join(pluginDir, 'pro.mira/ui'), 'game.html')
if (formalPacked.findings.length > 0) {
  throw new Error(`Formal UI packPage findings: ${JSON.stringify(formalPacked.findings, null, 2)}`)
}
if (formalPacked.bytes > 100 * 1024) {
  throw new Error(`Formal UI packed size ${formalPacked.bytes} exceeds 100 KB limit`)
}

// 3. Emit standalone offline trial HTML (auto-falls back to localStorage outside Mira).
const trialHtml = formalPacked.html.replace(
  '<meta charset="utf-8">',
  '<meta charset="utf-8">\n<title>2048 — Mira Plugin Offline Trial v' + version + '</title>'
)

await mkdir(outDir, { recursive: true })
const hash = formalPacked.hash.slice(0, 6)
const trialTarget = join(outDir, `2048-trial-${version}-${hash}.html`)
await writeFile(trialTarget, trialHtml)

// 4. Create clean formal plugin ZIP containing tile-2048/{plugin.json,README.md,README.zh-CN.md,pro.mira/...}.
const staging = await mkdtemp(join(tmpdir(), 'tile-2048-build-'))
try {
  const zipRoot = join(staging, name)
  await mkdir(zipRoot, { recursive: true })
  await cp(join(pluginDir, 'plugin.json'), join(zipRoot, 'plugin.json'))
  await cp(join(pluginDir, 'README.md'), join(zipRoot, 'README.md'))
  await cp(join(pluginDir, 'README.zh-CN.md'), join(zipRoot, 'README.zh-CN.md'))
  await cp(join(pluginDir, 'pro.mira'), join(zipRoot, 'pro.mira'), { recursive: true })

  const zipTarget = join(outDir, `${name}-${version}.zip`)
  await rm(zipTarget, { force: true })
  await execFileAsync('zip', ['-rq', zipTarget, name], { cwd: staging })

  console.log(JSON.stringify({
    checkMode: checkResult.mode,
    manifestStatus: checkResult.status,
    manifestFindings: checkResult.findings.length,
    formalPackedBytes: formalPacked.bytes,
    trialHtml: trialTarget,
    pluginZip: zipTarget,
  }, null, 2))
} finally {
  await rm(staging, { recursive: true, force: true })
}

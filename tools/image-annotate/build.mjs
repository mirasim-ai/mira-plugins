// Run with Node 24: node tools/image-annotate/build.mjs [outDir]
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
const pluginDir = resolve(here, '../../plugins/image-annotate')
const outDir = resolve(process.argv[2] || tmpdir())

const read = file => readFile(file, 'utf8')
const manifest = JSON.parse(await read(join(pluginDir, 'plugin.json')))
const { name, version } = manifest

// 1. Validate plugin.json & formal UI (uses mirasim-publish plugin check when installed).
const checkResult = await checkPlugin(pluginDir)

// 2. Verify the formal plugin UI packs cleanly via Mira's real packPage().
const formalPacked = await packPage(join(pluginDir, 'pro.mira/ui'), 'editor.html')
if (formalPacked.findings.length > 0) {
  throw new Error(`Formal UI packPage findings: ${JSON.stringify(formalPacked.findings, null, 2)}`)
}
if (formalPacked.bytes > 100 * 1024) {
  throw new Error(`Formal UI packed size ${formalPacked.bytes} exceeds 100 KB limit`)
}

// 3. Stage & pack the standalone offline trial HTML.
const staging = await mkdtemp(join(tmpdir(), 'image-annotate-build-'))
try {
  const trialStage = join(staging, 'trial')
  await cp(join(pluginDir, 'pro.mira/ui'), trialStage, { recursive: true })
  const editorHtml = await read(join(trialStage, 'editor.html'))
  const trialHtml = await read(join(here, 'trial.html'))
  const entryIdx = editorHtml.indexOf('<link')
  if (entryIdx < 0 || !editorHtml.includes('src="./artifact.js"')) {
    throw new Error('Unexpected editor.html structure')
  }
  const assembled = trialHtml
    .replaceAll('{{version}}', version)
    .replace('{{editor}}', () => editorHtml.slice(entryIdx))

  await writeFile(join(trialStage, 'trial.html'), assembled)
  await cp(join(here, 'trial.js'), join(trialStage, 'artifact.js'))

  const trialPacked = await packPage(trialStage, 'trial.html')
  if (trialPacked.findings.length > 0) {
    throw new Error(`Trial packPage findings: ${JSON.stringify(trialPacked.findings, null, 2)}`)
  }
  if (trialPacked.bytes > 100 * 1024) {
    throw new Error(`Trial packed size ${trialPacked.bytes} exceeds 100 KB limit`)
  }

  await mkdir(outDir, { recursive: true })
  const hash = trialPacked.hash.slice(0, 6)
  const trialTarget = join(outDir, `图片轻标注-试用-${version}-${hash}.html`)
  await writeFile(trialTarget, trialPacked.html)

  // 4. Create clean formal plugin ZIP containing image-annotate/{plugin.json,README.md,pro.mira/...}.
  const zipStage = join(staging, 'zip')
  const zipRoot = join(zipStage, name)
  await mkdir(zipRoot, { recursive: true })
  await cp(join(pluginDir, 'plugin.json'), join(zipRoot, 'plugin.json'))
  await cp(join(pluginDir, 'README.md'), join(zipRoot, 'README.md'))
  await cp(join(pluginDir, 'pro.mira'), join(zipRoot, 'pro.mira'), { recursive: true })

  const zipTarget = join(outDir, `${name}-${version}.zip`)
  await rm(zipTarget, { force: true })
  await execFileAsync('zip', ['-rq', zipTarget, name], { cwd: zipStage })

  console.log(JSON.stringify({
    checkMode: checkResult.mode,
    manifestStatus: checkResult.status,
    manifestFindings: checkResult.findings.length,
    formalPackedBytes: formalPacked.bytes,
    trialPackedBytes: trialPacked.bytes,
    trialHtml: trialTarget,
    pluginZip: zipTarget
  }, null, 2))
} finally {
  await rm(staging, { recursive: true, force: true })
}

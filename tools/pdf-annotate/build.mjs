// Node 24. Build offline PDF Annotate plugin UI, validate via mirasim-publish plugin check
// (with standalone fallback), then emit standalone trial HTML and formal distributable plugin ZIP.
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { build } from 'esbuild'
import { checkPlugin, packPage, validateManifest } from '../_shared/mira-pack.mjs'

const execFileAsync = promisify(execFile)
const here = import.meta.dirname
const pluginDir = resolve(here, '../../plugins/pdf-annotate')
const miraRoot = join(pluginDir, 'pro.mira')
const outDir = resolve(process.argv[2] || tmpdir())

const manifestRaw = JSON.parse(await readFile(join(pluginDir, 'plugin.json'), 'utf8'))
const { version } = manifestRaw

// 1. Pre-check plugin.json before bundling
const preCheck = await validateManifest(pluginDir)
if (preCheck.status !== 'ok' || preCheck.findings.length > 0) {
  throw new Error(`Manifest validation failed (${preCheck.status}): ${JSON.stringify(preCheck.findings)}`)
}

// 2. Bundle UI + offline pdfjs-dist legacy worker/main + @cantoo/pdf-lib + React
const result = await build({
  absWorkingDir: here,
  entryPoints: ['src/viewer.jsx'],
  outfile: join(miraRoot, 'ui/build/viewer.js'),
  conditions: ['production'],
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
  jsx: 'automatic',
  bundle: true,
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  minify: true,
  charset: 'utf8',
  metafile: true,
  write: false,
})

// Collect third-party open-source license notices from every bundled package
const packages = new Set()
for (const file of Object.keys(result.metafile.inputs)) {
  const dir = file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]
  if (dir) packages.add(dir)
}
const licenses = []
for (const dir of [...packages].sort()) {
  const folder = join(here, dir)
  const entries = await readdir(folder).catch(() => [])
  const licFile = entries.find(f => /^licen[cs]e(\.(md|txt))?$/i.test(f))
  if (licFile) {
    const pkgName = dir.split('node_modules/').at(-1)
    licenses.push(`=== ${pkgName} ===\n` + (await readFile(join(folder, licFile), 'utf8')).trim())
  }
}

await rm(join(miraRoot, 'ui/build'), { recursive: true, force: true })
for (const file of result.outputFiles) {
  await mkdir(dirname(file.path), { recursive: true })
  const banner = file.path.endsWith('.js')
    ? '\n/*!\n' + licenses.join('\n\n').replaceAll('*/', '* /') + '\n*/'
    : ''
  await writeFile(file.path, file.text + banner)
}

// 3. Validate built plugin (uses mirasim-publish plugin check when installed) & pack (16 MiB cap)
const checkResult = await checkPlugin(pluginDir)
const page = await packPage(miraRoot, 'ui/viewer.html', { maxBytes: 16 * 1024 * 1024 })
if (page.findings.length > 0) {
  throw new Error(`packPage reported findings: ${JSON.stringify(page.findings)}`)
}

// 4. Emit standalone offline trial HTML under strict connect-src 'none' CSP
const trialCsp =
  "default-src 'none'; connect-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src 'none'; base-uri 'none'; form-action 'none'"
const trialHtml = page.html.replace(
  '<meta charset="utf-8">',
  `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${trialCsp}">\n<meta name="mira-trial" content="pdf-annotate">`,
)
await mkdir(outDir, { recursive: true })
const trialPath = join(outDir, `PDF批注脱敏-试用-${version}-${page.hash.slice(0, 7)}.html`)
await writeFile(trialPath, trialHtml)

// 5. Emit formal distributable plugin ZIP containing built pro.mira/ui/build/
const zipPath = join(outDir, `pdf-annotate-${version}.zip`)
await rm(zipPath, { force: true })
await execFileAsync(
  'zip',
  ['-r', '-q', zipPath, 'pdf-annotate', '-x', '*/.DS_Store', '*/dist-plugin/*', '*/node_modules/*'],
  { cwd: dirname(pluginDir) },
)

console.log(
  JSON.stringify(
    {
      checkMode: checkResult.mode,
      manifestStatus: checkResult.status,
      manifestFindings: checkResult.findings.length,
      packedBytes: page.bytes,
      packedHash: page.hash,
      packFindings: page.findings.length,
      trialPath,
      zipPath,
    },
    null,
    2,
  ),
)

// Node 24. Build both artifacts from the same UI, validated via mirasim-publish plugin check.
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { resolve, join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from 'esbuild'
import { checkPlugin, packPage } from '../_shared/mira-pack.mjs'
import { offline } from './offline.mjs'

const here = import.meta.dirname
const plugin = resolve(here, '../../plugins/excalidraw-whiteboard')
const root = join(plugin, 'pro.mira')
const out = resolve(process.argv[2] || tmpdir())
const { version } = JSON.parse(await readFile(join(plugin, 'plugin.json')))
const options = {
  absWorkingDir: here, entryPoints: ['board.jsx'], outfile: join(root, 'ui/build/board.js'),
  conditions: ['production'], platform: 'browser', target: 'es2022', format: 'iife', jsx: 'automatic', bundle: true,
  define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.woff2': 'dataurl' },
  minify: true, charset: 'utf8', plugins: [offline], metafile: true, write: false
}
const result = await build(options)
const licenses = await Promise.all(['excalidraw-license.txt', 'font-notices.txt'].map(file => readFile(join(here, file), 'utf8')))
const packages = new Set()
for (const file of Object.keys(result.metafile.inputs)) {
  const dir = file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]
  if (dir) packages.add(dir)
}
for (const dir of [...packages].sort()) {
  const folder = join(here, dir)
  const license = (await readdir(folder)).find(file => /^licen[cs]e(\.(md|txt))?$/i.test(file))
  if (license) licenses.push(dir.split('node_modules/').at(-1) + '\n' + await readFile(join(folder, license), 'utf8'))
}
for (const file of result.outputFiles) {
  await mkdir(dirname(file.path), { recursive: true })
  const notices = file.path.endsWith('.js') ? '\n/*!\n' + licenses.join('\n').replaceAll('*/', '* /') + '\n*/' : ''
  await writeFile(file.path, file.text + notices)
}
await checkPlugin(plugin)
const page = await packPage(root, 'ui/board.html', { maxBytes: 16 * 1024 * 1024 })
if (page.findings.length) throw Error(JSON.stringify(page.findings))
if (/https:\/\/esm\.sh\/|\.\/fonts\/[^"]+\.woff2/.test(page.html)) throw Error('External font reference')
const trial = page.html.replace('<meta charset="utf-8">', `<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="mira-trial" content="whiteboard">`)
const target = join(out, '白板-试用-' + version + '-' + page.hash.slice(0, 7) + '.html')
await mkdir(out, { recursive: true })
await writeFile(target, trial)
console.log(page.bytes + ' bytes', target)

// Run with Node 24. Package the editor unchanged, swapping only the file adapter.
// A new content hash gives each attachment its own name, even between plugin versions.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { checkPlugin, packPage } from '../_shared/mira-pack.mjs'

const here = import.meta.dirname
const plugin = resolve(here, '../../plugins/html-point-edit')
const out = resolve(process.argv[2] || tmpdir())
const read = file => readFile(file, 'utf8')
await checkPlugin(plugin)
const { version } = JSON.parse(await read(join(plugin, 'plugin.json')))
const sample = await read(resolve(here, '../../samples/spring-exhibition.html'))
const staging = await mkdtemp(join(tmpdir(), 'html-point-edit-'))
try {
  await cp(join(plugin, 'pro.mira/ui'), staging, { recursive: true })
  const editor = await read(join(staging, 'editor.html'))
  const trial = await read(join(here, 'trial.html'))
  const entry = editor.indexOf('<link')
  if (entry < 0 || !editor.includes('src="./artifact.js"')) throw new Error('Unexpected HTML editor entry')
  const page = trial
    .replace('{{version}}', version)
    .replace('{{sample}}', () => JSON.stringify(sample).replaceAll('<', '\\u003c'))
    .replace('{{editor}}', () => editor.slice(entry))
  await writeFile(join(staging, 'trial.html'), page)
  await cp(join(here, 'trial.js'), join(staging, 'artifact.js'))
  const packed = await packPage(staging, 'trial.html')
  if (packed.findings.length) throw new Error(JSON.stringify(packed.findings))
  const hash = packed.hash.slice(0, 6)
  const target = join(out, `HTML点选改字-试用-${version}-${hash}.html`)
  await mkdir(out, { recursive: true })
  await writeFile(target, packed.html)
  console.log(target)
} finally {
  await rm(staging, { recursive: true, force: true })
}

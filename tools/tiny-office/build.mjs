// Node 24. Bundles the page (three.js + our own code, all offline), then checks and packs the plugin.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'
import { checkPlugin, packPage } from '../_shared/mira-pack.mjs'

const here = import.meta.dirname, plugin = resolve(here, '../../plugins/tiny-office'), root = join(plugin, 'pro.mira'), quick = process.argv.includes('--quick')
await mkdir(join(root, 'ui/build'), { recursive: true })
const license = (await readFile(join(here, 'node_modules/three/LICENSE'), 'utf8')).trim().replaceAll('*/', '* /')
await build({ absWorkingDir: here, entryPoints: ['src/main.js'], outfile: join(root, 'ui/build/office.js'), bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true, charset: 'utf8', legalComments: 'none', footer: { js: `/*!\nthree.js\n${license}\n*/` } })
await build({ absWorkingDir: here, entryPoints: ['src/style.css'], outfile: join(root, 'ui/build/office.css'), minify: true })
if (!quick) {
  await checkPlugin(plugin)
  const page = await packPage(root, 'ui/office.html', { maxBytes: 16 * 1024 * 1024 })
  if (page.findings.length) throw new Error(JSON.stringify(page.findings))
  const out = process.argv[2] && !process.argv[2].startsWith('--') ? resolve(process.argv[2]) : null
  if (out) { await mkdir(out, { recursive: true }); await writeFile(join(out, 'office.html'), page.html) }
  console.log(`${page.bytes} bytes`)
}

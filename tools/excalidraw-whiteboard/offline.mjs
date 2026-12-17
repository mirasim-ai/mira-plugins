import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dist = resolve(import.meta.dirname, 'node_modules/@excalidraw/excalidraw/dist/dev')

// Work against the readable ESM distribution of the pinned version. Fail on
// changed patch points rather than silently shipping network fallbacks.
function replace(source, pattern, replacement) {
  const result = source.replace(pattern, replacement)
  if (result === source) throw Error('Unexpected Excalidraw distribution: ' + pattern)
  return result
}

function fonts(source) {
  // The sandbox cannot fetch even data: URLs. The SVG exporter can reuse
  // the same embedded woff2 slices as FontFace, without a wasm subset worker.
  source = replace(source, /\/\/ workers\.ts[\s\S]*?\/\/ fonts\/ExcalidrawFontFace\.ts/, '')
  source = replace(source, /async getContent\(codePoints\) \{[\s\S]*?getUnicodeRangeRegex\(\) \{/,
    'async getContent() { return this.urls[0] }\n  getUnicodeRangeRegex() {')
  source = replace(source, 'src: url(${content});', 'src: url(${content}); unicode-range: ${this.fontFace.unicodeRange};')
  source = replace(source, /static createUrls\(uri\) \{[\s\S]*?\n  static getFormat/,
    'static createUrls(uri) { return uri.startsWith("data:") ? [uri] : [] }\n  static getFormat')
  source = replace(source, /^__publicField\(_ExcalidrawFontFace, "ASSETS_FALLBACK_URL".*$/m, '')
  // No server renderer, and no need to package its fallback font.
  source = replace(source, 'init("Liberation Sans", ...LiberationFontFaces);', 'init("Liberation Sans");')
  // Xiaolai alone takes 12 MiB before base64. Use the system CJK fallback,
  // like Excalidraw's local Helvetica and emoji fonts.
  source = replace(source, 'init(CJK_HAND_DRAWN_FALLBACK_FONT, ...XiaolaiFontFaces);',
    'init(CJK_HAND_DRAWN_FALLBACK_FONT);')
  return replace(source, /"(\.\/fonts\/[^"]+\.woff2)"/g, (_, file) =>
    file.includes('/Xiaolai/') || file.includes('/Liberation/') ? '""' :
      '"data:font/woff2;base64,' + readFileSync(join(dist, file)).toString('base64') + '"')
}

function editor(source) {
  source = replace(source, /^  "\.\/locales\/(?!zh-CN|ja-JP|en).*$/gm, '')
  // No persistent storage in an opaque iframe. Keep the Mermaid draft in
  // this editor only, including in the downloadable trial.
  source = replace(source, /var EditorLocalStorage = class \{[\s\S]*?\/\/ components\/PublishLibrary\.tsx/,
    'const values = new Map(), EditorLocalStorage = { has: k=>values.has(k), get: k=>values.get(k), set: (k,v)=>values.set(k,v), delete: k=>values.delete(k) };')
  // A failed or still-pending preview must not insert the last valid diagram.
  source = replace(source, 'data.current = {\n      elements: convertToExcalidrawElements', 'data.current = {\n      definition: mermaidDefinition, elements: convertToExcalidrawElements')
  source = replace(source, 'const onInsertToEditor = () => {', 'const onInsertToEditor = () => { if (error || data.current.definition !== text.trim()) return;')
  source = replace(source, 'label: t("mermaid.preview"),', 'label: t("mermaid.preview"), panelActionDisabled: !!error || !text.trim(),')
  return source
}

export const offline = {
  name: 'offline-excalidraw',
  setup(build) {
    build.onResolve({ filter: /^@excalidraw\/excalidraw$/ }, () => ({ path: join(dist, 'index.js') }))
    build.onLoad({ filter: /excalidraw\/dist\/dev\/[^/]+\.js$/ }, ({ path }) => {
      let contents = readFileSync(path, 'utf8')
      if (contents.startsWith('// <define:import.meta.env>')) {
        contents = 'export const define_import_meta_env_default = { PROD:true, DEV:false, MODE:"production" }'
      } else if (contents.includes('class _ExcalidrawFontFace')) {
        contents = fonts(contents)
      } else if (path === join(dist, 'index.js')) {
        contents = editor(contents)
      }
      return { contents }
    })
    build.onLoad({ filter: /excalidraw\/dist\/dev\/locales\/zh-CN-.*\.js$/ }, ({ path }) => ({
      contents: readFileSync(path, 'utf8')
        .replace('var labels = {', 'var labels = { arrowtypes: "箭头类型",')
        .replace('var hints = {', 'var hints = { createFlowchart: "按住 CtrlOrCmd 和方向键创建流程图",')
    }))
    // Excalidraw's built-in import dialog supports flowcharts, class and
    // sequence diagrams. Leave the other lazy diagram engines out of the page.
    build.onResolve({ filter: /\/chunks\/mermaid\.core\/.*\.mjs$/ }, args => {
      if (args.kind !== 'dynamic-import' || !args.importer.endsWith('/mermaid.core.mjs')) return
      if (/\/(flow|sequence|class)Diagram-/.test(args.path)) return
      return { path: 'other-diagrams', namespace: 'excluded' }
    })
    // Keep Dagre, the default layout for imported flowcharts.
    build.onResolve({ filter: /^\.\/(swimlanes|cose-bilkent)-.*\.mjs$/ }, args => {
      if (args.importer.includes('/mermaid.core/')) return { path: 'other-layouts', namespace: 'excluded' }
    })
    build.onLoad({ filter: /.*/, namespace: 'excluded' }, () => ({
      contents: 'throw Error("Use flowchart, graph, sequenceDiagram or classDiagram")'
    }))
  }
}

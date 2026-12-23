// No nested frame or script execution. Keep the source separate from the static,
// scoped preview. A save splices the changed text ranges into the original bytes.
const htmlPreview = (() => {
  const html = 'http://www.w3.org/1999/xhtml'
  const svg = 'http://www.w3.org/2000/svg'
  const tags = new Set((
    'html body main section article header footer aside nav div span p h1 h2 h3 h4 h5 h6 hr br wbr ' +
    'address blockquote pre code strong b em i u ins del small big sub sup mark abbr cite q s samp ' +
    'time data output var kbd bdi bdo ruby rt rp dfn a button label img figure figcaption picture ' +
    'ol ul li dl dt dd menu table caption colgroup col thead tbody tfoot tr th td details summary ' +
    'form fieldset legend input textarea select option optgroup progress meter center font'
  ).split(' '))
  const shapes = new Set((
    'svg g defs path circle ellipse line rect polyline polygon text tspan title desc clipPath mask ' +
    'linearGradient radialGradient stop pattern symbol'
  ).split(' '))
  const attrs = new Set((
    'class id style lang dir title hidden alt width height align colspan rowspan span open datetime ' +
    'start reversed type placeholder checked disabled selected value rows cols size color face role for ' +
    'viewBox preserveAspectRatio d x y dx dy x1 x2 y1 y2 cx cy r rx ry points transform opacity ' +
    'fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray ' +
    'stroke-opacity clip-path mask offset stop-color stop-opacity gradientUnits text-anchor font-size'
  ).split(' '))

  // Ask the browser where each run landed (including implicit html/body/tbody).
  // Use markers only in a second, detached parse. Only a complete text node
  // with the same decoded value and tree position in both parses can be edited.
  function locate(source, doc) {
    const key = 'mira' + crypto.getRandomValues(new Uint32Array(2)).join('') + '_'
    const ranges = []
    // These are candidate boundaries only. The two real HTML parses decide
    // whether a run is text. Keep indentation outside the editable range.
    const marked = []
    let offset = 0
    function markUntil(end) {
      const raw = source.slice(offset, end)
      if (!raw.trim()) return marked.push(raw)
      const left = raw.match(/^[\t\n\r ]*/)[0]
      const right = raw.match(/[\t\n\r ]*$/)[0]
      const index = ranges.push({ start: offset + left.length, end: end - right.length }) - 1
      marked.push(left, key, index, '_', raw.slice(left.length, raw.length - right.length), key, right)
    }
    for (const tag of source.matchAll(/<!--[\s\S]*?-->|<[a-zA-Z!?/](?:[^'"<>]|'[^']*'|"[^"]*")*>/g)) {
      markUntil(tag.index)
      marked.push(tag[0])
      offset = tag.index + tag[0].length
    }
    markUntil(source.length)
    const probe = new DOMParser().parseFromString(marked.join(''), 'text/html')
    const a = doc.createTreeWalker(doc.body)
    const b = probe.createTreeWalker(probe.body)
    const found = new WeakMap()
    const pattern = new RegExp('^(\\s*)' + key + '(\\d+)_([\\s\\S]*)' + key + '(\\s*)$')
    while (a.nextNode()) {
      if (!b.nextNode() || a.currentNode.nodeName !== b.currentNode.nodeName) return new WeakMap()
      if (a.currentNode.nodeType !== Node.TEXT_NODE) continue
      const match = pattern.exec(b.currentNode.data)
      if (!match || match[1] + match[3] + match[4] !== a.currentNode.data) continue
      const range = ranges[Number(match[2])]
      if (range) found.set(a.currentNode, {
        ...range, before: match[1], after: match[4], original: match[3], value: match[3], saved: match[3]
      })
    }
    return b.nextNode() ? new WeakMap() : found
  }

  // Container queries use the simulated viewport, even in a narrow tile.
  // A constructed stylesheet drops imports. Never apply a page's :host rules
  // to the plugin, and never put its style text in the outer document.
  // Skip url(): a base64 picture or font can hold "7vh" by chance, and rewriting it breaks the file.
  const units = css => css.replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)|(\d)(vw|vh)\b/gi,
    (match, n, unit) => unit ? n + 'cq' + unit[1] : match)
  function sheetFor(css) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    function convert(rules) {
      let out = ''
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule && /\b(?:width|height)\b/i.test(rule.conditionText)) {
          const query = rule.conditionText.replace(/(?:only\s+)?(?:all|screen)\s+and\s+/gi, '')
          out += '@container canvas ' + query + '{' + convert(rule.cssRules) + '}'
        } else if (rule instanceof CSSStyleRule) {
          if (rule.selectorText.includes(':host') || rule.selectorText.includes('::slotted')) continue
          out += units(rule.cssText.replace(/:root\b/g, 'html'))
        } else if (rule.cssRules && !(rule instanceof CSSKeyframesRule)) {
          out += rule.cssText.split('{')[0] + '{' + convert(rule.cssRules) + '}'
        } else {
          out += units(rule.cssText)
        }
      }
      return out
    }
    sheet.replaceSync(convert(sheet.cssRules))
    return sheet
  }

  function prepare(input) {
    const bom = input.startsWith('\uFEFF') ? '\uFEFF' : ''
    const source = input.slice(bom.length)
    const doc = new DOMParser().parseFromString(source, 'text/html')
    const locations = locate(source, doc)
    const texts = new WeakMap()
    const edits = new Set()
    const sheets = []
    const focusable = []
    const embeds = []
    for (const style of doc.querySelectorAll('style')) {
      sheets.push(sheetFor(style.media ? '@media ' + style.media + '{' + style.textContent + '}' : style.textContent))
    }

    // Rebuild allowed nodes. The original tree, its handlers, links, embedded
    // documents and form actions never enter the plugin document.
    function render(node, parent) {
      if (node.nodeType === Node.TEXT_NODE) {
        const copy = document.createTextNode(node.data)
        parent.append(copy)
        const range = locations.get(node)
        if (range && parent.namespaceURI === html && !parent.closest('select,textarea')) texts.set(copy, range)
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const ns = node.namespaceURI
      if (!(ns === html && tags.has(node.localName)) && !(ns === svg && shapes.has(node.localName))) {
        // Only the running page shows these. A frame on another site stays empty in Mira's own preview too.
        if (node.matches('canvas,iframe') && !/^(?:https?:)?\/\//i.test(node.getAttribute('src') ?? '')) embeds.push(parent)
        return
      }
      const copy = document.createElementNS(ns, node.localName)
      for (const { name, value } of node.attributes) {
        if (attrs.has(name) || /^(?:data|aria)-/.test(name)) {
          copy.setAttribute(name, name === 'style' ? units(value) : value)
        }
      }
      if (node.localName === 'img' && /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml)[;,]/i.test(node.src)) copy.src = node.src
      if (node.localName === 'button') copy.type = 'button'
      if (node.matches('input,select,textarea')) copy.disabled = true
      if (node.matches('button,summary')) copy.tabIndex = -1
      parent.append(copy)
      for (const child of node.childNodes) render(child, copy)
      if (ns === html && Array.from(copy.childNodes).some(n => texts.has(n))) {
        copy.tabIndex = -1
        focusable.push(copy)
      }
    }

    const root = document.createDocumentFragment()
    render(doc.documentElement, root)
    const tree = root.firstChild
    const scripts = Array.from(doc.scripts).filter(script => !/json|template/i.test(script.type))
    const chrome = new CSSStyleSheet()
    chrome.replaceSync(
      'html,body{min-height:100%} *{cursor:default!important;animation-play-state:paused!important;transition:none!important}' +
      '[mira-hover]{outline:1.5px dashed #487afa!important;outline-offset:3px!important}' +
      '[mira-edit],[tabindex]:focus-visible{outline:2px solid #3874fc!important;outline-offset:3px!important;border-radius:2px}' +
      '[mira-edit],[mira-hover]{cursor:text!important}' +
      '[mira-edit]{min-width:.5em;user-select:text!important;-webkit-user-select:text!important;white-space:pre-wrap!important}' +
      '[mira-edit]::selection{background:#b9d5ff;color:#102445}'
    )
    sheets.push(chrome)

    function textAt(el, event) {
      const candidates = Array.from(el.childNodes).filter(node => texts.has(node))
      if (candidates.length === 1 || event.type === 'keydown') return candidates[0]
      const range = document.createRange()
      for (const node of candidates) {
        range.selectNodeContents(node)
        for (const r of range.getClientRects()) {
          if (r.left <= event.clientX && event.clientX <= r.right && r.top <= event.clientY && event.clientY <= r.bottom) return node
        }
      }
      return null
    }

    // The empty blocks in the page's flow that its scripts name: a list, a table body, an app's root.
    // Overlays (a toast, a tooltip) and inline bits are empty by design.
    function unfilled(shown) {
      if (!scripts.length) return []
      const names = new Set()
      for (const { text } of scripts) for (const [, name] of text.matchAll(/["'`#]([\w-]{1,64})(?![\w-])/g)) names.add(name)
      const linked = scripts.some(script => script.src)
      return Array.from(tree.querySelectorAll('[id]')).filter(el => {
        if (el.namespaceURI !== html || !(linked || names.has(el.id)) || el.textContent.trim()) return false
        if (el.matches('img,input,select,textarea,button,hr,br,progress,meter') || el.querySelector('img,svg,input,select,textarea')) return false
        const { display, position } = getComputedStyle(el)
        return !/^inline|^none/.test(display) && !/fixed|absolute/.test(position) && shown(el)
      })
    }

    // How much of the page is missing here. Ask once the tree is on screen.
    // 'most': slides and apps that stay hidden or empty until their script runs. 'some': a page with
    // plenty of text to edit, whose charts or tables are not there.
    function missing() {
      const shown = el => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true
      const laidOut = tree.getClientRects().length > 0
      const gaps = embeds.some(el => !laidOut || shown(el)) || unfilled(shown).length > 0
      if (!scripts.length && !gaps) return ''
      const walker = document.createTreeWalker(tree, NodeFilter.SHOW_TEXT)
      let all = 0
      let seen = 0
      while (walker.nextNode()) {
        const length = walker.currentNode.data.trim().length
        if (!length) continue
        all += length
        if (shown(walker.currentNode.parentElement)) seen += length
      }
      // A few characters and no picture: a bare root, or its "Loading…".
      const bare = seen < 40 && !Array.from(tree.querySelectorAll('img,svg')).some(shown)
      if (scripts.length && (bare || seen * 20 < all)) return 'most'
      // Half the text out of sight: sections that fade in on scroll, or tabs.
      if (!gaps && !(scripts.length && seen * 2 < all)) return ''
      return seen < 400 ? 'most' : 'some'
    }

    function serialize() {
      const parts = [bom]
      let offset = 0
      for (const run of [...edits].sort((a, b) => a.start - b.start)) {
        if (run.value === run.original) continue
        const escaped = run.value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        parts.push(source.slice(offset, run.start), escaped)
        offset = run.end
      }
      return parts.join('') + source.slice(offset)
    }

    return {
      root, sheets, textAt, serialize, focusable, missing,
      run(node) { return texts.get(node) },
      get dirty() { return [...edits].some(run => run.value !== run.saved) },
      saved() { for (const run of edits) run.saved = run.value },
      update(node, value) {
        const run = texts.get(node)
        run.value = value
        edits.add(run)
      },
      editable(el) { return Array.from(el.childNodes).some(node => texts.has(node)) }
    }
  }

  return { prepare }
})()

import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Excalidraw, MainMenu, exportToBlob, exportToSvg, hashElementsVersion, serializeAsJSON
} from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import './board.css'
import {
  ChevronDown, Copy, Download, FilePlus2, FolderOpen, Image, Languages, Maximize, Moon,
  PanelsTopLeft, PenLine, RefreshCw, Save, Sun, FileCode2, Workflow, X
} from 'lucide-react'
import { host, readBoard, writeBoard, download } from './artifact.js'
import { languages, translate } from './words.js'
import { sample } from './sample.js'

const defaultLang = languages.find(code => code.split('-')[0] === navigator.language.split('-')[0]) ?? 'en'
const systemDark = matchMedia('(prefers-color-scheme: dark)')
const options = {
  canvasActions: {
    export: false, loadScene: false, saveToActiveFile: false,
    saveAsImage: false, saveAs: false, toggleTheme: false
  }
}

function fit(api) {
  if (!api?.getSceneElements().length) return
  api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.84, maxZoom: 1.15 })
}

// Track only fields that serialize, not selection, zoom, theme or scrolling.
function revision(elements, state) {
  return [hashElementsVersion(elements), elements.length, state.viewBackgroundColor,
    state.gridSize, state.gridStep, state.gridModeEnabled].join('/')
}

function Dialog({ title, accept, cancel, onAccept, onClose, name }) {
  const ref = useRef(null)
  useEffect(() => {
    ref.current.showModal()
    ref.current.querySelector('input')?.select()
  }, [])
  return <dialog className="board-dialog" ref={ref} onCancel={onClose} aria-label={title}>
    <form onSubmit={event => {
      event.preventDefault()
      onAccept(event.currentTarget.elements.copyName?.value.trim())
    }}>
      <h2>{title}</h2>
      {name && <input name="copyName" aria-label={title} required maxLength={90}
        pattern={String.raw`(?=.*[^\s.])[^\\\/<>:"\|?*]+`} defaultValue={name} />}
      <footer>
        <button type="button" onClick={onClose}>{cancel}</button>
        <button className="primary">{accept}</button>
      </footer>
    </form>
  </dialog>
}

function Board() {
  const [lang, setLang] = useState(defaultLang)
  const t = translate(lang)
  const [dark, setDark] = useState(host?.ui.theme.dark ?? systemDark.matches)
  const [board, setBoard] = useState(null)
  const [menu, setMenu] = useState('')
  const [dialog, setDialog] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const api = useRef(null)
  const picker = useRef(null)
  const saved = useRef(null)
  const latest = useRef(null)
  const hash = useRef(null)
  const pending = useRef(false)
  const mounted = useRef(0)
  const bound = !!host?.artifact.handle()
  const writable = board?.mode === 'edit'
  const stem = board?.name.replace(/\.excalidraw$/i, '')
  const close = () => setMenu('')

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  }, [lang, dark])

  useEffect(() => {
    if (host) return host.ui.onTheme(theme => setDark(theme.dark))
    const update = () => setDark(systemDark.matches)
    systemDark.addEventListener('change', update)
    return () => systemDark.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (host) host.ui.dirty(dirty)
    if (host || !dirty) return
    const warn = event => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3300)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!menu) return
    const outside = e => { if (!e.target.closest('.board-pop')) close() }
    const escape = e => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  // Watchers are a hint. The host is authoritative at commit, including
  // after an atomic rename or a change while the tab was hidden.
  useEffect(() => {
    if (!bound) return
    async function check() {
      if (pending.current || !hash.current) return
      const before = hash.current
      const info = await host.artifact.info().catch(() => null)
      if (before === hash.current && !pending.current && info) setStale(info.hash !== before)
    }
    const unwatch = host.artifact.onChange(check)
    const unsubscribe = host.ui.onVisible(visible => { if (visible) check() })
    window.addEventListener('focus', check)
    return () => { unwatch(); unsubscribe(); window.removeEventListener('focus', check) }
  }, [bound])

  async function run(action, isCopy = false) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (e) {
      if (e.code === 'conflict' && isCopy) setError('exists')
      else if (e.code === 'conflict' && board) setStale(true)
      else setError(e.code || 'unavailable')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function load(getBoard) {
    const replace = () => run(async () => {
      const next = await getBoard()
      hash.current = next.hash
      saved.current = latest.current = null
      api.current = null
      setStale(false)
      setDirty(false)
      setBoard({ ...next, key: ++mounted.current })
    })
    if (dirty) setDialog({ title: t('discard'), accept: t('proceed'), action: replace })
    else replace()
  }

  const blank = () => ({ name: t('untitled') + '.excalidraw', scene: { elements: [] } })
  const example = () => ({ ...sample(t), sample: true })
  const reload = () => load(() => readBoard())
  useEffect(() => {
    if (bound) reload()
    else load(host ? blank : example)
  }, [])

  const onChange = useCallback(() => {
    const canvas = api.current
    if (!canvas) return
    const current = revision(canvas.getSceneElements(), canvas.getAppState())
    if (latest.current === current) return
    if (saved.current === null) {
      saved.current = current
      requestAnimationFrame(() => { if (api.current === canvas) fit(canvas) })
    }
    latest.current = current
    setDirty(current !== saved.current)
  }, [])

  function save(copyName, local = false) {
    const canvas = api.current
    if (!canvas || pending.current) return
    run(async () => {
      const elements = canvas.getSceneElements()
      const state = canvas.getAppState()
      const written = revision(elements, state)
      const source = serializeAsJSON(elements, state, canvas.getFiles(), 'local')
      if (!writable || local) {
        download(new Blob([source], { type: 'application/json' }), board.name)
        setNotice(t('downloaded'))
        if (bound) return
      } else {
        const result = await writeBoard(source, hash.current, copyName)
        if (copyName) {
          setNotice(t('copied') + ' ' + result.name)
          return
        }
        hash.current = result.hash
        setStale(false)
        setNotice(t('saved'))
      }
      saved.current = written
      setDirty(latest.current !== written)
    }, !!copyName)
  }

  const copy = () => setDialog({
    title: t('filename'), name: stem + '-' + t('suffix'), accept: t('copy'),
    action: name => save(name.replace(/\.excalidraw$/i, '') + '.excalidraw')
  })

  // The Mira SDK already forwards the native shortcuts to the workbench.
  // Keep Excalidraw's own file commands from also acting on the same press.
  useEffect(() => {
    function requestSave() {
      if (dialog || busy || stale || !board || !api.current) return
      if (document.activeElement?.matches('textarea[data-type=wysiwyg]')) document.activeElement.blur()
      requestAnimationFrame(() => save())
    }
    function shortcut(event) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return
      const key = event.key.toLowerCase()
      if (host && ['w', 'k'].includes(key) && !event.shiftKey) {
        event.stopPropagation()
      } else if (key === 's') {
        event.preventDefault()
        event.stopPropagation()
        if (event.shiftKey && writable && !dialog && !busy) copy()
        else if (!host || event.shiftKey) requestSave()
      }
    }
    const off = host?.ui.onSave(requestSave)
    window.addEventListener('keydown', shortcut, true)
    return () => { off?.(); window.removeEventListener('keydown', shortcut, true) }
  })

  function image(format) {
    run(async () => {
      const canvas = api.current
      const elements = canvas.getSceneElements()
      if (!elements.length) return setError('empty')
      const opts = {
        elements, files: canvas.getFiles(), exportPadding: 32,
        appState: { ...canvas.getAppState(), exportBackground: true, exportWithDarkMode: dark, exportEmbedScene: false }
      }
      const blob = format === 'png'
        ? await exportToBlob({ ...opts, mimeType: 'image/png', maxWidthOrHeight: 2400 })
        : new Blob([new XMLSerializer().serializeToString(await exportToSvg(opts))], { type: 'image/svg+xml' })
      download(blob, stem + '.' + format)
      setNotice(t('downloaded') + ' · ' + format.toUpperCase())
    })
  }

  function drop(event) {
    const file = event.dataTransfer.files[0]
    if (!file || file.type.startsWith('image/')) return
    event.preventDefault()
    event.stopPropagation()
    if (bound) setError('drop')
    else load(() => readBoard(file))
  }

  if (!board) return <div className="board-start" role="status">
    {error ? <>{t(error)} <button onClick={reload}>{t('reload')}</button></> : t('loading')}
  </div>

  function button(Icon, label, action, text, className, disabled = busy) {
    return <button type="button" title={label} aria-label={label} disabled={disabled}
      className={className} onClick={() => { close(); action() }}>
      <Icon size={16} strokeWidth={1.8} aria-hidden="true"/>{text && <span>{text}</span>}
    </button>
  }

  function popover(id, trigger, children) {
    return <div className="board-pop">
      <button type="button" title={t(id)} aria-label={t(id)} aria-expanded={menu === id} disabled={busy}
        onClick={() => setMenu(menu === id ? '' : id)}>{trigger}</button>
      {menu === id && <div className="board-menu">{children}</div>}
    </div>
  }

  const downloadBoard = () => save(null, true)
  return <>
    <header className="board-bar">
      {popover('files', <><PenLine size={17}/><strong>{stem}</strong><ChevronDown size={14}/></>, <>
        {!bound && <>
          {button(FilePlus2, t('blank'), () => load(blank), t('blank'))}
          {button(FolderOpen, t('open'), () => picker.current.click(), t('open'))}
          {button(PanelsTopLeft, t('sample'), () => load(example), t('sample'))}
        </>}
        {bound && button(RefreshCw, t('reload'), reload, t('reload'))}
        {writable && button(Copy, t('copy'), copy, t('copy'))}
        {button(Download, t('download'), downloadBoard, t('download'))}
      </>)}
      <input ref={picker} type="file" accept=".excalidraw" hidden onChange={e => {
        const file = e.target.files[0]
        e.target.value = ''
        if (file) load(() => readBoard(file))
      }}/>
      {!bound && <div className="board-files">
        {button(FilePlus2, t('blank'), () => load(blank), t('new'))}
        {button(FolderOpen, t('open'), () => picker.current.click(), t('openFile'))}
      </div>}
      <span className="board-state" role="status" data-dirty={dirty}>
        {busy ? t('saving') : dirty ? t('unsaved') : bound ? t(writable ? 'saved' : 'readonly') : ''}
      </span>
      <div className="board-tools">
        {button(Workflow, t('mermaid'), () => api.current.updateScene({
          appState: { openDialog: { name: 'ttd', tab: 'mermaid' } }
        }), 'Mermaid', 'compact')}
        {button(Maximize, t('fit'), () => fit(api.current), null, 'fit')}
        {button(dark ? Sun : Moon, t(dark ? 'light' : 'dark'), () => setDark(!dark))}
        {popover('language', <Languages size={17}/>, languages.map((code, i) =>
          <button type="button" key={code} aria-pressed={code === lang} onClick={() => { setLang(code); close() }}>
            {['中文', 'English', '日本語'][i]}
          </button>))}
        {popover('export', <><Download size={16}/><span>{t('export')}</span><ChevronDown size={13}/></>, <>
          {button(Image, 'PNG', () => image('png'), 'PNG')}
          {button(FileCode2, 'SVG', () => image('svg'), 'SVG')}
          {button(Download, '.excalidraw', downloadBoard, '.excalidraw')}
        </>)}
        {writable ? button(Save, t('save'), () => save(), t('save'), 'primary', busy || stale || !dirty)
          : button(Save, t('download'), downloadBoard, t('download'), 'primary')}
      </div>
    </header>
    {(error || stale) && <div className="board-alert" role="alert">
      <span>{t(error || 'conflict')}</span>
      {stale && writable && button(Copy, t('copy'), copy, t('copy'))}
      {stale && button(RefreshCw, t('reload'), reload, t('reload'))}
      {error && button(X, t('close'), () => setError(''))}
    </div>}
    <div className="board-stage" onDropCapture={drop} inert={busy ? '' : undefined}>
      <Excalidraw key={board.key} initialData={board.scene} theme={dark ? 'dark' : 'light'}
        langCode={lang} name={stem} onChange={onChange} excalidrawAPI={value => { api.current = value }}
        UIOptions={options} aiEnabled={false} validateEmbeddable={false}
        onLinkOpen={(_, event) => event.preventDefault()}>
        <MainMenu>
          <MainMenu.DefaultItems.SearchMenu/>
          <MainMenu.DefaultItems.Help/>
          <MainMenu.DefaultItems.ClearCanvas/>
          <MainMenu.Separator/>
          <MainMenu.DefaultItems.ChangeCanvasBackground/>
        </MainMenu>
      </Excalidraw>
      {board.sample && !dirty && !notice && <div className="board-hint">{t('hint')}</div>}
      {notice && <div className="board-toast" role="status">{notice}</div>}
    </div>
    {dialog && <Dialog {...dialog} cancel={t('cancel')} onClose={() => setDialog(null)}
      onAccept={name => { setDialog(null); dialog.action(name) }}/>}
  </>
}

async function start() {
  await host?.me()
  createRoot(document.querySelector('#board')).render(<Board/>)
}
start()

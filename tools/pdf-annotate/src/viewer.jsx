import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  EyeOff,
  FilePlus2,
  FileText,
  FolderOpen,
  Highlighter,
  Maximize2,
  MousePointer2,
  PanelLeft,
  PenTool,
  Redo2,
  RefreshCw,
  RotateCw,
  Save,
  ShieldAlert,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import './viewer.css'
import { createTranslator } from './i18n.js'
import { downloadPdf, host, readHostPdf, readLocalPdf, writeHostPdf } from './artifact.js'
import { openPdfDocument } from './pdf-engine.js'
import { exportAnnotatedPdf } from './pdf-writer.js'
import { generateSamplePdfBytes } from './sample.js'
import {
  BOX_COLORS,
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  clonePages,
  countRedactions,
  createPagesForSource,
  rotateRectCW,
} from './model.js'
import { Sidebar } from './components/Sidebar.jsx'
import { PageCanvas } from './components/PageCanvas.jsx'
import { SignatureModal } from './components/SignatureModal.jsx'
import { Dialog } from './components/Dialog.jsx'

const COMPACT_SIDEBAR_WIDTH = 780
const DESKTOP_SIDEBAR_WIDTH = 204
const DEFAULT_ZOOM = 1.18
const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.5

function isCompactWidth(width) {
  return typeof width === 'number' && width > 0 && width <= COMPACT_SIDEBAR_WIDTH
}

function computeFitWidthZoom(stageWidth, basePageWidth) {
  if (!stageWidth || !basePageWidth) return DEFAULT_ZOOM
  const pad = stageWidth <= 640 ? 32 : 72
  const avail = Math.max(180, stageWidth - pad)
  return Math.max(MIN_ZOOM, Math.min(2.2, Math.round((avail / basePageWidth) * 20) / 20))
}

function App() {
  const [lang, setLang] = useState('zh-CN')
  const t = useMemo(() => createTranslator(lang), [lang])

  // Document state
  const [docMeta, setDocMeta] = useState(null) // { name, mode, sample }
  const [sources, setSources] = useState([]) // Uint8Array[]
  const [pdfDocs, setPdfDocs] = useState([]) // PDFDocumentProxy[]
  const [pages, setPages] = useState([])
  const [past, setPast] = useState([])
  const [future, setFuture] = useState([])
  const [rev, setRev] = useState(0)
  const [savedRev, setSavedRev] = useState(0)

  // UI state
  const [compactSidebar, setCompactSidebar] = useState(() =>
    typeof window !== 'undefined' && isCompactWidth(window.innerWidth),
  )
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === 'undefined' || !isCompactWidth(window.innerWidth),
  )
  const [activeIndex, setActiveIndex] = useState(0)
  const [zoom, setZoom] = useState(DEFAULT_ZOOM)
  const [tool, setTool] = useState('select') // select | highlight | box | text | signature | redaction
  const [colors, setColors] = useState({
    highlight: HIGHLIGHT_COLORS[0].hex,
    box: BOX_COLORS[0].hex,
    text: TEXT_COLORS[0].hex,
  })
  const [selectedId, setSelectedId] = useState(null)
  const [editingTextId, setEditingTextId] = useState(null)
  const [savedSignature, setSavedSignature] = useState(null)
  const [sigModalOpen, setSigModalOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Refs
  const rootRef = useRef(null)
  const stageRef = useRef(null)
  const pageElsRef = useRef(new Map())
  const openPickerRef = useRef(null)
  const mergePickerRef = useRef(null)
  const hashRef = useRef(null)
  const pendingRef = useRef(false)
  const pdfDocsRef = useRef([])
  const pagesRef = useRef([])
  const sourcesRef = useRef([])
  const docMetaRef = useRef(null)
  const revRef = useRef(0)
  const lockScrollUntilRef = useRef(0)
  const sidebarOpenRef = useRef(sidebarOpen)
  const compactSidebarRef = useRef(compactSidebar)
  const desktopSidebarPrefRef = useRef(true)

  pagesRef.current = pages
  sourcesRef.current = sources
  docMetaRef.current = docMeta
  revRef.current = rev
  sidebarOpenRef.current = sidebarOpen
  compactSidebarRef.current = compactSidebar

  const hasHost = !!host?.artifact
  const bound = hasHost && !docMeta?.sample
  const writable = bound && docMeta?.mode === 'edit'
  const readonly = bound && !!docMeta && docMeta.mode !== 'edit'
  const dirty = rev !== savedRev
  const hasDoc = !!docMeta
  const statusState = busy ? 'busy' : dirty ? 'dirty' : bound ? (writable ? 'saved' : 'readonly') : 'idle'
  const statusText = busy ? t('saving') : dirty ? t('unsaved') : bound ? t(writable ? 'saved' : 'readonly') : ''
  const redactionTotal = useMemo(() => countRedactions(pages), [pages])
  const stem = (docMeta?.name || 'document.pdf').replace(/\.pdf$/i, '')

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  // Auto-collapse the thumbnail sidebar into an overlay drawer in narrow panes,
  // while preserving the user's explicit open/close preference on wide viewports.
  useEffect(() => {
    const syncWidth = width => {
      if (!width) return
      const nextCompact = isCompactWidth(width)
      if (nextCompact === compactSidebarRef.current) return
      compactSidebarRef.current = nextCompact
      setCompactSidebar(nextCompact)
      if (nextCompact) {
        setSidebarOpen(false)
      } else {
        setSidebarOpen(desktopSidebarPrefRef.current)
      }
    }

    const el = rootRef.current
    syncWidth(el?.clientWidth || window.innerWidth)

    if (typeof ResizeObserver !== 'undefined' && el) {
      const ro = new ResizeObserver(entries => {
        const w = entries[0]?.contentRect?.width ?? el.clientWidth
        syncWidth(w)
      })
      ro.observe(el)
      return () => ro.disconnect()
    }
    const onResize = () => syncWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [hasDoc])

  useEffect(() => {
    if (host?.ui?.dirty) host.ui.dirty(dirty)
    if (host || !dirty) return undefined
    const warn = e => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!notice) return undefined
    const id = setTimeout(() => setNotice(''), 3400)
    return () => clearTimeout(id)
  }, [notice])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = e => {
      if (!e.target.closest('.pop-wrap')) setMenuOpen(false)
    }
    const onKey = e => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  // Watch external file changes in Mira host mode.
  useEffect(() => {
    if (!bound) return undefined
    async function checkExternal() {
      if (pendingRef.current || !hashRef.current) return
      const before = hashRef.current
      const info = await host.artifact.info().catch(() => null)
      if (before === hashRef.current && !pendingRef.current && info && info.hash !== before) {
        setStale(true)
      }
    }
    const unwatch = host.artifact.onChange?.(checkExternal) || (() => {})
    const unvis = host.ui.onVisible?.(vis => { if (vis) checkExternal() }) || (() => {})
    window.addEventListener('focus', checkExternal)
    return () => {
      unwatch()
      unvis()
      window.removeEventListener('focus', checkExternal)
    }
  }, [bound])

  const destroyDocs = list => {
    for (const d of list) {
      try {
        d?._miraTask?.destroy?.()
      } catch {}
    }
  }

  const runTask = useCallback(async (fn, isCopy = false) => {
    if (pendingRef.current) return
    pendingRef.current = true
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      if (e?.code === 'conflict' && isCopy) setError('exists')
      else if (e?.code === 'conflict' && docMetaRef.current) setStale(true)
      else setError(e?.code || 'unavailable')
    } finally {
      pendingRef.current = false
      setBusy(false)
    }
  }, [])

  const applyLoadedPdf = useCallback(async ({ name, mode, hash, bytes, sample = false, preserveView = false }) => {
    const pdfDoc = await openPdfDocument(bytes)
    const oldDocs = pdfDocsRef.current
    pdfDocsRef.current = [pdfDoc]
    const initialPages = createPagesForSource(0, pdfDoc.numPages)

    hashRef.current = hash ?? null
    setSources([bytes])
    setPdfDocs([pdfDoc])
    setPages(initialPages)
    setPast([])
    setFuture([])
    setRev(0)
    setSavedRev(0)
    setStale(false)
    setSelectedId(null)
    setEditingTextId(null)
    setNotice('')
    setDocMeta({ name, mode, sample })
    if (!preserveView) {
      let initialZoom = DEFAULT_ZOOM
      try {
        const firstPage = await pdfDoc.getPage(1)
        const rot = (((firstPage.rotate || 0) % 360) + 360) % 360
        const base = firstPage.getViewport({ scale: 1, rotation: rot })
        const viewportW = rootRef.current?.clientWidth || window.innerWidth || 1280
        const dockedSidebarW = !isCompactWidth(viewportW) && sidebarOpenRef.current ? DESKTOP_SIDEBAR_WIDTH : 0
        const estStageW = Math.max(200, viewportW - dockedSidebarW)
        initialZoom = Math.min(DEFAULT_ZOOM, computeFitWidthZoom(estStageW, base.width))
      } catch {}
      setZoom(initialZoom)
      setActiveIndex(0)
      if (stageRef.current) stageRef.current.scrollTop = 0
    } else {
      setActiveIndex(prev => Math.min(prev, Math.max(0, initialPages.length - 1)))
    }
    destroyDocs(oldDocs)
  }, [])

  const loadPdfWithGuard = useCallback(
    loader => {
      const execute = () => runTask(async () => applyLoadedPdf(await loader()))
      if (dirty) {
        setDialog({
          title: t('discardTitle'),
          accept: t('proceed'),
          action: execute,
        })
      } else {
        execute()
      }
    },
    [dirty, t, runTask, applyLoadedPdf],
  )

  const loadSample = useCallback(async () => {
    const bytes = await generateSamplePdfBytes()
    return { name: t('sampleName'), mode: 'local', hash: null, bytes, sample: true }
  }, [t])

  const reloadHost = useCallback(() => loadPdfWithGuard(() => readHostPdf()), [loadPdfWithGuard])

  // Initial load on mount: await host.artifact.info() when running inside Mira (handle() is null until handshake completes)
  useEffect(() => {
    runTask(async () => {
      const payload = hasHost ? await readHostPdf() : await loadSample()
      await applyLoadedPdf(payload)
    })
    return () => destroyDocs(pdfDocsRef.current)
  }, [])

  // Commit helper for undoable state transitions
  const commitPages = useCallback((updater, explicitPrevSnapshot = null) => {
    setPages(curr => {
      const prevSnap = explicitPrevSnapshot ?? clonePages(curr)
      const next = typeof updater === 'function' ? updater(curr) : updater
      setPast(p => [...p.slice(-49), { pages: prevSnap, rev: revRef.current }])
      setFuture([])
      setRev(r => r + 1)
      return next
    })
  }, [])

  const undo = useCallback(() => {
    setPast(p => {
      if (!p.length) return p
      const last = p[p.length - 1]
      setFuture(f => [{ pages: clonePages(pagesRef.current), rev: revRef.current }, ...f.slice(0, 49)])
      setPages(last.pages)
      setRev(last.rev)
      setSelectedId(null)
      setEditingTextId(null)
      setActiveIndex(i => Math.min(i, Math.max(0, last.pages.length - 1)))
      return p.slice(0, -1)
    })
  }, [])

  const redo = useCallback(() => {
    setFuture(f => {
      if (!f.length) return f
      const next = f[0]
      setPast(p => [...p.slice(-49), { pages: clonePages(pagesRef.current), rev: revRef.current }])
      setPages(next.pages)
      setRev(next.rev)
      setSelectedId(null)
      setEditingTextId(null)
      setActiveIndex(i => Math.min(i, Math.max(0, next.pages.length - 1)))
      return f.slice(1)
    })
  }, [])

  // Annotation mutations
  const addAnnotation = useCallback(
    (pageIdx, ann, opts = {}) => {
      commitPages(curr =>
        curr.map((p, i) => (i === pageIdx ? { ...p, annotations: [...p.annotations, ann] } : p)),
      )
      setSelectedId(ann.id)
      if (opts.editText) setEditingTextId(ann.id)
      if (opts.switchSelect) setTool('select')
    },
    [commitPages],
  )

  const updateAnnotation = useCallback(
    (pageIdx, annId, patch, opts = {}) => {
      if (opts.commitFrom) {
        const snapshot = pagesRef.current.map((p, i) =>
          i === pageIdx
            ? {
                ...p,
                annotations: p.annotations.map(a => (a.id === annId ? { ...a, ...opts.commitFrom } : a)),
              }
            : p,
        )
        commitPages(
          curr =>
            curr.map((p, i) =>
              i === pageIdx
                ? { ...p, annotations: p.annotations.map(a => (a.id === annId ? { ...a, ...patch } : a)) }
                : p,
            ),
          snapshot,
        )
        return
      }
      setPages(curr =>
        curr.map((p, i) =>
          i === pageIdx
            ? { ...p, annotations: p.annotations.map(a => (a.id === annId ? { ...a, ...patch } : a)) }
            : p,
        ),
      )
      if (!opts.transient) setRev(r => r + 1)
    },
    [commitPages],
  )

  const deleteAnnotation = useCallback(
    (pageIdx, annId) => {
      commitPages(curr =>
        curr.map((p, i) =>
          i === pageIdx ? { ...p, annotations: p.annotations.filter(a => a.id !== annId) } : p,
        ),
      )
      setSelectedId(id => (id === annId ? null : id))
      setEditingTextId(id => (id === annId ? null : id))
    },
    [commitPages],
  )

  const finishEditText = useCallback(
    targetId => {
      const id = targetId || editingTextId
      setEditingTextId(null)
      if (!id) return
      // Drop blank text boxes automatically so accidental clicks don't leave empty rectangles.
      const curr = pagesRef.current
      for (let i = 0; i < curr.length; i++) {
        const found = curr[i].annotations.find(a => a.id === id)
        if (found) {
          if (!found.text || !found.text.trim()) {
            setPages(list =>
              list.map((p, idx) =>
                idx === i ? { ...p, annotations: p.annotations.filter(a => a.id !== id) } : p,
              ),
            )
            setSelectedId(sel => (sel === id ? null : sel))
          } else {
            setRev(r => r + 1)
          }
          break
        }
      }
    },
    [editingTextId],
  )

  // Page management mutations
  const rotatePage = useCallback(
    idx => {
      if (readonly) return
      commitPages(curr =>
        curr.map((p, i) =>
          i === idx
            ? {
                ...p,
                extraRotation: (p.extraRotation + 90) % 360,
                annotations: p.annotations.map(a => ({ ...a, ...rotateRectCW(a) })),
              }
            : p,
        ),
      )
      setNotice(t('pageRotated'))
    },
    [readonly, commitPages, t],
  )

  const movePage = useCallback(
    (idx, delta) => {
      if (readonly) return
      const target = idx + delta
      if (target < 0 || target >= pagesRef.current.length) return
      commitPages(curr => {
        const copy = [...curr]
        const [item] = copy.splice(idx, 1)
        copy.splice(target, 0, item)
        return copy
      })
      setActiveIndex(target)
      setNotice(t('pageMoved'))
      lockScrollUntilRef.current = performance.now() + 400
      requestAnimationFrame(() => {
        pageElsRef.current.get(target)?.scrollIntoView({ behavior: 'auto', block: 'start' })
      })
    },
    [readonly, commitPages, t],
  )

  const deletePage = useCallback(
    idx => {
      if (readonly || pagesRef.current.length <= 1) return
      commitPages(curr => curr.filter((_, i) => i !== idx))
      setSelectedId(null)
      setEditingTextId(null)
      setActiveIndex(prev => Math.max(0, Math.min(prev, pagesRef.current.length - 2)))
      setNotice(t('pageDeleted'))
    },
    [readonly, commitPages, t],
  )

  const mergeLocalPdf = useCallback(
    file => {
      if (!file || readonly) return
      runTask(async () => {
        const { bytes } = await readLocalPdf(file)
        const newDoc = await openPdfDocument(bytes)
        const nextSourceIndex = sourcesRef.current.length
        pdfDocsRef.current = [...pdfDocsRef.current, newDoc]
        setSources(s => [...s, bytes])
        setPdfDocs(d => [...d, newDoc])
        const appended = createPagesForSource(nextSourceIndex, newDoc.numPages)
        commitPages(curr => [...curr, ...appended])
        setNotice(`${t('merged')} (+${newDoc.numPages})`)
      })
    },
    [readonly, runTask, commitPages, t],
  )

  // Save / Export PDF bytes
  const saveOrExport = useCallback(
    (copyName = null, forceDownload = false) => {
      if (pendingRef.current || !pagesRef.current.length) return
      finishEditText()
      runTask(async () => {
        const outBytes = await exportAnnotatedPdf({
          sources: sourcesRef.current,
          pdfDocs: pdfDocsRef.current,
          pages: pagesRef.current,
        })
        if (!writable || forceDownload) {
          const filename = copyName || docMetaRef.current?.name || 'annotated.pdf'
          downloadPdf(outBytes, filename)
          setNotice(t('downloaded'))
          if (!bound) setSavedRev(revRef.current)
          return
        }
        const res = await writeHostPdf(outBytes, hashRef.current, copyName)
        if (copyName) {
          setNotice(`${t('copied')} ${res?.name || copyName}`)
          return
        }
        const nextHash = res?.hash || hashRef.current
        await applyLoadedPdf({
          name: docMetaRef.current.name,
          mode: docMetaRef.current.mode,
          hash: nextHash,
          bytes: outBytes,
          preserveView: true,
        })
        setNotice(t('saved'))
      }, !!copyName)
    },
    [writable, bound, finishEditText, runTask, applyLoadedPdf, t],
  )

  // Host Cmd+S hook
  useEffect(() => {
    if (host?.ui?.onSave) return host.ui.onSave(() => { if (writable && dirty && !stale) saveOrExport() })
    const onKey = e => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        saveOrExport(null, !writable)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [writable, dirty, stale, saveOrExport])

  // Global keyboard shortcuts (disabled inside text inputs & modals)
  useEffect(() => {
    const onKey = e => {
      if (sigModalOpen || dialog) return
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (mod && k === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (mod) return
      if (!readonly) {
        if (k === 'v') selectTool('select')
        else if (k === 'h') selectTool('highlight')
        else if (k === 'r') selectTool('box')
        else if (k === 't') selectTool('text')
        else if (k === 'x') selectTool('redaction')
        else if (k === 's') {
          selectTool('signature')
          if (!savedSignature) setSigModalOpen(true)
        } else if ((k === 'delete' || k === 'backspace') && selectedId) {
          e.preventDefault()
          const idx = pagesRef.current.findIndex(p => p.annotations.some(a => a.id === selectedId))
          if (idx >= 0) deleteAnnotation(idx, selectedId)
        }
      }
      if (k === 'escape') {
        if (selectedId) setSelectedId(null)
        else if (compactSidebarRef.current && sidebarOpenRef.current) setSidebarOpen(false)
        else setTool('select')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sigModalOpen, dialog, readonly, savedSignature, selectedId, undo, redo, deleteAnnotation])

  const registerPageEl = useCallback((idx, el) => {
    if (el) pageElsRef.current.set(idx, el)
    else pageElsRef.current.delete(idx)
  }, [])

  const scrollToPage = useCallback(idx => {
    const clamped = Math.max(0, Math.min(pagesRef.current.length - 1, idx))
    setActiveIndex(clamped)
    lockScrollUntilRef.current = performance.now() + 400
    pageElsRef.current.get(clamped)?.scrollIntoView({ behavior: 'auto', block: 'start' })
  }, [])

  const handleStageScroll = useCallback(() => {
    if (performance.now() < lockScrollUntilRef.current) return
    const stage = stageRef.current
    if (!stage) return
    const mid = stage.getBoundingClientRect().top + stage.clientHeight * 0.35
    let bestIdx = 0
    let bestDist = Infinity
    pageElsRef.current.forEach((el, idx) => {
      const r = el.getBoundingClientRect()
      const dist = Math.abs(r.top + r.height * 0.25 - mid)
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = idx
      }
    })
    setActiveIndex(bestIdx)
  }, [])

  const fitWidth = useCallback(async () => {
    const stage = stageRef.current
    const pageItem = pagesRef.current[activeIndex]
    const doc = pageItem ? pdfDocsRef.current[pageItem.sourceIndex] : null
    if (!stage || !doc || !pageItem) return
    const page = await doc.getPage(pageItem.sourcePageIndex + 1)
    const rot = (((page.rotate || 0) + pageItem.extraRotation) % 360 + 360) % 360
    const base = page.getViewport({ scale: 1, rotation: rot })
    setZoom(computeFitWidthZoom(stage.clientWidth, base.width))
  }, [activeIndex])

  const openCopyDialog = () => {
    setMenuOpen(false)
    setDialog({
      title: t('copyTitle'),
      defaultName: `${stem}-${t('copySuffix')}.pdf`,
      accept: t('copyConfirm'),
      action: raw => {
        const clean = raw.replace(/[\\/:*?"<>|]+/g, '').trim()
        if (!clean) return
        saveOrExport(clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`)
      },
    })
  }

  const handleDrop = e => {
    const file = e.dataTransfer?.files?.[0]
    if (!file) return
    e.preventDefault()
    if (bound) {
      setError('dropBound')
      return
    }
    loadPdfWithGuard(() => readLocalPdf(file))
  }

  const selectTool = useCallback(next => {
    setTool(next)
    if (next !== 'select') {
      setSelectedId(null)
      setEditingTextId(null)
    }
  }, [])

  const toggleSidebar = useCallback(() => {
    setSidebarOpen(prev => {
      const next = !prev
      if (!compactSidebarRef.current) desktopSidebarPrefRef.current = next
      return next
    })
  }, [])

  const movePageUp = useCallback(idx => movePage(idx, -1), [movePage])
  const movePageDown = useCallback(idx => movePage(idx, 1), [movePage])
  const triggerMergePicker = useCallback(() => mergePickerRef.current?.click(), [])
  const openSigModal = useCallback(() => setSigModalOpen(true), [])

  const selectedEntry = useMemo(() => {
    if (!selectedId) return null
    for (let i = 0; i < pages.length; i++) {
      const ann = pages[i].annotations.find(a => a.id === selectedId)
      if (ann) return { pageIdx: i, ann }
    }
    return null
  }, [pages, selectedId])

  const paletteKind =
    tool === 'highlight' || tool === 'box' || tool === 'text'
      ? tool
      : selectedEntry && (selectedEntry.ann.type === 'highlight' || selectedEntry.ann.type === 'box' || selectedEntry.ann.type === 'text')
        ? selectedEntry.ann.type
        : null
  const activePalette =
    paletteKind === 'highlight' ? HIGHLIGHT_COLORS : paletteKind === 'box' ? BOX_COLORS : paletteKind === 'text' ? TEXT_COLORS : null
  const activeColor =
    (selectedEntry && selectedEntry.ann.type === paletteKind && selectedEntry.ann.color) ||
    colors[paletteKind || tool] ||
    '#dc2626'

  const pickColor = hex => {
    if (!paletteKind) return
    setColors(prev => ({ ...prev, [paletteKind]: hex }))
    if (selectedEntry && selectedEntry.ann.type === paletteKind) {
      updateAnnotation(selectedEntry.pageIdx, selectedEntry.ann.id, { color: hex }, {
        commitFrom: { color: selectedEntry.ann.color },
      })
    }
  }

  if (!docMeta) {
    return (
      <div className="pdf-loading" role="status">
        {error ? (
          <>
            <span>{t(error)}</span>
            <button type="button" className="ghost-btn" onClick={() => (bound ? reloadHost() : loadPdfWithGuard(loadSample))}>
              {t('reload')}
            </button>
          </>
        ) : (
          <span>{t('loading')}</span>
        )}
      </div>
    )
  }

  return (
    <div
      ref={rootRef}
      className={`pdf-root${compactSidebar ? ' is-compact-sidebar' : ''}`}
      onDragOver={e => e.preventDefault()}
      onDrop={handleDrop}
    >
      <header className="pdf-topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn"
            data-testid="btn-toggle-sidebar"
            aria-label={t('toggleSidebar')}
            aria-pressed={sidebarOpen}
            title={t('toggleSidebar')}
            onClick={toggleSidebar}
          >
            <PanelLeft size={16} />
          </button>

          <div className="pop-wrap">
            <button
              type="button"
              className="file-trigger"
              data-testid="file-menu-btn"
              title={docMeta.name}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(o => !o)}
            >
              <FileText size={15} />
              <span className="file-name">{docMeta.name}</span>
              <ChevronDown size={13} />
            </button>
            {menuOpen && (
              <div className="pop-menu" role="menu">
                {!bound && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        openPickerRef.current?.click()
                      }}
                    >
                      <FolderOpen size={15} />
                      <span>{t('openLocal')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        loadPdfWithGuard(loadSample)
                      }}
                    >
                      <FileText size={15} />
                      <span>{t('loadSample')}</span>
                    </button>
                  </>
                )}
                {!readonly && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      mergePickerRef.current?.click()
                    }}
                  >
                    <FilePlus2 size={15} />
                    <span>{t('mergePdf')}</span>
                  </button>
                )}
                {bound && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      reloadHost()
                    }}
                  >
                    <RefreshCw size={15} />
                    <span>{t('reload')}</span>
                  </button>
                )}
                {writable && (
                  <button type="button" data-testid="menu-save-copy" onClick={openCopyDialog}>
                    <Copy size={15} />
                    <span>{t('saveCopy')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    saveOrExport(null, true)
                  }}
                >
                  <Download size={15} />
                  <span>{t('download')}</span>
                </button>
              </div>
            )}
          </div>

          <input
            ref={openPickerRef}
            data-testid="input-open-pdf"
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) loadPdfWithGuard(() => readLocalPdf(file))
            }}
          />
          <input
            ref={mergePickerRef}
            data-testid="input-merge-pdf"
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) mergeLocalPdf(file)
            }}
          />

          <span
            className="status-badge"
            role="status"
            data-testid="doc-status"
            data-dirty={dirty}
            data-state={statusState}
            title={statusText || undefined}
            aria-label={statusText || undefined}
          >
            {statusText}
          </span>
        </div>

        {!readonly && (
          <div className="topbar-center" role="toolbar" aria-label="Annotation tools">
            <button
              type="button"
              className={`tool-btn${tool === 'select' ? ' active' : ''}`}
              data-testid="tool-select"
              title={`${t('toolSelect')} (V)`}
              aria-label={t('toolSelect')}
              aria-pressed={tool === 'select'}
              onClick={() => selectTool('select')}
            >
              <MousePointer2 size={15} />
              <span>{t('toolSelect')}</span>
            </button>
            <button
              type="button"
              className={`tool-btn${tool === 'highlight' ? ' active' : ''}`}
              data-testid="tool-highlight"
              title={`${t('toolHighlight')} (H)`}
              aria-label={t('toolHighlight')}
              aria-pressed={tool === 'highlight'}
              onClick={() => selectTool('highlight')}
            >
              <Highlighter size={15} />
              <span>{t('toolHighlight')}</span>
            </button>
            <button
              type="button"
              className={`tool-btn${tool === 'box' ? ' active' : ''}`}
              data-testid="tool-box"
              title={`${t('toolBox')} (R)`}
              aria-label={t('toolBox')}
              aria-pressed={tool === 'box'}
              onClick={() => selectTool('box')}
            >
              <Square size={15} />
              <span>{t('toolBox')}</span>
            </button>
            <button
              type="button"
              className={`tool-btn${tool === 'text' ? ' active' : ''}`}
              data-testid="tool-text"
              title={`${t('toolText')} (T)`}
              aria-label={t('toolText')}
              aria-pressed={tool === 'text'}
              onClick={() => selectTool('text')}
            >
              <Type size={15} />
              <span>{t('toolText')}</span>
            </button>
            <button
              type="button"
              className={`tool-btn${tool === 'signature' ? ' active' : ''}`}
              data-testid="tool-signature"
              title={`${t('toolSign')} (S)`}
              aria-label={t('toolSign')}
              aria-pressed={tool === 'signature'}
              onClick={() => {
                selectTool('signature')
                if (!savedSignature) setSigModalOpen(true)
              }}
            >
              <PenTool size={15} />
              <span>{t('toolSign')}</span>
            </button>
            <button
              type="button"
              className={`tool-btn redact-tool${tool === 'redaction' ? ' active' : ''}`}
              data-testid="tool-redaction"
              title={`${t('toolRedact')} (X)`}
              aria-label={t('toolRedact')}
              aria-pressed={tool === 'redaction'}
              onClick={() => selectTool('redaction')}
            >
              <EyeOff size={15} />
              <span>{t('toolRedact')}</span>
            </button>

            {activePalette && (
              <>
                <span className="topbar-divider" />
                <div className="swatch-group">
                  {activePalette.map(c => (
                    <button
                      key={c.hex}
                      type="button"
                      className={`swatch-btn${activeColor === c.hex ? ' active' : ''}`}
                      title={t(c.key)}
                      aria-label={t(c.key)}
                      style={{ background: c.hex }}
                      onClick={() => pickColor(c.hex)}
                    />
                  ))}
                </div>
              </>
            )}

            <span className="topbar-divider" />
            <button
              type="button"
              className="icon-btn"
              data-testid="btn-undo"
              title={`${t('undo')} (⌘Z)`}
              aria-label={t('undo')}
              disabled={!past.length}
              onClick={undo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              data-testid="btn-redo"
              title={`${t('redo')} (⇧⌘Z)`}
              aria-label={t('redo')}
              disabled={!future.length}
              onClick={redo}
            >
              <Redo2 size={15} />
            </button>
          </div>
        )}

        <div className="topbar-right">
          <button
            type="button"
            className="icon-btn"
            title={t('zoomOut')}
            aria-label={t('zoomOut')}
            onClick={() => setZoom(z => Math.max(MIN_ZOOM, Math.round((z - 0.15) * 100) / 100))}
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            className="zoom-label"
            title={t('actualSize')}
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="icon-btn"
            title={t('zoomIn')}
            aria-label={t('zoomIn')}
            onClick={() => setZoom(z => Math.min(MAX_ZOOM, Math.round((z + 0.15) * 100) / 100))}
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title={t('fitWidth')}
            aria-label={t('fitWidth')}
            onClick={fitWidth}
          >
            <Maximize2 size={14} />
          </button>

          <span className="topbar-divider" />

          <button
            type="button"
            className="lang-btn"
            data-testid="btn-lang-toggle"
            title={t('langSwitch')}
            onClick={() => setLang(l => (l === 'zh-CN' ? 'en' : 'zh-CN'))}
          >
            {lang === 'zh-CN' ? 'EN' : '中文'}
          </button>

          {writable ? (
            <button
              type="button"
              className="primary-btn"
              data-testid="btn-save-primary"
              title={t('save')}
              aria-label={t('save')}
              disabled={busy || stale || !dirty}
              onClick={() => saveOrExport()}
            >
              <Save size={14} />
              <span>{t('save')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="primary-btn"
              data-testid="btn-export-primary"
              title={t('exportPdf')}
              aria-label={t('exportPdf')}
              disabled={busy}
              onClick={() => saveOrExport(null, true)}
            >
              <Download size={14} />
              <span>{t('exportPdf')}</span>
            </button>
          )}
        </div>
      </header>

      {(error || stale) && (
        <div className="pdf-banner warn" role="alert" data-testid="conflict-banner">
          <span className="pdf-banner-text">{t(error || 'conflict')}</span>
          {stale && writable && (
            <button type="button" onClick={openCopyDialog}>
              {t('saveCopy')}
            </button>
          )}
          {stale && (
            <button type="button" onClick={reloadHost}>
              {t('reload')}
            </button>
          )}
          {error && (
            <button type="button" aria-label={t('close')} onClick={() => setError('')}>
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {!readonly && (tool === 'redaction' || redactionTotal > 0) && (
        <div className="pdf-banner redact-strip" data-testid="redaction-strip">
          <span className="pdf-banner-text">
            <ShieldAlert size={14} />
            <span>{t('redactionHint', redactionTotal)}</span>
          </span>
        </div>
      )}

      {!readonly && tool === 'signature' && (
        <div className="pdf-banner info-strip">
          <span className="pdf-banner-text">{t('signatureHint', !!savedSignature)}</span>
          <button type="button" data-testid="btn-redraw-signature" onClick={() => setSigModalOpen(true)}>
            {t('redrawSign')}
          </button>
        </div>
      )}

      <div className="pdf-body">
        {sidebarOpen && compactSidebar && (
          <div
            className="pdf-sidebar-backdrop"
            data-testid="sidebar-backdrop"
            aria-hidden="true"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        {sidebarOpen && (
          <Sidebar
            pages={pages}
            activeIndex={activeIndex}
            pdfDocs={pdfDocs}
            onSelectPage={scrollToPage}
            onRotate={rotatePage}
            onMoveUp={movePageUp}
            onMoveDown={movePageDown}
            onDelete={deletePage}
            onMergeClick={triggerMergePicker}
            readonly={readonly}
            t={t}
          />
        )}

        <div className="pdf-stage-wrap">
          <main ref={stageRef} className="pdf-stage" onScroll={handleStageScroll}>
            {pages.map((pageItem, idx) => (
              <PageCanvas
                key={pageItem.id}
                pageItem={pageItem}
                pageIndex={idx}
                pdfDoc={pdfDocs[pageItem.sourceIndex]}
                zoom={zoom}
                tool={tool}
                activeColor={activeColor}
                savedSignature={savedSignature}
                selectedId={selectedId}
                editingTextId={editingTextId}
                readonly={readonly}
                onSelectAnnotation={setSelectedId}
                onStartEditText={setEditingTextId}
                onFinishEditText={finishEditText}
                onAddAnnotation={addAnnotation}
                onUpdateAnnotation={updateAnnotation}
                onDeleteAnnotation={deleteAnnotation}
                onRequestSignature={openSigModal}
                onRegisterEl={registerPageEl}
                t={t}
              />
            ))}
          </main>

          <div className="pdf-floating-nav" aria-label="Page navigation">
            <button
              type="button"
              className="icon-btn"
              title={t('prevPage')}
              aria-label={t('prevPage')}
              disabled={activeIndex <= 0}
              onClick={() => scrollToPage(activeIndex - 1)}
            >
              <ChevronLeft size={15} />
            </button>
            <span className="nav-page-indicator" data-testid="page-indicator">
              {activeIndex + 1} / {pages.length}
            </span>
            <button
              type="button"
              className="icon-btn"
              title={t('nextPage')}
              aria-label={t('nextPage')}
              disabled={activeIndex >= pages.length - 1}
              onClick={() => scrollToPage(activeIndex + 1)}
            >
              <ChevronRight size={15} />
            </button>
            {!readonly && (
              <>
                <span className="topbar-divider" />
                <button
                  type="button"
                  className="icon-btn"
                  title={t('rotatePage')}
                  aria-label={t('rotatePage')}
                  onClick={() => rotatePage(activeIndex)}
                >
                  <RotateCw size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={t('moveUp')}
                  aria-label={t('moveUp')}
                  disabled={activeIndex <= 0}
                  onClick={() => movePage(activeIndex, -1)}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={t('moveDown')}
                  aria-label={t('moveDown')}
                  disabled={activeIndex >= pages.length - 1}
                  onClick={() => movePage(activeIndex, 1)}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  title={pages.length > 1 ? t('deletePage') : t('lastPageTip')}
                  aria-label={t('deletePage')}
                  disabled={pages.length <= 1}
                  onClick={() => deletePage(activeIndex)}
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>

          {notice && (
            <div className="pdf-toast" role="status" data-testid="toast-notice">
              {notice}
            </div>
          )}
        </div>
      </div>

      {sigModalOpen && (
        <SignatureModal
          t={t}
          onClose={() => setSigModalOpen(false)}
          onConfirm={sig => {
            setSavedSignature(sig)
            setSigModalOpen(false)
            setTool('signature')
          }}
        />
      )}

      {dialog && (
        <Dialog
          title={dialog.title}
          accept={dialog.accept}
          cancel={t('cancel')}
          defaultName={dialog.defaultName}
          onClose={() => setDialog(null)}
          onAccept={value => {
            const action = dialog.action
            setDialog(null)
            action(value)
          }}
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('app')).render(<App />)

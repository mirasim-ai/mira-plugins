// Standalone offline trial adapter. Zero network calls, no writes to local disk.
const files = (() => {
  const maxBytes = 24 * 1024 * 1024
  const $ = id => document.getElementById(id)
  const FF = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'
  const MF = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

  let currentBytes = null
  let currentName = '产品控制台截图.png'
  let currentMime = 'image/png'
  let hash = 1
  let activeExport = null

  function inferMime(name, raw) {
    const m = String(raw || '').toLowerCase()
    if (m === 'image/png' || m === 'image/jpeg' || m === 'image/webp') return m
    const lower = String(name || '').toLowerCase()
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
    if (lower.endsWith('.webp')) return 'image/webp'
    return 'image/png'
  }

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath()
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r)
    else ctx.rect(x, y, w, h)
  }

  // Generate a crisp 1200x760 product UI screenshot PNG locally via Canvas 2D.
  async function generateSamplePng() {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 760
    const ctx = c.getContext('2d')

    // Subtle canvas backdrop
    const bg = ctx.createLinearGradient(0, 0, 1200, 760)
    bg.addColorStop(0, '#eef2f7')
    bg.addColorStop(1, '#e6ebf2')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 1200, 760)

    // Window card
    ctx.save()
    ctx.shadowColor = 'rgba(15,23,42,0.10)'
    ctx.shadowBlur = 28
    ctx.shadowOffsetY = 8
    rrect(ctx, 40, 32, 1120, 696, 16)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.restore()
    rrect(ctx, 40, 32, 1120, 696, 16)
    ctx.strokeStyle = '#dce1e8'
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Window top chrome
    ctx.fillStyle = '#f8f9fb'
    ctx.save()
    rrect(ctx, 40, 32, 1120, 48, 16)
    ctx.clip()
    ctx.fillRect(40, 32, 1120, 48)
    ctx.restore()
    ctx.beginPath()
    ctx.moveTo(40, 80); ctx.lineTo(1160, 80)
    ctx.strokeStyle = '#e5e8ee'; ctx.lineWidth = 1; ctx.stroke()

    const dots = ['#f87171', '#fbbf24', '#34d399']
    dots.forEach((col, i) => {
      ctx.beginPath(); ctx.arc(68 + i * 20, 56, 5.5, 0, Math.PI * 2)
      ctx.fillStyle = col; ctx.fill()
    })
    ctx.font = `500 13px ${FF}`; ctx.fillStyle = '#64748b'; ctx.textBaseline = 'middle'
    ctx.fillText('Mira 空间设置  /  账单与接口凭证', 136, 56)

    // Sidebar
    ctx.fillStyle = '#fafbfc'
    ctx.fillRect(41, 81, 228, 646)
    ctx.beginPath()
    ctx.moveTo(269, 80); ctx.lineTo(269, 728)
    ctx.strokeStyle = '#e5e8ee'; ctx.stroke()

    ctx.font = `700 15px ${FF}`; ctx.fillStyle = '#0f172a'
    ctx.fillText('Mira 研发协作空间', 64, 118)
    ctx.font = `400 12px ${FF}`; ctx.fillStyle = '#64748b'
    ctx.fillText('Workspace ID · sp_9042', 64, 140)

    const nav = ['空间概览', '成员与角色', '套餐与账单', '接口凭证', '操作审计']
    nav.forEach((label, idx) => {
      const y = 178 + idx * 44
      if (idx === 3) {
        rrect(ctx, 56, y - 16, 196, 36, 8)
        ctx.fillStyle = '#eaf1ff'; ctx.fill()
        ctx.fillStyle = '#2457ce'; ctx.font = `600 13.5px ${FF}`
      } else {
        ctx.fillStyle = '#475569'; ctx.font = `500 13.5px ${FF}`
      }
      ctx.fillText(label, 74, y + 2)
    })

    // Main header
    ctx.font = `700 22px ${FF}`; ctx.fillStyle = '#0f172a'
    ctx.fillText('账单与接口凭证', 306, 122)

    rrect(ctx, 488, 108, 166, 28, 14)
    ctx.fillStyle = '#ecfdf3'; ctx.fill()
    ctx.beginPath(); ctx.arc(504, 122, 4, 0, Math.PI * 2); ctx.fillStyle = '#16a34a'; ctx.fill()
    ctx.font = `600 12px ${FF}`; ctx.fillStyle = '#15803d'
    ctx.fillText('运行正常 · 中国区节点', 515, 122)

    // Card 1: Pricing & Quota card
    rrect(ctx, 306, 156, 814, 198, 12)
    ctx.fillStyle = '#ffffff'; ctx.fill()
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2; ctx.stroke()

    rrect(ctx, 330, 180, 92, 24, 6)
    ctx.fillStyle = '#eff6ff'; ctx.fill()
    ctx.font = `600 12px ${FF}`; ctx.fillStyle = '#2457ce'
    ctx.fillText('当前生效套餐', 340, 192)

    ctx.font = `700 20px ${FF}`; ctx.fillStyle = '#0f172a'
    ctx.fillText('团队专业版', 330, 226)
    ctx.font = `700 30px ${FF}`; ctx.fillStyle = '#1e3a8a'
    ctx.fillText('¥299', 450, 226)
    ctx.font = `500 14px ${FF}`; ctx.fillStyle = '#64748b'
    ctx.fillText('/ 月 · 含 20 个成员席位', 530, 228)

    ctx.font = `400 13px ${FF}`; ctx.fillStyle = '#475569'
    ctx.fillText('已激活成员：12 / 20    ·    下次自动续费：2026-12-31', 330, 266)

    // Progress bar
    ctx.font = `500 12.5px ${FF}`; ctx.fillStyle = '#334155'
    ctx.fillText('本月自动化调用额度：68%（剩余 320,000 次）', 330, 302)
    rrect(ctx, 330, 318, 560, 10, 5)
    ctx.fillStyle = '#e2e8f0'; ctx.fill()
    rrect(ctx, 330, 318, 382, 10, 5)
    ctx.fillStyle = '#2a58c0'; ctx.fill()

    // CTA button
    rrect(ctx, 962, 186, 132, 36, 8)
    ctx.fillStyle = '#2a58c0'; ctx.fill()
    ctx.font = `600 13px ${FF}`; ctx.fillStyle = '#ffffff'
    ctx.fillText('管理订阅与发票', 982, 204)

    // Card 2: Sensitive API Keys & Admin Contact
    rrect(ctx, 306, 378, 814, 294, 12)
    ctx.fillStyle = '#ffffff'; ctx.fill()
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2; ctx.stroke()

    ctx.font = `700 16px ${FF}`; ctx.fillStyle = '#0f172a'
    ctx.fillText('接口凭证与管理员联系信息', 330, 412)

    rrect(ctx, 540, 399, 178, 26, 13)
    ctx.fillStyle = '#fff7ed'; ctx.fill()
    ctx.strokeStyle = '#fed7aa'; ctx.lineWidth = 1; ctx.stroke()
    ctx.font = `600 11.5px ${FF}`; ctx.fillStyle = '#c2410c'
    ctx.fillText('含示例敏感字段 · 外发前请打码', 551, 412)

    const rows = [
      ['生产 API 密钥', 'sk-demo-9842-a7f1-8c3e-xxxx', true],
      ['Webhook 签名密钥', 'whsec_demo_4910_b2d8_9f0a', true],
      ['管理员通知邮箱', 'demo@example.com', false],
      ['应急告警手机', '138-0013-8000', false]
    ]
    rows.forEach(([label, val, mono], i) => {
      const y = 456 + i * 52
      if (i > 0) {
        ctx.beginPath(); ctx.moveTo(330, y - 24); ctx.lineTo(1096, y - 24)
        ctx.strokeStyle = '#f1f5f9'; ctx.lineWidth = 1; ctx.stroke()
      }
      ctx.font = `500 13.5px ${FF}`; ctx.fillStyle = '#475569'
      ctx.fillText(label, 330, y + 2)

      rrect(ctx, 510, y - 16, 410, 34, 7)
      ctx.fillStyle = mono ? '#f8fafc' : '#fcfcfd'; ctx.fill()
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.stroke()
      ctx.font = mono ? `600 14px ${MF}` : `600 14px ${FF}`
      ctx.fillStyle = '#0f172a'
      ctx.fillText(val, 526, y + 2)

      rrect(ctx, 944, y - 13, 64, 28, 6)
      ctx.fillStyle = '#f1f5f9'; ctx.fill()
      ctx.font = `500 12px ${FF}`; ctx.fillStyle = '#334155'
      ctx.fillText('复制', 964, y + 2)
    })

    // Subtle footer inside screenshot
    ctx.font = `400 12px ${FF}`; ctx.fillStyle = '#94a3b8'
    ctx.fillText('示例控制台截图 · 内置用于体验红框、箭头、中文批注、局部马赛克打码与裁剪', 306, 698)

    const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'))
    return new Uint8Array(await blob.arrayBuffer())
  }

  function swapExt(name, mime) {
    const ext = mime === 'image/jpeg' ? '.jpg' : mime === 'image/webp' ? '.webp' : '.png'
    if (/\.(png|jpe?g|webp)$/i.test(name)) return name.replace(/\.(png|jpe?g|webp)$/i, ext)
    return `${name}${ext}`
  }

  $('export-close').onclick = () => $('export-dialog').close()
  $('export-format').onchange = async () => {
    const mime = $('export-format').value
    $('export-name').value = swapExt($('export-name').value.trim() || 'annotated.png', mime)
    if (activeExport) {
      const bytes = await activeExport.renderBytes(mime)
      $('export-meta').textContent = `${(bytes.length / 1024).toFixed(1)} KB`
    }
  }
  $('export-form').onsubmit = async e => {
    e.preventDefault()
    if (!activeExport) return
    const mime = $('export-format').value
    const name = swapExt($('export-name').value.trim() || activeExport.defaultName, mime)
    const bytes = await activeExport.renderBytes(mime)
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    $('export-dialog').close()
    activeExport.onExported?.(name)
  }

  return {
    isTrial: true,
    inferMime,
    async read(file) {
      if (file) {
        if (file.size > maxBytes) throw { code: 'too_large' }
        const mime = inferMime(file.name, file.type)
        if (!/\.(png|jpe?g|webp)$/i.test(file.name) && !/^image\/(png|jpeg|webp)$/i.test(file.type)) {
          throw { code: 'invalidFile' }
        }
        currentBytes = new Uint8Array(await file.arrayBuffer())
        currentName = file.name
        currentMime = mime
        hash++
      } else if (!currentBytes) {
        currentBytes = await generateSamplePng()
      }
      return {
        meta: { mode: 'edit', name: currentName, hash: String(hash), size: currentBytes.length, mime: currentMime },
        bytes: currentBytes,
        mime: currentMime
      }
    },
    async save(bytes, baseHash) {
      if (String(baseHash) !== String(hash)) throw { code: 'conflict' }
      currentBytes = bytes
      hash++
      return { name: currentName, hash: String(hash) }
    },
    async openExport(opts) {
      activeExport = opts
      $('export-format').value = opts.defaultMime || 'image/png'
      $('export-name').value = swapExt(opts.defaultName || 'annotated.png', $('export-format').value)
      $('export-meta').textContent = ''
      $('export-dialog').showModal()
      const bytes = await opts.renderBytes($('export-format').value)
      $('export-meta').textContent = `${(bytes.length / 1024).toFixed(1)} KB`
    },
    onOpen(open) {
      $('open-local').onclick = () => $('local-file').click()
      $('local-file').onchange = e => {
        const f = e.target.files[0]
        e.target.value = ''
        if (f) open(f)
      }
    },
    onSave(cb) {
      document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          if (!document.querySelector('dialog[open]')) cb()
        }
      })
    },
    async ready() {},
    info: async () => ({ mode: 'edit', name: currentName, hash: String(hash), size: currentBytes?.length || 0, mime: currentMime }),
    dirty() {},
    visible: () => true,
    watch: () => () => {},
    onVisible: () => () => {}
  }
})()

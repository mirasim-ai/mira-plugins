// Generates a realistic 3-page Chinese + English sample PDF fully offline in-browser.
// - Document chrome & CJK copy are painted at 2.5x HiDPI onto canvas -> embedded PNG.
// - Key structured fields (e.g. CONFIDENTIAL-ID-88421, USD 128,500, ACCEPTANCE-ITEM-P2-OK,
//   APPENDIX-PAGE-3-ORDER) are written as REAL selectable pdf-lib Helvetica vector text
//   so redaction tests can prove permanent destruction of Page 1's text stream while
//   unredacted Page 2 keeps its original selectable vector text.
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib'
import { canvasToPngBytes } from './pdf-engine.js'

const PAGE_W = 595.28
const PAGE_H = 841.89
const SCALE = 2.5
const FONT_CJK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'

function makeCanvas() {
  const c = document.createElement('canvas')
  c.width = Math.round(PAGE_W * SCALE)
  c.height = Math.round(PAGE_H * SCALE)
  const ctx = c.getContext('2d', { alpha: false })
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, PAGE_W, PAGE_H)
  return { canvas: c, ctx }
}

function drawHeader(ctx, badge, title, subtitle, pageNum) {
  ctx.fillStyle = '#2a58c0'
  ctx.fillRect(48, 42, 4, 38)
  ctx.fillStyle = '#5f6368'
  ctx.font = `600 9.5px ${FONT_CJK}`
  ctx.fillText(badge, 62, 53)
  ctx.fillStyle = '#111827'
  ctx.font = `700 20px ${FONT_CJK}`
  ctx.fillText(title, 62, 76)
  ctx.fillStyle = '#6b7280'
  ctx.font = `400 10.5px ${FONT_CJK}`
  ctx.fillText(subtitle, 62, 95)

  ctx.fillStyle = '#eef2ff'
  ctx.beginPath()
  ctx.roundRect(PAGE_W - 140, 44, 92, 22, 11)
  ctx.fill()
  ctx.fillStyle = '#2a58c0'
  ctx.font = `600 9.5px ${FONT_CJK}`
  ctx.fillText('内部审阅 · 草案', PAGE_W - 129, 58)

  ctx.strokeStyle = '#e5e7eb'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(48, 110)
  ctx.lineTo(PAGE_W - 48, 110)
  ctx.stroke()

  // Footer
  ctx.strokeStyle = '#eef0f3'
  ctx.beginPath()
  ctx.moveTo(48, PAGE_H - 52)
  ctx.lineTo(PAGE_W - 48, PAGE_H - 52)
  ctx.stroke()
  ctx.fillStyle = '#9ca3af'
  ctx.font = `400 9px ${FONT_CJK}`
  ctx.fillText('Mira Artifact Workbench · 离线批注与脱敏示例文档', 48, PAGE_H - 35)
  ctx.fillText(`第 ${pageNum} 页 / 共 3 页`, PAGE_W - 108, PAGE_H - 35)
}

function drawWrapped(ctx, text, x, y, maxW, lineH) {
  let line = ''
  let cy = y
  for (const ch of Array.from(text)) {
    const next = line + ch
    if (line && ctx.measureText(next).width > maxW) {
      ctx.fillText(line, x, cy)
      line = ch
      cy += lineH
    } else {
      line = next
    }
  }
  if (line) {
    ctx.fillText(line, x, cy)
    cy += lineH
  }
  return cy
}

function paintPage1Canvas() {
  const { canvas, ctx } = makeCanvas()
  drawHeader(ctx, 'MIRA-LEGAL-2026-04 · 合作协议', '合作协议摘要', 'Cooperation Agreement Summary · 审阅、批注、脱敏与签字版', 1)

  // Key metadata card (right values written via real pdf-lib vector text!)
  ctx.fillStyle = '#f8fafc'
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(48, 128, PAGE_W - 96, 152, 8)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#334155'
  ctx.font = `600 11px ${FONT_CJK}`
  ctx.fillText('核心协议信息（对外分享前须对敏感字段执行永久涂黑脱敏）', 64, 151)

  const rows = [
    ['协议保密编号 / Reference', 182],
    ['年度框架金额 / Contract Value', 210],
    ['商务联系邮箱 / Contact Email', 238],
    ['紧急联系电话 / Direct Phone', 266],
  ]
  for (const [label, y] of rows) {
    ctx.strokeStyle = '#e5e7eb'
    ctx.beginPath()
    ctx.moveTo(64, y - 16)
    ctx.lineTo(PAGE_W - 64, y - 16)
    ctx.stroke()
    ctx.fillStyle = '#64748b'
    ctx.font = `500 10.5px ${FONT_CJK}`
    ctx.fillText(label, 64, y)
  }

  // Section 1
  ctx.fillStyle = '#111827'
  ctx.font = `700 13px ${FONT_CJK}`
  ctx.fillText('一、合作范围与区域部署', 48, 316)
  ctx.fillStyle = '#374151'
  ctx.font = `400 11px ${FONT_CJK}`
  let cy = drawWrapped(
    ctx,
    '双方就离线文档审阅、工作台插件能力及跨团队交付开展合作。本协议覆盖中国区与非中国区研发协作节点，所有文档解析、批注渲染与脱敏导出均在本地终端完成，不向外部网络传输文件正文。',
    48,
    338,
    PAGE_W - 96,
    19,
  )

  // Section 2
  cy += 14
  ctx.fillStyle = '#111827'
  ctx.font = `700 13px ${FONT_CJK}`
  ctx.fillText('二、交付节点与付款说明', 48, cy)
  cy += 22
  ctx.fillStyle = '#374151'
  ctx.font = `400 11px ${FONT_CJK}`
  const bullets = [
    '1. 里程碑一（M1）：完成核心 PDF 高亮、方框、中英文文字批注与手写签名模块验收。',
    '2. 里程碑二（M2）：完成永久涂黑脱敏机制校验，确保脱敏页底层文字彻底销毁，未脱敏页维持无损矢量。',
    '3. 里程碑三（M3）：完成页面旋转、调序、删页与多份 PDF 合并，支持写回原文件与另存副本。',
  ]
  for (const b of bullets) {
    cy = drawWrapped(ctx, b, 48, cy, PAGE_W - 96, 19) + 5
  }

  // Section 3 Confidentiality
  cy += 14
  ctx.fillStyle = '#111827'
  ctx.font = `700 13px ${FONT_CJK}`
  ctx.fillText('三、保密与脱敏要求', 48, cy)
  cy += 22
  ctx.fillStyle = '#374151'
  ctx.font = `400 11px ${FONT_CJK}`
  drawWrapped(
    ctx,
    '任何向外部评审方流转的副本，须先使用「涂黑脱敏」工具覆盖上方协议保密编号、合同金额与个人联系方式，并确认保存后的文档无法通过复制或检索恢复原始文本。',
    48,
    cy,
    PAGE_W - 96,
    19,
  )

  // Signature block
  ctx.fillStyle = '#fafafa'
  ctx.strokeStyle = '#e5e7eb'
  ctx.beginPath()
  ctx.roundRect(48, 616, PAGE_W - 96, 146, 8)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#111827'
  ctx.font = `600 11.5px ${FONT_CJK}`
  ctx.fillText('四、签署确认（可使用顶部「签名」工具手写签署并拖放至下方虚线框）', 64, 640)

  ctx.strokeStyle = '#cbd5e1'
  ctx.setLineDash([4, 3])
  ctx.strokeRect(64, 656, 212, 70)
  ctx.strokeRect(316, 656, 212, 70)
  ctx.setLineDash([])

  ctx.fillStyle = '#64748b'
  ctx.font = `400 10px ${FONT_CJK}`
  ctx.fillText('甲方授权代表签字 · Party A', 64, 744)
  ctx.fillText('乙方授权代表签字 · Party B', 316, 744)

  return canvas
}

function paintPage2Canvas() {
  const { canvas, ctx } = makeCanvas()
  drawHeader(ctx, 'MIRA-QA-2026-04 · 验收清单', '产品验收清单', 'Product Acceptance Checklist · 高亮、方框与文字批注示例页', 2)

  ctx.fillStyle = '#111827'
  ctx.font = `700 13px ${FONT_CJK}`
  ctx.fillText('核心功能回归项（本页未脱敏时保存后保持原始矢量文字）', 48, 144)

  // Table header
  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(48, 162, PAGE_W - 96, 28)
  ctx.fillStyle = '#334155'
  ctx.font = `600 10.5px ${FONT_CJK}`
  ctx.fillText('检查项编号', 58, 180)
  ctx.fillText('功能模块说明', 208, 180)
  ctx.fillText('验收结论', 476, 180)

  const items = [
    ['PDF 离线渲染与缩放适配（零网络请求）', '通过', '#dcfce7', '#166534'],
    ['高亮荧光笔、方框标示与中英文文字批注', '通过', '#dcfce7', '#166534'],
    ['手写签名板与透明高清 PNG 嵌入', '通过', '#dcfce7', '#166534'],
    ['永久涂黑脱敏（烧录像素 + 擦除底层文字）', '待复核', '#fef3c7', '#92400e'],
    ['缩略图导航、单页旋转、调序与删页合并', '通过', '#dcfce7', '#166534'],
  ]

  items.forEach(([desc, status, bg, fg], idx) => {
    const y = 190 + idx * 44
    ctx.strokeStyle = '#e5e7eb'
    ctx.strokeRect(48, y, PAGE_W - 96, 44)
    ctx.fillStyle = '#1f2937'
    ctx.font = `400 10.5px ${FONT_CJK}`
    ctx.fillText(desc, 208, y + 26)
    ctx.fillStyle = bg
    ctx.beginPath()
    ctx.roundRect(470, y + 12, 58, 20, 10)
    ctx.fill()
    ctx.fillStyle = fg
    ctx.font = `600 9.5px ${FONT_CJK}`
    ctx.fillText(status, 483, y + 25)
  })

  // Review note box
  ctx.fillStyle = '#f8fafc'
  ctx.strokeStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.roundRect(48, 446, PAGE_W - 96, 160, 8)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#111827'
  ctx.font = `600 11.5px ${FONT_CJK}`
  ctx.fillText('审阅意见区', 64, 472)
  ctx.fillStyle = '#475569'
  ctx.font = `400 10.5px ${FONT_CJK}`
  drawWrapped(
    ctx,
    '建议审阅人使用高亮工具标出关键回归项，使用方框工具圈出待复核条目，并在下方空白区域点击添加中文文字批注。导出后可重新打开本文件核实文字清晰度与可选中文本。',
    64,
    496,
    PAGE_W - 128,
    20,
  )

  return canvas
}

function paintPage3Canvas() {
  const { canvas, ctx } = makeCanvas()
  drawHeader(ctx, 'MIRA-APPX-2026-04 · 附录', '附录与页序测试页', 'Appendix & Page Management · 旋转、上移下移与删页测试', 3)

  ctx.fillStyle = '#111827'
  ctx.font = `700 13px ${FONT_CJK}`
  ctx.fillText('页面管理操作说明', 48, 146)

  const cards = [
    ['旋转当前页 90°', '适用于扫描件方向颠倒的合同或发票，支持连续顺时针旋转并在写回 PDF 时保留页面角度。'],
    ['上移 / 下移调序', '在左侧缩略图栏或底部快捷条调整页码顺序，导出后生成真实重排后的多页 PDF。'],
    ['删除多余页面与合并 PDF', '可移除空白附件页，或从本地选择其他 .pdf 文件直接追加至文档末尾合并导出。'],
  ]
  cards.forEach(([title, body], idx) => {
    const y = 166 + idx * 96
    ctx.fillStyle = '#f8fafc'
    ctx.strokeStyle = '#e2e8f0'
    ctx.beginPath()
    ctx.roundRect(48, y, PAGE_W - 96, 80, 8)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#1e293b'
    ctx.font = `600 11.5px ${FONT_CJK}`
    ctx.fillText(title, 66, y + 27)
    ctx.fillStyle = '#475569'
    ctx.font = `400 10.5px ${FONT_CJK}`
    drawWrapped(ctx, body, 66, y + 48, PAGE_W - 132, 18)
  })

  ctx.fillStyle = '#64748b'
  ctx.font = `600 10.5px ${FONT_CJK}`
  ctx.fillText('修订记录标识 / Revision Metadata', 48, 488)
  ctx.strokeStyle = '#e5e7eb'
  ctx.strokeRect(48, 498, PAGE_W - 96, 88)

  return canvas
}

export async function generateSamplePdfBytes() {
  const pdf = await PDFDocument.create()
  pdf.setTitle('合作协议摘要 · Mira PDF 示例')
  pdf.setAuthor('Mira Official')

  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica)
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold)

  // Page 1
  const p1 = pdf.addPage([PAGE_W, PAGE_H])
  const p1Img = await pdf.embedPng(canvasToPngBytes(paintPage1Canvas()))
  p1.drawImage(p1Img, { x: 0, y: 0, width: PAGE_W, height: PAGE_H })
  p1.drawText('CONFIDENTIAL-ID-88421', {
    x: 245,
    y: PAGE_H - 182,
    size: 11.5,
    font: fontBold,
    color: rgb(0.08, 0.12, 0.2),
  })
  p1.drawText('USD 128,500', {
    x: 245,
    y: PAGE_H - 210,
    size: 11.5,
    font: fontBold,
    color: rgb(0.08, 0.12, 0.2),
  })
  p1.drawText('alice.chen@mira-demo.example', {
    x: 245,
    y: PAGE_H - 238,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.15, 0.2, 0.3),
  })
  p1.drawText('+86 138-0013-8000', {
    x: 245,
    y: PAGE_H - 266,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.15, 0.2, 0.3),
  })

  // Page 2 (stays lossless vector when unredacted)
  const p2 = pdf.addPage([PAGE_W, PAGE_H])
  const p2Img = await pdf.embedPng(canvasToPngBytes(paintPage2Canvas()))
  p2.drawImage(p2Img, { x: 0, y: 0, width: PAGE_W, height: PAGE_H })
  const codes = [
    'ACCEPTANCE-ITEM-P2-OK',
    'QA-ANNOT-2026-02',
    'QA-SIGN-2026-03',
    'QA-REDACT-2026-04',
    'QA-PAGES-2026-05',
  ]
  codes.forEach((code, idx) => {
    p2.drawText(code, {
      x: 58,
      y: PAGE_H - (216 + idx * 44),
      size: 9.5,
      font: idx === 0 ? fontBold : fontRegular,
      color: rgb(0.12, 0.22, 0.42),
    })
  })
  p2.drawText('Milestone v1.0 Sign-off · QA-BUILD-2026.12', {
    x: 64,
    y: PAGE_H - 580,
    size: 10,
    font: fontRegular,
    color: rgb(0.32, 0.38, 0.48),
  })

  // Page 3
  const p3 = pdf.addPage([PAGE_W, PAGE_H])
  const p3Img = await pdf.embedPng(canvasToPngBytes(paintPage3Canvas()))
  p3.drawImage(p3Img, { x: 0, y: 0, width: PAGE_W, height: PAGE_H })
  p3.drawText('APPENDIX-PAGE-3-ORDER', {
    x: 64,
    y: PAGE_H - 528,
    size: 11,
    font: fontBold,
    color: rgb(0.12, 0.16, 0.24),
  })
  p3.drawText('Revision 2026-Q4 · Doc-Checksum: SHA256-OK', {
    x: 64,
    y: PAGE_H - 556,
    size: 10,
    font: fontRegular,
    color: rgb(0.32, 0.38, 0.48),
  })

  return pdf.save({ useObjectStreams: false })
}

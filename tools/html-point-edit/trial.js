// Local preview only. No Mira connection, installation or writes to the source file.
Object.assign(words, {
  trialHint: ['试用版仅在本页保存，关闭前可导出副本。', 'Saves last until you close this page. Export a copy to keep it.', 'このページを閉じる前にコピーを書き出してください。'],
  open: ['打开 HTML', 'Open HTML', 'HTML を開く'],
  replace: ['切换文件会丢失本页改动，继续打开？', 'Open another file and lose the changes on this page?', '変更を破棄して別のファイルを開きますか？'],
  saved: ['本页已保存', 'Saved in this tab', 'ページ内に保存済み'],
  copy: ['导出副本', 'Export copy', 'コピーを書き出す'],
  filename: ['导出 HTML 副本', 'Export HTML', 'HTML を書き出す'],
  copied: ['副本已生成', 'Copy ready', 'コピーを作成しました'],
  original: ['原文件未改动', 'Original unchanged', '元のファイルは変更されていません'],
  exportHint: ['若预览窗口不支持下载，可复制下方 HTML 源码。', 'If downloads are unavailable, copy the HTML below.', 'ダウンロードできない場合は下の HTML をコピーしてください。'],
  download: ['下载 HTML', 'Download HTML', 'HTML をダウンロード'],
  copyText: ['复制源码', 'Copy HTML', 'HTML をコピー']
})

const files = (() => {
  const $ = id => document.getElementById(id)
  let source = JSON.parse($('sample').textContent)
  let name = '春季展览.html'
  let hash = 0
  let url

  $('closeResult').onclick = () => $('result').close()
  $('result').onclose = () => URL.revokeObjectURL(url)
  $('copyText').onclick = async () => {
    $('payload').select()
    try {
      await navigator.clipboard.writeText($('payload').value)
    } catch {
      if (!document.execCommand('copy')) return // Leave selected for ⌘C / Ctrl+C.
    }
    $('copyText').textContent = '✓'
  }

  return {
    async read(file) {
      if (file) {
        if (file.size > 8 * 1024 * 1024) throw { code: 'too_large' }
        if (!/\.html?$/i.test(file.name)) throw { code: 'invalid' }
        const bytes = await file.arrayBuffer()
        try {
          source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
        } catch {
          throw { code: 'encoding' }
        }
        name = file.name
        hash++
      }
      return { meta: { mode: 'edit', name, hash }, source }
    },
    async save(text, baseHash, copyName) {
      if (baseHash !== hash) throw { code: 'conflict' }
      if (copyName) {
        url = URL.createObjectURL(new Blob([text], { type: 'text/html;charset=utf-8' }))
        $('download').href = url
        $('download').download = copyName
        $('payload').value = text
        $('copyText').textContent = $('copyText').title
        $('result').showModal()
      } else {
        source = text
        hash++
      }
      return { name: copyName || name, hash }
    },
    onOpen(open) {
      $('open').onclick = () => $('local').click()
      $('local').onchange = e => {
        const file = e.target.files[0]
        e.target.value = ''
        if (file) open(file)
      }
    },
    onSave(save) {
      document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          if (!$('result').open) save()
        }
      })
    },
    async ready() {},
    dirty() {},
    decline() {},
    watch() {},
    onVisible() {}
  }
})()

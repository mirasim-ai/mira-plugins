// Every word on the page: Chinese, English, Japanese.
const Words = (() => {
  const all = {
    export: ['导出', 'Export', '書き出し'],
    files: ['音频', 'Audio', '音声'],
    mute: ['静音', 'Mute', 'ミュート'],
    solo: ['独奏', 'Solo', 'ソロ'],
    level: ['音量', 'Level', '音量'],
    pan: ['声像', 'Pan', 'パン'],
    centre: ['居中', 'Centre', '中央'],
    left: ['左', 'L', '左'],
    right: ['右', 'R', '右'],
    eq: ['均衡', 'EQ', 'EQ'],
    selected: ['选中', 'Selected', '選択'],
    peak: ['峰值', 'Peak', 'ピーク'],
    average: ['平均', 'Average', '平均'],
    clips: ['削波', 'Clipped', 'クリップ'],
    than: ['比整轨', 'vs. track', 'トラック比'],
    cut: ['剪开', 'Split', '分割'],
    silence: ['这段静音', 'Silence', '無音にする'],
    fade: ['淡入淡出', 'Fade', 'フェード'],
    give: ['交给智能体', 'Hand to agent', 'エージェントに渡す'],
    before: ['修复前', 'Before', '修正前'],
    after: ['修复后', 'After', '修正後'],
    drop: ['撤回', 'Discard', '取り消す'],
    keep: ['采用', 'Keep', '採用'],
    beyond: ['选区外也有改动', 'Changed outside the range too', '範囲外にも変更あり'],
    identical: ['两版完全一样', 'Both versions are the same', '2つの版は同じです'],
    play: ['播放', 'Play', '再生'],
    pause: ['暂停', 'Pause', '一時停止'],
    back: ['返回全部轨道', 'Back to all tracks', '全トラックに戻る'],
    none: ['把音轨放进这个文件夹', 'Put the tracks in this folder', 'このフォルダに音声を入れてください'],
    importAll: ['导入 {0} 条', 'Import {0}', '{0} 件を読み込む'],
    exported: ['已导出 {0}', 'Exported {0}', '{0} を書き出しました'],
    lowered: ['已导出 {0}，混音过载 {1} dB，整体压低了', 'Exported {0}; the mix was {1} dB over, so it was turned down', '{0} を書き出しました（{1} dB 超過のため全体を下げました）'],
    exportBig: ['超过 100 MB，已写进输入框，可交给智能体导出', 'Over 100 MB: the request is in the message box for the agent', '100 MB を超えるため、エージェントへの依頼を入力欄に入れました'],
    exportAsk: ['按 {0} 的设置把混音导出成 WAV', 'Export the mix of {0} to WAV with its settings', '{0} の設定どおりにミックスを WAV に書き出してください'],
    pressAgain: ['再点一次导出', 'Press Export again', 'もう一度「書き出し」を押してください'],
    exportFailed: ['没导出成：{0}', 'Export failed: {0}', '書き出せませんでした：{0}'],
    saveFailed: ['没存上：{0}', 'Not saved: {0}', '保存できませんでした：{0}'],
    badProject: ['这个工程文件读不懂', 'This project file cannot be read', 'このプロジェクトは読み込めません'],
    noFolder: ['需要允许插件读取工程文件夹', 'Allow the plugin to read the project folder', 'プロジェクトフォルダの読み取りを許可してください'],
    missing: ['找不到文件', 'File not found', 'ファイルが見つかりません'],
    undecodable: ['这种音频打不开', 'This audio cannot be opened', 'この音声は開けません'],
    factOver: ['{0} 比整轨高 {1} dB', '{0} is {1} dB above the rest of the track', '{0} がトラック比 +{1} dB'],
    factPeak: ['峰值 {0} dB', 'peak {0} dB', 'ピーク {0} dB'],
    factAverage: ['平均 {0} dB', 'average {0} dB', '平均 {0} dB'],
    factClips: ['削波 {0} 处', '{0} clipped spots', 'クリップ {0} か所'],
    factSource: ['文件内 {0}', 'in the file {0}', 'ファイル内 {0}'],
    comma: ['，', ', ', '、'],
  }
  const names = {
    vocals: ['人声', 'Vocals', 'ボーカル'], vocal: ['人声', 'Vocals', 'ボーカル'], vox: ['人声', 'Vocals', 'ボーカル'],
    drums: ['鼓', 'Drums', 'ドラム'], drum: ['鼓', 'Drums', 'ドラム'], bass: ['贝斯', 'Bass', 'ベース'],
    guitar: ['吉他', 'Guitar', 'ギター'], guitars: ['吉他', 'Guitars', 'ギター'], piano: ['钢琴', 'Piano', 'ピアノ'],
    keys: ['键盘', 'Keys', 'キーボード'], keyboard: ['键盘', 'Keys', 'キーボード'], synth: ['合成器', 'Synth', 'シンセ'],
    strings: ['弦乐', 'Strings', 'ストリングス'], harmony: ['和声', 'Harmony', 'ハーモニー'], backing: ['和声', 'Backing', 'コーラス'],
    percussion: ['打击乐', 'Percussion', 'パーカッション'], other: ['其他', 'Other', 'その他'], instrumental: ['伴奏', 'Instrumental', '伴奏'],
  }
  const lang = /^zh/i.test(navigator.language) ? 0 : /^ja/i.test(navigator.language) ? 2 : 1
  document.documentElement.lang = ['zh-CN', 'en', 'ja'][lang]
  const t = (key, ...args) => all[key][lang].replace(/\{(\d)\}/g, (_, i) => args[i])
  // `03_Lead Vocals.wav` -> the plain word for it when the name is one, else the file's own name.
  const trackName = (file) => {
    const base = file.split('/').pop().replace(/\.[^.]+$/, '')
    const bare = base.replace(/^\d+[\s._-]*/, '')
    return names[bare.toLowerCase()]?.[lang] ?? (bare || base)
  }
  return { t, trackName }
})()
const Fmt = {
  signed: (n, plus = true) => `${n < -0.049 ? '−' : n > 0.049 && plus ? '+' : ''}${Math.abs(n).toFixed(1)}`,
  hertz: (f) => (f >= 1000 ? `${(f / 1000).toFixed(f % 1000 < 50 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`),
  band: ([a, b]) => (b <= 1000 ? `${a}–${b} Hz` : `${a / 1000}–${b / 1000} kHz`),
  clock: (s, tenths = 0) => {
    const v = Math.max(0, Math.round(s * 10 ** tenths) / 10 ** tenths), m = Math.floor(v / 60)
    return `${m}:${(v - m * 60).toFixed(tenths).padStart(tenths ? 3 + tenths : 2, '0')}`
  },
}

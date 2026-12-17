import { convertToExcalidrawElements } from '@excalidraw/excalidraw'

// All labels and arrows are bound to native shapes. Moving a node reroutes
// its connectors. The sketch can also be saved as a normal .excalidraw file.
export function sample(t) {
  const ink = '#343a40'
  function text(x, y, label, fontSize = 20, strokeColor = ink) {
    return { type: 'text', x, y, text: label, fontSize, strokeColor }
  }
  function shape(id, type, x, y, width, height, title, backgroundColor, strokeColor) {
    return {
      id, type, x, y, width, height, strokeColor, backgroundColor, fillStyle: 'solid',
      roundness: { type: type === 'rectangle' ? 3 : 2 }, roughness: 1,
      label: { text: title, fontSize: 22, strokeColor: ink }
    }
  }
  function arrow(from, to, x, y, points, label) {
    return {
      type: 'arrow', x, y, points, strokeColor: '#495057',
      start: { id: from }, end: { id: to }, endArrowhead: 'arrow',
      ...(label && { label: { text: label, fontSize: 18 } })
    }
  }
  function line(x, y, points, strokeColor = '#7048e8', strokeWidth = 2) {
    return { type: 'line', x, y, points, strokeColor, strokeWidth }
  }
  const elements = convertToExcalidrawElements([
    text(8, 0, t('heading'), 36),
    line(8, 53, [[0, 0], [116, -3], [242, 0]], '#b197fc', 4),
    shape('idea', 'rectangle', 10, 171, 158, 92, t('idea'), '#e5dbff', '#6741d9'),
    shape('mock', 'rectangle', 256, 171, 158, 92, t('mock'), '#d0ebff', '#1971c2'),
    shape('test', 'diamond', 501, 127, 202, 180, t('test'), '#ffec99', '#e67700'),
    shape('ship', 'ellipse', 793, 163, 160, 108, t('ship'), '#b2f2bb', '#2b8a3e'),
    arrow('idea', 'mock', 176, 217, [[0, 0], [71, 0]]),
    arrow('mock', 'test', 422, 217, [[0, 0], [71, 0]]),
    arrow('test', 'ship', 711, 217, [[0, 0], [74, 0]], t('yes')),
    arrow('test', 'mock', 602, 315, [[0, 0], [0, 78], [-267, 78], [-267, -44]], t('revise')),
    line(930, 154, [[0, 0], [21, -24]], '#2b8a3e', 3),
    line(948, 168, [[0, 0], [23, -7]], '#2b8a3e', 3),
    line(909, 144, [[0, 0], [5, -21]], '#2b8a3e', 3)
  ])
  return { name: t('heading') + '.excalidraw', scene: { elements, scrollToContent: true } }
}

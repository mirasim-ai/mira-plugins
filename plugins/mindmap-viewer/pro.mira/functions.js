export async function exportMarkdown(args, ctx) {
  if (!args || !args.handle) return { message: '未收到文件句柄' };
  const file = await ctx.artifact.text(args.handle);
  let root;
  try {
    root = JSON.parse(file.text);
  } catch (e) {
    return { message: '导图内容不是合法 JSON（已保留原文件）' };
  }
  let count = 0;
  let maxDepth = 0;
  const lines = [];
  function walk(node, depth) {
    if (!node || typeof node !== 'object') return;
    count += 1;
    if (depth > maxDepth) maxDepth = depth;
    const indent = '  '.repeat(depth);
    const label = String(node.label || node.title || node.text || '未命名节点');
    lines.push(indent + '- ' + label);
    const kids = Array.isArray(node.children) ? node.children : [];
    for (let i = 0; i < kids.length; i++) walk(kids[i], depth + 1);
  }
  walk(root, 0);
  return {
    nodeCount: count,
    maxDepth: maxDepth + 1,
    markdown: lines.join('\n'),
    message: '导图共 ' + count + ' 个节点、' + (maxDepth + 1) + ' 层结构',
  };
}

export async function pingFit() {
  return { message: '已适应思维导图画布' };
}

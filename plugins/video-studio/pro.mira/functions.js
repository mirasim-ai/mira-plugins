export async function openLibTv() {
  return { openExternal: 'https://libtv.ai' };
}

export async function inspectMeta(args, ctx) {
  if (!args || !args.handle) return { message: '未收到视频文件句柄' };
  const info = await ctx.artifact.info(args.handle);
  const mb = (info.size / (1024 * 1024)).toFixed(2);
  return {
    name: info.name,
    size: info.size,
    mime: info.mime,
    hash: info.hash,
    message: info.name + ' · ' + mb + ' MB · ' + info.mime + ' · #' + String(info.hash || '').slice(0, 8),
  };
}

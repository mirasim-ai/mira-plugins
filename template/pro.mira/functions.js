// Functions run in Mira's sandbox, not on the computer: no file system, no network unless `net` lists the host.
// `args.handle` is the file the action was run on; `ctx.artifact` reads it with the plugin's granted permissions.
export async function countWords(args, ctx) {
  if (!args || !args.handle) return { message: 'No file was passed in' };
  const file = await ctx.artifact.text(args.handle);
  const text = String(file.text || '');
  const cjk = (text.match(/[㐀-鿿]/g) || []).length;
  const words = (text.replace(/[㐀-鿿]/g, ' ').match(/[A-Za-z0-9'’-]+/g) || []).length;
  // `message` is shown to the person; the other fields go back to whoever called the action.
  return { cjk, words, message: `${cjk} 个汉字 · ${words} 个英文词` };
}

# 扩展点

[English](extension-points.md) | 中文

除了[清单写法](manifest.md)里的查看器、侧边面板、动作、命令和快捷键，插件还能往 Mira 里加这些。没有特别说明的，Mira 0.0.924 及以上版本都能用。

在 `extensions["pro.mira"]` 里用 `engines` 写明你开发时用的版本，例如 `"engines": ">=0.0.924"`。版本不够的 Mira 会继续用已装的旧版，不会装上跑不起来的新版。

| 你想做的 | 用这个 |
|---|---|
| 有一个不依赖文件的页面 | [`apps`](#独立页面-apps) |
| 开在会话旁边，向会话发提示词 | [`apps` + `scope: "session"`](#会话面板) |
| 显示一小段实时状态 | [`status`](#状态显示) |
| 在 Mira 自己的界面里放按钮或菜单项 | [`slots`](#固定位置-slots) |
| 有事时提醒用户 | [`inbox:post`](#收件箱通知) |
| 给智能体一个工具 | [`tools`](#智能体工具) |
| 读取或发送群消息 | [`messages:*`](#群消息) |
| 知道会话在做什么 | [`session:*`](#会话状态) |
| 运行插件自带的程序 | [`services`](#本机服务) |
| 改变 Mira 的外观 | [`themes`、`pets`](#主题和宠物) |

下面的片段都写在 `plugin.json` 的 `extensions["pro.mira"]` 里。`space` 上的调用在页面里用，`ctx` 上的在函数里用。

## 独立页面 `apps`

```json
"contributes": {
  "apps": [{ "id": "board", "title": "Board", "titleZh": "看板", "ui": "pro.mira/ui/board.html", "surfaces": ["desktop", "web"] }]
}
```

页面在会话旁边的标签页里打开。用户可以从右栏打开并钉住，也可以从 ⌘K 或插件详情页打开。页面在 360 px 宽、触摸操作下都能用之后，再往 `surfaces` 里加 `"phone"`：安卓和手机网页能打开，iPhone 暂时不行。

页面没有对应的文件，内容来自 `space.storage`、自己的函数，以及 `net` 里写明的域名。

## 会话面板

```json
"permissions": ["session:read", "session:prompt"],
"contributes": {
  "apps": [{
    "id": "review", "title": "Review", "titleZh": "走查", "ui": "pro.mira/ui/review.html", "scope": "session",
    "prompts": [{ "id": "next", "titleZh": "下一项", "prompt": "继续清单里的下一项。{selection}" }]
  }]
}
```

- `space.session.bound()`：这个页面是不是从会话里打开的。
- `space.session.info()`：返回 `{ title, agent, folder }`，不含对话内容和路径。
- `space.session.send("next", selection)`：用户点击后，把清单里写好的一条提示词发进会话。页面不能发自己拼的话。

只支持电脑和网页版。

## 状态显示

给 `apps` 的某一项，或标题栏上的 `slots` 加 `"status": true`，然后：

```js
space.ui.status("12:34", "专注中，还剩 12:34");                    // 在页面里
ctx.space.status.set("timer", "12:34", "专注中，还剩 12:34");     // 在函数里，按那一项的 id
```

第一段最多 6 列宽（一个汉字算两列），显示在钉住的图标下面；第二段最多 80 个字符，悬停时显示。第一段传空就清掉。最快每两秒改一次，Mira 重启后需要重新设置。

## 固定位置 `slots`

按钮和菜单项由 Mira 来画，点开后在小窗里显示你的页面。

```json
"contributes": {
  "slots": [{
    "id": "quick", "slot": "inbox.header", "title": "Quick notes", "titleZh": "速记",
    "ui": "pro.mira/ui/quick.html", "popover": { "width": 440, "maxHeight": 560 }, "status": true
  }]
}
```

`popover.width` 在 320 到 520 之间，`popover.maxHeight` 在 320 到 640 之间。只支持电脑和网页版。

| `slot` | 位置 | Mira 版本 |
|---|---|---|
| `inbox.header` | 收件箱顶部 | 0.0.924 及以上 |
| `channel.header` | 每个频道和群的标题栏，露出两个插件，其余在「⋯」里 | 还没发布，0.0.928 之后的版本 |
| `message.menu` | 频道和群里的消息菜单 | 还没发布，0.0.928 之后的版本 |

一个插件在消息菜单里只占一行。只有一个动作时，这一行就是它；有多个时，这一行是插件名，动作在旁边展开。动作可以运行函数，也可以打开页面：

```json
{ "id": "keep", "slot": "message.menu", "titleZh": "记到小记", "run": { "fn": "keepMessage" } },
{ "id": "todo", "slot": "message.menu", "titleZh": "转成待办", "run": { "ui": "pro.mira/ui/todo.html" } }
```

```js
export async function keepMessage({ room, message }, ctx) {
  const key = 'notes:' + room.id;
  const notes = (await ctx.space.storage.get(key)) || [];
  await ctx.space.storage.set(key, [...notes, { by: message.by.name, text: message.text }]);
  return { message: '已记到小记' }; // 显示给用户
}
```

页面在 `await space.me()` 之后用 `space.context()` 读到同样的信息。你会拿到被点的那一条消息，不需要另外申请权限；在频道标题栏只知道是哪个频道。一对一私聊里，这两个位置都不出现。

## 收件箱通知

需要 `inbox:post`。

```js
await space.inbox.put({ key: "build-main", type: "alert", title: "main 构建失败", summary: "2 处类型错误", page: "builds" });
await space.inbox.done("build-main");
```

通知只发给正在用插件的这个人。同一个 `key` 更新同一条通知。`type` 是 `todo`、`alert` 或 `info`。点开后打开 `page`，也就是你某个 `apps` 的 id。每小时最多新增 20 条。

## 智能体工具

```json
"functions": { "entry": "pro.mira/functions.js" },
"contributes": {
  "tools": [{
    "name": "lookup_order", "fn": "lookupOrder",
    "description": "按订单号查订单，返回状态和商品。",
    "input": { "type": "object", "properties": { "number": { "type": "string" } }, "required": ["number"] }
  }]
}
```

智能体看到的名字是 `<插件名>_lookup_order`。函数在沙箱里运行，只能访问 `net` 里的域名，和页面共用 `ctx.space.storage`，拿不到文件。每个插件最多 16 个工具。新装的工具从下一个会话开始生效。

## 群消息

| 权限 | 调用 |
|---|---|
| `messages:read` | `space.messages.rooms()`、`list(room, { limit, after, thread })`、`watch(room, cb)` |
| `messages:post` | `space.messages.post(room, text, { thread })`，需要用户点击 |

只限大厅和用户所在的群，一对一私聊始终读不到。

## 会话状态

| 权限 | 能拿到什么 |
|---|---|
| `session:read` | `space.sessions.list()` 和 `watch(cb)`：标题、智能体、状态、文件夹名和更新时间 |
| `session:activity` | 页面显示在屏幕上时，用一个词说明运行中的会话在做哪类事，例如 `files`、`command` |

两者都不含对话内容、文件名和命令。

## 本机服务

用于必须在电脑上运行的程序，比如串口桥接。先在 `.mcp.json` 里声明本地服务，然后：

```json
"requires": { "host": "local", "os": ["darwin", "win32", "linux"] },
"services": [{
  "id": "bridge", "mcp": "bridge-mcp", "idleSec": 120,
  "tools": [
    { "name": "list_ports", "titleZh": "列出串口", "writes": false },
    { "name": "write_port", "titleZh": "向串口写入数据" }
  ]
}]
```

`space.service.call("bridge", "list_ports", {})` 会在需要时启动程序，空闲后由 Mira 停掉。没写 `"writes": false` 的工具都算会改动东西：运行前 Mira 会先问用户，除非用户选了以后都允许。没声明的工具不能调用。

## 主题和宠物

```json
"contributes": {
  "themes": ["pro.mira/themes/day.json", "pro.mira/themes/night.json"],
  "pets": [{ "id": "mochi", "titleZh": "麻薯", "sheet": "pro.mira/pets/mochi.webp", "sheetVersion": 2 }]
}
```

只有数据，不需要权限。完整例子见 [`plugins/classic-themes`](../plugins/classic-themes) 和 [`plugins/tuanzi-pet`](../plugins/tuanzi-pet)。

## 上架前

用户安装前会看到你要的全部权限。`session:prompt`、`artifact:handoff`、本机服务和其他在电脑上运行的程序都是高风险权限，请在说明里写清楚为什么需要。之后按[上架说明](publishing.md)提交。

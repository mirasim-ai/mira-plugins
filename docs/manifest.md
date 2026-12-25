# 清单写法

一个插件的说明都在 `plugin.json` 里（也可以放在 `.claude-plugin/plugin.json`）。前面是通用的几项，Mira 自己的部分写在 `extensions["pro.mira"]` 里。只用到技能（`skills/`）或 MCP 服务（`.mcp.json`）的包不需要 `pro.mira` 这一段。

完整的例子见 [`template/plugin.json`](../template/plugin.json) 和 [`plugins/mindmap-viewer/plugin.json`](../plugins/mindmap-viewer/plugin.json)。

## 通用的几项

| 字段 | 必填 | 说明 |
|---|---|---|
| `name` | 是 | 建议只用小写字母、数字和 `-` |
| `version` | 是 | 每次发布都要改，例如 `1.2.0` |
| `description` | | 一句话说明 |
| `author` | | `{ "name": "…" }` |
| `homepage` / `repository` / `license` | | 可选 |

## `extensions["pro.mira"]`

| 字段 | 说明 |
|---|---|
| `apiVersion` | 现在是 `1` |
| `displayName` / `displayNameZh` | 卡片上显示的名字 |
| `icon` | 图标，`pro.mira/` 里的 PNG / JPEG / WebP，正方形，≤ 128 KB |
| `cover` | 封面，卡片和详情上整幅显示：最好是它干活时的截图，约 16:9（如 1200×675），≤ 1 MB |
| `descriptionZh` | 中文说明 |
| `permissions` | 要的权限，见下文。装的人会先看到这张单子 |
| `net` | 函数要访问的域名，例如 `["api.example.com"]`；不写就不能联网 |
| `functions` | `{ "entry": "pro.mira/functions.js", "timeoutSec": 15 }`，单次最长 120 秒 |
| `contributes` | 插件往 Mira 里加的东西，见下文 |
| `pack` | 合集：`["插件名@来源名", …]`，最多 20 个。装合集时成员会一个个装上，各自管理 |

`ui`、`functions.entry` 这类路径都必须指向 `pro.mira/` 目录里的文件。

## 权限

| 权限 | 能做什么 |
|---|---|
| `artifact:read` | 读打开的那个文件 |
| `artifact:write` | 写回那个文件（要带上读到时的版本，Mira 会防止覆盖别人的改动） |
| `artifact:handoff` | 把文件交给智能体处理（提示词只能用清单里写好的模板） |
| `artifact:folder` | 读整个工程目录（多文件的编辑器用） |

会话、群消息、收件箱相关的权限见[扩展点](extension-points.zh-CN.md)。

包里如果有在电脑上运行的程序（本地 MCP 服务、hooks、语言服务），Mira 会自动加一项「在电脑上运行程序」，这是高风险权限。新版本多要了权限时，旧版本继续用，等有人同意了才换。

## `contributes`

下面是和文件有关的几种，加上命令和快捷键。独立页面、会话面板、固定位置、收件箱通知、智能体工具、本机服务、主题和宠物见[扩展点](extension-points.zh-CN.md)。

### 查看器 `viewers`

接管某类文件的打开方式。

```json
{
  "id": "reader",
  "title": "Word Count Reader",
  "titleZh": "字数阅读器",
  "files": { "patterns": ["*.txt"] },
  "mode": "view",
  "ui": "pro.mira/ui/viewer.html",
  "surfaces": ["desktop", "web", "phone"]
}
```

- `files`：按文件名（`patterns`，如 `*.drawio`）、文件种类（`kinds`，如 `video`、`image`、`markdown`）或 MIME（`mime`）匹配，至少写一种；可加 `maxBytes`
- `mode`：`view` 只看，`edit` 可以改
- `defaultOn`：可选布尔值，匹配文件第一次打开时是否自动选择此查看器，默认是 `true`。静态编辑器或需要保留原生预览的查看器可设为 `false`
- `surfaces`：在哪些端出现

### 侧边面板 `panels`

停在文件右侧的面板，和查看器一样写 `id`、`title`、`files`、`ui`、`surfaces`。

### 动作 `actions`

文件上方动作条里的按钮。`run` 三选一：

- `{ "fn": "countWords" }`：调 `functions.js` 里导出的函数
- `{ "agent": { "prompt": "…{name}…{file}…{selection}…", "to": "source" } }`：交给智能体，`to` 是 `source`（产出这个文件的会话）或 `new`（新会话）
- `{ "ui": "pro.mira/ui/dialog.html" }`：弹出一个页面

会改文件的动作写 `"writes": true`，并用 `confirmZh` 写一句确认提示。

### 命令和快捷键 `commands` / `keybindings`

```json
"commands": [{ "id": "fit-view", "title": "Fit to Canvas", "titleZh": "适应画布", "run": { "fn": "pingFit" } }],
"keybindings": [{ "command": "fit-view", "key": "mod+alt+0", "when": "viewer" }]
```

Mira 自己的快捷键优先；两个插件冲突时先装的生效。

## 页面里能用的 `space`

插件页面在沙箱里运行，Mira 提供一个全局对象 `space`：

| 调用 | 作用 |
|---|---|
| `space.artifact.text()` / `meta()` / `info()` | 读当前文件的文字、元数据、大小与哈希 |
| `space.artifact.onChange(fn)` | 文件变了 |
| `space.artifact.setSelection(sel)` / `onSelection(fn)` | 查看器和面板之间同步选中的内容 |
| `space.artifact.handoff(actionId, selection)` | 用清单里某个 `agent` 动作把文件交给智能体 |
| `space.storage.get(key)` / `set(key, value)` | 插件自己的小块存储 |
| `space.ui.toast(text)` / `onCommand(fn)` | 提示一句话；收到命令 |

页面拿到的颜色、字体都是 CSS 变量（`--background`、`--foreground`、`--border`、`--primary`、`--font-sans` 等），照着用就能跟随浅色/深色。

## 函数

`functions.js` 导出的函数收到 `(args, ctx)`：`args.handle` 是动作作用的文件，`ctx.artifact.text(handle)` / `ctx.artifact.info(handle)` 读它。返回对象里的 `message` 会显示给用户；返回 `{ "openExternal": "https://…" }` 会在浏览器里打开链接。

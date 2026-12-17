# Mira 官方插件

[Mira](https://mira.pro) 官方维护的插件，以及写插件用的模板和说明。

English summary is [below](#english).

## 这里有什么

| 目录 | 是什么 |
|---|---|
| `plugins/mindmap-viewer` | 思维导图查看器：用画布打开 `.mindmap.json` / `.mm`，右侧大纲联动，可让智能体扩写选中的分支 |
| `plugins/video-studio` | 视频工作室：给视频文件加动作条（智能体去口癖、查看大小与哈希）和章节笔记面板 |
| `plugins/tuanzi-pet` | 团子：Mira 的桌面宠物，一团手绘风的靛蓝小团子，随会话的空闲、运行、等待、失败换动作（纯外观，不要权限） |
| `plugins/starter-kit` | 官方入门合集：思维导图查看器和视频工作室一次装齐 |
| `plugins/image-annotate` | 图片轻标注：打开 `.png` / `.jpg` / `.jpeg` / `.webp`，支持框选、箭头、画笔、文字、局部马赛克打码、裁剪旋转与原图对比 |
| `plugins/pdf-annotate` | PDF 批注与脱敏：离线打开 `.pdf`，支持高亮、方框、文字、手写签名、永久涂黑脱敏与删页调序 |
| `plugins/html-point-edit` | HTML 点选改字：打开 `.html` / `.htm`，直接点选页面文字改字并写回或另存副本 |
| `plugins/excalidraw-whiteboard` | 白板（Excalidraw）：离线绘制与编辑 `.excalidraw`，支持 Mermaid 流程图导入与 PNG/SVG 导出 |
| `tools/` | 插件构建、离线试用页打包与清单校验脚本 |
| `template/` | 写新插件的起点：一个 `.txt` 查看器和一个统计字数的动作 |
| `samples/` | 试用插件的示例文件 |
| `docs/` | [清单写法](docs/manifest.md)、[上架说明](docs/publishing.md) |

## 在 Mira 里装

1. 打开 Mira 的「扩展」页，点右上角「手动添加」→「来源」→ 添加 `mirasim-ai/mira-plugins`。
2. 在「插件」页签找到想要的插件，点「安装」。安装时会列出它要的权限，同意了才装。

插件功能正在逐步开放；还看不到「扩展 › 插件」页签的话，请先等一等。

## 自己写一个

1. 把 `template/` 复制成一个新目录，改 `plugin.json` 里的 `name`、`version` 和说明。
2. 在 Mira 里用「手动添加」→「从本地目录添加」装上这个目录，改完重新装一次就能看到效果。
3. 想让别人也能装：放进一个公开的 GitHub 仓库，`plugin.json` 放在仓库根目录，按 [上架说明](docs/publishing.md) 打版本标签。

一个插件就是一个目录：

```
my-plugin/
  plugin.json          ← 名字、版本、说明，Mira 的部分写在 extensions["pro.mira"]
  pro.mira/
    functions.js       ← 在沙箱里跑的函数（可选）
    ui/viewer.html     ← 查看器、面板的页面（可选）
  skills/<name>/SKILL.md   ← 给智能体的技能（可选）
```

插件的界面和函数都在沙箱里运行，读写文件只能经过 Mira 交给它的文件句柄，能做什么由清单里声明、装的人同意过的权限决定。详见 [清单写法](docs/manifest.md)。

## 参与

欢迎提 issue 和 PR。改动一个插件时请同时改它 `plugin.json` 里的 `version`。

## 许可证

[MIT](LICENSE)

---

## English

Plugins maintained by the [Mira](https://mira.pro) team, plus a template and docs for writing your own.

- `plugins/mindmap-viewer` — an interactive canvas for `.mindmap.json` / `.mm` files, with a synced outline panel and an "expand with agent" action.
- `plugins/video-studio` — actions for video files (agent filler-word trim, size and hash info) and a chapter-notes panel.
- `plugins/tuanzi-pet` — Tuanzi, Mira's desktop pet: a hand-drawn indigo blob that changes its animation with your sessions (idle, working, waiting, failed). Appearance only, no permissions.
- `plugins/starter-kit` — a pack that installs the mindmap viewer and the video studio.
- `plugins/image-annotate` — lightweight image annotation and cropping (box, arrow, brush, text, mosaic/redaction, crop/rotate) for `.png` / `.jpg` / `.jpeg` / `.webp`.
- `plugins/pdf-annotate` — offline PDF annotation, handwritten signatures, permanent black redaction, and page management for `.pdf`.
- `plugins/html-point-edit` — click-to-edit text in static `.html` / `.htm` files and save back or save a copy.
- `plugins/excalidraw-whiteboard` — offline Excalidraw whiteboard with Mermaid flowchart import and PNG/SVG export for `.excalidraw`.
- `tools/` — standalone build, offline trial packaging, and manifest validation scripts for the plugins above.
- `template/` — a starting point: a viewer for `.txt` files and a word-count action.

**Install in Mira:** open Extensions → *Add your own* → *Sources*, add `mirasim-ai/mira-plugins`, then install from the Plugins tab. Mira shows what a plugin asks for before installing it. Plugins are rolling out gradually; if you do not see the Plugins tab yet, it is on its way.

**Write one:** copy `template/`, edit `plugin.json`, and install the folder with *Add your own* → *From a folder*. Plugin pages and functions run in a sandbox and reach files only through handles Mira gives them, within the permissions the person approved. See [docs/manifest.md](docs/manifest.md) and [docs/publishing.md](docs/publishing.md).

Licensed under [MIT](LICENSE).

# Mira 官方插件

[English](README.md) | 简体中文

[Mira](https://mira.pro) 官方维护的插件，以及写插件用的模板和说明。

## 这里有什么

| 目录 | 是什么 |
|---|---|
| `plugins/mindmap-viewer` | 思维导图查看器：用画布打开 `.mindmap.json` / `.mm`，右侧大纲联动，可让智能体扩写选中的分支 |
| `plugins/video-studio` | 视频工作室：给视频文件加动作条（智能体去口癖、查看大小与哈希）和章节笔记面板 |
| `plugins/tuanzi-pet` | 团子：Mira 的桌面宠物，一团手绘风的靛蓝小团子，随会话的空闲、运行、等待、失败换动作（纯外观，不要权限） |
| `plugins/classic-themes` | [经典主题](plugins/classic-themes/README.zh-CN.md)：六套编辑器配色（Solarized、Darcula、One Dark、Dracula、Nord、Tokyo Night），只有颜色，不要任何权限。 |
| `plugins/starter-kit` | 官方入门合集：思维导图查看器和视频工作室一次装齐 |
| `plugins/image-annotate` | [图片轻标注](plugins/image-annotate/README.zh-CN.md)：打开 `.png` / `.jpg` / `.jpeg` / `.webp`，支持框选、箭头、画笔、文字、局部马赛克打码、裁剪旋转与原图对比 |
| `plugins/pdf-annotate` | [PDF 批注与脱敏](plugins/pdf-annotate/README.zh-CN.md)：离线打开 `.pdf`，支持高亮、方框、文字、手写签名、永久涂黑脱敏与删页调序 |
| `plugins/html-point-edit` | [HTML 点选改字](plugins/html-point-edit/README.zh-CN.md)：打开 `.html` / `.htm`，直接点选页面文字改字并写回或另存副本 |
| `plugins/excalidraw-whiteboard` | [白板（Excalidraw）](plugins/excalidraw-whiteboard/README.zh-CN.md)：离线绘制与编辑 `.excalidraw`，支持 Mermaid 流程图导入与 PNG/SVG 导出 |
| `plugins/audio-tracks` | [分轨](plugins/audio-tracks/README.zh-CN.md)：分轨工程（`.mix.json`），逐轨调音量、声像、剪切、淡入淡出和均衡，把有问题的一段连同测量结果交给智能体修，前后对比后再采用。 |
| `tools/` | 插件构建、离线试用页打包、清单校验与仓库规范检查脚本 |
| `template/` | 写新插件的起点：一个 `.txt` 查看器和一个统计字数的动作 |
| `samples/` | 试用插件的示例文件 |
| `docs/` | [扩展点](docs/extension-points.zh-CN.md)、[清单写法](docs/manifest.md)、[上架说明](docs/publishing.md) |

## 在 Mira 里装

1. 打开 Mira 的「设置 → 插件」，点右上角「手动添加」→「插件源」→ 添加 `mirasim-ai/mira-plugins`。
2. 在「Mira 插件」页签找到想要的插件，点「安装」。安装时会列出它要的权限，同意了才装。

插件功能正在逐步开放；还看不到「插件」页签的话，请先等一等。

## 自己写一个

1. 把 `template/` 复制成一个新目录，改 `plugin.json` 里的 `name`、`version` 和说明。
2. 在 Mira 里用「手动添加」→「从本地目录添加」装上这个目录，改完重新装一次就能看到效果。
3. 想让别人也能装：放进一个公开的 GitHub 仓库，`plugin.json` 放在仓库根目录，按 [上架说明](docs/publishing.md) 打版本标签。

一个插件就是一个目录：

```text
my-plugin/
  plugin.json          ← 名字、版本、说明，Mira 的部分写在 extensions["pro.mira"]
  pro.mira/
    functions.js       ← 在沙箱里跑的函数（可选）
    ui/viewer.html     ← 查看器、面板或独立页面（可选）
  skills/<name>/SKILL.md   ← 给智能体的技能（可选）
```

插件的界面和函数都在沙箱里运行，读写文件只能经过 Mira 交给它的文件句柄，能做什么由清单里声明、装的人同意过的权限决定。详见 [扩展点](docs/extension-points.zh-CN.md)和[清单写法](docs/manifest.md)。

## 参与

欢迎提 issue 和 PR，请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)：

- 所有 commit message 与 PR 标题请使用**纯英文**（推荐 Conventional Commits）。
- 所有 `README.md` 保持**纯英文**（中文内容不放在首屏），中文说明请维护在同级 `README.zh-CN.md`。
- 改动一个插件时请同时更新它 `plugin.json` 里的 `version`。

## 许可证

[MIT](LICENSE)

# 图片轻标注（Image Annotate）

[English](README.md) | 简体中文

在 Mira 工作台直接打开 `.png`、`.jpg`、`.jpeg`、`.webp` 图片进行轻量标注与裁剪：方框、箭头、画笔、文字批注、局部马赛克与涂黑打码、裁剪/旋转/水平翻转、按住对比原图，按原始分辨率与原格式写回或另存副本。

## 离线试用

直接用浏览器打开构建生成的单文件试用页 `图片轻标注-试用-1.0.0-<hash>.html`：

- 内置示例产品截图（含套餐卡片与示例 API Key / 邮箱区块），打开即可体验框选、箭头、中文文字批注、真实像素马赛克打码与裁剪旋转。
- 点击顶部「打开图片」或将本地 PNG / JPG / WebP 直接拖入画布即可标注任意图片。
- 点击「导出图片」可将完整原始分辨率的结果导出为 PNG 或 JPG；试用页完全离线运行（`connect-src 'none'`），不会改写本地原文件。

## 在 Mira 中安装

1. 在已开启插件能力的 Mira 中，进入「设置 → 插件 → Mira 插件 → 手动添加 → 从本地目录添加」，填写包含 `plugin.json` 的 `image-annotate` 目录路径（或解压正式包 `image-annotate-1.0.0.zip` 后指向该目录）。
2. 插件仅申请 `artifact:read` 与 `artifact:write` 权限，不申请网络与目录权限。
3. 在工作台打开图片文件后，点「保存」或按 `⌘S` / `Ctrl+S` 写回原文件并自动更新版本校验哈希；点「另存副本」在同目录生成新文件；若外部进程修改了原文件，会提示冲突以避免覆盖。

## 本机开发挂载

在仓库根目录执行：

```bash
mirasim-publish plugin dev plugins/image-annotate
```

刷新工作台中的图片标签即可生效；结束时运行 `mirasim-publish plugin dev --off`。

## 构建试用页与正式包

在仓库根目录使用 Node 24 运行：

```bash
node tools/image-annotate/build.mjs [输出目录]
```

构建脚本会调用 `mirasim-publish plugin check`（未安装宿主 CLI 时自动回退到仓库内置轻量清单校验）校验 `plugin.json`，并用独立打包器将编辑器打包为单文件离线试用页，同时输出包含完整目录结构的正式安装 ZIP。

## 支持范围与快捷键

- 支持格式：PNG、JPG / JPEG、WebP（单文件上限 24 MiB），全程纯 Canvas 2D 本地渲染，无外部依赖与网络请求。
- 常用快捷键：`V` 选择/移动/缩放、`R` 方框、`A` 箭头、`P` 画笔、`T` 文字、`M` 打码、`C` 裁剪、`Delete`/`Backspace` 删除选中项、`⌘Z` 撤销、`⇧⌘Z` 重做、`⌘S` 保存、`+`/`-`/`0` 缩放画布。

# PDF 批注与脱敏 · PDF Annotate

[English](README.md) | 简体中文

在 Mira 桌面端或网页版打开 `.pdf` 文件，可完全离线完成高亮批注、方框标示、中英文文字批注、手写签名、永久涂黑脱敏以及旋转、调序、删页和合并 PDF。

## 试用与安装

- **免安装试用**：用浏览器打开单文件试用 HTML，立即载入内置 3 页示例合同与验收单进行体验，也可点击左上角文件名或直接拖入本地 `.pdf` 文件，编辑后点击「导出 PDF」下载真实 PDF 文件。
- **正式插件安装**：解压插件包，在 Mira 中进入「设置 → 插件 → Mira 插件 → 手动添加 → 从本地目录添加」，选择包含 `plugin.json` 的插件目录即可。
- **写回原文件与另存副本**：在 Mira 工作台打开 `.pdf` 文件后，点击「保存」或按 `⌘S` / `Ctrl+S` 写回新版本；点击左上角文件名菜单可选择「另存副本」到同目录而不覆盖原件。检测到外部修改时可先另存副本再重新加载。

## 永久脱敏与排版说明

- **真实永久脱敏**：包含「永久涂黑」区域的页面，在保存或导出时会以 2.5× 高清光栅化并将黑色遮挡直接烧录到像素中，彻底销毁底层 PDF 文字流（无法选中或复制出原文）；未标记脱敏的页面保持原始无损矢量 PDF。
- **文字批注与手写签名**：文字批注在写入 PDF 时以 3× 高清透明 PNG 嵌入，完整支持中文与英文且不依赖 PDF 内置字体；手写签名支持墨黑、靛蓝与印红三种笔迹，可自由拖动与缩放。
- **隐私与离线权限**：仅申请当前文件的读写权限（单文件上限 100 MiB），无任何网络访问权限（`connect-src 'none'`），全部渲染与写入在本地完成。

## 从源码构建

发布包已包含编译产物。源码检出后，在仓库根目录使用 Node 24 执行以下命令构建并校验：

```sh
cd tools/pdf-annotate
npm install --workspaces=false --ignore-scripts --no-fund --no-audit
node build.mjs
cd ../..
mirasim-publish plugin check plugins/pdf-annotate
mirasim-publish plugin pack plugins/pdf-annotate
```

`build.mjs` 将界面、离线 PDF.js 渲染引擎与 PDF 写入引擎打包至 `plugins/pdf-annotate/pro.mira/ui/build/`，调用 `mirasim-publish plugin check`（及仓库独立 `packPage` 打包器）校验清单与打包体积，并输出离线试用 HTML 与可分发插件 ZIP（可通过参数指定输出目录）。

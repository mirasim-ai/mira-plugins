# 白板 · Excalidraw

[English](README.md) | 简体中文

在 Mira 桌面端或网页版打开 `.excalidraw` 文件，可拖动图形、双击改字、绘制箭头。把箭头端点拖到形状边缘，移动形状时连线会跟随。点「Mermaid」粘贴流程图，预览后点「插入」。工具栏较窄时，使用分叉箭头图标。

## 试用与保存

- **免安装试用**。用浏览器打开单文件 HTML，直接编辑示例，或点左上角文件名新建、打开本地白板。用「下载白板」保存可继续编辑的 `.excalidraw`。浏览器不会改写原件。
- **正式插件**。解压插件包，在已开放插件功能的 Mira 中选择「设置 → 插件 → Mira 插件 → 手动添加 → 从本地目录添加」，选有 `plugin.json` 的文件夹。「应用 → 新建白板」打开空白画布。新建页没有工作台原件，保存方式与试用页相同。
- **写回文件**。从工作台打开已有文件，点「保存」或按 ⌘S / Ctrl+S。点文件名可「另存副本」到原件所在目录，当前编辑仍指向原件。遇到冲突时先另存副本，再重新读取。只读预览可以下载。编辑前若要从头开始，可直接打开空的 `.excalidraw` 文件。
- **导出**。选 PNG 或 SVG 导出整张图，保留当前明暗外观。保留白板源文件可继续编辑。语言按钮可以切换中文、英文和日文。

只申请当前文件的读写权限，文件上限 100 MiB。没有网络权限。只支持本地图片，不加载在线嵌入和在线素材库。Mermaid 使用默认 Dagre 布局，建议使用 `flowchart` 或 `graph`。英文手绘字体随页面分发，中文沿用系统字体，跨设备排版可能略有不同。

```mermaid
flowchart LR
  A[需求] --> B[原型]
  B --> C{评审}
  C -->|通过| D[上线]
  C -->|修改| B
```

## 从源码构建

发布包已经包含编译产物。源码检出后先构建，再挂载或打包。使用 Node 24，在仓库根目录执行下列命令。编辑器的构建依赖在独立目录中，不进入宿主依赖或插件包。

```sh
cd tools/excalidraw-whiteboard
npm install --workspaces=false --ignore-scripts --no-fund --no-audit
node build.mjs
cd ../..
mirasim-publish plugin check plugins/excalidraw-whiteboard
mirasim-publish plugin pack plugins/excalidraw-whiteboard
```

`build.mjs` 生成本目录的 `pro.mira/ui/build/`，并调用 `mirasim-publish plugin check`（及独立 `packPage` 打包器）检查体积与资源引用。试用页输出到系统临时目录，也可通过第一个参数指定目录。试用页和正式插件共用编辑器，试用标记会禁用宿主文件接口。`plugin pack` 输出的 `dist-plugin/` 可直接复制或压缩分发。

构建使用 [Excalidraw 0.18.1](https://github.com/excalidraw/excalidraw/tree/v0.18.1) 和官方 Mermaid 转换器。许可声明随脚本打包。`offline.mjs` 在构建时内联字体并裁剪无关的语言包、图表和字体子集化服务。升级依赖后检查转换点，断网验证画布和 Mermaid 预览，并检查 SVG 中的字体与图片。桌面回归需验证连续保存、同名副本、外部修改、取消关闭及重新打开。

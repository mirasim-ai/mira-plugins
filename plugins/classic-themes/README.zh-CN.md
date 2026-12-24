# 经典主题

[English](README.md) | 中文

六套经典编辑器配色。它们原来内置在 Mira 里，搬过来后颜色完全一样。

| 主题 | 深浅 |
|---|---|
| Solarized | 浅色 |
| Darcula | 深色 |
| One Dark | 深色 |
| Dracula | 深色 |
| Nord | 深色 |
| Tokyo Night | 深色 |

## 使用

1. 在 Mira 里打开「设置 › 外观与语言」，点「去 Mira 插件找更多主题」；或者直接打开「插件 › Mira 插件 › 主题」。
2. 安装「经典主题」。里面只有颜色，不要任何权限。
3. 回到「设置 › 外观与语言」选一套。打开「跟随系统」时，浅色和深色可以各选一套。

要改哪台电脑的外观，就装在那台电脑的本机空间里。

## 修改

每套主题是 `pro.mira/themes/` 里的一个 JSON 文件。在仓库根目录运行 `mirasim-publish plugin dev plugins/classic-themes`，保存后马上能看到效果；发布前把 `plugin.json` 里的 `version` 加上去。文件名不要改：用户选了哪套是按文件名记的。

## 来源

配色参考 Solarized（Ethan Schoonover）、Darcula（JetBrains）、One Dark（Atom）、Dracula（Zeno Rocha）、Nord（Sven Greb）和 Tokyo Night（enkia），并按 Mira 的对比度要求调整过。

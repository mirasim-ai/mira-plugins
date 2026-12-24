# Classic Themes

English | [Chinese](README.zh-CN.md)

Six classic editor color themes for Mira. They used to ship inside the app and look exactly the same here.

| Theme | Family |
|---|---|
| Solarized | Light |
| Darcula | Dark |
| One Dark | Dark |
| Dracula | Dark |
| Nord | Dark |
| Tokyo Night | Dark |

## Use

1. In Mira, open **Settings -> Appearance** and click **Find more themes in Mira plugins**, or open **Plugins -> Mira plugins -> Themes**.
2. Install **Classic themes**. It contains colors only and asks for no permissions.
3. Pick a theme in **Settings -> Appearance**. With **Follow system** on, choose one light and one dark theme.

Install it in the local space of the computer whose window you want to change.

## Edit

Each theme is one JSON file in `pro.mira/themes/`. Run `mirasim-publish plugin dev plugins/classic-themes` from the repository root to see changes as you save, and bump `version` in `plugin.json` before shipping. Keep the file names: a person's choice is stored under them.

## Credits

The palettes follow Solarized (Ethan Schoonover), Darcula (JetBrains), One Dark (Atom), Dracula (Zeno Rocha), Nord (Sven Greb) and Tokyo Night (enkia), adjusted for contrast in Mira.

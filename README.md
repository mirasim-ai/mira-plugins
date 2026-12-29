# Mira Official Plugins

English | [Chinese](README.zh-CN.md)

Plugins maintained by the [Mira](https://mira.pro) team, along with a starter template, sample files, and documentation for building your own.

## What's in this repository

| Path | Description |
|---|---|
| `plugins/mindmap-viewer` | Mindmap Viewer: open `.mindmap.json` / `.mm` files on an interactive canvas with a synced outline sidebar and an action to expand the selected branch with an agent. |
| `plugins/video-studio` | Video Studio: action bar for video files (filler-word trim via agent, file size and hash) plus a chapter-notes side panel. |
| `plugins/tuanzi-pet` | Tuanzi: Mira's desktop pet, a hand-drawn indigo blob whose animation follows session state (idle, working, waiting, failed). Appearance only, no permissions required. |
| `plugins/classic-themes` | [Classic Themes](plugins/classic-themes/README.md): six editor color themes (Solarized, Darcula, One Dark, Dracula, Nord, Tokyo Night). Colors only, no permissions required. |
| `plugins/starter-kit` | Official starter pack installing both Mindmap Viewer and Video Studio together. |
| `plugins/image-annotate` | [Image Annotate](plugins/image-annotate/README.md): lightweight annotation and cropping for `.png` / `.jpg` / `.jpeg` / `.webp` (boxes, arrows, brush, text, mosaic/redaction, crop/rotate, and original comparison). |
| `plugins/pdf-annotate` | [PDF Annotate](plugins/pdf-annotate/README.md): offline `.pdf` highlighting, boxes, text, handwritten signatures, permanent black redaction, and page reordering/deletion. |
| `plugins/html-point-edit` | [HTML Point Edit](plugins/html-point-edit/README.md): click text directly inside `.html` / `.htm` files to edit and save back or save a copy. |
| `plugins/excalidraw-whiteboard` | [Excalidraw Whiteboard](plugins/excalidraw-whiteboard/README.md): offline `.excalidraw` drawing and editing with Mermaid flowchart import and PNG/SVG export. |
| `plugins/audio-tracks` | [Tracks](plugins/audio-tracks/README.md): multitrack audio projects (`.mix.json`): levels, pan, cuts, fades and EQ per stem, hand a passage to an agent with its measurements, and compare the repair before keeping it. |
| `tools/` | Standalone build, offline trial packaging, manifest validation, and repository convention check scripts. |
| `template/` | Starter template for a new plugin: a `.txt` viewer and a word-count action. |
| `samples/` | Sample files for trying out plugins. |
| `docs/` | [Extension points](docs/extension-points.md): everything a plugin can add to Mira. [Manifest reference](docs/manifest.md) and [Publishing guide](docs/publishing.md) are currently in Chinese. |

## Install in Mira

1. Open **Settings -> Plugins** in Mira, click **Add your own -> Sources** in the top right, and add `mirasim-ai/mira-plugins`.
2. Switch to the **Mira Plugins** tab, find the plugin you want, and click **Install**. Mira displays the requested permissions before installing.

Plugins are rolling out gradually. If you do not see the **Plugins** section yet, it is on the way.

## Write your own

1. Copy `template/` into a new folder and update `name`, `version`, and the description in `plugin.json`.
2. In Mira, open **Add your own -> Add from local folder** and select your folder. Re-add it after edits to test changes (or use `mirasim-publish plugin dev <dir>`).
3. To share your plugin publicly, place it in a public GitHub repository with `plugin.json` at the root and tag a release following the [publishing guide](docs/publishing.md).

A plugin is a self-contained directory:

```text
my-plugin/
  plugin.json              <- name, version, description; Mira fields live under extensions["pro.mira"]
  pro.mira/
    functions.js           <- sandboxed functions (optional)
    ui/viewer.html         <- viewer, panel, or app page (optional)
  skills/<name>/SKILL.md   <- agent skill (optional)
```

Plugin pages and functions run inside a sandbox and can access files only through handles granted by Mira, strictly within the permissions declared in the manifest and approved on install. See [docs/extension-points.md](docs/extension-points.md) and [docs/manifest.md](docs/manifest.md) for details.

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR:

- Write all commit messages and pull request titles in **English** (Conventional Commits recommended).
- Keep every `README.md` in **English** (no Chinese content on the landing screen). Put Chinese translations in sibling `README.zh-CN.md` files.
- Bump `version` in `plugin.json` whenever you ship changes to a plugin.

## License

[MIT](LICENSE)

# Image Annotate

English | [Chinese](README.zh-CN.md)

Open `.png`, `.jpg`, `.jpeg`, and `.webp` images directly in the Mira workbench for lightweight annotation and cropping: rectangles, arrows, freehand brush, text callouts, mosaic and solid-black redaction, crop/rotate/horizontal flip, press-and-hold original comparison, and saving back or saving a copy at the original resolution and format.

## Offline trial

Open the generated single-file trial HTML (`*-1.0.0-<hash>.html`) directly in a browser:

- Includes a built-in sample product screenshot (with pricing cards and sample API key / email blocks) so you can immediately try boxes, arrows, text callouts, true pixel mosaic redaction, cropping, and rotation.
- Click **Open image** at the top or drag and drop any local PNG / JPG / WebP onto the canvas to annotate it.
- Click **Export image** to save the full original-resolution result as PNG or JPG. The trial page runs completely offline (`connect-src 'none'`) and never modifies your local source file.

## Install in Mira

1. In Mira with plugins enabled, open **Settings -> Plugins -> Mira Plugins -> Add your own -> Add from local folder** and choose the `image-annotate` folder containing `plugin.json` (or unpack `image-annotate-1.0.0.zip` and point to that folder).
2. The plugin requests only `artifact:read` and `artifact:write`, with no network or folder permissions.
3. After opening an image in the workbench, click **Save** or press `Cmd+S` / `Ctrl+S` to write back to the original and refresh the version hash. Click **Save a copy** to write a new file in the same folder. If another process modified the original, a conflict prompt prevents overwriting.

## Local development mount

Run from the repository root:

```bash
mirasim-publish plugin dev plugins/image-annotate
```

Refresh the image tab in the workbench to pick up changes. Run `mirasim-publish plugin dev --off` when finished.

## Build trial page & release archive

Run from the repository root with Node 24:

```bash
node tools/image-annotate/build.mjs [output-dir]
```

The build script runs `mirasim-publish plugin check` (falling back to the repository's lightweight built-in validator when the host CLI is absent) to check `plugin.json`, bundles the editor into a single-file offline trial HTML via the standalone packer, and outputs a release ZIP containing the complete plugin directory.

## Supported formats & shortcuts

- Supported formats: PNG, JPG / JPEG, and WebP (up to 24 MiB per file), rendered locally on Canvas 2D with zero external dependencies or network requests.
- Shortcuts: `V` select/move/resize, `R` rectangle, `A` arrow, `P` brush, `T` text, `M` mosaic/redact, `C` crop, `Delete`/`Backspace` delete selection, `Cmd+Z` undo, `Shift+Cmd+Z` redo, `Cmd+S` save, `+`/`-`/`0` zoom canvas.

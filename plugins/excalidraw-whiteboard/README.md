# Excalidraw Whiteboard

English | [Chinese](README.zh-CN.md)

Open `.excalidraw` files on Mira desktop or web to drag shapes, double-click to edit text, and draw arrows. Snap arrow endpoints to shape edges so connectors follow as shapes move. Click **Mermaid** to paste a flowchart, preview it, and click **Insert** (on narrow toolbars, use the branching-arrow icon).

## Try & save

- **Offline trial.** Open the generated single-file HTML in a browser to edit the built-in sample, or click the file name in the top left to create a new board or open a local one. Use **Download board** to save an editable `.excalidraw` file. The browser never modifies your original file.
- **Install as a plugin.** Unpack the plugin archive and open **Settings -> Plugins -> Mira Plugins -> Add your own -> Add from local folder**, then pick the folder containing `plugin.json`. Use **Apps -> New Whiteboard** to open a blank canvas. A new untitled page is not backed by a workspace file and saves the same way as the trial page.
- **Save back to disk.** Open an existing file from the workbench, then click **Save** or press `Cmd+S` / `Ctrl+S`. Click the file name to **Save a copy** in the same folder while keeping the editor attached to the original. On conflict, save a copy first and reload. Read-only previews can still be downloaded. To start blank before editing, open an empty `.excalidraw` file.
- **Export.** Export the full canvas as PNG or SVG while preserving the current light or dark appearance. Keep the `.excalidraw` source file if you want to edit later. The language button switches between Chinese, English, and Japanese.

This plugin requests only read/write access to the current file (up to 100 MiB) and no network permissions. Only local images are supported; online embeds and remote asset libraries are disabled. Mermaid uses the default Dagre layout (`flowchart` or `graph` recommended). Hand-drawn Latin fonts are bundled with the page, while Chinese text falls back to system fonts, so layout may vary slightly across devices.

```mermaid
flowchart LR
  A[Requirements] --> B[Prototype]
  B --> C{Review}
  C -->|Approve| D[Release]
  C -->|Revise| B
```

## Build from source

Release archives already include prebuilt bundles. After checking out the source, build first before mounting or packing. Run the commands below from the repository root with Node 24. Editor build dependencies stay isolated in `tools/excalidraw-whiteboard` and are not included in host dependencies or the plugin archive.

```sh
cd tools/excalidraw-whiteboard
npm install --workspaces=false --ignore-scripts --no-fund --no-audit
node build.mjs
cd ../..
mirasim-publish plugin check plugins/excalidraw-whiteboard
mirasim-publish plugin pack plugins/excalidraw-whiteboard
```

`build.mjs` emits `pro.mira/ui/build/` inside this directory and runs `mirasim-publish plugin check` (along with the standalone `packPage` packer) to validate bundle size and asset references. The trial page is written to the system temp directory unless you pass an output directory as the first argument. Both the trial page and the plugin share the same editor; the trial flag disables host file APIs. The `dist-plugin/` folder produced by `plugin pack` can be copied or zipped for distribution.

Built with [Excalidraw 0.18.1](https://github.com/excalidraw/excalidraw/tree/v0.18.1) and the official Mermaid converter (license notices are packaged by the build script). `offline.mjs` inlines fonts at build time and strips unused locales, diagrams, and font-subsetting services. After upgrading dependencies, verify the converter entrypoint, test canvas editing and Mermaid preview offline, and inspect fonts and images inside exported SVGs. Desktop regression checks should cover repeated saves, saving a copy, external modifications, canceling close with unsaved changes, and reopening.

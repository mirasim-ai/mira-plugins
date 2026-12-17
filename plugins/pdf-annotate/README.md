# PDF Annotate

English | [Chinese](README.zh-CN.md)

Open `.pdf` files on Mira desktop or web for fully offline highlighting, rectangle callouts, Chinese and English text notes, handwritten signatures, permanent black redaction, and rotating, reordering, deleting, or merging PDF pages.

## Try & install

- **Offline trial:** Open the generated single-file trial HTML in a browser to load the built-in 3-page sample contract and acceptance sheet, or click the file name in the top left / drag and drop a local `.pdf`. After editing, click **Export PDF** to download a standard PDF file.
- **Install as a plugin:** Unpack the archive and go to **Settings -> Plugins -> Mira Plugins -> Add your own -> Add from local folder** in Mira, then pick the folder containing `plugin.json`.
- **Save back & save a copy:** After opening a `.pdf` in the Mira workbench, click **Save** or press `Cmd+S` / `Ctrl+S` to write back a new version. Open the file name menu in the top left and choose **Save a copy** to write to the same folder without overwriting the original. If an external modification is detected, save a copy first and reload.

## Permanent redaction & rendering

- **True permanent redaction:** Any page containing a permanent redaction box is rasterized at 2.5x resolution on save/export with the black mask burned directly into the pixels, permanently destroying the underlying PDF text stream so the original text cannot be selected or copied. Pages without redactions remain lossless vector PDFs.
- **Text notes & handwritten signatures:** Written into the PDF as 3x transparent PNGs with full Chinese and English support, independent of built-in PDF fonts. Handwritten signatures support black, indigo, and crimson ink and can be freely dragged and scaled.
- **Privacy & offline permissions:** Requests only read/write access to the current file (up to 100 MiB) with zero network access (`connect-src 'none'`). All rendering and writing happen locally.

## Build from source

Release archives already include compiled bundles. After checking out the source, run the commands below from the repository root with Node 24:

```sh
cd tools/pdf-annotate
npm install --workspaces=false --ignore-scripts --no-fund --no-audit
node build.mjs
cd ../..
mirasim-publish plugin check plugins/pdf-annotate
mirasim-publish plugin pack plugins/pdf-annotate
```

`build.mjs` bundles the UI, offline PDF.js renderer, and PDF writer into `plugins/pdf-annotate/pro.mira/ui/build/`, runs `mirasim-publish plugin check` (and the repository's standalone `packPage` packer) to validate the manifest and bundle size, and emits both an offline trial HTML and a distributable plugin ZIP (pass an output directory as an argument to override the destination).

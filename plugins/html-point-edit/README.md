# HTML Point Edit

English | [Chinese](README.zh-CN.md)

Open `.html` or `.htm` files in the workbench, click any text to edit inline, and press `Esc` to cancel the current edit. With a keyboard, press `Tab` to focus the preview, use the Up/Down arrow keys to choose text, and press `Enter` to edit. Click the phone icon to switch to a 390 px preview.

The plugin is opt-in for each file. Mira keeps the native HTML preview open by default so buttons, forms, and page scripts remain usable. Turn on **HTML Point Edit** from the file's puzzle menu when you want the static edit view. The edit view pauses scripts and page controls by design.

## Try it first

Open the latest generated single-file HTML trial page in a browser, click the sample heading, or click **Open HTML** to load your own file. Click **Save** and reload inside the page to verify; before closing, click **Export copy** to keep your result. The trial page runs completely offline and never writes to disk. If you already installed the plugin and Mira opens the trial page itself inside the editor, open the trial page directly in a browser instead.

During development, run `node tools/html-point-edit/build.mjs` from the repository root with Node 24 to print the path of a ready-to-open trial HTML (optionally pass an output directory as the first argument). The trial page reuses the plugin's editor, styles, and packer while swapping out only the file read/write bridge. Every content change generates a new filename and does not overwrite older artifacts.

## Verify workbench write-back

On a local Mira instance with plugins enabled, go to **Settings -> Plugins -> Mira Plugins -> Add your own -> Add from local folder** and select the `html-point-edit` folder containing `plugin.json`. To update, add the newer version with the same name directly without uninstalling first. The plugin requests file read and write permissions; prior grants from an older installation may be retained.

- Click **Save** or press `Cmd+S` / `Ctrl+S` to write back to the original file. **Save a copy** creates a sibling file in the same folder while keeping the editor on the original. If the original changed externally, save a copy first and then refresh.
- After updating the plugin, save your changes first and use **... -> Refresh** in the **file title bar** to reload the new version. The in-plugin refresh only rereads the current HTML.
- On clients with workbench plugin switching, the title bar's annotation comments and comment list use the native preview showing the saved page. Exit annotation mode and close the list to return to the editor. Turn off this file's plugin switch whenever you need to interact with the page, then turn it back on when you want to edit text.

## Local development without reinstalling

When iterating on a local checkout, mount it temporarily from the repository root with `mirasim-publish plugin dev plugins/html-point-edit`. If an older copy is already installed, disable its file opener first so it does not take precedence over HTML files. Refresh the workbench file tab after each **local directory** update. Dev mounts never pull remote code; only one dev plugin can be mounted at a time, and mounts reset on restart. Run `mirasim-publish plugin dev --off` to stop and restore the previous opener.

## Scope & limits

Best suited for UTF-8 static pages up to 8 MiB. Only text mapped back to the source is replaced; the rest of the source is preserved. The edit preview executes no scripts, loads no external links or sibling files, and requests no network or folder permissions. Dynamic sites, complex media queries, and custom components may render differently. A page that is empty or nearly empty until its scripts run, or that is mostly an embedded page or a canvas, such as a slide deck or an app prototype, is handed back to Mira's native preview (Mira 0.0.918 and earlier show a note saying how to switch). A page with plenty of text whose charts or tables come from scripts stays editable, with a note that some of it is not shown.

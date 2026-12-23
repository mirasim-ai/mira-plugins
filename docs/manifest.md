# Manifest reference

English | [Chinese](manifest.zh-CN.md)

A plugin's metadata lives in `plugin.json` (or `.claude-plugin/plugin.json`). The first section holds fields common to all plugin hosts; the Mira-specific fields live under `extensions["pro.mira"]`. A package that only uses a skill (`skills/`) or an MCP server (`.mcp.json`) does not need the `pro.mira` section.

See [`template/plugin.json`](../template/plugin.json) and [`plugins/mindmap-viewer/plugin.json`](../plugins/mindmap-viewer/plugin.json) for complete examples.

## Common fields

| Field | Required | Notes |
|---|---|---|
| `name` | Yes | Use lowercase letters, digits, and `-` only |
| `version` | Yes | Bump on every release, e.g. `1.2.0` |
| `description` | | One-line description |
| `author` | | `{ "name": "…" }` |
| `homepage` / `repository` / `license` | | Optional |

## `extensions["pro.mira"]`

| Field | Notes |
|---|---|
| `apiVersion` | Currently `1` |
| `displayName` / `displayNameZh` | The name shown on the card |
| `icon` | Icon: a square PNG / JPEG / WebP under `pro.mira/`, ≤ 128 KB |
| `cover` | Cover image shown full-width on the card and details page: ideally a screenshot of it working, about 16:9 (e.g. 1200×675), ≤ 1 MB |
| `descriptionZh` | Chinese description |
| `permissions` | The permissions it needs, listed below. Users see this list before installing |
| `net` | Domains the functions may reach, e.g. `["api.example.com"]`; without it the plugin cannot go online |
| `functions` | `{ "entry": "pro.mira/functions.js", "timeoutSec": 15 }`; a single call may run up to 120 seconds |
| `contributes` | What the plugin adds to Mira, listed below |
| `pack` | A bundle: `["plugin-name@source-name", …]`, up to 20. Installing a bundle installs each member, managed individually |

Paths such as `ui` and `functions.entry` must point to files inside the `pro.mira/` directory.

## Permissions

| Permission | What it allows |
|---|---|
| `artifact:read` | Read the file that is open |
| `artifact:write` | Write back to that file (must carry the version it read; Mira prevents overwriting someone else's changes) |
| `artifact:handoff` | Hand the file to an agent (the prompt must use a template declared in the manifest) |
| `artifact:folder` | Read the whole project directory (for multi-file editors) |

If the package runs a program on the computer (a local MCP server, hooks, a language server), Mira automatically adds a "run programs on the computer" item, a high-risk permission. When a new version requests more permissions, the previous version keeps working until someone approves the change.

## `contributes`

### Viewers `viewers`

Take over how a type of file is opened.

```json
{
  "id": "reader",
  "title": "Word Count Reader",
  "titleZh": "字数阅读器",
  "files": { "patterns": ["*.txt"] },
  "mode": "view",
  "ui": "pro.mira/ui/viewer.html",
  "surfaces": ["desktop", "web", "phone"]
}
```

- `files`: match by file name (`patterns`, e.g. `*.drawio`), file kind (`kinds`, e.g. `video`, `image`, `markdown`), or MIME type (`mime`); specify at least one; `maxBytes` may be added
- `mode`: `view` is read-only, `edit` allows changes
- `surfaces`: which surfaces the viewer appears on

### Side panels `panels`

A panel docked to the right of the file. Same `id`, `title`, `files`, `ui`, and `surfaces` as a viewer.

### Actions `actions`

Buttons on the action bar above the file. `run` is one of three:

- `{ "fn": "countWords" }`: call a function exported from `functions.js`
- `{ "agent": { "prompt": "…{name}…{file}…{selection}…", "to": "source" } }`: hand off to an agent; `to` is `source` (the conversation that produced the file) or `new` (a new conversation)
- `{ "ui": "pro.mira/ui/dialog.html" }`: open a page

An action that modifies the file declares `"writes": true` and provides a confirmation prompt via `confirmZh`.

### Commands and keybindings `commands` / `keybindings`

```json
"commands": [{ "id": "fit-view", "title": "Fit to Canvas", "titleZh": "适应画布", "run": { "fn": "pingFit" } }],
"keybindings": [{ "command": "fit-view", "key": "mod+alt+0", "when": "viewer" }]
```

Mira's own keybindings take precedence; when two plugins conflict, the one installed first wins.

## `space` available to pages

Plugin pages run in a sandbox. Mira provides a global object `space`:

| Call | What it does |
|---|---|
| `space.artifact.text()` / `meta()` / `info()` | Read the current file's text, metadata, size, and hash |
| `space.artifact.onChange(fn)` | The file changed |
| `space.artifact.setSelection(sel)` / `onSelection(fn)` | Sync the selection between viewers and panels |
| `space.artifact.handoff(actionId, selection)` | Hand the file to an agent using an `agent` action from the manifest |
| `space.storage.get(key)` / `set(key, value)` | The plugin's own small storage |
| `space.ui.toast(text)` / `onCommand(fn)` | Show a one-line message; receive a command |

Pages receive colors and fonts as CSS variables (`--background`, `--foreground`, `--border`, `--primary`, `--font-sans`, etc.); use them to follow the light/dark theme.

## Functions

A function exported from `functions.js` receives `(args, ctx)`: `args.handle` is the file the action acts on, and `ctx.artifact.text(handle)` / `ctx.artifact.info(handle)` read it. A `message` in the returned object is shown to the user; returning `{ "openExternal": "https://…" }` opens the link in a browser.

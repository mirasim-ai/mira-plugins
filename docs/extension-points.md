# Extension points

English | [Chinese](extension-points.zh-CN.md)

What a plugin can add to Mira beyond viewers, side panels, actions, commands and shortcuts, which are covered in the [manifest reference](manifest.md) (in Chinese). Everything below works in Mira 0.0.924 and later unless a section says otherwise.

Set `engines` in `extensions["pro.mira"]` to the version you built against, for example `"engines": ">=0.0.924"`. An older Mira then keeps the version it has instead of installing one it cannot run.

| You want to | Use |
|---|---|
| Show a page of your own, with no file open | [`apps`](#pages-apps) |
| Stand beside a session and send it prompts | [`apps` with `scope: "session"`](#session-panels) |
| Show a short live status | [`status`](#status-line) |
| Put a button or a menu item in Mira's own UI | [`slots`](#slots) |
| Tell the user something needs them | [`inbox:post`](#inbox-notices) |
| Give agents a tool | [`tools`](#agent-tools) |
| Read or post group messages | [`messages:*`](#group-messages) |
| See what sessions are doing | [`session:*`](#session-status) |
| Run a bundled program | [`services`](#local-services) |
| Change how Mira looks | [`themes`, `pets`](#themes-and-pets) |

All snippets go under `extensions["pro.mira"]` in `plugin.json`. Calls on `space` run in your pages, calls on `ctx` run in your functions.

## Pages (`apps`)

```json
"contributes": {
  "apps": [{ "id": "board", "title": "Board", "ui": "pro.mira/ui/board.html", "surfaces": ["desktop", "web"] }]
}
```

The page opens as a tab beside the sessions. People find it in the right bar, where they can pin it, in ⌘K, and on your plugin's page. Add `"phone"` to `surfaces` once it works at 360 px wide and by touch; phones on Android and mobile web show it, the iPhone app does not yet.

A page has no file. It shows what it keeps in `space.storage`, what its functions return, and what it fetches from the hosts named in `net`.

## Session panels

```json
"permissions": ["session:read", "session:prompt"],
"contributes": {
  "apps": [{
    "id": "review", "title": "Review", "ui": "pro.mira/ui/review.html", "scope": "session",
    "prompts": [{ "id": "next", "title": "Next item", "prompt": "Go on to the next item of the checklist.{selection}" }]
  }]
}
```

- `space.session.bound()` says whether the page was opened from a session.
- `space.session.info()` returns `{ title, agent, folder }`. It never returns messages or paths.
- `space.session.send("next", selection)` sends one of the prompts in your manifest, after a click. A page cannot send text of its own.

Desktop and web only.

## Status line

Add `"status": true` to an entry of `apps` or to a slot in a header, then:

```js
space.ui.status("12:34", "Focus: 12:34 left");                       // from the page
ctx.space.status.set("timer", "12:34", "Focus: 12:34 left");        // from a function, by the entry's id
```

The first text is at most 6 columns wide and sits under your pinned icon. The second, up to 80 characters, shows on hover. An empty first text clears the line. Set it at most once every two seconds; it is forgotten when Mira restarts.

## Slots

Mira draws the button or the menu item. Your page opens in a popover when it is pressed.

```json
"contributes": {
  "slots": [{
    "id": "quick", "slot": "inbox.header", "title": "Quick notes",
    "ui": "pro.mira/ui/quick.html", "popover": { "width": 440, "maxHeight": 560 }, "status": true
  }]
}
```

`popover.width` is between 320 and 520, `popover.maxHeight` between 320 and 640. Desktop and web only.

| `slot` | Where | Mira version |
|---|---|---|
| `inbox.header` | The top of the Inbox | 0.0.924 and later |
| `channel.header` | The title bar of every channel and group. Two plugins show, the rest are in "⋯" | Not released yet: the version after 0.0.928 |
| `message.menu` | The menu of a message in a channel or group | Not released yet: the version after 0.0.928 |

A plugin takes one row in the message menu. With one action, that action is the row. With several, the row is your plugin's name and the actions open beside it. An action runs a function or opens a page:

```json
{ "id": "keep", "slot": "message.menu", "title": "Save to notes", "run": { "fn": "keepMessage" } },
{ "id": "todo", "slot": "message.menu", "title": "Turn into a to-do", "run": { "ui": "pro.mira/ui/todo.html" } }
```

```js
export async function keepMessage({ room, message }, ctx) {
  const key = 'notes:' + room.id;
  const notes = (await ctx.space.storage.get(key)) || [];
  await ctx.space.storage.set(key, [...notes, { by: message.by.name, text: message.text }]);
  return { message: 'Saved to notes' }; // shown to the user
}
```

A page reads the same facts from `space.context()` after `await space.me()`. You get the one message that was pressed and need no permission for it. In a channel header you get only the channel. Neither place appears in one-to-one DMs.

## Inbox notices

Needs `inbox:post`.

```js
await space.inbox.put({ key: "build-main", type: "alert", title: "main failed to build", summary: "2 type errors", page: "builds" });
await space.inbox.done("build-main");
```

A notice goes only to the person using the plugin. The same `key` updates the same notice. `type` is `todo`, `alert` or `info`. Opening it opens `page`, the id of one of your `apps`. At most 20 new notices an hour.

## Agent tools

```json
"functions": { "entry": "pro.mira/functions.js" },
"contributes": {
  "tools": [{
    "name": "lookup_order", "fn": "lookupOrder",
    "description": "Look up an order by its number. Returns its status and items.",
    "input": { "type": "object", "properties": { "number": { "type": "string" } }, "required": ["number"] }
  }]
}
```

Agents see `<plugin>_lookup_order`. The function runs in the sandbox, reaches only the hosts in `net`, and shares `ctx.space.storage` with your pages. It is given no file. At most 16 tools per plugin. A newly installed tool reaches the next session, not the ones already open.

## Group messages

| Permission | Calls |
|---|---|
| `messages:read` | `space.messages.rooms()`, `list(room, { limit, after, thread })`, `watch(room, cb)` |
| `messages:post` | `space.messages.post(room, text, { thread })`, after a click |

Only the Lobby and groups the user is in. One-to-one DMs are never accessible.

## Session status

| Permission | What you get |
|---|---|
| `session:read` | `space.sessions.list()` and `watch(cb)`: title, agent, status, folder name and update time |
| `session:activity` | One word for what a running session is doing, such as `files` or `command`, while your page is on screen |

Neither returns messages, file names or commands.

## Local services

For a program that has to run on the computer, such as a serial port bridge. Declare a local server in `.mcp.json`, then:

```json
"requires": { "host": "local", "os": ["darwin", "win32", "linux"] },
"services": [{
  "id": "bridge", "mcp": "bridge-mcp", "idleSec": 120,
  "tools": [
    { "name": "list_ports", "title": "List serial ports", "writes": false },
    { "name": "write_port", "title": "Write to a serial port" }
  ]
}]
```

`space.service.call("bridge", "list_ports", {})` starts the program when needed. Mira stops it when it is idle. A tool without `"writes": false` counts as one that changes something: Mira asks the user before running it, unless they chose to always allow it. A tool that is not declared cannot be called.

## Themes and pets

```json
"contributes": {
  "themes": ["pro.mira/themes/day.json", "pro.mira/themes/night.json"],
  "pets": [{ "id": "mochi", "title": "Mochi", "sheet": "pro.mira/pets/mochi.webp", "sheetVersion": 2 }]
}
```

Data only, no permissions. See [`plugins/classic-themes`](../plugins/classic-themes) and [`plugins/tuanzi-pet`](../plugins/tuanzi-pet) for complete examples.

## Before you publish

Users see every permission before they install. Say in your description why you need each high-risk one: `session:prompt`, `artifact:handoff`, local services and any program that runs on the computer. Then follow the [publishing guide](publishing.md).

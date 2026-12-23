# 2048

English | [Chinese](README.zh-CN.md)

A tactile 2048 sliding puzzle plugin designed for short breaks while waiting on agent turns. It runs inside Mira's sandboxed app frame with **zero permissions** and **no network access**.

## Highlights

- **Classic & Daily Challenge**: Play endless Classic 4x4 runs or switch to Daily Challenge, where every user gets the same deterministic board seed and tile stream for the calendar day, complete with streak tracking.
- **Auto-save & 5-step undo**: Every move persists automatically through `space.storage` (user scope), so closing the tab or restarting Mira brings back your exact board, score, and undo history.
- **Right-bar live status**: Pin 2048 to Mira's right bar (`apps[].status: true`) to glance at your active or best score without switching panes.
- **Native Mira look & feel**: Follows Mira's live Light and Dark themes (`space.ui.onTheme`), pauses background animations when hidden (`space.ui.onVisible`), and scales cleanly from a `340 px` side pane next to a session to a full workbench tab.
- **Keyboard, pointer & sound**: Supports Arrow keys, `WASD`, `HJKL`, click-drag / touch swipe, `Z` / `Cmd+Z` undo, `R` restart, and optional procedural Web Audio marimba sound effects (zero external assets).

## Open in Mira

1. Install from **Settings -> Plugins -> Mira Plugins**, or add locally via **Add your own -> Add from local folder** pointing at `plugins/tile-2048`.
2. Open **2048** from **Command Palette (`Cmd+K`)**, **Right Bar -> Apps -> Plugin pages**, or pin it to the right bar.

## Try offline & verify locally

Run from the repository root with Node 24:

```sh
node tools/tile-2048/test.mjs
node tools/tile-2048/build.mjs
```

`build.mjs` validates `plugin.json` via `mirasim-publish plugin check` (with standalone fallback), packs a zero-dependency single-file offline trial HTML (storing progress in `localStorage`), and emits an installable `.zip` package.

During development, mount the folder live without reinstalling:

```sh
mirasim-publish plugin dev plugins/tile-2048
# Unmount when done:
mirasim-publish plugin dev --off
```

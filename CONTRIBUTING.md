# Contributing to Mira Official Plugins

Thanks for contributing to `mirasim-ai/mira-plugins`. Because this is a public repository consumed by global Mira users and indexed by the official plugin catalog, please follow these conventions:

## Language

- **Commit messages and PR titles**: Must be written in **English** (subject and body, no CJK characters). Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`) are preferred.
- **README files**: Keep the root `README.md` and every `plugins/*/README.md` in **English**. Chinese translations are welcome in sibling `README.zh-CN.md` files linked from the English file as `English | [Chinese](README.zh-CN.md)`.

## Plugin changes

- Put each official plugin in `plugins/<name>/` with a valid `plugin.json` (and keep `.claude-plugin/marketplace.json` in sync).
- Bump `version` in `plugin.json` whenever you want a change shipped to users. Existing catalog versions are immutable and pinned to `main` commit SHAs.
- Do not rewrite or force-push `main` history.

## Local checks

Before opening a pull request, run:

```sh
node tools/check-english.mjs --commits origin/main..HEAD
```

If you edited a plugin, also rebuild/validate it (for example, `node tools/<name>/build.mjs` or `mirasim-publish plugin check plugins/<name>`).

# mirasim-ai/mira-plugins

This is a public repository of official Mira plugins, templates, and documentation.

## Repository conventions

1. **English-only commit messages and PR titles**: Write every commit message (subject and body) and every pull request title in English (Conventional Commits recommended, e.g. `feat:`, `fix:`, `docs:`, `chore:`). Do not include Chinese/CJK characters.
2. **English-first READMEs**: Every `README.md` (repository root and `plugins/*/README.md`) must be written in English with no Chinese/CJK content on the landing screen. Keep Chinese translations in sibling `README.zh-CN.md` files and link them with `English | [Chinese](README.zh-CN.md)`.
3. **Never rewrite `main` history**: The live Mira signed plugin catalog pins published official plugin versions to immutable `main` commit SHAs and never overwrites an existing version. Always land changes through forward pull requests, and bump `version` in `plugin.json` whenever shipping a change to a plugin.
4. **Verify before pushing**: Run `node tools/check-english.mjs` (and `--commits origin/main..HEAD` before opening a PR). When changing a plugin under `plugins/`, also run its build or `mirasim-publish plugin check plugins/<name>`.

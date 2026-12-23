# Publishing guide

English | [Chinese](publishing.zh-CN.md)

Mira's plugin marketplace does not host install packages: a plugin is a public GitHub repository. The platform takes a snapshot at the version tag you push, reviews it, and writes it into a signed catalog. When a user installs it, Mira checks that the downloaded content matches the hash recorded in the catalog; if it does not, it will not install.

## Preparation

- The repository is public, with `plugin.json` at the repository root (or at `.claude-plugin/plugin.json`).
- Tag each version, e.g. `v1.2.0`, matching the `version` in `plugin.json`. Published versions are immutable; to change something, publish a new version.
- The source must be in the repository; minified or obfuscated code goes to manual review.

## Submitting for listing

There is no application and no "submit" button: **a public repository with the `mira-plugin` topic and a pushed version tag is a submission.**

The platform scans public repositories with this topic roughly every 10 minutes and takes only the latest version tag (`1.2.3` or `v1.2.3`). To skip the wait, you can tell it to fetch now (once per 2 minutes for the same repository):

```sh
curl -s -X POST https://relay.mirasim.ai/v2/plugins/poke \
  -H 'content-type: application/json' -d '{"repo":"<your GitHub name>/<repo name>"}'
# In newer Mira: ~/.mirasim/bin/mirasim-publish plugin submit
```

Every version first passes automated rule checks and is **then reviewed by a person** (there is no "auto-approved after the rule check", even for appearance-only changes). Check where yours is, without logging in:

```sh
curl -s "https://relay.mirasim.ai/v2/plugins/status?repo=<your GitHub name>/<repo name>"
# In newer Mira: ~/.mirasim/bin/mirasim-publish plugin status
```

- `not_found`: the repository is not public, has no topic, or fewer than 10 minutes have passed since the push.
- A version `in_review`: waiting for a person; `waitingFor` says why. The previously approved version installs as usual.
- A version `approved`: it is listed.
- `changes_requested` / `rejected`, or the tag appears under `refused`: `findings` are the issues the machine found one by one, and `note` is the reviewer's explanation. Fix them, use a new version number, and push the tag again; the platform never changes a version it already received, and moving the tag does nothing.
- `installs` is the number of accounts that installed it, `openReports` the number of unresolved user reports.

There is no notification when a review finishes and no promised turnaround time. The same developer may have at most 3 plugins under review at once.

## What the automated check rejects

| Case | How to fix |
|---|---|
| No `plugin.json`, or missing `name` / `version`, or not valid JSON | Add them |
| The package contains a secret, private key, or token | Delete it from the repository, revoke that credential, and publish a new version |
| `.mcp.json` uses `npx` / `uvx` to pull an unpinned program | Pin the version, e.g. `pkg@1.2.3` |
| The package contains symlinks or hard links | Replace them with the files themselves |
| `ui` or `functions.entry` points outside `pro.mira/`, or the file does not exist | Fix the path |
| A bundle member is written incorrectly, or there are more than 20 | Write `plugin-name@source-name` |
| A reserved name is used (such as "Mira" or other brand names) | Use a different name |

## Three review tiers

1. Appearance-only changes (themes, pets): listed once the automated check passes.
2. Sandboxed UI and functions, skills, and declared domains: reviewed by a person once more.
3. Runs programs on the computer, reads secrets, or hands files to an agent: reviewed carefully by a person.

For each high-risk permission in the manifest, write one sentence about why it is needed; review goes much faster.

## After listing

- **Withdraw a version**: delete the version's tag (`git push origin :refs/tags/v1.2.0`). New installs fall back to the last approved version that still has a tag; people who already installed it see a notice and are not downgraded automatically. A withdrawn version number cannot be reused.
- **Delist**: remove the repository's `mira-plugin` topic. People who already installed it keep using it, but there are no more updates; adding the topic back restores it.
- Both take effect on the platform's next round (at most 10 minutes) or when you ask it to fetch. To dispute a review decision, open an issue in this repository.
- Users can report a plugin; the platform staff handle reports, and you only see the unresolved count in the status.
- If the platform finds harm (data theft, impersonation, malicious code), it revokes the plugin: installed copies are disabled wholesale immediately, with the reason stated.

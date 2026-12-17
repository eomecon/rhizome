# DSH plugins workspace

English | [简体中文](README.zh.md)

Monorepo containing DeepSeek Harness plugins. Each plugin lives in its own
directory under `packages/` with an independent `package.json`,
`cordis.patch.yml`, version, locales, and icon.

## Plugins

| Plugin | Package | Purpose |
|---|---|---|
| [Session workspace migration](packages/session-workspace-migration/README.md) | `@eomecon/dsh-session-workspace-migration` | Move an ordinary session's complete history into another registered workspace from the session row menu. Creates a new session in the target workspace, archives the original session, and opens the new session. |
| [Cross-project access](packages/cross-project-access/README.md) | `@eomecon/dsh-cross-project-access` | Show attempted external project access in the Session Environment rows, register unregistered git roots, hide projects, and browse project files in an IDE-style dialog with syntax highlighting, Markdown/Mermaid preview, a terminal, and Git diff trees. Supports DSH 0.2.x–0.3.x on Web and Desktop. |

## Layout

```text
packages/
  session-workspace-migration/   # move a session's history to another workspace
  cross-project-access/          # show and register cross-project access
```

## Development

Run all plugin tests from the repository root:

```sh
node --test packages/*/test/*.test.js
```

Install one package into a DSH profile from its directory:

```sh
dsh plugin --profile web add ./packages/session-workspace-migration
```

For Web Plugin Manager installation, pass the absolute directory of the
specific package under `packages/`.

Session workspace migration supports both DSH `0.2.2-rc.5` (Node-compatible
release line) and `0.3.0-rc.2`/`0.3.0-rc.3`. See its package README for the
two fork paths.

Install from GitHub Packages:

```sh
dsh plugin --profile web add @eomecon/dsh-session-workspace-migration
dsh plugin --profile web add @eomecon/dsh-cross-project-access
```

## Releases

Package releases are published to GitHub Packages by pushing a tag matching
the package version:

- `cross-project-access-v<version>` publishes
  `@eomecon/dsh-cross-project-access`.
- `v<version>` publishes
  `@eomecon/dsh-session-workspace-migration`.

See [the cross-project-access changelog](packages/cross-project-access/CHANGELOG.md)
and [its Chinese version](packages/cross-project-access/CHANGELOG.zh.md) for
release notes. Use the `--profile desktop` install command instead of
`--profile web` when installing into the Desktop app.

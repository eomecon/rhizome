# DSH plugins workspace

English | [简体中文](README.zh.md)

Monorepo containing DeepSeek Harness plugins. Each plugin lives in its own
directory under `packages/` with an independent `package.json`,
`cordis.patch.yml`, version, locales, and icon.

## Layout

```text
packages/
  session-workspace-migration/   # move a session's history to another workspace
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

Install from GitHub Packages:

```sh
dsh plugin --profile web add @eomecon/dsh-session-workspace-migration
```

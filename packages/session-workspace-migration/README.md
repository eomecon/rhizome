# Session workspace migration

English | [简体中文](README.zh.md)

Moves a DSH session's committed history into another registered workspace.

## Install

From GitHub Packages (requires a GitHub token with `read:packages`):

```sh
npm config set @eomecon:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <GITHUB_TOKEN>
dsh plugin --profile web add @eomecon/dsh-session-workspace-migration
```

From this monorepo:

```sh
dsh plugin --profile web add ./packages/session-workspace-migration
```

Or install directly from this repository's subdirectory:

```text
git+https://github.com/eomecon/rhizome.git#<commit>&path:/packages/session-workspace-migration
```

## Compatibility

Supports both DSH API generations:

- **0.3.0-rc.2 and newer** use `SessionObservation.data` (`readEvents()` and `fork()`).
- **0.2.2-rc.5** exposes events directly on the observation. The plugin persists the forked child through `sessionPersistence.create()`, writes the same inherited prefix, marker, and fork closers, and closes the write handle before attaching it. This is the Node-compatible release line that still installs and runs with Node 24.14.

The plugin is plain JavaScript and declares no runtime dependency on a specific DSH package. Its `engines.dsh` range is `^0.2.2-rc.5 || ^0.3.0-rc.2`.

## Usage

Open the **...** menu (or the context menu) on an ordinary session row and choose **Move to another workspace**. Select a target workspace in the dialog and confirm. The plugin creates a new session in the target workspace with the full history, attaches it there, archives the original session, and opens the new session.

The action is backed by the internal slash command `/migrate-workspace <workspaceId>`. The command is used as the Host bridge for the Web action and also appears in slash-command discovery.

## Limits

- The migrated session receives a new session id; the original session is retained and archived.
- Only ordinary, idle, non-blank sessions are supported. Running sessions must be stopped first.
- Subagent and side child sessions are not migrated; the new session keeps any inherited references to their original history.
- The target must already be a registered workspace whose directory exists on the Host.
- If attaching or archiving fails after the copy was persisted, the dialog reports the partial result; the original session may need to be archived manually.

# Cross-project access

Shows which projects a DSH Session has tried to access outside its own
workspace, directly in the **Environment** rows of the Session panel, and offers
to register unregistered Git roots as DSH workspaces.

## Install

From this monorepo:

```sh
dsh plugin --profile web add ./packages/cross-project-access
```

From GitHub Packages (requires a GitHub token with `read:packages`):

```sh
npm config set @eomecon:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <GITHUB_TOKEN>
dsh plugin --profile web add @eomecon/dsh-cross-project-access
```

## Usage

Open a Session and show its Session panel. Rows under **Environment** appear
when the Session has attempted to use paths outside its workspace root:

- Registered workspaces show their title, abbreviated path, and `Read` or
  `Read-write` label.
- Unregistered Git roots show their directory name, path, an `Unregistered`
  badge, and a **Register as workspace** button. A confirmation dialog opens
  automatically once per Session and Git root in this browser.
- Other external paths are grouped into one row with a count, the first three
  paths, and the complete list in the row tooltip.

Access is counted from `tool/call` arguments only (`read`, `read_image`,
`write`, `edit`, `glob`, `grep`, `apply_patch`). It shows **attempted** access
from tool call arguments, not whether execution succeeded.

The confirmation dialog registers the Git root through the existing workspace
create API. It does not change the Session's workspace, working directory, or
permissions.

## Limitations

- Shell commands (`bash`, `pwsh`, `terminal`) are not parsed, so paths used only
  through a shell command are not shown.
- Only top-level `tool/call` events are counted; subagent Sessions, nested
  `tool/ptc-dispatch` events, and tools that do not emit `tool/call` are not
  tracked.
- Fork-inherited events (`seq < inheritedEventCount`) are ignored; only the
  accesses after the fork are counted.
- Accesses on remote execution hosts are skipped and shown with a muted notice.
- Path handling is lexical; symlinks are not resolved.
- Git root discovery needs a Host directory-listing backend
  (`directoryPicker/list`). Without it, unmatched paths are grouped as other
  external paths and no registration dialog is offered.
- The automatic dialog only appears while the Session panel is mounted; opening
  the panel later shows it.
- Prompt records live in this browser's `localStorage`. Another browser or
  cleared storage prompts again.

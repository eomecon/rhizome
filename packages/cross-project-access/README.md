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
only for projects the Session has tried to access outside its own workspace:

- Registered workspaces show their title, abbreviated path, and `Read` or
  `Read-write` label.
- Unregistered Git roots show their directory name, path, an `Unregistered`
  badge, and a **Register as workspace** button. A confirmation dialog opens
  automatically once per Session and Git root in this browser.
- Paths that do not belong to any project are not shown.

Access is counted from `tool/call` arguments only (`read`, `read_image`,
`write`, `edit`, `glob`, `grep`, `apply_patch`). It shows **attempted** access
from tool call arguments, not whether execution succeeded.

The confirmation dialog registers the Git root through the existing workspace
create API. It does not change the Session's workspace, working directory, or
permissions.

## Hiding projects

Every project row has a **Hide** button when the Host config form is writable
and the shell overlay is available. Hidden projects are saved in the DSH Host
settings document for this plugin (`cross-project-access`, field
`suppressed`) and are shared by every browser using that Host. Hidden projects
are removed from **Environment**, do not open the registration dialog, and any
queued or non-busy open registration dialog for that project is closed; an
in-flight registration dialog is not reopened after its request settles if the
project was hidden meanwhile.

When at least one project is hidden, **Environment** shows a muted
`N hidden` row with a **Manage** button. The management dialog lists hidden
projects and restores them one at a time. Hiding requires the Host config form
and the shell overlay; when either is unavailable those controls are hidden or
disabled and the normal project rows still work. Automatic registration prompts
wait while the Host config form is still loading; manually clicking
**Register as workspace** still works.

## Project files

When the right Sidebar and files plugins are available, every project row also
has a **View files** icon action. The header of the built-in Files page gains a
**Switch project** selector for the same projects. Both open the right
Sidebar's **Project files** page and switch its file tree to the chosen project
root, without creating a Session or changing the Session's workspace, working
directory, or permissions.

The project selector lists the Session's Environment projects: registered
workspaces and unregistered Git roots. Hidden projects are omitted. File rows
open through the normal preview tabs; directory rows expand with one-level
listings, hidden dotfiles are shown dimmed, and the page has a manual
**Refresh** action. Failures show localized messages in the tree. Switching
projects from the page selector is in-memory for that tab; after a full page
reload the tab returns to the project in its open parameters.

The Host only lists the current workspace root, registered workspace roots, or
Git roots that contain a path accessed by the Session, and rejects symlinked
directories that resolve outside the root. Listing is read-only and bounded to
1,000 entries per directory. The page requires the right Sidebar and files
plugins; if the listing service or file tree is unavailable it shows an error
instead of files.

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
  (`directoryPicker/list`). Without it, unmatched paths are hidden and no
  registration dialog is offered.
- The automatic dialog only appears while the Session panel is mounted; opening
  the panel later shows it.
- Prompt records live in this browser's `localStorage`. Another browser or
  cleared storage prompts again, while hiding follows the Host settings.
- Project files are read-only, do not watch the filesystem, and must be
  refreshed manually; the tree has no search box and no show-hidden toggle.

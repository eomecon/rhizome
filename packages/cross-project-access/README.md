# Cross-project access

Shows which projects a DSH Session has tried to access outside its own
workspace, directly in the **Environment** rows of the Session panel, and offers
to register unregistered Git roots as DSH workspaces.

Release history: [CHANGELOG.md](CHANGELOG.md).

## Install

From this monorepo:

```sh
dsh plugin --profile web add ./packages/cross-project-access
dsh plugin --profile desktop add ./packages/cross-project-access
```

From GitHub Packages (requires a GitHub token with `read:packages`):

```sh
npm config set @eomecon:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <GITHUB_TOKEN>
dsh plugin --profile web add @eomecon/dsh-cross-project-access
dsh plugin --profile desktop add @eomecon/dsh-cross-project-access
```

## Compatibility

- DSH versions: published `0.2.x` and `0.3.x` releases, from `0.2.0-rc.1` through
  the `0.3.x` line. The current `0.3.0-rc.2` installation is verified; on
  `0.2.x`, optional client services and slots are feature-detected and degrade
  gracefully.
- Clients: browser Web and Desktop (which embeds the same Web UI). The client
  manifest stays `platform: "web"`; overlays declare
  `data-window-drag-exclude` so controls remain clickable in macOS Desktop.
- Optional features degrade instead of blocking activation: the Git changes
  view requires the Forge `remote.forgePanel` service, the terminal view
  requires the terminal service/package, and Environment rows require the
  session panel slots. When a capability is missing, its entry is hidden or
  shows a localized unavailable state.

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

Every project row has a **View files** icon action. The header of the built-in
Files page gains a **Switch project** selector for the same projects. The
built-in **Workspace files** guide card is also routed to the dialog for the
Session's current workspace root. All three open a large IDE-style **Project
files** dialog over the app, without creating a Session or changing the
Session's workspace, working directory, or permissions.

Clicking a file row in the built-in workspace file tree (the Files page or the
navigator beside a preview), or a file link in the conversation page, opens
that file in the dialog instead of opening or activating a right Sidebar
preview. Clicking a turn's changed-files card or a conversation diff entry
opens the dialog's diff view (the tree-icon view with the diff tree on the
right) for that turn, listing that turn's changed files in the diff tree and
showing the selected file's comparison on the left. Diff lines wrap by default
and can be toggled with the **Wrap** control. The dialog's own **Open in preview** button
still opens the built-in right Sidebar preview; non-file resources such as
plans keep opening in the Sidebar.

Press **Ctrl+B** then **P** (Windows/Linux) or **Cmd+B** then **P** (macOS), like
a tmux prefix chord, to open the dialog for the current workspace. The prefix
waits up to 1.2 seconds for the following key; pressing another key cancels it.
Pressing the chord while the dialog is already open leaves the open file tabs
untouched. You may keep Ctrl/Cmd held while pressing P. If the browser captures
Ctrl/Cmd+B for its own bookmarks UI, use **Ctrl+Shift+E** then **P** (or
**Cmd+Shift+E** then **P** on macOS), or **Ctrl+Shift+X** then **P**
(**Cmd+Shift+X** then **P**), as the fallback prefix. The listener is global
for the focused page and its accessible same-origin frames, and does not
require focus inside an input.

The plugin also registers a standard DSH shortcut command, **Ctrl+Shift+,**
 (**Cmd+Shift+,** on macOS), under **Settings → Shortcuts**. It is handled by
DSH's own page-wide keyboard service (regardless of which element has focus)
and can be rebound there if it still conflicts on your browser or system.

**Ctrl+`** (**Control+Backquote**) is locked to this dialog's Terminal view
instead of creating a right Sidebar terminal tab. If the dialog terminal does
not exist it creates the dialog's single terminal. If the dialog is closed it
opens the Terminal view; if it is open in the Files view it switches to the
Terminal view; if it is already showing the Terminal view, pressing Ctrl+`
again hides the dialog while keeping its terminal process. The shortcut works
even when focus is inside a terminal and does not create additional terminal
tabs. The right Sidebar terminal feature and its other controls are unchanged.

The dialog has a project selector, root path, and refresh control in its
header; editor tabs with a line-numbered code view on the left; and a file tree
on the right. The right file tree appears as soon as the dialog opens, while
the left side stays blank until a file is selected. The project selector lists
the Session's Environment projects:
registered workspaces and unregistered Git roots; hidden projects are omitted.
Clicking a file opens or activates its tab and reads paged UTF-8 text with line
numbers, syntax highlighting for common languages, a wrap toggle, and a
**Load more** control for long files. Markdown files render headings, lists,
inline styles, code blocks, links, and tables, and render `mermaid` code fences as
Mermaid diagrams; a toolbar control switches between rendered Markdown and
source. Mermaid is loaded lazily from the plugin's bundled `client.mermaid.js`
chunk only when a preview contains a Mermaid fence; it uses Mermaid strict
security mode, follows the current light/dark theme, sanitizes active content
before insertion, and falls back to the highlighted source with a localized
error if loading or rendering fails. No network request is made. Binary or
non-text files show a localized
error with **Retry** and, when the right Sidebar is available, **Open in
preview**. New files reuse one italic preview tab; double-click a file in the
tree or double-click the preview tab to pin it as a dedicated tab. Switching
projects clears the open file tabs and loads the new tree.

The header also has a tree-icon **Git changes** view next to **Files /
Terminal**. Opened directly it reads the current working tree changes against
`HEAD` (including untracked files) from DSH's Forge local-changes API when
available; opened from a turn's changed-files card it shows that turn's changed
files instead:
the left side shows the selected changed file as a side-by-side diff with
wrapping by default, and the right side shows a collapsible folder tree of
changed files with status letters, file counts, and line counts. Folders expand
or collapse independently. A tree button in the diff header toggles between the
changed-files tree and the normal project file tree; clicking a changed file
selects it, and refresh reloads the Git changes. Unavailable, empty, binary,
oversized, and error states show localized messages.

The header also has a **Files / Terminal** view switch. The terminal view runs
one terminal in the current Session workspace (the project selector only
affects file browsing), reuses the built-in DSH terminal renderer, and keeps
its process running while you switch back and forth between files and the
terminal. The file tree remains visible beside the terminal; clicking a file
returns to the Files view and opens it. Closing the dialog only hides its
terminal and keeps the process running; pressing Ctrl+` or choosing Terminal
again reuses the same terminal. The right Sidebar terminal feature and its
existing terminal tabs are unchanged. Tab, Escape, and the plugin's
tmux-style prefix chord are passed through when focus is inside a terminal,
while Ctrl+` is still intercepted to open the dialog terminal. If the built-in
terminal plugin or its terminal body is unavailable, the Terminal view shows
a localized unavailable message.

The Host only lists the current workspace root, registered workspace roots, or
Git roots that contain a path accessed by the Session, and rejects symlinked
directories that resolve outside the root. Listing is read-only and bounded to
1,000 entries per directory. The dialog requires the shell overlay for its
window and the files plugin for the file tree Factory; the right Sidebar is
needed for **Open in preview** and to retain the dialog terminal's window hold.
If the listing service or file tree is unavailable it shows a localized error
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
  refreshed manually. The code view is monospace with line numbers and a
  lightweight syntax highlighter rather than a full language server; it
  has no editing or search, and file tabs are kept only in memory while the
  dialog is open. Markdown rendering covers common syntax; raw HTML and
  relative image paths are not rendered as HTML/images. Mermaid diagrams are
  rendered only in this dialog's Markdown preview, use a bundled lazy chunk,
  and rely on Mermaid's strict mode (some diagram features that require unsafe
  HTML may not render); chat messages and other Markdown surfaces are
  unchanged.
- The dialog Git changes view uses DSH Forge's `uncommitted` local-diff scope
  only. It does not stage or unstage files, choose another base branch, show
  commit history, open files natively, or work without the Forge panel.
- The dialog terminal is a single terminal in the current Session workspace;
  it cannot follow the dialog's file project selector and has no multiple tabs
  or per-project cwd. Closing the dialog hides it but keeps its process
  running; plugin unload, service loss, availability loss, a new terminal
  session, or an explicit terminal close ends it. A browser refresh keeps the
  native DSH terminal content binding, so reopening the dialog may recover the
  previous Host terminal rather than create a fresh one. The right Sidebar
  terminal remains a separate feature.
- Hidden dotfiles are always shown dimmed; there is no show-hidden toggle, and
  the explorer width is fixed.

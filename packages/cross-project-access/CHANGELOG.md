# Changelog

English | [简体中文](CHANGELOG.zh.md)

## 0.2.0 — 2026-12-17

### Project files dialog

- Added a large IDE-style **Project files** dialog with a project selector,
  tabs, line-numbered source view, syntax highlighting, wrap and load-more
  controls, and a file tree on the right.
- Routed built-in workspace file tree rows and conversation file links into the
  dialog instead of opening a right Sidebar preview. The dialog's **Open in
  preview** action still opens the Sidebar preview.
- Added Markdown rendering and lazy Mermaid diagram rendering from the bundled
  `client.mermaid.js` chunk with strict security mode, theme awareness, and
  highlighted-source fallback.
- Added preview tab reuse and double-click pinning, binary/non-text error
  states, and manual refresh.

### Git changes and turn diffs

- Added a tree-icon **Git changes** view inside the dialog, reading current
  working tree changes from DSH Forge's `localDiff` (`uncommitted` scope).
- Fixed Forge `RemoteResult` unwrapping, injected the `remote.forgePanel`
  service, guarded namespace access, and added specific localized messages for
  non-repository, oversized, unavailable, and failed states.
- Displayed changed files as a collapsible folder tree with status letters,
  file counts, and added/deleted line counts.
- Opened a conversation turn's **Edited files** card in the same diff view,
  showing that turn's changed files in the right diff tree and the selected
  file's two-column diff on the left.
- Wrapped diff lines by default with a **Wrap** toggle and exposed a tree
  button to switch between the diff tree and the normal project tree.

### Terminal and keyboard shortcuts

- Added a **Terminal** view in the dialog with a single terminal in the current
  Session workspace, reused while switching tabs, and kept alive when the
  dialog is hidden.
- Locked **Ctrl+`** (`Control+Backquote`) to the dialog terminal instead of
  creating a right Sidebar terminal tab.
- Added the tmux-style **Ctrl/Cmd+B** then **P** chord and fallback prefixes for
  opening the dialog, plus the rebindable **Ctrl/Cmd+Shift+,** DSH shortcut.

### Compatibility

- Expanded `engines.dsh` to support published DSH `0.2.x` and `0.3.x` releases
  (`0.2.0-rc.1` through the `0.3.x` line).
- Removed the client dependency on `@deepseek-ai/dsh-client-ui-session-panel`,
  which is absent before `0.2.3-alpha.1`, and kept optional services and slots
  feature-detected so missing capabilities degrade gracefully.
- Verified Web and Desktop compatibility; dialog overlays declare
  `data-window-drag-exclude` for macOS Desktop window dragging.

### Earlier 0.1.0 baseline

- Environment access tracking for attempted cross-project tool calls,
  registration of unregistered Git roots as workspaces, hiding and managing
  projects, and the right Sidebar project file browser.

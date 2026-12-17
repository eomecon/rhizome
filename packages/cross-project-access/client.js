window.__ModuleLoader__.load({
  id: '@eomecon/dsh-cross-project-access',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'crossProjectAccess'
    const SETTINGS_NAMESPACE = 'cross-project-access'
    const STORAGE_KEY = 'dsh.crossProjectAccess.prompted.v1'
    const MAX_PROMPTS = 200
    const MAX_SUPPRESSED = 200
    const MAX_DEPTH = 64
    const MODAL_TERMINAL_KEY = 'cross-project-access.files-modal.terminal'
    const MAX_MERMAID_SOURCE = 100000
    const FALLBACK_THEME = {
      active: { colorScheme: 'dark' },
      fontSizes: { terminal: 13 },
      fontFamilies: { terminal: '' },
    }

    const zh = {
      'access.read': '只读',
      'access.write': '读写',
      'attempt.tip': '按工具调用参数统计的尝试访问',
      'git.unregistered': '未注册',
      'action.register': '注册为工作区',
      'action.viewFiles': '查看文件',
      'action.suppress': '屏蔽',
      'action.manage': '管理',
      'action.unsuppress': '取消屏蔽',
      'suppressed.label': '已屏蔽 {count} 项',
      'suppressed.title': '已屏蔽的项目',
      'suppressed.description': '这些项目不再显示在 Environment 中，也不会弹出注册确认窗。',
      'suppressed.empty': '暂无已屏蔽项目。',
      'note.remoteSkipped': '未跟踪远端执行主机上的访问',
      'note.truncated': '还有更多路径未列出',
      'fold.more': '还有 {count} 个',
      'fold.less': '收起',
      'fold.name': '{label}：跨项目访问条目',
      'dialog.title': '注册为工作区？',
      'dialog.description': '会话访问了未注册的 Git 项目 {name}（{path}）。确认后会把它添加为 DSH 工作区；当前会话的工作目录和权限不会改变。',
      'dialog.cancel': '取消',
      'dialog.confirm': '注册为工作区',
      'dialog.busy': '正在注册…',
      'dialog.close': '关闭',
      'error.registerFailed': '无法注册工作区。',
      'error.invalidPath': '该目录不能作为工作区。',
      'error.unavailable': '当前无法注册工作区。',
      'error.suppressFailed': '无法保存屏蔽设置。',
      'files.title': '项目文件',
      'files.project': '项目',
      'files.refresh': '刷新',
      'files.loading': '正在加载…',
      'files.choose': '选择一个项目查看文件',
      'files.unavailable': '当前无法浏览项目文件。',
      'files.noProjects': '没有可查看的项目',
      'files.switchProject': '切换项目…',
      'files.loadFailed': '无法加载目录。',
      'files.errorPath': '路径无效。',
      'files.errorOutside': '路径不在项目目录内。',
      'files.errorNotAllowed': '当前会话不能查看该项目的文件。',
      'files.errorUnavailable': '项目目录不可用或无法读取。',
      'files.errorNotDirectory': '目标不是目录。',
      'files.treeUnavailable': '文件树组件不可用。',
      'files.close': '关闭',
      'files.closeTab': '关闭文件',
      'files.pinTabHint': '双击固定标签',
      'files.markdownSource': '查看源码',
      'files.markdownPreview': '预览 Markdown',
      'files.shortcutLabel': '工作区文件',
      'files.wrap': '自动换行',
      'files.loadMore': '加载更多',
      'files.retry': '重试',
      'files.openPreview': '在预览中打开',
      'files.errorNotText': '此文件不是文本文件，无法在代码视图中显示。',
      'files.errorNotRegular': '此路径不是普通文件。',
      'files.errorFileNotFound': '文件不存在或已被移动。',
      'files.errorFileTooLarge': '文件过大，无法在代码视图中显示。',
      'files.errorFileUnavailable': '无法读取该文件。',
      'files.viewFiles': '文件',
      'files.viewTerminal': '终端',
      'files.terminalHint': '终端运行在当前会话工作区，切换项目只影响文件浏览。',
      'files.terminalLoading': '正在启动终端…',
      'files.terminalUnavailable': '终端当前不可用。',
      'files.mermaidLoading': '正在渲染图表…',
      'files.mermaidError': 'Mermaid 图表渲染失败。',
      'files.mermaidLabel': 'Mermaid 图表',
      'files.reviewTitle': '本轮改动',
      'files.reviewLoading': '正在读取改动…',
      'files.reviewError': '无法读取改动。',
      'files.reviewBinary': '二进制文件，无法显示改动。',
      'files.reviewOversized': '文件过大，无法显示改动。',
      'files.reviewSelect': '选择改动文件',
      'files.reviewBack': '返回文件',
      'files.reviewOld': '旧',
      'files.reviewNew': '新',
      'files.reviewWrap': '换行',
      'files.gitDiff': 'Git 改动',
      'files.diffLoading': '正在读取 Git 改动…',
      'files.diffError': '无法读取 Git 改动。',
      'files.diffNotRepo': '当前工作区不是 Git 仓库。',
      'files.diffTooLarge': 'Git 改动过大，无法显示。',
      'files.diffUnavailable': 'Git 改动服务不可用，请确认 DSH Forge 已启用。',
      'files.diffEmpty': '当前没有 Git 改动。',
      'files.diffTree': '改动的文件',
      'files.diffToggleTree': '切换改动文件树',
    }

    const en = {
      'access.read': 'Read',
      'access.write': 'Read-write',
      'attempt.tip': 'Attempted access from tool call arguments',
      'git.unregistered': 'Unregistered',
      'action.register': 'Register as workspace',
      'action.viewFiles': 'View files',
      'action.suppress': 'Hide',
      'action.manage': 'Manage',
      'action.unsuppress': 'Show again',
      'suppressed.label': '{count} hidden',
      'suppressed.title': 'Hidden projects',
      'suppressed.description': 'These projects are hidden from Environment and do not prompt for registration.',
      'suppressed.empty': 'No hidden projects.',
      'note.remoteSkipped': 'Accesses on remote execution hosts are not tracked',
      'note.truncated': 'More paths are not listed',
      'fold.more': '{count} more',
      'fold.less': 'Show less',
      'fold.name': '{label}: cross-project access items',
      'dialog.title': 'Register as workspace?',
      'dialog.description': 'The session accessed unregistered Git project {name} ({path}). Confirming adds it as a DSH workspace; this session’s working directory and permissions stay unchanged.',
      'dialog.cancel': 'Cancel',
      'dialog.confirm': 'Register as workspace',
      'dialog.busy': 'Registering…',
      'dialog.close': 'Close',
      'error.registerFailed': 'Could not register the workspace.',
      'error.invalidPath': 'This directory cannot be used as a workspace.',
      'error.unavailable': 'Workspace registration is currently unavailable.',
      'error.suppressFailed': 'Could not save hidden project settings.',
      'files.title': 'Project files',
      'files.project': 'Project',
      'files.refresh': 'Refresh',
      'files.loading': 'Loading…',
      'files.choose': 'Choose a project to view its files',
      'files.unavailable': 'Project files are currently unavailable.',
      'files.noProjects': 'No projects available',
      'files.switchProject': 'Switch project…',
      'files.loadFailed': 'Unable to list this directory.',
      'files.errorPath': 'This path is invalid.',
      'files.errorOutside': 'This path is outside the project.',
      'files.errorNotAllowed': 'This project cannot be browsed for this session.',
      'files.errorUnavailable': 'The project directory is unavailable or unreadable.',
      'files.errorNotDirectory': 'This path is not a directory.',
      'files.treeUnavailable': 'The file tree component is unavailable.',
      'files.close': 'Close',
      'files.closeTab': 'Close file',
      'files.pinTabHint': 'Double-click to keep this tab',
      'files.markdownSource': 'View source',
      'files.markdownPreview': 'Preview Markdown',
      'files.shortcutLabel': 'Workspace files',
      'files.wrap': 'Wrap',
      'files.loadMore': 'Load more',
      'files.retry': 'Retry',
      'files.openPreview': 'Open in preview',
      'files.errorNotText': 'This file is not text and cannot be shown in the code view.',
      'files.errorNotRegular': 'This path is not a regular file.',
      'files.errorFileNotFound': 'The file is missing or has moved.',
      'files.errorFileTooLarge': 'The file is too large to show in the code view.',
      'files.errorFileUnavailable': 'This file could not be read.',
      'files.viewFiles': 'Files',
      'files.viewTerminal': 'Terminal',
      'files.terminalHint': 'The terminal runs in the current session workspace; switching projects only affects file browsing.',
      'files.terminalLoading': 'Starting terminal…',
      'files.terminalUnavailable': 'The terminal is currently unavailable.',
      'files.mermaidLoading': 'Rendering diagram…',
      'files.mermaidError': 'Mermaid diagram rendering failed.',
      'files.mermaidLabel': 'Mermaid diagram',
      'files.reviewTitle': 'Turn changes',
      'files.reviewLoading': 'Loading changes…',
      'files.reviewError': 'Could not load changes.',
      'files.reviewBinary': 'Binary file; changes cannot be shown.',
      'files.reviewOversized': 'File too large; changes cannot be shown.',
      'files.reviewSelect': 'Choose changed file',
      'files.reviewBack': 'Back to files',
      'files.reviewOld': 'Old',
      'files.reviewNew': 'New',
      'files.reviewWrap': 'Wrap',
      'files.gitDiff': 'Git changes',
      'files.diffLoading': 'Loading Git changes…',
      'files.diffError': 'Could not load Git changes.',
      'files.diffNotRepo': 'The current workspace is not a Git repository.',
      'files.diffTooLarge': 'Git changes are too large to display.',
      'files.diffUnavailable': 'Git changes are unavailable; make sure DSH Forge is enabled.',
      'files.diffEmpty': 'No Git changes.',
      'files.diffTree': 'Changed files',
      'files.diffToggleTree': 'Toggle changed files tree',
    }

    const CSS = `
.dsh-cpa-place {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.dsh-cpa-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dsh-cpa-path {
  min-width: 4em;
  flex: 1 1 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code);
}
.dsh-cpa-path::before { content: "·" / ""; padding: 0 4px; }
.dsh-cpa-badge { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsh-cpa-trailing {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  margin-left: auto;
}
.dsh-cpa-access { color: var(--dsw-alias-label-secondary); font-size: 12px; white-space: nowrap; }
.dsh-cpa-action {
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  padding: 0 2px;
}
.dsh-cpa-action:hover { text-decoration: underline; }
.dsh-cpa-action:disabled { cursor: not-allowed; opacity: 0.4; text-decoration: none; }
.dsh-cpa-icon-action { display: inline-flex; align-items: center; padding: 0 2px; }
.dsh-cpa-icon-action svg { display: block; }
.dsh-cpa-note { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsh-cpa-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: auto;
}
.dsh-cpa-list-item { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dsh-cpa-suppressed-path {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code);
  font-size: 12px;
}
.dsh-cpa-files-picker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  max-width: 260px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code);
}
.dsh-cpa-files-picker:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary);
}
.dsh-cpa-files-picker > svg { flex: 0 0 auto; }
.dsh-cpa-files-select {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  outline: none;
}
.dsh-cpa-files-switch {
  min-width: 0;
  max-width: 240px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code);
  font-size: 12px;
  font-weight: 600;
}
.dsh-cpa-files-switch:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.dsh-cpa-files-status {
  margin: 0;
  padding: 12px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.dsh-cpa-guide-entry {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 56px;
  padding: 14px 20px;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsl-guide-entry-radius, 12px);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  text-align: left;
}
.dsh-cpa-guide-entry:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-cpa-guide-entry:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: -2px;
}
.dsh-cpa-guide-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 26px;
  height: 26px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-cpa-guide-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}
.dsh-cpa-guide-title {
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.4;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dsh-cpa-guide-desc {
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dsh-cpa-ide-root {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(16px, var(--dsh-frame-overlay-top, 16px)) 16px;
}
.dsh-cpa-ide-dialog {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(1500px, 96vw);
  height: min(940px, 92vh);
  overflow: hidden;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code);
}
.dsh-cpa-ide-dialog:focus { outline: none; }
.dsh-cpa-ide-header {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  min-height: 44px;
  padding: 0 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l3);
}
.dsh-cpa-ide-rootpath {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.dsh-cpa-ide-iconbutton {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-cpa-ide-iconbutton:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsh-cpa-ide-iconbutton:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.dsh-cpa-ide-iconbutton:disabled { cursor: not-allowed; opacity: 0.4; }
.dsh-cpa-ide-body {
  display: flex;
  flex: 1;
  min-height: 0;
}
.dsh-cpa-ide-explorer {
  display: flex;
  flex-direction: column;
  flex: none;
  width: 300px;
  min-width: 240px;
  min-height: 0;
  border-left: 1px solid var(--dsw-alias-border-l3);
}
.dsh-cpa-ide-explorer-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 6px;
  font-size: 13px;
  line-height: 20px;
}
.dsh-cpa-ide-main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.dsh-cpa-ide-tabs {
  display: flex;
  align-items: stretch;
  flex: none;
  height: 36px;
  border-bottom: 1px solid var(--dsw-alias-border-l3);
}
.dsh-cpa-ide-tablist {
  display: flex;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
}
.dsh-cpa-ide-tab {
  display: inline-flex;
  align-items: stretch;
  flex: none;
  max-width: 220px;
  border-right: 1px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-secondary);
}
.dsh-cpa-ide-tab-active {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  box-shadow: inset 0 -2px 0 var(--dsw-alias-state-business-primary);
}
.dsh-cpa-ide-tab-preview .dsh-cpa-ide-tab-main { font-style: italic; }
.dsh-cpa-ide-tab-main {
  min-width: 0;
  padding: 0 8px 0 12px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
.dsh-cpa-ide-tab-main:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: -2px;
}
.dsh-cpa-ide-tab-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  padding: 0 6px 0 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.dsh-cpa-ide-tab-close:hover { color: var(--dsw-alias-label-primary); }
.dsh-cpa-ide-tabtools {
  display: flex;
  align-items: center;
  flex: none;
  padding: 0 6px;
}
.dsh-cpa-ide-tool {
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  padding: 3px 6px;
  white-space: nowrap;
}
.dsh-cpa-ide-tool:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsh-cpa-ide-tool-active { color: var(--dsw-alias-state-business-primary); }
.dsh-cpa-ide-filebar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  min-height: 30px;
  padding: 0 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}
.dsh-cpa-ide-filepath {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-cpa-ide-editor {
  flex: 1;
  min-height: 0;
  overflow: auto;
  position: relative;
}
.dsh-cpa-ide-code {
  padding: 8px 0;
  font-size: 12.5px;
  line-height: 20px;
  font-family: var(--ds-font-family-code);
}
.dsh-cpa-ide-line {
  display: flex;
  min-width: max-content;
}
.dsh-cpa-ide-ln {
  flex: none;
  width: 52px;
  padding: 0 10px 0 6px;
  box-sizing: border-box;
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
  user-select: none;
  font-variant-numeric: tabular-nums;
  position: sticky;
  left: 0;
  z-index: 1;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-cpa-ide-text {
  flex: 1;
  min-width: 0;
  padding-right: 16px;
  white-space: pre;
}
.dsh-cpa-ide-code-wrap .dsh-cpa-ide-line { min-width: 0; }
.dsh-cpa-ide-code-wrap .dsh-cpa-ide-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dsh-cpa-tok-comment { color: var(--dsw-alias-label-tertiary); font-style: italic; }
.dsh-cpa-tok-string { color: var(--dsw-alias-state-success-primary); }
.dsh-cpa-tok-number,
.dsh-cpa-tok-literal { color: var(--dsw-alias-state-warn-primary); }
.dsh-cpa-tok-keyword { color: var(--dsw-alias-state-business-primary); }
.dsh-cpa-tok-function { color: var(--dsw-alias-state-done-primary, var(--dsw-alias-state-business-primary)); }
.dsh-cpa-tok-tag { color: var(--dsw-alias-state-business-primary); }
.dsh-cpa-tok-attribute { color: var(--dsw-alias-state-warn-primary); }
.dsh-cpa-tok-property { color: var(--dsw-alias-label-primary); }
.dsh-cpa-tok-operator,
.dsh-cpa-tok-punctuation { color: var(--dsw-alias-label-secondary); }
.dsh-cpa-ide-markdown { padding: 0; }
.dsh-cpa-md {
  box-sizing: border-box;
  max-width: 980px;
  margin: 0 auto;
  padding: 18px 24px 28px;
  color: var(--dsw-alias-label-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.dsh-cpa-md h1,
.dsh-cpa-md h2 {
  padding-bottom: 6px;
  border-bottom: 1px solid var(--dsw-alias-border-l3);
}
.dsh-cpa-md h1 { margin: 0 0 16px; font-size: 26px; line-height: 1.25; font-weight: 600; }
.dsh-cpa-md h2 { margin: 24px 0 12px; font-size: 20px; line-height: 1.3; font-weight: 600; }
.dsh-cpa-md h3 { margin: 20px 0 10px; font-size: 17px; font-weight: 600; }
.dsh-cpa-md h4,
.dsh-cpa-md h5,
.dsh-cpa-md h6 { margin: 16px 0 8px; font-size: 14px; font-weight: 600; }
.dsh-cpa-md p { margin: 0 0 12px; white-space: pre-wrap; }
.dsh-cpa-md a { color: var(--dsw-alias-state-business-primary); text-decoration: none; }
.dsh-cpa-md a:hover { text-decoration: underline; }
.dsh-cpa-md code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--dsw-alias-markdown-inline-code, var(--dsw-alias-bg-layer-2));
  font-family: var(--ds-font-family-code);
  font-size: 0.9em;
}
.dsh-cpa-md-pre {
  margin: 0 0 14px;
  padding: 12px 14px;
  overflow: auto;
  border-radius: 6px;
  background: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-layer-2));
  font-size: 12.5px;
  line-height: 20px;
}
.dsh-cpa-md-pre code { padding: 0; background: transparent; white-space: pre; }
.dsh-cpa-md blockquote {
  margin: 0 0 12px;
  padding: 0 12px;
  color: var(--dsw-alias-label-secondary);
  border-left: 3px solid var(--dsw-alias-border-l3);
}
.dsh-cpa-md ul,
.dsh-cpa-md ol { margin: 0 0 12px; padding-left: 24px; }
.dsh-cpa-md li { margin: 2px 0; }
.dsh-cpa-md hr { margin: 20px 0; border: 0; border-top: 1px solid var(--dsw-alias-border-l3); }
.dsh-cpa-md table {
  margin: 0 0 14px;
  border-collapse: collapse;
  font-family: var(--ds-font-family-code);
  font-size: 12.5px;
}
.dsh-cpa-md th,
.dsh-cpa-md td { padding: 6px 12px; border: 1px solid var(--dsw-alias-border-l3); text-align: left; }
.dsh-cpa-md th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.dsh-cpa-md img { max-width: 100%; height: auto; border-radius: 4px; }
.dsh-cpa-md del { color: var(--dsw-alias-label-tertiary); }
.dsh-cpa-ide-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 100%;
  padding: 24px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
  text-align: center;
}
.dsh-cpa-ide-empty p { margin: 0; }
.dsh-cpa-ide-error { color: var(--dsw-alias-state-error-primary); }
.dsh-cpa-ide-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}
.dsh-cpa-ide-loadmore {
  margin: 8px 0 16px 52px;
  padding: 4px 10px;
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}
.dsh-cpa-ide-loadmore:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-cpa-ide-code-status,
.dsh-cpa-ide-code-error {
  margin: 8px 0 0 52px;
  padding: 0 12px 0 0;
  font-size: 12px;
}
.dsh-cpa-ide-code-status { color: var(--dsw-alias-label-tertiary); }
.dsh-cpa-ide-code-error { color: var(--dsw-alias-state-error-primary); }
.dsh-cpa-view-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
  padding: 2px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-cpa-view-button {
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 20px;
  padding: 4px 10px;
}
.dsh-cpa-view-button:hover:not([aria-pressed="true"]) {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsh-cpa-view-button[aria-pressed="true"] {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.dsh-cpa-view-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 7px;
}
.dsh-cpa-view-button:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.dsh-cpa-ide-terminal {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.dsh-cpa-terminal-hint {
  flex: none;
  padding: 6px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-tertiary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 12px;
  line-height: 18px;
}
.dsh-cpa-terminal-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.dsh-cpa-terminal-body > * {
  flex: 1;
  min-height: 0;
}
.dsh-cpa-terminal-status {
  padding: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 13px;
}
.dsh-cpa-md-mermaid-block { margin: 0 0 12px; }
.dsh-cpa-mermaid {
  margin: 0 0 12px;
  padding: 12px;
  overflow: auto;
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-cpa-mermaid svg {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}
.dsh-cpa-mermaid-loading { color: var(--dsw-alias-label-tertiary); font-size: 13px; }
.dsh-cpa-mermaid-error { color: var(--dsw-alias-state-error-primary); font-size: 13px; }
.dsh-cpa-ide-diff {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.dsh-cpa-diff-tree {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-height: 0;
  padding: 4px;
  overflow: auto;
}
.dsh-cpa-diff-tree-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 4px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  text-align: left;
}
.dsh-cpa-diff-tree-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-cpa-diff-tree-active { background: var(--dsw-alias-bg-layer-2); }
.dsh-cpa-diff-tree-dirrow { color: var(--dsw-alias-label-secondary); }
.dsh-cpa-diff-tree-chevron {
  flex: none;
  width: 12px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  text-align: center;
}
.dsh-cpa-diff-tree-dirname {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-cpa-diff-tree-dircount {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}
.dsh-cpa-diff-tree-status {
  flex: none;
  width: 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 600;
  text-align: center;
}
.dsh-cpa-diff-tree-added { color: var(--dsw-alias-state-success-primary); }
.dsh-cpa-diff-tree-deleted { color: var(--dsw-alias-state-error-primary); }
.dsh-cpa-diff-tree-modified { color: var(--dsw-alias-label-secondary); }
.dsh-cpa-diff-tree-renamed { color: var(--dsw-alias-state-business-primary); }
.dsh-cpa-diff-tree-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-cpa-diff-tree-counts {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
}
.dsh-cpa-ide-review {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.dsh-cpa-review {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.dsh-cpa-review-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-cpa-review-title {
  flex: 0 1 auto;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-cpa-review-select {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
}
.dsh-cpa-review-status {
  padding: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 13px;
}
.dsh-cpa-review-error { color: var(--dsw-alias-state-error-primary); }
.dsh-cpa-review-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 20px;
}
.dsh-cpa-diff-hunk-header {
  padding: 0 12px;
  border-top: 1px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-bg-layer-1);
  white-space: pre;
}
.dsh-cpa-diff-line {
  display: flex;
  min-width: max-content;
  white-space: pre;
}
.dsh-cpa-diff-num {
  flex: none;
  width: 46px;
  padding: 0 8px;
  border-right: 1px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-tertiary);
  text-align: right;
  user-select: none;
}
.dsh-cpa-diff-marker {
  flex: none;
  width: 18px;
  text-align: center;
  user-select: none;
}
.dsh-cpa-diff-text { flex: 1; padding-right: 16px; }
.dsh-cpa-diff-add { background: var(--dsw-alias-file-diff-added-bg); }
.dsh-cpa-diff-del { background: var(--dsw-alias-file-diff-deleted-bg); }
.dsh-cpa-diff-add .dsh-cpa-diff-num { background: var(--dsw-alias-file-diff-added-gutter); }
.dsh-cpa-diff-del .dsh-cpa-diff-num { background: var(--dsw-alias-file-diff-deleted-gutter); }
.dsh-cpa-diff-split-header {
  display: flex;
  border-bottom: 1px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-tertiary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 11px;
}
.dsh-cpa-diff-split-header .dsh-cpa-diff-split-cell { padding: 2px 12px; }
.dsh-cpa-diff-split-row {
  display: flex;
  min-width: 100%;
  white-space: pre;
}
.dsh-cpa-diff-split-cell {
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
}
.dsh-cpa-diff-split-cell + .dsh-cpa-diff-split-cell {
  border-left: 1px solid var(--dsw-alias-border-l3);
}
.dsh-cpa-diff-split-cell .dsh-cpa-diff-text {
  overflow-x: auto;
}
.dsh-cpa-diff-empty { background: var(--dsw-alias-bg-layer-1); }
.dsh-cpa-review-wrap .dsh-cpa-diff-split-row {
  min-width: 0;
  white-space: pre-wrap;
}
.dsh-cpa-review-wrap .dsh-cpa-diff-split-cell {
  align-items: flex-start;
  overflow: visible;
}
.dsh-cpa-review-wrap .dsh-cpa-diff-split-cell .dsh-cpa-diff-text {
  overflow-x: visible;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.dsh-cpa-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.dsh-cpa-root {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
}
.dsh-cpa-mask {
  position: absolute;
  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
  backdrop-filter: var(--dsw-mask-blur);
  pointer-events: none;
}
.dsh-cpa-mask::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-mask-1);
}
.dsh-cpa-dialog {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(420px, 100%);
  max-height: 100%;
  padding: 22px 24px;
  overflow: hidden;
  border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
}
.dsh-cpa-dialog:focus { outline: none; }
.dsh-cpa-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
.dsh-cpa-desc { margin: 0; font-size: 14px; line-height: 22px; }
.dsh-cpa-error { margin: 0; color: var(--dsw-alias-state-error-primary); font-size: 13px; line-height: 20px; }
.dsh-cpa-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.dsh-cpa-btn {
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  padding: 6px 14px;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsw-alias-border-l3);
}
.dsh-cpa-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-cpa-btn:disabled { cursor: not-allowed; opacity: 0.4; }
.dsh-cpa-primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
  box-shadow: none;
}
.dsh-cpa-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
`

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        get() { return value },
        set(next) {
          value = next
          for (const listener of Array.from(listeners)) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    function useStore(store, selector) {
      const [, forceRender] = React.useState(0)
      React.useEffect(() => store.subscribe(() => forceRender((count) => count + 1)), [store])
      const value = selector ? selector(store.get()) : store.get()
      return value
    }

    function detectPlatform(value) {
      if (typeof value !== 'string') return 'posix'
      return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') ? 'win32' : 'posix'
    }

    function normalizeAbsolute(input) {
      if (typeof input !== 'string' || input.length === 0) return input
      if (detectPlatform(input) === 'posix') {
        if (!input.startsWith('/')) return input
        const segments = []
        for (const segment of input.split('/')) {
          if (segment === '' || segment === '.') continue
          if (segment === '..') {
            if (segments.length > 0) segments.pop()
            continue
          }
          segments.push(segment)
        }
        return '/' + segments.join('/')
      }
      const value = input.replace(/\//g, '\\')
      let prefix
      let rest
      const drive = /^([A-Za-z]):\\/.exec(value)
      if (drive) {
        prefix = drive[1].toUpperCase() + ':\\'
        rest = value.slice(3)
      } else if (value.startsWith('\\\\')) {
        const parts = value.slice(2).split('\\')
        const server = parts.shift() ?? ''
        const share = parts.shift() ?? ''
        if (server === '' || share === '') return input
        prefix = '\\\\' + server + '\\' + share + '\\'
        rest = parts.join('\\')
      } else {
        return input
      }
      const segments = []
      for (const segment of rest.split('\\')) {
        if (segment === '' || segment === '.') continue
        if (segment === '..') {
          if (segments.length > 0) segments.pop()
          continue
        }
        segments.push(segment)
      }
      return prefix + segments.join('\\')
    }

    function parentOf(input) {
      const value = normalizeAbsolute(input)
      if (typeof value !== 'string' || value.length === 0) return value
      if (detectPlatform(value) === 'posix') {
        if (value === '/') return '/'
        const index = value.lastIndexOf('/')
        return index <= 0 ? '/' : value.slice(0, index)
      }
      if (/^[A-Za-z]:\\$/.test(value)) return value
      if (value.startsWith('\\\\')) {
        const match = /^(\\\\[^\\]+\\[^\\]+\\)(.*)$/.exec(value)
        if (match && match[2] === '') return value
      }
      const index = value.lastIndexOf('\\')
      if (index < 0) return value
      const parent = value.slice(0, index)
      if (/^[A-Za-z]:$/.test(parent)) return parent + '\\'
      if (parent === '') return value
      return parent
    }

    function pathKey(input, platform) {
      const normalized = normalizeAbsolute(input)
      const resolved = platform ?? detectPlatform(normalized)
      return resolved === 'win32' ? normalized.toLowerCase() : normalized
    }

    function isWithin(root, target, platform) {
      const rootNorm = normalizeAbsolute(root)
      const targetNorm = normalizeAbsolute(target)
      if (typeof rootNorm !== 'string' || typeof targetNorm !== 'string') return false
      if (rootNorm.length === 0 || targetNorm.length === 0) return false
      const resolved = platform ?? detectPlatform(rootNorm)
      const sep = resolved === 'win32' ? '\\' : '/'
      const r = pathKey(rootNorm, resolved)
      const t = pathKey(targetNorm, resolved)
      const prefix = r.endsWith(sep) ? r : r + sep
      return t === r || t.startsWith(prefix)
    }

    function joinChild(directory, name) {
      const sep = detectPlatform(directory) === 'win32' ? '\\' : '/'
      const base = normalizeAbsolute(directory)
      return normalizeAbsolute(base.endsWith(sep) ? base + name : base + sep + name)
    }

    function baseName(input) {
      const value = normalizeAbsolute(input)
      if (typeof value !== 'string' || value.length === 0) return ''
      const sep = detectPlatform(value) === 'win32' ? '\\' : '/'
      const trimmed = value.length > 1 && value.endsWith(sep) ? value.slice(0, -1) : value
      const index = trimmed.lastIndexOf(sep)
      return index >= 0 ? trimmed.slice(index + 1) : trimmed
    }

    function abbreviatePath(input, home) {
      const normalized = normalizeAbsolute(input)
      if (typeof normalized !== 'string' || normalized.length === 0) return ''
      if (typeof home !== 'string' || home.length === 0) return normalized
      const homeNorm = normalizeAbsolute(home)
      if (!isWithin(homeNorm, normalized)) return normalized
      const rest = normalized.slice(homeNorm.length)
      return rest === '' ? '~' : '~' + rest
    }

    function matchWorkspace(input, workspaces, currentWorkspaceId, platform) {
      if (!Array.isArray(workspaces)) return undefined
      const resolved = platform ?? detectPlatform(input)
      let best
      let bestLength = -1
      for (const workspace of workspaces) {
        if (!workspace || workspace.workspaceId === currentWorkspaceId) continue
        if (typeof workspace.path !== 'string') continue
        if (!isWithin(workspace.path, input, resolved)) continue
        const length = pathKey(workspace.path, resolved).length
        if (length > bestLength) {
          best = workspace
          bestLength = length
        }
      }
      return best
    }

    function abortError() {
      const error = new Error('aborted')
      error.name = 'AbortError'
      return error
    }

    function splitByWorkspace(accesses, workspaces, currentWorkspaceId) {
      const registered = []
      const registeredByKey = new Map()
      const pending = []
      const entries = Array.isArray(accesses) ? accesses : []
      for (const entry of entries) {
        if (!entry || typeof entry.path !== 'string') continue
        const access = entry.access === 'write' ? 'write' : entry.access === 'read' ? 'read' : null
        if (access === null) continue
        const path = normalizeAbsolute(entry.path)
        if (typeof path !== 'string' || path.length === 0 || !isAbsolute(path)) continue
        const workspace = matchWorkspace(path, workspaces, currentWorkspaceId)
        if (workspace) {
          let item = registeredByKey.get(workspace.workspaceId)
          if (!item) {
            item = {
              workspaceId: workspace.workspaceId,
              title: workspace.title,
              root: normalizeAbsolute(workspace.path),
              access,
            }
            registeredByKey.set(workspace.workspaceId, item)
            registered.push(item)
          } else if (access === 'write') {
            item.access = 'write'
          }
        } else {
          pending.push({ path, access })
        }
      }
      return { registered, pending }
    }

    function isAbsolute(value) {
      if (typeof value !== 'string' || value.length === 0) return false
      return detectPlatform(value) === 'win32'
        ? /^([A-Za-z]:\\|\\\\)/.test(value)
        : value.startsWith('/')
    }

    async function mapLimit(items, limit, fn, signal) {
      if (signal && signal.aborted) throw abortError()
      const results = new Array(items.length)
      let next = 0
      const size = Math.min(Math.max(1, limit), items.length)
      const workers = []
      for (let worker = 0; worker < size; worker += 1) {
        workers.push((async () => {
          for (;;) {
            if (signal && signal.aborted) throw abortError()
            const index = next
            next += 1
            if (index >= items.length) return
            results[index] = await fn(items[index], index)
          }
        })())
      }
      await Promise.all(workers)
      return results
    }

    async function discoverGitRoot(startPath, options) {
      const {
        picker,
        files,
        sessionId,
        signal,
        state = { degraded: false },
        depthLimit = MAX_DEPTH,
        excludeRoot,
      } = options
      let candidate = normalizeAbsolute(startPath)
      for (let depth = 0; depth < depthLimit; depth += 1) {
        if (state.degraded) return null
        if (signal && signal.aborted) throw abortError()
        let listed
        try {
          listed = await picker.list(candidate, signal)
        } catch (error) {
          if (error && error.name === 'AbortError') throw error
          listed = { ok: false, error }
        }
        if (signal && signal.aborted) throw abortError()
        if (listed && listed.ok === true) {
          const entries = listed.value && Array.isArray(listed.value.entries) ? listed.value.entries : []
          if (entries.some((entry) => entry && entry.name === '.git')) {
            const found = normalizeAbsolute(listed.value.path || candidate)
            if (typeof excludeRoot === 'string' && pathKey(found) === pathKey(excludeRoot)) return null
            return found
          }
        } else {
          const code = listed && listed.error ? listed.error.code : undefined
          if (code === 'directory-picker/unavailable') {
            state.degraded = true
            return null
          }
          if (code !== 'directory-picker/unreadable') return null
        }
        if (files && typeof files.stat === 'function') {
          if (state.degraded) return null
          if (signal && signal.aborted) throw abortError()
          let statResult
          try {
            statResult = await files.stat(sessionId, joinChild(candidate, '.git'), signal)
          } catch (error) {
            if (error && error.name === 'AbortError') throw error
            statResult = { ok: false }
          }
          if (signal && signal.aborted) throw abortError()
          if (statResult && statResult.ok === true) {
            if (typeof excludeRoot === 'string' && pathKey(candidate) === pathKey(excludeRoot)) return null
            return candidate
          }
        }
        const parent = normalizeAbsolute(parentOf(candidate))
        if (parent === candidate) return null
        candidate = parent
      }
      return null
    }

    async function resolvePending(pending, options) {
      const { picker, files, sessionId, signal, limit = 4, excludeRoot } = options
      const state = { degraded: false }
      const listCache = new Map()
      const statCache = new Map()
      const cachedPicker = {
        list(candidate, requestSignal) {
          const key = pathKey(candidate)
          if (!listCache.has(key)) listCache.set(key, picker.list(candidate, requestSignal))
          return listCache.get(key)
        },
      }
      const cachedFiles = files && typeof files.stat === 'function'
        ? {
            stat(id, target, requestSignal) {
              const key = id + '\0' + pathKey(target)
              if (!statCache.has(key)) statCache.set(key, files.stat(id, target, requestSignal))
              return statCache.get(key)
            },
          }
        : undefined
      const results = await mapLimit(pending, limit, async (entry) => {
        if (state.degraded) return { path: entry.path, access: entry.access, git: null }
        const root = await discoverGitRoot(entry.path, {
          picker: cachedPicker,
          files: cachedFiles,
          sessionId,
          signal,
          state,
          excludeRoot,
        })
        return { path: entry.path, access: entry.access, git: root }
      }, signal)
      if (signal && signal.aborted) throw abortError()
      const gitByKey = new Map()
      const otherByKey = new Map()
      if (state.degraded) {
        for (const entry of pending) {
          const key = pathKey(entry.path)
          if (!otherByKey.has(key)) otherByKey.set(key, entry.path)
        }
        return { degraded: true, git: [], other: Array.from(otherByKey.values()) }
      }
      for (const result of results) {
        if (!result) continue
        if (typeof result.git === 'string') {
          const key = pathKey(result.git)
          const existing = gitByKey.get(key)
          if (existing) {
            if (result.access === 'write') existing.access = 'write'
          } else {
            gitByKey.set(key, {
              root: normalizeAbsolute(result.git),
              name: baseName(result.git),
              access: result.access,
            })
          }
        } else {
          const key = pathKey(result.path)
          if (!otherByKey.has(key)) otherByKey.set(key, result.path)
        }
      }
      return { degraded: false, git: Array.from(gitByKey.values()), other: Array.from(otherByKey.values()) }
    }

    function browserStorage() {
      try {
        return typeof localStorage !== 'undefined' ? localStorage : null
      } catch {
        return null
      }
    }

    function readPrompted(storage) {
      if (!storage || typeof storage.getItem !== 'function') return []
      try {
        const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]')
        return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
      } catch {
        return []
      }
    }

    function writePrompted(storage, list) {
      if (!storage || typeof storage.setItem !== 'function') return
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-MAX_PROMPTS)))
      } catch {
        // Storage failures only lose the browser-local reminder history.
      }
    }

    function rememberPrompt(storage, key) {
      const next = readPrompted(storage).filter((item) => item !== key)
      next.push(key)
      writePrompted(storage, next)
    }

    function normalizeSuppressed(value) {
      if (!Array.isArray(value)) return []
      const seen = new Set()
      const entries = []
      for (const item of value) {
        if (typeof item !== 'string' || item.trim() === '') continue
        const normalized = normalizeAbsolute(item)
        const key = pathKey(normalized)
        if (seen.has(key)) continue
        seen.add(key)
        entries.push(normalized)
      }
      return entries.slice(-MAX_SUPPRESSED)
    }

    function createSuppressionManager(options = {}) {
      let form = options.form ?? null
      const initial = form && typeof form.getSnapshot === 'function' ? form.getSnapshot() : undefined
      const store = createStore({
        available: form !== null && initial !== undefined && initial.status !== 'unavailable',
        status: form !== null && initial !== undefined ? initial.status : 'unavailable',
        writable: form !== null && initial !== undefined && initial.writable === true,
        overlayAvailable: options.overlayAvailable === true,
        entries: form !== null && initial !== undefined
          ? normalizeSuppressed(initial.value && typeof initial.value === 'object' ? initial.value.suppressed : undefined)
          : [],
        manageOpen: false,
        busy: false,
        error: null,
      })
      let disposed = false
      let writeTail = Promise.resolve(true)

      function sync() {
        if (disposed || form === null || typeof form.getSnapshot !== 'function') return
        const snapshot = form.getSnapshot()
        const status = snapshot && typeof snapshot.status === 'string' ? snapshot.status : 'unavailable'
        const current = store.get()
        const entries = status === 'ready'
          ? normalizeSuppressed(snapshot.value && typeof snapshot.value === 'object' ? snapshot.value.suppressed : undefined)
          : current.entries
        store.set({
          ...current,
          available: status !== 'unavailable',
          status,
          writable: snapshot.writable === true,
          entries,
        })
      }

      let unsubscribe = () => {}
      if (form !== null && typeof form.subscribe === 'function') {
        unsubscribe = form.subscribe(sync)
      }

      function setForm(nextForm) {
        if (disposed) return
        const normalized = nextForm && typeof nextForm.getSnapshot === 'function' ? nextForm : null
        if (normalized === form) return
        unsubscribe()
        form = normalized
        unsubscribe = form !== null && typeof form.subscribe === 'function'
          ? form.subscribe(sync)
          : () => {}
        if (form === null) {
          store.set({ ...store.get(), available: false, status: 'unavailable', writable: false })
          return
        }
        sync()
      }

      function clearForm(expected) {
        if (expected !== undefined && form !== expected) return
        setForm(null)
      }

      function isLoading() {
        return form !== null && store.get().status === 'loading'
      }

      function canEdit() {
        const state = store.get()
        return form !== null && state.available === true && state.status === 'ready'
          && state.writable === true && state.busy !== true
      }

      function isSuppressed(root) {
        if (typeof root !== 'string' || root === '') return false
        const key = pathKey(root)
        return store.get().entries.some((entry) => pathKey(entry) === key)
      }

      function blocksPrompt(root) {
        if (form === null) return false
        const state = store.get()
        if (state.status === 'loading') return true
        return isSuppressed(root)
      }

      function updateEntries(mutator) {
        if (form === null || typeof form.set !== 'function') return Promise.resolve(false)
        const run = writeTail.then(async () => {
          if (disposed) return false
          const snapshot = form.getSnapshot()
          if (!snapshot || snapshot.status !== 'ready' || snapshot.writable !== true) {
            store.set({ ...store.get(), error: 'error.suppressFailed' })
            return false
          }
          const current = normalizeSuppressed(
            snapshot.value && typeof snapshot.value === 'object' ? snapshot.value.suppressed : undefined,
          )
          const next = normalizeSuppressed(mutator(current))
          if (next.length === current.length && next.every((entry, index) => entry === current[index])) {
            if (store.get().error !== null) store.set({ ...store.get(), error: null })
            return true
          }
          store.set({ ...store.get(), busy: true, error: null })
          let ok = false
          try {
            ok = (await form.set('suppressed', next)) === true
          } catch {
            ok = false
          }
          if (!disposed) {
            sync()
            const latest = store.get()
            store.set({
              ...latest,
              busy: false,
              error: ok ? null : 'error.suppressFailed',
              manageOpen: !ok && latest.overlayAvailable && latest.available && latest.status === 'ready'
                ? true
                : latest.manageOpen,
            })
          }
          return ok
        })
        const settled = run.catch(() => false)
        writeTail = settled
        return settled
      }

      function suppress(root) {
        if (typeof root !== 'string' || root.trim() === '') return Promise.resolve(false)
        const normalized = normalizeAbsolute(root)
        return updateEntries((entries) => {
          const key = pathKey(normalized)
          if (entries.some((entry) => pathKey(entry) === key)) return entries
          return entries.concat(normalized)
        })
      }

      function unsuppress(root) {
        if (typeof root !== 'string') return Promise.resolve(false)
        const key = pathKey(root)
        return updateEntries((entries) => entries.filter((entry) => pathKey(entry) !== key))
      }

      function setOverlayAvailable(value) {
        if (disposed) return
        const next = value === true
        if (store.get().overlayAvailable === next) return
        store.set({ ...store.get(), overlayAvailable: next })
      }

      function openManage() {
        if (disposed) return
        const state = store.get()
        if (!state.overlayAvailable || state.available !== true || state.status !== 'ready'
          || state.writable !== true || state.busy) return
        store.set({ ...state, manageOpen: true, error: null })
      }

      function closeManage() {
        if (disposed) return
        const state = store.get()
        if (state.busy) return
        store.set({ ...state, manageOpen: false })
      }

      function dispose() {
        if (disposed) return
        disposed = true
        unsubscribe()
      }

      return {
        store,
        suppress,
        unsuppress,
        isSuppressed,
        blocksPrompt,
        canEdit,
        setForm,
        clearForm,
        isLoading,
        setOverlayAvailable,
        openManage,
        closeManage,
        dispose,
      }
    }

    function treePath(value) {
      if (typeof value !== 'string') return ''
      let normalized = value.replace(/\\/g, '/')
      if (normalized.length > 1) normalized = normalized.replace(/\/+$/, '')
      return normalized
    }

    function childTreePath(root, name) {
      return root.endsWith('/') ? root + name : root + '/' + name
    }

    function sessionFileAddress(sessionId, value) {
      const normalized = String(value).replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
      const encode = (segment) => encodeURIComponent(segment).replace(/%3A/gi, ':')
      return 'dsh-resource://file/session/' + encode(sessionId) + '/'
        + normalized.split('/').map(encode).join('/')
    }

    function parseWorkspaceFileAddress(value) {
      if (typeof value !== 'string' || !value.startsWith('dsh-resource://file/')) return null
      const end = value.search(/[?#]/)
      const body = value.slice('dsh-resource://file/'.length, end === -1 ? undefined : end)
      const segments = body.split('/')
      const scope = segments.shift()
      try {
        if (scope === 'session') {
          const id = segments.shift()
          if (id === undefined || id === '' || segments.length === 0) return null
          return {
            scope,
            sessionId: decodeURIComponent(id),
            path: segments.map(decodeURIComponent).join('/'),
          }
        }
        if (scope === 'absolute') {
          if (segments.length === 0) return null
          const unc = segments[0] === '' && segments.length > 1
          const rest = (unc ? segments.slice(1) : segments).map(decodeURIComponent)
          if (rest.length === 0 || rest[0] === '') return null
          return {
            scope,
            path: unc ? '//' + rest.join('/')
              : (/^[A-Za-z]:$/.test(rest[0]) ? rest.join('/') : '/' + rest.join('/')),
          }
        }
        return null
      } catch {
        return null
      }
    }

    function parseChangeReviewAddress(value) {
      if (typeof value !== 'string') return null
      const end = value.search(/[?#]/)
      const address = end === -1 ? value : value.slice(0, end)
      const prefix = 'dsh-resource://changes-review/session/'
      if (!address.startsWith(prefix)) return null
      const parts = address.slice(prefix.length).split('/')
      if (parts.length !== 3) return null
      const [session, seqText, turnText] = parts
      if (session === '' || !/^\d+$/u.test(seqText) || !/^[1-9]\d*$/u.test(turnText)) return null
      try {
        return {
          sessionId: decodeURIComponent(session),
          seq: Number(seqText),
          turn: Number(turnText),
        }
      } catch {
        return null
      }
    }

    function isWorkspaceFilesPrefix(event) {
      if (!event || event.defaultPrevented === true || event.isComposing === true) return false
      if (event.repeat === true) return false
      if (!(event.metaKey === true || event.ctrlKey === true)) return false
      if (event.altKey === true) return false
      if (event.code === 'KeyB' && event.shiftKey !== true) return true
      return event.shiftKey === true && (event.code === 'KeyE' || event.code === 'KeyX')
    }

    function isWorkspaceFilesCommand(event) {
      if (!event || event.defaultPrevented === true || event.isComposing === true) return false
      if (event.code !== 'KeyP') return false
      return event.altKey !== true
    }

    function workspaceTreeFileClick(event) {
      if (!event || event.defaultPrevented === true) return null
      if (event.button !== undefined && event.button !== 0) return null
      const target = event.target
      if (!target || typeof target.closest !== 'function') return null
      try {
        if (target.closest('.dsh-cpa-ide-root') !== null) return null
        const row = target.closest('[data-files-entry="file"][data-files-path]')
        if (row === null || row === undefined) return null
        const navigator = row.closest('[data-files-navigator]')
        if (navigator === null || navigator === undefined) return null
        const path = typeof row.getAttribute === 'function' ? row.getAttribute('data-files-path') : null
        if (typeof path !== 'string' || path === '') return null
        const root = typeof navigator.getAttribute === 'function' ? navigator.getAttribute('data-files-root') : null
        return { path, root: typeof root === 'string' ? root : '' }
      } catch {
        return null
      }
    }

    function isTerminalNewShortcut(event) {
      if (!event || event.defaultPrevented === true || event.isComposing === true) return false
      if (event.repeat === true) return false
      if (event.code !== 'Backquote') return false
      if (event.ctrlKey !== true) return false
      return event.metaKey !== true && event.altKey !== true && event.shiftKey !== true
    }

    function modalTerminalContentId(sessionId) {
      return MODAL_TERMINAL_KEY + ':' + String(sessionId)
    }

    function isTerminalKeyTarget(target) {
      if (!target || typeof target !== 'object' || typeof target.closest !== 'function') return false
      try {
        return target.closest('[data-cpa-terminal], [data-sidebar-terminal], .xterm') !== null
      } catch {
        return false
      }
    }

    function createModalTerminalCoordinator(deps = {}) {
      const key = MODAL_TERMINAL_KEY
      const subscribers = new Set()
      const themeSubscribers = new Set()
      let snapshot = {
        sessionId: null, key, contentId: null, model: null, available: false, phase: 'idle', error: null,
      }
      let themeSnapshot = FALLBACK_THEME
      let service = null
      let wrapperEntry = null
      let listenerStops = []
      let listenersAttached = false
      let sidebarTabsCache = []
      let activeSessionId = null
      let disposed = false

      const safe = (fn) => {
        try { return typeof fn === 'function' ? fn() : undefined } catch { return undefined }
      }
      const readTheme = () => {
        const theme = safe(deps.getTheme)
        try {
          const value = theme && typeof theme.getTheme === 'function' ? theme.getTheme() : null
          return value && typeof value === 'object' ? value : FALLBACK_THEME
        } catch {
          return FALLBACK_THEME
        }
      }
      const setTheme = (next) => {
        themeSnapshot = next || FALLBACK_THEME
        for (const listener of Array.from(themeSubscribers)) {
          try { listener() } catch {}
        }
      }
      const themeStore = {
        get() { return themeSnapshot },
        getSnapshot() { return themeSnapshot },
        subscribe(listener) {
          themeSubscribers.add(listener)
          return () => { themeSubscribers.delete(listener) }
        },
      }
      const readComponent = () => {
        const value = safe(deps.getTerminalComponent)
        return value || null
      }
      const readSidebarTabs = () => {
        const right = safe(deps.getSidebarRight)
        if (!right || !right.openTabs || typeof right.openTabs.getSnapshot !== 'function') return null
        try {
          const tabs = right.openTabs.getSnapshot()
          if (!Array.isArray(tabs)) return null
          const result = []
          for (const tab of tabs) {
            if (!tab || typeof tab !== 'object' || tab.kind !== 'terminal') continue
            if (typeof tab.sessionId !== 'string' || typeof tab.contentId !== 'string') continue
            const tabId = typeof tab.tabId === 'string' ? tab.tabId : (typeof tab.id === 'string' ? tab.id : null)
            if (tabId === null) continue
            result.push({ sessionId: tab.sessionId, tabId, contentId: tab.contentId, kind: 'terminal' })
          }
          return result
        } catch {
          return null
        }
      }
      const currentService = () => service || safe(deps.getWebTerminals) || null
      const availability = () => {
        const svc = currentService()
        const component = readComponent()
        const readable = readSidebarTabs() !== null
        return { svc, component, readable, available: Boolean(svc && readable && component) }
      }
      const emit = (patch) => {
        snapshot = { ...snapshot, ...patch, key }
        for (const listener of Array.from(subscribers)) {
          try { listener() } catch {}
        }
      }
      const store = {
        get() { return snapshot },
        getSnapshot() { return snapshot },
        subscribe(listener) {
          subscribers.add(listener)
          return () => { subscribers.delete(listener) }
        },
      }
      const closeModelWith = (svc) => {
        const model = snapshot.model
        const sessionId = snapshot.sessionId
        const contentId = snapshot.contentId
        if (model === null || svc === null || typeof svc.close !== 'function'
          || sessionId === null || contentId === null) return
        try { svc.close(sessionId, key, contentId) } catch {}
      }
      const updateRetention = () => {
        const svc = currentService()
        if (!svc || typeof svc.retainTabs !== 'function') return
        const tabs = readSidebarTabs()
        if (tabs === null) return
        sidebarTabsCache = tabs
        try { svc.retainTabs(tabs) } catch {}
      }
      const installWrapper = (svc) => {
        if (!svc || typeof svc.retainTabs !== 'function' || wrapperEntry !== null) return
        const original = svc.retainTabs
        const wrapper = function retainTabsWrapper(tabs) {
          const list = Array.isArray(tabs) ? tabs : []
          const snap = snapshot
          if (snap.model !== null && snap.sessionId !== null && snap.contentId !== null) {
            const exists = list.some((item) => item && item.sessionId === snap.sessionId
              && item.tabId === key && item.contentId === snap.contentId)
            const next = exists ? list : [...list, {
              sessionId: snap.sessionId, tabId: key, contentId: snap.contentId, kind: 'terminal',
            }]
            return original.call(svc, next)
          }
          return original.call(svc, list)
        }
        try {
          svc.retainTabs = wrapper
          wrapperEntry = { service: svc, original, wrapper }
        } catch {}
      }
      const restoreWrapper = () => {
        if (wrapperEntry === null) return
        const entry = wrapperEntry
        wrapperEntry = null
        if (entry.service && entry.service.retainTabs === entry.wrapper) {
          try { entry.service.retainTabs = entry.original } catch {}
        }
      }
      const detachListeners = () => {
        if (!listenersAttached) return
        listenersAttached = false
        const stops = listenerStops
        listenerStops = []
        for (const stop of stops) {
          try { stop() } catch {}
        }
      }
      const refreshAvailability = () => {
        if (disposed) return
        const check = availability()
        if (!check.available) {
          const hadModel = snapshot.model !== null
          const oldService = check.svc
          const oldSession = snapshot.sessionId
          const oldContent = snapshot.contentId
          if (hadModel && oldService && typeof oldService.close === 'function'
            && oldSession !== null && oldContent !== null) {
            try { oldService.close(oldSession, key, oldContent) } catch {}
          }
          emit({
            available: false,
            model: null,
            sessionId: activeSessionId,
            contentId: activeSessionId !== null ? modalTerminalContentId(activeSessionId) : null,
            phase: activeSessionId !== null ? 'unavailable' : 'idle',
            error: null,
          })
          if (hadModel) updateRetention()
          return
        }
        if (activeSessionId !== null && (snapshot.model === null || snapshot.sessionId !== activeSessionId)) {
          ensure(activeSessionId)
          return
        }
        emit({
          available: true,
          phase: snapshot.model !== null ? 'ready' : 'idle',
          sessionId: snapshot.model !== null ? snapshot.sessionId : activeSessionId,
          contentId: snapshot.model !== null ? snapshot.contentId
            : (activeSessionId !== null ? modalTerminalContentId(activeSessionId) : null),
        })
      }
      const attachListeners = () => {
        if (listenersAttached || disposed) return
        listenersAttached = true
        const stops = []
        setTheme(readTheme())
        if (typeof deps.subscribeTerminalSlot === 'function') {
          try {
            const stop = deps.subscribeTerminalSlot(() => { if (!disposed) refreshAvailability() })
            if (typeof stop === 'function') stops.push(stop)
          } catch {}
        }
        if (typeof deps.subscribeTheme === 'function') {
          try {
            const stop = deps.subscribeTheme(() => { if (!disposed) setTheme(readTheme()) })
            if (typeof stop === 'function') stops.push(stop)
          } catch {}
        }
        listenerStops = stops
      }
      const ensure = (sessionId) => {
        if (disposed) return null
        if (typeof sessionId !== 'string' || sessionId === '') return null
        const check = availability()
        if (!check.available) {
          emit({
            available: false,
            sessionId,
            contentId: modalTerminalContentId(sessionId),
            model: null,
            phase: 'unavailable',
            error: 'unavailable',
          })
          return null
        }
        if (snapshot.model !== null && snapshot.sessionId === sessionId) {
          emit({ available: true, phase: 'ready', error: null })
          return snapshot.model
        }
        if (snapshot.model !== null) {
          const oldService = currentService()
          closeModelWith(oldService)
          emit({ model: null, phase: 'creating', available: true, error: null })
          updateRetention()
        }
        const contentId = modalTerminalContentId(sessionId)
        emit({ available: true, sessionId, contentId, model: null, phase: 'creating', error: null })
        try {
          const model = check.svc.view(sessionId, key, contentId)
          if (!model) throw new Error('terminal view unavailable')
          if (disposed) {
            if (typeof check.svc.close === 'function') {
              try { check.svc.close(sessionId, key, contentId) } catch {}
            }
            return null
          }
          emit({ model, phase: 'ready', available: true, error: null })
          updateRetention()
          return model
        } catch {
          emit({ model: null, phase: 'unavailable', available: false, error: 'unavailable' })
          return null
        }
      }
      const close = () => {
        const svc = currentService()
        const hadModel = snapshot.model !== null
        closeModelWith(svc)
        const available = availability().available
        emit({
          model: null,
          available,
          sessionId: activeSessionId,
          contentId: activeSessionId !== null ? modalTerminalContentId(activeSessionId) : null,
          phase: activeSessionId !== null ? (available ? 'idle' : 'unavailable') : 'idle',
          error: null,
        })
        if (hadModel) updateRetention()
      }
      const restart = () => {
        const sessionId = snapshot.sessionId !== null ? snapshot.sessionId : activeSessionId
        if (sessionId === null) return null
        close()
        return ensure(sessionId)
      }
      const setActive = (sessionId) => {
        if (disposed) return
        activeSessionId = typeof sessionId === 'string' && sessionId !== '' ? sessionId : null
        const check = availability()
        if (activeSessionId !== null) {
          if (check.available) {
            ensure(activeSessionId)
            return
          }
          if (snapshot.model !== null) close()
          emit({
            available: false,
            sessionId: activeSessionId,
            contentId: modalTerminalContentId(activeSessionId),
            model: null,
            phase: 'unavailable',
            error: null,
          })
          return
        }
        emit({
          available: check.available,
          phase: snapshot.model !== null ? 'ready' : 'idle',
          ...(snapshot.model === null ? { sessionId: null, contentId: null } : {}),
        })
      }
      const cleanupService = () => {
        const oldService = service
        const model = snapshot.model
        const oldSession = snapshot.sessionId
        const oldContent = snapshot.contentId
        emit({
          available: false,
          model: null,
          sessionId: activeSessionId,
          contentId: activeSessionId !== null ? modalTerminalContentId(activeSessionId) : null,
          phase: activeSessionId !== null ? 'unavailable' : 'idle',
          error: null,
        })
        if (oldService && model !== null && oldSession !== null && oldContent !== null
          && typeof oldService.close === 'function') {
          try { oldService.close(oldSession, key, oldContent) } catch {}
        }
        restoreWrapper()
        detachListeners()
        if (oldService && typeof oldService.retainTabs === 'function') {
          const tabs = readSidebarTabs()
          if (tabs !== null) sidebarTabsCache = tabs
          try { oldService.retainTabs(sidebarTabsCache) } catch {}
        }
        service = null
      }
      const bindWebTerminals = (next) => {
        if (disposed) return () => {}
        const target = next || null
        if (service !== null && service !== target) cleanupService()
        if (target === null) {
          if (service === null) refreshAvailability()
          return () => {}
        }
        if (service === target) {
          attachListeners()
          refreshAvailability()
          return () => {
            if (service === target) cleanupService()
          }
        }
        service = target
        installWrapper(target)
        attachListeners()
        refreshAvailability()
        let released = false
        return () => {
          if (released) return
          released = true
          if (service === target) cleanupService()
        }
      }
      const dispose = () => {
        if (disposed) return
        activeSessionId = null
        cleanupService()
        disposed = true
        snapshot = {
          sessionId: null, key, contentId: null, model: null, available: false, phase: 'idle', error: null,
        }
        for (const listener of Array.from(subscribers)) {
          try { listener() } catch {}
        }
        subscribers.clear()
        themeSubscribers.clear()
      }
      const localeT = () => {
        const bound = safe(deps.bindLocale)
        return typeof bound === 'function' ? bound : (value) => value
      }

      return {
        store,
        themeStore,
        ensure,
        restart,
        close,
        snapshot: () => snapshot,
        updateRetention,
        setActive,
        bindWebTerminals,
        getTerminalComponent: readComponent,
        localeT,
        dispose,
      }
    }

    function collectShortcutTargets(root) {
      const start = root !== undefined
        ? root
        : (typeof window !== 'undefined' && typeof window.addEventListener === 'function'
          ? window
          : (typeof document !== 'undefined' ? document : null))
      const targets = []
      const seen = new Set()
      const visit = (target) => {
        if (!target || seen.has(target)) return
        seen.add(target)
        try {
          if (typeof target.addEventListener === 'function') targets.push(target)
        } catch {
          return
        }
        try {
          if (target.parent && target.parent !== target) visit(target.parent)
        } catch {
          // Cross-origin parent access is not available.
        }
        try {
          const frames = target.frames
          if (frames) {
            for (let i = 0; i < frames.length; i++) {
              try {
                visit(frames[i])
              } catch {
                // Skip frames whose globals are not accessible.
              }
            }
          }
        } catch {
          // Cross-origin frames are not walkable.
        }
      }
      visit(start)
      return targets
    }

    function projectFilesFromSnapshot(snapshot) {
      const projects = []
      const seen = new Set()
      if (!snapshot || typeof snapshot !== 'object') return projects
      const add = (value, fallbackName) => {
        if (!value || typeof value.root !== 'string') return
        const root = treePath(value.root)
        if (root === '' || seen.has(root)) return
        seen.add(root)
        const name = typeof value.name === 'string' && value.name !== ''
          ? value.name
          : (typeof value.title === 'string' && value.title !== ''
            ? value.title
            : (fallbackName || baseName(root)))
        projects.push({ root, name })
      }
      for (const item of snapshot.registered || []) add(item, item && item.title)
      for (const item of snapshot.git || []) add(item, item && item.name)
      return projects
    }

    function projectFilesTabKey(sessionId, tabId) {
      return String(sessionId) + '\0' + String(tabId)
    }

    function remoteSchemaStub() {
      const schema = {
        parse(value) { return value },
        optional() { return schema },
        nonoptional() { return schema },
      }
      return schema
    }

    function remoteJsonCodec(typeSymbol) {
      return {
        mode: 'strict',
        typeSymbol,
        create: remoteSchemaStub,
        jsonSchema: {},
      }
    }

    function remoteParameter(name) {
      return {
        name,
        wire: name,
        source: 'json',
        codec: remoteJsonCodec('@eomecon/dsh-cross-project-access#crossProjectFiles/list:' + name),
        strictCodec: remoteJsonCodec('@eomecon/dsh-cross-project-access#crossProjectFiles/list:' + name),
      }
    }

    const FILES_REMOTE_CONTRIBUTION = {
      package: '@eomecon/dsh-cross-project-access',
      descriptors: [{
        id: '@eomecon/dsh-cross-project-access#crossProjectFiles/list',
        namespace: 'crossProjectFiles',
        method: 'list',
        service: 'crossProjectFiles',
        invocation: { kind: 'direct' },
        parameters: [
          remoteParameter('sessionId'),
          remoteParameter('root'),
          remoteParameter('dir'),
        ],
        cancellation: { parameter: 'signal' },
        result: remoteJsonCodec('@eomecon/dsh-cross-project-access#crossProjectFiles/list:result'),
      }],
    }

    function createProjectFilesManager(options = {}) {
      const { list, t } = options
      const store = createStore({ tabs: {} })
      const controllers = new Map()
      let disposed = false

      function defaultTab() {
        return {
          root: null,
          title: '',
          entries: [],
          directories: {},
          expanded: [],
          entriesByDir: {},
          generation: 0,
          navigationRevision: null,
          error: null,
        }
      }

      function getTab(sessionId, tabId) {
        const state = store.get()
        return state.tabs[projectFilesTabKey(sessionId, tabId)] ?? defaultTab()
      }

      function mutate(sessionId, tabId, updater) {
        if (disposed) return
        const state = store.get()
        const key = projectFilesTabKey(sessionId, tabId)
        const current = state.tabs[key] ?? defaultTab()
        const next = updater(current)
        if (next === current) return
        store.set({ ...state, tabs: { ...state.tabs, [key]: next } })
      }

      function abortTab(sessionId, tabId) {
        const key = projectFilesTabKey(sessionId, tabId)
        const controller = controllers.get(key)
        if (controller === undefined) return
        controller.abort()
        controllers.delete(key)
      }

      function errorText(error) {
        if (error && error.code === 'cross-project-files/unavailable') {
          return typeof t === 'function' ? t('files.unavailable') : 'Project files are currently unavailable.'
        }
        const message = error && typeof error.message === 'string' ? error.message : ''
        const keys = {
          'cross-project-files: session is unavailable': 'files.unavailable',
          'cross-project-files: path must be absolute': 'files.errorPath',
          'cross-project-files: path is outside the project root': 'files.errorOutside',
          'cross-project-files: root is not an allowed project root': 'files.errorNotAllowed',
          'cross-project-files: directory is unavailable': 'files.errorUnavailable',
          'cross-project-files: path is not a directory': 'files.errorNotDirectory',
          'cross-project-files: directory could not be read': 'files.errorUnavailable',
        }
        const key = keys[message]
        if (key !== undefined) return typeof t === 'function' ? t(key) : key
        return typeof t === 'function' ? t('files.loadFailed') : 'Unable to list this directory.'
      }

      function mapEntries(dirPath, value) {
        const entries = []
        if (!value || !Array.isArray(value.entries)) return entries
        for (const item of value.entries) {
          if (!item || typeof item.name !== 'string' || item.name === '' || item.name.includes('/')) continue
          const kind = item.type === 'directory' ? 'directory' : item.type === 'file' ? 'file' : 'other'
          entries.push({ path: childTreePath(dirPath, item.name), name: item.name, kind })
        }
        return entries
      }

      async function loadDirectory(sessionId, tabId, dirPath, generation, signal, isRoot) {
        if (disposed) return
        mutate(sessionId, tabId, (current) => {
          if (current.generation !== generation) return current
          return { ...current, directories: { ...current.directories, [dirPath]: { loading: true } } }
        })
        const root = getTab(sessionId, tabId).root
        if (root === null || typeof list !== 'function') return
        let result
        try {
          result = await list(sessionId, root, dirPath, signal)
        } catch (error) {
          result = { ok: false, error }
        }
        if (disposed || (signal && signal.aborted)) return
        mutate(sessionId, tabId, (current) => {
          if (current.generation !== generation || current.root !== root) return current
          if (result && result.ok === true && result.value && Array.isArray(result.value.entries)) {
            const entriesByDir = { ...current.entriesByDir, [dirPath]: mapEntries(dirPath, result.value) }
            const directories = {
              ...current.directories,
              [dirPath]: result.value.truncated === true ? { truncated: true } : {},
            }
            return {
              ...current,
              entriesByDir,
              entries: Object.values(entriesByDir).flat(),
              directories,
              error: isRoot ? null : current.error,
            }
          }
          const failure = errorText(result && result.error)
          return {
            ...current,
            directories: { ...current.directories, [dirPath]: { failure } },
            error: isRoot ? failure : current.error,
          }
        })
      }

      function open(sessionId, tabId, rootValue, title, navigationRevision) {
        if (disposed || typeof rootValue !== 'string' || rootValue.trim() === '') return
        const root = treePath(rootValue)
        const key = projectFilesTabKey(sessionId, tabId)
        abortTab(sessionId, tabId)
        const controller = new AbortController()
        controllers.set(key, controller)
        const generation = (getTab(sessionId, tabId).generation || 0) + 1
        mutate(sessionId, tabId, (current) => ({
          ...defaultTab(),
          root,
          title: typeof title === 'string' && title !== '' ? title : baseName(root),
          directories: { [root]: { loading: true } },
          generation,
          navigationRevision: typeof navigationRevision === 'number' ? navigationRevision : null,
        }))
        return loadDirectory(sessionId, tabId, root, generation, controller.signal, true)
      }

      function toggleDirectory(sessionId, tabId, dirValue, expanded) {
        if (disposed || typeof dirValue !== 'string' || dirValue === '') return
        const path = treePath(dirValue)
        const tab = getTab(sessionId, tabId)
        if (tab.root === null) return
        const root = tab.root
        let needsLoad = false
        mutate(sessionId, tabId, (current) => {
          if (current.root !== root) return current
          const isExpanded = current.expanded.includes(path)
          if (expanded !== true) {
            if (!isExpanded) return current
            return { ...current, expanded: current.expanded.filter((item) => item !== path) }
          }
          const directory = current.directories[path]
          needsLoad = directory === undefined || directory.failure !== undefined
          const directories = needsLoad
            ? { ...current.directories, [path]: { loading: true } }
            : current.directories
          return {
            ...current,
            expanded: isExpanded ? current.expanded : current.expanded.concat(path),
            directories,
          }
        })
        if (needsLoad) {
          const controller = controllers.get(projectFilesTabKey(sessionId, tabId))
          void loadDirectory(sessionId, tabId, path, tab.generation, controller ? controller.signal : undefined, false)
        }
      }

      function refresh(sessionId, tabId) {
        const tab = getTab(sessionId, tabId)
        if (disposed || tab.root === null) return Promise.resolve()
        const root = tab.root
        const expanded = tab.expanded.slice()
        const title = tab.title
        const navigationRevision = tab.navigationRevision
        const key = projectFilesTabKey(sessionId, tabId)
        abortTab(sessionId, tabId)
        const controller = new AbortController()
        controllers.set(key, controller)
        const generation = (tab.generation || 0) + 1
        const directories = { [root]: { loading: true } }
        for (const dir of expanded) directories[dir] = { loading: true }
        mutate(sessionId, tabId, () => ({
          ...defaultTab(),
          root,
          title,
          expanded,
          directories,
          generation,
          navigationRevision,
        }))
        return Promise.all([
          loadDirectory(sessionId, tabId, root, generation, controller.signal, true),
          ...expanded.map((dir) => loadDirectory(sessionId, tabId, dir, generation, controller.signal, false)),
        ])
      }

      function dispose() {
        if (disposed) return
        disposed = true
        for (const controller of controllers.values()) controller.abort()
        controllers.clear()
        store.set({ tabs: {} })
      }

      return {
        store,
        open,
        toggleDirectory,
        refresh,
        getTab,
        dispose,
      }
    }

    function fileErrorText(error, t) {
      const code = error && error.code
      if (code === 'cross-project-files/read-unavailable') {
        return typeof t === 'function' ? t('files.unavailable') : 'Project files are currently unavailable.'
      }
      const keys = {
        'workspace-file/not-text': 'files.errorNotText',
        'workspace-file/not-regular-file': 'files.errorNotRegular',
        'workspace-file/not-found': 'files.errorFileNotFound',
        'workspace-file/too-large': 'files.errorFileTooLarge',
        'workspace-file/outside-workspace': 'files.errorFileUnavailable',
      }
      const key = keys[code]
      if (key !== undefined) return typeof t === 'function' ? t(key) : key
      return typeof t === 'function' ? t('files.loadFailed') : 'Unable to read this file.'
    }

    function createGitDiffManager(options = {}) {
      const loadDiff = options.loadDiff
      const store = createStore({
        sessionId: null,
        status: 'idle',
        files: [],
        omitted: 0,
        selectedPath: null,
        wrap: true,
        treeVisible: true,
        collapsed: [],
        error: null,
      })
      let controller = null
      let generation = 0
      let disposed = false

      function abort() {
        if (controller !== null) {
          try { controller.abort() } catch {}
          controller = null
        }
      }

      function update(patch) {
        if (disposed) return
        store.set({ ...store.get(), ...patch })
      }

      function load(sessionId, force = false) {
        if (disposed || typeof sessionId !== 'string' || sessionId === '') return
        const current = store.get()
        if (!force && current.sessionId === sessionId
          && (current.status === 'loading' || current.status === 'ready')) return
        abort()
        const gen = ++generation
        const active = typeof AbortController === 'function' ? new AbortController() : null
        controller = active
        const sameSession = current.sessionId === sessionId
        const previous = sameSession ? current.selectedPath : null
        update({
          sessionId,
          status: 'loading',
          files: [],
          omitted: 0,
          selectedPath: previous,
          collapsed: sameSession ? current.collapsed : [],
          error: null,
        })
        const signal = active ? active.signal : undefined
        void (async () => {
          try {
            if (typeof loadDiff !== 'function') throw new Error('git-diff-unavailable')
            const result = await loadDiff(sessionId, signal)
            if (disposed || gen !== generation) return
            if (!result || typeof result !== 'object' || !Array.isArray(result.files)) {
              throw new Error('git-diff-invalid')
            }
            const files = result.files.filter((file) => file && typeof file === 'object'
              && typeof file.path === 'string' && file.path !== '')
            const selected = previous !== null && files.some((file) => file.path === previous)
              ? previous
              : (files[0] ? files[0].path : null)
            update({
              status: 'ready',
              files,
              omitted: typeof result.omitted === 'number' ? result.omitted : 0,
              selectedPath: selected,
            })
          } catch (error) {
            if (disposed || gen !== generation) return
            update({
              status: 'error',
              files: [],
              omitted: 0,
              selectedPath: null,
              error: error && typeof error.message === 'string' ? error.message : 'git-diff-failed',
            })
          }
        })()
      }

      function select(path) {
        if (disposed || typeof path !== 'string' || path === '') return
        const state = store.get()
        if (!Array.isArray(state.files) || !state.files.some((file) => file && file.path === path)) return
        if (state.selectedPath !== path) update({ selectedPath: path })
      }

      function toggleDir(path) {
        if (disposed || typeof path !== 'string' || path === '') return
        const state = store.get()
        const collapsed = Array.isArray(state.collapsed) ? state.collapsed.slice() : []
        const index = collapsed.indexOf(path)
        if (index >= 0) collapsed.splice(index, 1)
        else collapsed.push(path)
        update({ collapsed })
      }

      function toggleWrap() {
        if (disposed) return
        update({ wrap: store.get().wrap !== true })
      }

      function toggleTree() {
        if (disposed) return
        update({ treeVisible: store.get().treeVisible !== true })
      }

      function reload() {
        const state = store.get()
        if (state.sessionId === null) return
        load(state.sessionId, true)
      }

      function clear() {
        if (disposed) return
        abort()
        generation += 1
        update({
          sessionId: null, status: 'idle', files: [], omitted: 0,
          selectedPath: null, wrap: true, treeVisible: true, collapsed: [], error: null,
        })
      }

      function dispose() {
        if (disposed) return
        abort()
        generation += 1
        disposed = true
      }

      return { store, load, select, toggleDir, toggleWrap, toggleTree, reload, clear, dispose }
    }

    function createChangeReviewManager(options = {}) {
      const fetchJson = options.fetchJson
      const store = createStore({
        sessionId: null,
        seq: null,
        turn: null,
        index: 0,
        summary: null,
        status: 'idle',
        diff: null,
        diffStatus: 'idle',
        wrap: true,
        treeVisible: true,
        collapsed: [],
      })
      let controller = null
      let generation = 0
      let disposed = false

      function abort() {
        if (controller !== null) {
          try { controller.abort() } catch {}
          controller = null
        }
      }

      function update(patch) {
        if (disposed) return
        store.set({ ...store.get(), ...patch })
      }

      function summaryUrl(sessionId, seq) {
        return 'api/changes.summary?' + new URLSearchParams({ sessionId, seq: String(seq) }).toString()
      }

      function diffUrl(sessionId, seq, index) {
        return 'api/changes.diff?' + new URLSearchParams({
          sessionId, seq: String(seq), index: String(index),
        }).toString()
      }

      async function request(url, signal) {
        if (typeof fetchJson !== 'function') throw new Error('review-unavailable')
        const value = await fetchJson(url, signal)
        if (!value || typeof value !== 'object') throw new Error('review-invalid')
        return value
      }

      function assertSummary(value) {
        if (!value || typeof value !== 'object' || !Array.isArray(value.files)) {
          throw new Error('review-invalid')
        }
      }

      function assertDiff(value) {
        if (!value || typeof value !== 'object') throw new Error('review-invalid')
        if (value.kind === 'binary' || value.kind === 'oversized') return
        if (value.kind !== 'text' || !Array.isArray(value.hunks)) throw new Error('review-invalid')
        for (const hunk of value.hunks) {
          if (!hunk || typeof hunk !== 'object' || !Array.isArray(hunk.lines)) {
            throw new Error('review-invalid')
          }
        }
      }

      function open(sessionId, seq, turn, index) {
        if (disposed || typeof sessionId !== 'string' || sessionId === ''
          || !Number.isSafeInteger(seq) || seq < 0 || !Number.isSafeInteger(turn) || turn < 1) return
        abort()
        const gen = ++generation
        const requested = Number.isSafeInteger(index) && index >= 0 ? index : 0
        const active = typeof AbortController === 'function' ? new AbortController() : null
        controller = active
        update({
          sessionId, seq, turn, index: requested, summary: null, status: 'loading',
          diff: null, diffStatus: 'idle', treeVisible: true, collapsed: [],
        })
        const signal = active ? active.signal : undefined
        void (async () => {
          try {
            const summary = await request(summaryUrl(sessionId, seq), signal)
            if (disposed || gen !== generation) return
            assertSummary(summary)
            const files = summary.files
            const selected = requested < files.length ? requested : 0
            update({ summary, index: selected, status: 'ready', diff: null, diffStatus: 'loading' })
            const diff = await request(diffUrl(sessionId, seq, selected), signal)
            if (disposed || gen !== generation) return
            assertDiff(diff)
            update({ diff, diffStatus: 'ready' })
          } catch {
            if (disposed || gen !== generation) return
            if (store.get().summary === null) update({ status: 'error', diffStatus: 'idle' })
            else update({ diffStatus: 'error' })
          }
        })()
      }

      function select(index) {
        if (disposed) return
        const state = store.get()
        if (state.sessionId === null || state.seq === null || state.summary === null) return
        const files = Array.isArray(state.summary.files) ? state.summary.files : []
        if (!Number.isSafeInteger(index) || index < 0 || index >= files.length) return
        if (state.index === index && state.diffStatus !== 'error') return
        abort()
        const gen = ++generation
        const active = typeof AbortController === 'function' ? new AbortController() : null
        controller = active
        update({ index, diff: null, diffStatus: 'loading' })
        const signal = active ? active.signal : undefined
        void (async () => {
          try {
            const diff = await request(diffUrl(state.sessionId, state.seq, index), signal)
            if (disposed || gen !== generation) return
            assertDiff(diff)
            update({ diff, diffStatus: 'ready' })
          } catch {
            if (disposed || gen !== generation) return
            update({ diffStatus: 'error' })
          }
        })()
      }

      function reload() {
        const state = store.get()
        if (state.sessionId === null) return
        open(state.sessionId, state.seq, state.turn, state.index)
      }

      function toggleWrap() {
        if (disposed) return
        update({ wrap: store.get().wrap !== true })
      }

      function toggleTree() {
        if (disposed) return
        update({ treeVisible: store.get().treeVisible !== true })
      }

      function toggleDir(path) {
        if (disposed || typeof path !== 'string' || path === '') return
        const state = store.get()
        const collapsed = Array.isArray(state.collapsed) ? state.collapsed.slice() : []
        const index = collapsed.indexOf(path)
        if (index >= 0) collapsed.splice(index, 1)
        else collapsed.push(path)
        update({ collapsed })
      }

      function close() {
        if (disposed) return
        abort()
        generation += 1
        update({
          sessionId: null, seq: null, turn: null, index: 0,
          summary: null, status: 'idle', diff: null, diffStatus: 'idle', wrap: true,
          treeVisible: true, collapsed: [],
        })
      }

      function dispose() {
        if (disposed) return
        abort()
        generation += 1
        disposed = true
      }

      return { store, open, select, reload, toggleWrap, toggleTree, toggleDir, close, dispose }
    }

    function createProjectFileViewerManager(options = {}) {
      const { read, t } = options
      const store = createStore({
        sessionId: null, tabs: [], activePath: null, files: {}, wrap: false, markdownSource: false,
      })
      const controllers = new Map()
      let disposed = false

      function emptyState(sessionId, wrap, markdownSource) {
        return {
          sessionId,
          tabs: [],
          activePath: null,
          files: {},
          wrap: wrap === true,
          markdownSource: markdownSource === true,
        }
      }

      function update(updater) {
        if (disposed) return
        const current = store.get()
        const next = updater(current)
        if (next !== current) store.set(next)
      }

      function abortFile(path) {
        const controller = controllers.get(path)
        if (controller === undefined) return
        controller.abort()
        controllers.delete(path)
      }

      function abortAll() {
        for (const controller of controllers.values()) controller.abort()
        controllers.clear()
      }

      async function loadFilePage(path, offset) {
        if (disposed) return
        const state = store.get()
        const sessionId = state.sessionId
        if (sessionId === null || state.files[path] === undefined) return
        abortFile(path)
        const controller = new AbortController()
        controllers.set(path, controller)
        const reset = offset === 1
        update((current) => {
          const file = current.files[path]
          if (file === undefined) return current
          return {
            ...current,
            files: {
              ...current.files,
              [path]: {
                ...file,
                loading: true,
                error: null,
                text: reset ? '' : file.text,
                lines: reset ? 0 : file.lines,
                eof: reset ? false : file.eof,
                nextOffset: reset ? 1 : file.nextOffset,
              },
            },
          }
        })
        let result
        try {
          if (typeof read !== 'function') {
            result = { ok: false, error: { code: 'cross-project-files/read-unavailable' } }
          } else {
            result = await read(sessionId, path, offset, controller.signal)
          }
        } catch (error) {
          result = { ok: false, error }
        }
        if (disposed || controller.signal.aborted) return
        if (controllers.get(path) === controller) controllers.delete(path)
        update((current) => {
          if (current.sessionId !== sessionId) return current
          const file = current.files[path]
          if (file === undefined) return current
          if (result && result.ok === true && result.value) {
            const value = result.value
            const pageText = typeof value.text === 'string' ? value.text : ''
            const pageLines = typeof value.lines === 'number' ? value.lines : 0
            const pageOffset = typeof value.offset === 'number' ? value.offset : offset
            const resetNow = offset === 1
            const baseText = resetNow ? '' : file.text
            const text = baseText === '' ? pageText : (pageText === '' ? baseText : baseText + '\n' + pageText)
            return {
              ...current,
              files: {
                ...current.files,
                [path]: {
                  ...file,
                  text,
                  lines: resetNow ? pageLines : file.lines + pageLines,
                  loading: false,
                  error: null,
                  eof: value.eof === true,
                  nextOffset: pageOffset + pageLines,
                },
              },
            }
          }
          return {
            ...current,
            files: {
              ...current.files,
              [path]: {
                ...file,
                loading: false,
                error: fileErrorText(result && result.error, t),
              },
            },
          }
        })
      }

      function reset(sessionId) {
        if (disposed) return
        abortAll()
        const current = store.get()
        store.set(emptyState(
          typeof sessionId === 'string' ? sessionId : null,
          current.wrap,
          current.markdownSource,
        ))
      }

      function clear() {
        if (disposed) return
        abortAll()
        const current = store.get()
        store.set(emptyState(null, current.wrap, current.markdownSource))
      }

      function openFile(sessionId, pathValue, nameValue) {
        if (disposed || typeof sessionId !== 'string' || typeof pathValue !== 'string' || pathValue === '') return
        const state = store.get()
        if (state.sessionId !== sessionId) return
        const path = treePath(pathValue)
        if (state.tabs.includes(path)) {
          update((current) => ({ ...current, activePath: path }))
          return
        }
        const name = typeof nameValue === 'string' && nameValue !== '' ? nameValue : baseName(path)
        const previewPath = state.tabs.find((item) => state.files[item] && state.files[item].preview === true)
        if (previewPath !== undefined) abortFile(previewPath)
        update((current) => {
          if (current.sessionId !== sessionId) return current
          if (current.tabs.includes(path)) return { ...current, activePath: path }
          const files = { ...current.files }
          if (previewPath !== undefined) delete files[previewPath]
          files[path] = {
            path,
            name,
            text: '',
            lines: 0,
            loading: true,
            error: null,
            eof: false,
            nextOffset: 1,
            preview: true,
          }
          return {
            ...current,
            tabs: previewPath !== undefined
              ? current.tabs.map((item) => (item === previewPath ? path : item))
              : current.tabs.concat(path),
            activePath: path,
            files,
          }
        })
        void loadFilePage(path, 1)
      }

      function pinFile(path) {
        if (disposed) return
        update((current) => {
          const file = current.files[path]
          if (file === undefined || file.preview !== true) return current
          return {
            ...current,
            files: { ...current.files, [path]: { ...file, preview: false } },
          }
        })
      }

      function closeFile(path) {
        if (disposed) return
        abortFile(path)
        update((current) => {
          const index = current.tabs.indexOf(path)
          if (index < 0) return current
          const tabs = current.tabs.filter((item) => item !== path)
          const files = { ...current.files }
          delete files[path]
          let activePath = current.activePath
          if (activePath === path) {
            activePath = tabs[index] !== undefined ? tabs[index] : (index > 0 ? tabs[index - 1] : null)
          }
          return { ...current, tabs, files, activePath }
        })
      }

      function setActiveFile(path) {
        if (disposed) return
        const state = store.get()
        if (!state.tabs.includes(path)) return
        update((current) => ({ ...current, activePath: path }))
      }

      function loadMoreFile(path) {
        if (disposed) return
        const file = store.get().files[path]
        if (file === undefined || file.loading || file.eof) return
        void loadFilePage(path, file.nextOffset || 1)
      }

      function reloadFile(path) {
        if (disposed) return
        if (store.get().files[path] === undefined) return
        void loadFilePage(path, 1)
      }

      function reloadActive() {
        if (disposed) return
        const state = store.get()
        if (state.activePath === null || state.files[state.activePath] === undefined) return
        void loadFilePage(state.activePath, 1)
      }

      function setWrap(value) {
        update((current) => ({ ...current, wrap: value === true }))
      }

      function setMarkdownSource(value) {
        update((current) => ({ ...current, markdownSource: value === true }))
      }

      function dispose() {
        if (disposed) return
        disposed = true
        abortAll()
        store.set({
          sessionId: null, tabs: [], activePath: null, files: {}, wrap: false, markdownSource: false,
        })
      }

      return {
        store,
        reset,
        clear,
        openFile,
        pinFile,
        closeFile,
        setActiveFile,
        loadMoreFile,
        reloadFile,
        reloadActive,
        setWrap,
        setMarkdownSource,
        dispose,
      }
    }

    function createPromptManager(options) {
      const {
        storage = null,
        t,
        getRemote,
        isOverlayAvailable,
        isRegistered,
        isSessionMounted,
        isPromptGated,
      } = options
      const store = createStore({ current: null, queue: [] })
      let disposed = false
      const promptKey = (sessionId, root) => sessionId + '\0' + root

      function canPrompt() {
        if (disposed) return false
        if (typeof isOverlayAvailable !== 'function') return false
        let overlayAvailable
        try {
          overlayAvailable = Boolean(isOverlayAvailable())
        } catch {
          overlayAvailable = false
        }
        if (!overlayAvailable) return false
        let remote
        try {
          remote = typeof getRemote === 'function' ? getRemote() : undefined
        } catch {
          remote = undefined
        }
        return !!(remote && typeof remote.create === 'function')
      }

      function isRegisteredRoot(root) {
        if (typeof isRegistered !== 'function') return false
        try {
          return isRegistered(root) === true
        } catch {
          return true
        }
      }

      function isSessionOpen(sessionId) {
        if (typeof isSessionMounted !== 'function') return true
        try {
          return Boolean(isSessionMounted(sessionId))
        } catch {
          return false
        }
      }

      function isGated() {
        if (typeof isPromptGated !== 'function') return false
        try {
          return isPromptGated() === true
        } catch {
          return true
        }
      }

      function enqueue(sessionId, root, name, force) {
        if (!canPrompt()) return
        if (isRegisteredRoot(root)) return
        if (force !== true && isGated()) return
        const key = promptKey(sessionId, root)
        if (!force && readPrompted(storage).includes(key)) return
        const snapshot = store.get()
        if (snapshot.current && promptKey(snapshot.current.sessionId, snapshot.current.root) === key) {
          advance()
          return
        }
        const queuedIndex = snapshot.queue.findIndex(
          (item) => promptKey(item.sessionId, item.root) === key,
        )
        if (queuedIndex >= 0) {
          if (force === true && snapshot.queue[queuedIndex].force !== true) {
            const queue = snapshot.queue.slice()
            queue[queuedIndex] = { ...queue[queuedIndex], force: true }
            store.set({ current: snapshot.current, queue })
          }
          advance()
          return
        }
        store.set({
          current: snapshot.current,
          queue: snapshot.queue.concat({ sessionId, root, name, force: force === true }),
        })
        advance()
      }

      function advance() {
        if (disposed || !canPrompt()) return
        const snapshot = store.get()
        if (snapshot.current !== null) return
        const queue = snapshot.queue.slice()
        const deferred = []
        let opened = null
        while (queue.length > 0) {
          const item = queue.shift()
          const key = promptKey(item.sessionId, item.root)
          if (isRegisteredRoot(item.root)) continue
          if (item.force !== true && isGated()) {
            deferred.push(item)
            continue
          }
          if (!item.force && readPrompted(storage).includes(key)) continue
          if (!isSessionOpen(item.sessionId)) {
            deferred.push(item)
            continue
          }
          opened = item
          break
        }
        if (opened !== null) {
          store.set({
            current: {
              sessionId: opened.sessionId,
              root: opened.root,
              name: opened.name,
              force: opened.force === true,
              busy: false,
              error: null,
            },
            queue: deferred.concat(queue),
          })
        } else {
          store.set({ current: null, queue: deferred })
        }
      }

      function requeueCurrent(snapshot) {
        const current = snapshot.current
        const key = promptKey(current.sessionId, current.root)
        let force = current.force === true
        const queue = []
        for (const item of snapshot.queue) {
          if (promptKey(item.sessionId, item.root) === key) {
            if (item.force === true) force = true
            continue
          }
          queue.push(item)
        }
        const requeued = {
          sessionId: current.sessionId,
          root: current.root,
          name: current.name,
          force,
        }
        store.set({ current: null, queue: [requeued, ...queue] })
      }

      function suspend() {
        if (disposed) return
        const snapshot = store.get()
        if (snapshot.current === null || snapshot.current.busy) return
        requeueCurrent(snapshot)
      }

      function revalidate() {
        if (disposed) return
        const snapshot = store.get()
        const current = snapshot.current
        if (current !== null) {
          if (current.busy) return
          if (isRegisteredRoot(current.root)
            || (current.force !== true && isGated())
            || !canPrompt()
            || !isSessionOpen(current.sessionId)) {
            requeueCurrent(snapshot)
            advance()
            return
          }
        }
        advance()
      }

      function cancel() {
        const snapshot = store.get()
        const current = snapshot.current
        if (current === null || current.busy) return
        rememberPrompt(storage, promptKey(current.sessionId, current.root))
        store.set({ current: null, queue: snapshot.queue })
        advance()
      }

      async function confirm() {
        const snapshot = store.get()
        const current = snapshot.current
        if (current === null || current.busy) return
        let remote
        try {
          remote = typeof getRemote === 'function' ? getRemote() : undefined
        } catch {
          remote = undefined
        }
        if (!remote || typeof remote.create !== 'function') {
          store.set({ current: { ...current, error: t('error.unavailable') }, queue: snapshot.queue })
          return
        }
        store.set({ current: { ...current, busy: true, error: null }, queue: snapshot.queue })
        let result
        try {
          result = await remote.create({ path: current.root })
        } catch (error) {
          result = { ok: false, error }
        }
        if (disposed) return
        const latest = store.get()
        const key = promptKey(current.sessionId, current.root)
        const stillCurrent = latest.current !== null
          && promptKey(latest.current.sessionId, latest.current.root) === key
        if (result && result.ok === true) {
          rememberPrompt(storage, key)
          if (stillCurrent) {
            store.set({ current: null, queue: latest.queue })
            advance()
          }
          return
        }
        if (stillCurrent && isRegisteredRoot(current.root)) {
          store.set({ current: null, queue: latest.queue })
          advance()
          return
        }
        const failure = result ? result.error : undefined
        const code = failure && typeof failure.code === 'string' ? failure.code : undefined
        let message = code === 'workspace/invalid-path' ? t('error.invalidPath') : t('error.registerFailed')
        if (code !== 'workspace/invalid-path' && failure && typeof failure.message === 'string' && failure.message.length > 0) {
          message += ' ' + failure.message
        }
        if (stillCurrent) {
          store.set({ current: { ...latest.current, busy: false, error: message }, queue: latest.queue })
        }
      }

      function dispose() {
        disposed = true
        store.set({ current: null, queue: [] })
      }

      return {
        store,
        canPrompt,
        enqueue: (sessionId, root, name) => enqueue(sessionId, root, name, false),
        openForce: (sessionId, root, name) => enqueue(sessionId, root, name, true),
        resume: revalidate,
        suspend,
        cancel,
        confirm,
        dispose,
      }
    }

    function createSessionController(ctx, sessionId, promptManager, options = {}) {
      const { isSuppressed, getSuppressed } = options
      const store = createStore({
        phase: 'idle',
        registered: [],
        git: [],
        other: [],
        truncated: false,
        remoteSkipped: false,
        canRegister: false,
        expanded: false,
        home: currentHome(),
      })
      let started = false
      let disposed = false
      let mountedCount = 0
      let generation = 0
      let activeAbort = null
      let refreshCalled = false
      let refreshInFlight = false
      let refreshSettled = false
      let lastKey = null
      let promptAllowed = false
      let pickerUnavailable = false
      let lastReadySnapshot = null
      let expanded = false
      const cleanups = []

      function suppressedRoot(root) {
        if (typeof isSuppressed !== 'function') return false
        try {
          return isSuppressed(root) === true
        } catch {
          return false
        }
      }

      function suppressedSignature() {
        if (typeof getSuppressed !== 'function') return []
        try {
          const list = getSuppressed()
          if (!Array.isArray(list)) return []
          return Array.from(new Set(
            list.filter((entry) => typeof entry === 'string').map((entry) => pathKey(entry)),
          )).sort()
        } catch {
          return []
        }
      }

      function currentHome() {
        const home = ctx.remote && ctx.remote.$host ? ctx.remote.$host.home : undefined
        return typeof home === 'string' ? home : undefined
      }

      function canRegisterNow() {
        return promptManager !== null && promptManager !== undefined
          && typeof promptManager.canPrompt === 'function'
          && promptManager.canPrompt() === true
      }

      function publish(patch) {
        store.set({ ...store.get(), ...patch, expanded, home: currentHome() })
      }

      function cancelActive() {
        generation += 1
        if (activeAbort !== null) {
          activeAbort.abort()
          activeAbort = null
        }
      }

      function publishEmpty(phase) {
        cancelActive()
        lastKey = null
        promptAllowed = false
        publish({
          phase,
          registered: [],
          git: [],
          other: [],
          truncated: false,
          remoteSkipped: false,
          canRegister: false,
        })
      }

      function dedupePaths(pending) {
        const seen = new Set()
        const paths = []
        for (const entry of pending) {
          const key = pathKey(entry.path)
          if (seen.has(key)) continue
          seen.add(key)
          paths.push(entry.path)
        }
        return paths
      }

      function canShowPrompt() {
        return mountedCount > 0 && promptAllowed && store.get().phase === 'ready'
      }

      function offerPrompts() {
        if (disposed || !canShowPrompt()) return
        const snapshot = store.get()
        if (!promptManager || typeof promptManager.enqueue !== 'function') return
        for (const entry of snapshot.git) promptManager.enqueue(sessionId, entry.root, entry.name)
        if (typeof promptManager.resume === 'function') promptManager.resume()
      }

      function finish(gen, patch) {
        if (disposed || gen !== generation) return
        publish(patch)
        if (patch.phase === 'ready') {
          const current = store.get()
          lastReadySnapshot = {
            registered: current.registered,
            git: current.git,
            other: current.other,
            truncated: current.truncated,
            remoteSkipped: current.remoteSkipped,
          }
        }
        offerPrompts()
      }

      function startClassification(view, items) {
        cancelActive()
        const generationAtStart = generation
        const abort = new AbortController()
        activeAbort = abort
        const currentWorkspace = items.find((workspace) =>
          Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId))
        const split = splitByWorkspace(
          view.accesses,
          items,
          currentWorkspace ? currentWorkspace.workspaceId : undefined,
        )
        const registered = split.registered.filter((entry) => !suppressedRoot(entry.root))
        promptAllowed = true
        publish({
          phase: 'classifying',
          registered,
          git: [],
          other: [],
          truncated: view.truncated === true,
          remoteSkipped: view.remoteSkipped === true,
          canRegister: canRegisterNow(),
        })
        const picker = typeof ctx.get === 'function' ? ctx.get('remote.directoryPicker') : undefined
        if (pickerUnavailable || !picker || typeof picker.list !== 'function') {
          finish(generationAtStart, {
            phase: 'degraded',
            registered,
            git: [],
            other: dedupePaths(split.pending),
            truncated: view.truncated === true,
            remoteSkipped: view.remoteSkipped === true,
            canRegister: canRegisterNow(),
          })
          activeAbort = null
          return
        }
        const files = typeof ctx.get === 'function' ? ctx.get('remote.workspaceFiles') : undefined
        const trackedPicker = {
          list(candidate, requestSignal) {
            let pending
            try {
              pending = Promise.resolve(picker.list(candidate, requestSignal))
            } catch (error) {
              pending = Promise.reject(error)
            }
            return pending.then(
              (result) => {
                if (result && result.ok !== true && result.error
                  && result.error.code === 'directory-picker/unavailable') {
                  pickerUnavailable = true
                }
                return result
              },
              (error) => {
                if (error && error.code === 'directory-picker/unavailable') pickerUnavailable = true
                throw error
              },
            )
          },
        }
        resolvePending(split.pending, {
          picker: trackedPicker,
          files: files && typeof files.stat === 'function' ? files : undefined,
          sessionId,
          signal: abort.signal,
          excludeRoot: view.root,
        }).then((result) => {
          if (disposed || generationAtStart !== generation) return
          activeAbort = null
          const git = result.degraded
            ? []
            : result.git.filter((entry) => !suppressedRoot(entry.root))
          finish(generationAtStart, {
            phase: result.degraded ? 'degraded' : 'ready',
            registered,
            git,
            other: result.other,
            truncated: view.truncated === true,
            remoteSkipped: view.remoteSkipped === true,
            canRegister: canRegisterNow(),
          })
        }).catch((error) => {
          if (disposed || generationAtStart !== generation) return
          if (error && error.name === 'AbortError') return
          activeAbort = null
          finish(generationAtStart, {
            phase: 'ready',
            registered,
            git: [],
            other: dedupePaths(split.pending),
            truncated: view.truncated === true,
            remoteSkipped: view.remoteSkipped === true,
            canRegister: canRegisterNow(),
          })
        })
      }

      function evaluate() {
        if (disposed) return
        const sessionsState = ctx.sessions && ctx.sessions.list ? ctx.sessions.list.getSnapshot() : undefined
        const wsState = ctx.workspaces && ctx.workspaces.list ? ctx.workspaces.list.getSnapshot() : undefined
        const projection = sessionsState && sessionsState.projectionsBySession
          ? sessionsState.projectionsBySession[sessionId]
          : undefined
        const projectionState = projection ? projection.state : undefined
        const view = projection && projection.values ? projection.values.crossProjectAccess : undefined
        const usableView = view !== null && typeof view === 'object' && !Array.isArray(view)
        if (projectionState === 'error' || projectionState === 'migration-required') {
          publishEmpty('unavailable')
          return
        }
        if (projectionState === 'loading' && !refreshCalled) {
          refreshCalled = true
          refreshInFlight = true
          refreshSettled = false
          let pending
          try {
            pending = Promise.resolve(ctx.sessions.refreshProjections(sessionId))
          } catch (error) {
            pending = Promise.reject(error)
          }
          pending.then(
            () => { refreshInFlight = false; refreshSettled = true; evaluate() },
            () => { refreshInFlight = false; refreshSettled = true; evaluate() },
          )
          if (!usableView) {
            publishEmpty('idle')
            return
          }
        }
        if (!usableView) {
          if (!refreshCalled) {
            refreshCalled = true
            refreshInFlight = true
            refreshSettled = false
            publishEmpty('idle')
            let pending
            try {
              pending = Promise.resolve(ctx.sessions.refreshProjections(sessionId))
            } catch (error) {
              pending = Promise.reject(error)
            }
            pending.then(
              () => { refreshInFlight = false; refreshSettled = true; evaluate() },
              () => { refreshInFlight = false; refreshSettled = true; evaluate() },
            )
            return
          }
          if (refreshInFlight) {
            publishEmpty('idle')
            return
          }
          if (refreshSettled) {
            publishEmpty('unavailable')
            return
          }
          publishEmpty('idle')
          return
        }
        const workspacePhase = wsState ? wsState.phase : undefined
        const workspaceError = wsState ? wsState.state === 'error' : false
        if (workspacePhase !== 'ready') {
          if (workspaceError) publishEmpty('unavailable')
          else publishEmpty('idle')
          return
        }
        if (workspaceError) {
          cancelActive()
          lastKey = null
          promptAllowed = false
          if (lastReadySnapshot !== null) {
            publish({
              phase: 'ready',
              registered: lastReadySnapshot.registered,
              git: lastReadySnapshot.git,
              other: lastReadySnapshot.other,
              truncated: lastReadySnapshot.truncated,
              remoteSkipped: lastReadySnapshot.remoteSkipped,
              canRegister: false,
            })
          } else {
            publish({
              phase: 'unavailable',
              registered: [],
              git: [],
              other: [],
              truncated: false,
              remoteSkipped: false,
              canRegister: false,
            })
          }
          return
        }
        const items = wsState && Array.isArray(wsState.items) ? wsState.items : []
        const home = currentHome()
        let key
        try {
          key = JSON.stringify({
            view,
            workspaces: items.map((workspace) => ({
              id: workspace.workspaceId,
              title: workspace.title,
              path: workspace.path,
              sessions: workspace.sessionIds,
            })),
            suppressed: suppressedSignature(),
          })
        } catch {
          key = null
        }
        if (lastKey !== null && key === lastKey) {
          const canRegister = canRegisterNow()
          if (store.get().home !== home || store.get().canRegister !== canRegister) publish({ canRegister })
          offerPrompts()
          return
        }
        lastKey = key
        startClassification(view, items)
      }

      function ensure() {
        if (started || disposed) return
        started = true
        const offSessions = ctx.sessions.list.subscribe(() => evaluate())
        const offWorkspaces = ctx.workspaces.list.subscribe(() => evaluate())
        const offReset = typeof ctx.on === 'function'
          ? ctx.on('connection/reset', () => evaluate())
          : () => {}
        cleanups.push(offSessions, offWorkspaces, offReset)
        evaluate()
      }

      function attach() {
        if (disposed) return
        mountedCount += 1
        ensure()
        offerPrompts()
      }

      function detach() {
        if (mountedCount > 0) mountedCount -= 1
      }

      function setExpanded(value) {
        if (disposed) return
        expanded = value === true
        publish({})
      }

      function openRegister(root, name) {
        if (disposed) return
        if (!canShowPrompt()) return
        if (promptManager && typeof promptManager.openForce === 'function') {
          promptManager.openForce(sessionId, root, name)
        }
      }

      function dispose() {
        if (disposed) return
        disposed = true
        mountedCount = 0
        cancelActive()
        for (const cleanup of cleanups) {
          try {
            if (typeof cleanup === 'function') cleanup()
          } catch {
            // Disposal continues even if one unsubscribe throws.
          }
        }
        cleanups.length = 0
      }

      function face() {
        return {
          useCross(selector) {
            return useStore(store, selector)
          },
          ensure,
          attach,
          detach,
          setExpanded,
          openRegister,
          isMounted,
          canShowPrompt,
        }
      }

      function isMounted() {
        return mountedCount > 0
      }

      return {
        store,
        ensure,
        attach,
        detach,
        setExpanded,
        openRegister,
        dispose,
        evaluate,
        face,
        isMounted,
        canShowPrompt,
      }
    }

    function buildRows(snapshot, t, home) {
      const rows = []
      for (const item of snapshot.registered || []) {
        if (!item || typeof item.root !== 'string') continue
        rows.push({
          kind: 'workspace',
          key: 'workspace:' + item.workspaceId,
          title: item.title,
          detail: abbreviatePath(item.root, home),
          rawPath: item.root,
          access: item.access,
        })
      }
      for (const item of snapshot.git || []) {
        if (!item || typeof item.root !== 'string') continue
        rows.push({
          kind: 'git',
          key: 'git:' + pathKey(item.root),
          title: item.name,
          detail: abbreviatePath(item.root, home),
          rawPath: item.root,
          access: item.access,
        })
      }
      return rows
    }

    function cpaIcon(kind) {
      const common = {
        width: 16,
        height: 16,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }
      if (kind === 'git') {
        return h('svg', common, h('path', { d: 'M5 3v6a2 2 0 0 0 2 2h2M5 3l2 2M5 3L3 5M9 9l2 2M9 9l2-2' }))
      }
      return h('svg', common, h('path', { d: 'M2 4h4l1.2 1.5H14v6.5H2z' }))
    }

    function cpaFilesIcon() {
      return h('svg', {
        width: 16,
        height: 16,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, h('path', { d: 'M4 2.5h5l3 3v8H4z M9 2.5v3h3' }))
    }

    function cpaRepoIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, h('path', { d: 'M3 3.5h7.5A2.5 2.5 0 0 1 13 6v7.5H5.5A2.5 2.5 0 0 1 3 11z M3 11a2.5 2.5 0 0 1 2.5-2.5H13' }))
    }

    function cpaRefreshIcon() {
      return h('svg', {
        width: 16,
        height: 16,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, h('path', { d: 'M13 8a5 5 0 1 1-1.46-3.54 M13 2.5v3h-3' }))
    }

    function cpaCloseIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        'aria-hidden': 'true',
      }, h('path', { d: 'M4 4l8 8 M12 4l-8 8' }))
    }

    function renderNote(key, text) {
      return h('div', { key: key, 'data-session-panel-row': '' },
        h('span', { 'data-row-part': 'body' },
          h('span', { 'data-row-part': 'content' },
            h('span', { className: 'dsh-cpa-note' }, text))))
    }

    function renderRow(row, options) {
      const { t, canRegister, openRegister, openFiles, suppress, suppressDisabled } = options
      const tipLines = [t('attempt.tip')]
      if (typeof row.rawPath === 'string') tipLines.push(row.rawPath)
      const title = tipLines.join('\n')
      const trailing = []
      trailing.push(h('span', { key: 'access', className: 'dsh-cpa-access' },
        row.access === 'write' ? t('access.write') : t('access.read')))
      if (typeof openFiles === 'function') {
        trailing.push(h('button', {
          key: 'files',
          type: 'button',
          className: 'dsh-cpa-action dsh-cpa-icon-action',
          title: t('action.viewFiles'),
          'aria-label': t('action.viewFiles') + ': ' + row.title,
          onClick: () => openFiles(row.rawPath, row.title),
        }, cpaFilesIcon()))
      }
      if (typeof suppress === 'function') {
        trailing.push(h('button', {
          key: 'suppress',
          type: 'button',
          className: 'dsh-cpa-action',
          'aria-label': t('action.suppress') + ': ' + row.title,
          disabled: suppressDisabled === true,
          onClick: () => suppress(row.rawPath),
        }, t('action.suppress')))
      }
      if (row.kind === 'git' && canRegister) {
        trailing.push(h('button', {
          key: 'register',
          type: 'button',
          className: 'dsh-cpa-action',
          'aria-label': t('action.register') + ': ' + row.title,
          onClick: () => openRegister(row.rawPath, row.title),
        }, t('action.register')))
      }
      const children = [
        h('span', { key: 'body', 'data-row-part': 'body' },
          h('span', { key: 'icon', 'data-row-part': 'icon', 'aria-hidden': 'true' }, cpaIcon(row.kind)),
          h('span', { key: 'content', 'data-row-part': 'content' },
            h('span', { className: 'dsh-cpa-place', title },
              h('span', { className: 'dsh-cpa-name' }, row.title),
              row.detail !== '' ? h('span', { className: 'dsh-cpa-path' }, row.detail) : null,
              row.kind === 'git' ? h('span', { className: 'dsh-cpa-badge' }, t('git.unregistered')) : null))),
      ]
      if (trailing.length > 0) {
        children.push(h('span', { key: 'trailing', 'data-row-part': 'trailing', className: 'dsh-cpa-trailing' }, ...trailing))
      }
      return h('div', { key: row.key, 'data-session-panel-row': '' }, ...children)
    }

    function EnvironmentRow(props) {
      const {
        useCross,
        attach,
        detach,
        setExpanded,
        openRegister,
        t,
        renderFactorySlot,
        openFiles,
        useFilesFeature,
        useSuppression,
        suppress: suppressProject,
        openSuppressManager,
      } = props
      const snapshot = useCross((value) => value)
      const suppression = typeof useSuppression === 'function'
        ? useSuppression((value) => value)
        : null
      const filesFeature = typeof useFilesFeature === 'function'
        ? useFilesFeature((value) => value)
        : null
      const filesAvailable = filesFeature === null || filesFeature.available === true
      React.useEffect(() => {
        attach()
        return () => detach()
      }, [])
      if (snapshot.phase === 'idle' || snapshot.phase === 'unavailable') return null
      const rows = buildRows(snapshot, t, snapshot.home)
      const suppressedEntries = suppression !== null
        && suppression.overlayAvailable === true
        && Array.isArray(suppression.entries)
        ? suppression.entries
        : []
      const hasSuppressed = suppressedEntries.length > 0
      if (rows.length === 0 && !snapshot.remoteSkipped && !snapshot.truncated && !hasSuppressed) return null
      const fold = rows.length >= 7
      const visible = fold && !snapshot.expanded ? rows.slice(0, 5) : rows
      const canSuppress = suppression !== null
        && suppression.available === true
        && suppression.status === 'ready'
        && suppression.writable === true
        && suppression.overlayAvailable === true
        && typeof suppressProject === 'function'
      const children = [h('style', { key: 'style' }, CSS)]
      for (const row of visible) {
        children.push(renderRow(row, {
          t,
          canRegister: snapshot.canRegister,
          openRegister,
          openFiles: filesAvailable ? openFiles : undefined,
          suppress: canSuppress ? suppressProject : undefined,
          suppressDisabled: suppression !== null && suppression.busy === true,
        }))
      }
      if (fold) {
        const label = snapshot.expanded ? t('fold.less') : t('fold.more', { count: rows.length - 5 })
        children.push(renderFactorySlot('conversation.session.panel.fold', {
          expanded: !!snapshot.expanded,
          label,
          name: t('fold.name', { label }),
          onToggle: () => setExpanded(!snapshot.expanded),
        }))
      }
      if (snapshot.truncated) children.push(renderNote('truncated', t('note.truncated')))
      if (snapshot.remoteSkipped) children.push(renderNote('remote-skipped', t('note.remoteSkipped')))
      if (hasSuppressed) {
        const canManage = suppression !== null
          && suppression.available === true
          && suppression.status === 'ready'
          && suppression.writable === true
          && suppression.busy !== true
          && typeof openSuppressManager === 'function'
        children.push(h('div', { key: 'suppressed', 'data-session-panel-row': '' },
          h('span', { key: 'body', 'data-row-part': 'body' },
            h('span', { key: 'content', 'data-row-part': 'content' },
              h('span', { className: 'dsh-cpa-note' },
                t('suppressed.label', { count: suppressedEntries.length })))),
          canManage
            ? h('span', { key: 'trailing', 'data-row-part': 'trailing', className: 'dsh-cpa-trailing' },
              h('button', {
                type: 'button',
                className: 'dsh-cpa-action',
                onClick: () => openSuppressManager(),
              }, t('action.manage')))
            : null))
      }
      return h(React.Fragment, null, ...children)
    }

    function RegistrationOverlay(props) {
      const { dialog, confirm, cancel, t } = props
      const state = useStore(dialog)
      const current = state.current
      const dialogRef = React.useRef(null)
      const previousFocus = React.useRef(null)
      const currentKey = current ? current.sessionId + '\0' + current.root : null
      React.useEffect(() => {
        if (current === null) return
        const doc = typeof document !== 'undefined' ? document : undefined
        previousFocus.current = doc ? doc.activeElement : null
        if (dialogRef.current && typeof dialogRef.current.focus === 'function') dialogRef.current.focus()
        return () => {
          const previous = previousFocus.current
          if (previous && previous.isConnected !== false && typeof previous.focus === 'function') previous.focus()
        }
      }, [currentKey])
      React.useEffect(() => {
        if (current === null || typeof document === 'undefined') return
        const onKeyDown = (event) => {
          if (isTerminalKeyTarget(event && event.target)) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            if (current.busy !== true) cancel()
            return
          }
          if (event.key !== 'Tab') return
          const root = dialogRef.current
          if (root === null || typeof root.querySelectorAll !== 'function') return
          const focusable = Array.from(
            root.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'),
          )
          if (focusable.length === 0) {
            event.preventDefault()
            if (typeof root.focus === 'function') root.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey && (active === first || active === root)) {
            event.preventDefault()
            if (typeof last.focus === 'function') last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            if (typeof first.focus === 'function') first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
      }, [currentKey, current ? current.busy : false, cancel])
      if (current === null) return null
      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('div', {
          key: 'overlay',
          className: 'dsh-cpa-root',
          'data-window-drag-exclude': '',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && current.busy !== true) cancel()
          },
        },
          h('div', { key: 'mask', className: 'dsh-cpa-mask', 'aria-hidden': 'true' }),
          h('div', {
            key: 'dialog',
            className: 'dsh-cpa-dialog',
            'data-window-drag-exclude': '',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'dsh-cpa-dialog-title',
            'aria-describedby': 'dsh-cpa-dialog-desc',
            'aria-busy': current.busy === true,
            tabIndex: -1,
            ref: dialogRef,
          },
            h('h2', { id: 'dsh-cpa-dialog-title', className: 'dsh-cpa-title' }, t('dialog.title')),
            h('p', { id: 'dsh-cpa-dialog-desc', className: 'dsh-cpa-desc' },
              t('dialog.description', { name: current.name, path: current.root })),
            current.error ? h('p', { className: 'dsh-cpa-error', role: 'alert' }, current.error) : null,
            h('div', { className: 'dsh-cpa-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-cpa-btn',
                disabled: current.busy === true,
                onClick: cancel,
              }, t('dialog.cancel')),
              h('button', {
                type: 'button',
                className: 'dsh-cpa-btn dsh-cpa-primary',
                disabled: current.busy === true,
                onClick: confirm,
              }, current.busy === true ? t('dialog.busy') : t('dialog.confirm'))))))
    }

    function SuppressionOverlay(props) {
      const { manager, t } = props
      const state = useStore(manager.store)
      const open = state.manageOpen === true
      const busy = state.busy === true
      const dialogRef = React.useRef(null)
      const previousFocus = React.useRef(null)
      React.useEffect(() => {
        if (!open) return
        const doc = typeof document !== 'undefined' ? document : undefined
        previousFocus.current = doc ? doc.activeElement : null
        if (dialogRef.current && typeof dialogRef.current.focus === 'function') dialogRef.current.focus()
        return () => {
          const previous = previousFocus.current
          if (previous && previous.isConnected !== false && typeof previous.focus === 'function') previous.focus()
        }
      }, [open])
      React.useEffect(() => {
        if (!open || typeof document === 'undefined') return
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            if (!busy) manager.closeManage()
            return
          }
          if (event.key !== 'Tab') return
          const root = dialogRef.current
          if (root === null || typeof root.querySelectorAll !== 'function') return
          const focusable = Array.from(
            root.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'),
          )
          if (focusable.length === 0) {
            event.preventDefault()
            if (typeof root.focus === 'function') root.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey && (active === first || active === root)) {
            event.preventDefault()
            if (typeof last.focus === 'function') last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            if (typeof first.focus === 'function') first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
      }, [open, busy, manager])
      if (!open) return null
      const entries = Array.isArray(state.entries) ? state.entries : []
      const editable = state.available === true
        && state.status === 'ready'
        && state.writable === true
        && !busy
      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('div', {
          key: 'overlay',
          className: 'dsh-cpa-root',
          'data-window-drag-exclude': '',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && !busy) manager.closeManage()
          },
        },
          h('div', { key: 'mask', className: 'dsh-cpa-mask', 'aria-hidden': 'true' }),
          h('div', {
            key: 'dialog',
            className: 'dsh-cpa-dialog',
            'data-window-drag-exclude': '',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'dsh-cpa-suppressed-title',
            'aria-describedby': 'dsh-cpa-suppressed-desc',
            'aria-busy': busy,
            tabIndex: -1,
            ref: dialogRef,
          },
            h('h2', { id: 'dsh-cpa-suppressed-title', className: 'dsh-cpa-title' }, t('suppressed.title')),
            h('p', { id: 'dsh-cpa-suppressed-desc', className: 'dsh-cpa-desc' }, t('suppressed.description')),
            state.error ? h('p', { className: 'dsh-cpa-error', role: 'alert' }, t(state.error)) : null,
            entries.length === 0
              ? h('p', { className: 'dsh-cpa-desc' }, t('suppressed.empty'))
              : h('ul', { className: 'dsh-cpa-list' }, entries.map((entry) =>
                h('li', { key: entry, className: 'dsh-cpa-list-item' },
                  h('span', { className: 'dsh-cpa-suppressed-path' }, entry),
                  h('button', {
                    type: 'button',
                    className: 'dsh-cpa-action',
                    disabled: !editable,
                    onClick: () => { void manager.unsuppress(entry) },
                  }, t('action.unsuppress'))))),
            h('div', { className: 'dsh-cpa-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-cpa-btn',
                disabled: busy,
                onClick: () => manager.closeManage(),
              }, t('dialog.close'))))))
    }

    const CODE_KEYWORDS = {
      js: new Set(('const let var function return if else for while do switch case default break continue new class extends import export from as async await try catch finally throw typeof instanceof in of this super null undefined true false void delete yield static get set interface type enum implements public private protected readonly declare namespace abstract constructor').split(/\s+/)),
      python: new Set(('def class return if elif else for while in not and or import from as pass break continue try except finally raise with lambda yield async await None True False self is global nonlocal assert del match case').split(/\s+/)),
      go: new Set(('package import func return if else for range switch case default break continue defer go struct interface map chan var const type nil true false fallthrough select').split(/\s+/)),
      rust: new Set(('fn let mut if else match for while loop return struct enum impl trait pub use mod crate self super async await move where const static ref type dyn true false unsafe extern as in').split(/\s+/)),
      java: new Set(('public private protected static final class interface void int long double float boolean char byte short if else for while do switch case default break continue return new throw throws try catch finally package import extends implements null true false const struct typedef unsigned signed sizeof enum union volatile extern inline template namespace using auto this super string var val fun when object override open data sealed').split(/\s+/)),
      shell: new Set(('if then else elif fi for in do done case esac function return exit export local readonly while until select time coproc').split(/\s+/)),
      sql: new Set(('select from where insert into values update set delete create table alter drop join left right inner outer on as and or not null is like in order by group having limit offset distinct union all primary key foreign references default index view begin commit rollback').split(/\s+/)),
      ruby: new Set(('def class module end if elsif else unless while until for in do return yield begin rescue ensure raise require require_relative attr_accessor attr_reader attr_writer self nil true false and or not').split(/\s+/)),
      php: new Set(('function class if else elseif foreach for while do switch case break continue return echo print new try catch finally throw public private protected static const use namespace extends implements interface array null true false').split(/\s+/)),
      css: new Set(),
      html: new Set(),
      json: new Set(),
      yaml: new Set(),
      toml: new Set(),
      markdown: new Set(),
      plain: new Set(),
    }
    const CODE_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'None', 'True', 'False', 'nil', 'NULL'])
    const LANGUAGE_BY_EXTENSION = {
      js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', mts: 'js', cts: 'js',
      json: 'json', jsonc: 'json',
      css: 'css', scss: 'css', less: 'css',
      html: 'html', htm: 'html', xml: 'html', svg: 'html', vue: 'html',
      sh: 'shell', bash: 'shell', zsh: 'shell',
      py: 'python', pyw: 'python',
      go: 'go', rs: 'rust', java: 'java', kt: 'java', kts: 'java', scala: 'java', cs: 'java',
      c: 'c', h: 'c', cc: 'c', cpp: 'c', cxx: 'c', hpp: 'c', hh: 'c', m: 'c', mm: 'c',
      yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'toml',
      sql: 'sql', rb: 'ruby', php: 'php',
      md: 'markdown', markdown: 'markdown', mdx: 'markdown',
    }
    const LANGUAGE_BY_NAME = {
      js: 'js', javascript: 'js', jsx: 'js', ts: 'js', typescript: 'js', tsx: 'js',
      json: 'json', css: 'css', scss: 'css', less: 'css',
      html: 'html', xml: 'html', svg: 'html', vue: 'html',
      sh: 'shell', bash: 'shell', zsh: 'shell', shell: 'shell',
      py: 'python', python: 'python', go: 'go', golang: 'go', rs: 'rust', rust: 'rust',
      java: 'java', kt: 'java', kotlin: 'java', cs: 'java',
      c: 'c', h: 'c', cpp: 'c', cxx: 'c', cc: 'c',
      yml: 'yaml', yaml: 'yaml', toml: 'toml', ini: 'toml', sql: 'sql',
      rb: 'ruby', ruby: 'ruby', php: 'php', md: 'markdown', markdown: 'markdown', mdx: 'markdown',
      text: 'plain', plaintext: 'plain', plain: 'plain',
    }

    function languageOfFile(path) {
      const name = String(path).split('/').pop().toLowerCase()
      if (name === 'makefile' || name === 'dockerfile') return 'shell'
      const dot = name.lastIndexOf('.')
      if (dot < 0) return 'plain'
      return LANGUAGE_BY_EXTENSION[name.slice(dot + 1)] || 'plain'
    }

    function languageOfFence(info) {
      const first = String(info).trim().split(/\s+/)[0].toLowerCase()
      return LANGUAGE_BY_NAME[first] || 'plain'
    }

    function tokenizeCode(source, language = 'plain') {
      const lang = language || 'plain'
      const keywords = CODE_KEYWORDS[lang] || CODE_KEYWORDS.plain
      const tokens = []
      const push = (type, value) => { if (value !== '') tokens.push({ type, text: value }) }
      const s = String(source)
      let i = 0
      while (i < s.length) {
        const ch = s[i]
        if (/\s/.test(ch)) {
          let j = i + 1
          while (j < s.length && /\s/.test(s[j])) j++
          push('plain', s.slice(i, j))
          i = j
          continue
        }
        if ((lang === 'html' || lang === 'markdown') && s.startsWith('<!--', i)) {
          const end = s.indexOf('-->', i + 4)
          const j = end < 0 ? s.length : end + 3
          push('comment', s.slice(i, j))
          i = j
          continue
        }
        if (s.startsWith('/*', i) && (lang === 'js' || lang === 'json' || lang === 'css' || lang === 'go' || lang === 'rust' || lang === 'java' || lang === 'c' || lang === 'sql' || lang === 'php')) {
          const end = s.indexOf('*/', i + 2)
          const j = end < 0 ? s.length : end + 2
          push('comment', s.slice(i, j))
          i = j
          continue
        }
        if (s.startsWith('//', i) && (lang === 'js' || lang === 'json' || lang === 'css' || lang === 'go' || lang === 'rust' || lang === 'java' || lang === 'c' || lang === 'php')) {
          let j = i + 2
          while (j < s.length && s[j] !== '\n') j++
          push('comment', s.slice(i, j))
          i = j
          continue
        }
        if (s.startsWith('--', i) && lang === 'sql') {
          let j = i + 2
          while (j < s.length && s[j] !== '\n') j++
          push('comment', s.slice(i, j))
          i = j
          continue
        }
        if (ch === '#' && (lang === 'python' || lang === 'shell' || lang === 'yaml' || lang === 'toml' || lang === 'ruby')) {
          let j = i + 1
          while (j < s.length && s[j] !== '\n') j++
          push('comment', s.slice(i, j))
          i = j
          continue
        }
        if (ch === '"' || ch === "'" || (ch === '`' && (lang === 'js' || lang === 'markdown'))) {
          let delim = ch
          if ((ch === '"' || ch === "'") && (lang === 'python' || lang === 'ruby') && s.startsWith(ch + ch + ch, i)) {
            delim = ch + ch + ch
          }
          let j = i + delim.length
          const multiline = delim.length > 1 || ch === '`'
          while (j < s.length) {
            if (s[j] === '\\') { j += 2; continue }
            if (s.startsWith(delim, j)) { j += delim.length; break }
            if (!multiline && s[j] === '\n') break
            j++
          }
          push('string', s.slice(i, j))
          i = j
          continue
        }
        if (lang === 'html' && ch === '<') {
          const match = /^<\/?[A-Za-z][\w:-]*/.exec(s.slice(i))
          if (match) { push('tag', match[0]); i += match[0].length; continue }
        }
        if (lang === 'css' && ch === '#') {
          const match = /^#[0-9a-fA-F]{3,8}\b/.exec(s.slice(i))
          if (match) { push('number', match[0]); i += match[0].length; continue }
        }
        if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
          const match = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?|\.\d[\d_]*(?:[eE][+-]?\d+)?)n?/.exec(s.slice(i))
          if (match) { push('number', match[0]); i += match[0].length; continue }
        }
        if (/[A-Za-z_$]/.test(ch)) {
          const match = /^[A-Za-z_$][\w$]*/.exec(s.slice(i))
          const word = match[0]
          let type = 'plain'
          if (CODE_LITERALS.has(word)) type = 'literal'
          else if (keywords.has(lang === 'sql' ? word.toLowerCase() : word)) type = 'keyword'
          else {
            let j = i + word.length
            while (j < s.length && (s[j] === ' ' || s[j] === '\t')) j++
            if (s[j] === '(') type = 'function'
            else if (lang === 'html' && s[j] === '=') type = 'attribute'
            else if ((lang === 'css' || lang === 'yaml' || lang === 'toml' || lang === 'json') && s[j] === ':') type = 'property'
          }
          push(type, word)
          i += word.length
          continue
        }
        if ('{}[]();,.:'.includes(ch)) { push('punctuation', ch); i++; continue }
        if ('+-*/%=<>!&|^~?'.includes(ch)) {
          let j = i + 1
          while (j < s.length && '+-*/%=<>!&|^~?'.includes(s[j])) j++
          push('operator', s.slice(i, j))
          i = j
          continue
        }
        push('plain', ch)
        i++
      }
      return tokens
    }

    function codeTokenLines(source, language) {
      const lines = [[]]
      for (const token of tokenizeCode(source, language)) {
        const parts = token.text.split('\n')
        for (let p = 0; p < parts.length; p++) {
          if (p > 0) lines.push([])
          if (parts[p] !== '') lines[lines.length - 1].push({ type: token.type, text: parts[p] })
        }
      }
      return lines
    }

    function renderCodeTokens(tokens) {
      return tokens.map((token, index) => token.type === 'plain'
        ? token.text
        : h('span', { key: index, className: 'dsh-cpa-tok-' + token.type }, token.text))
    }

    function safeMarkdownUrl(value, image) {
      const url = String(value).trim()
      if (url.startsWith('#')) return url
      if (/^https?:\/\//i.test(url)) return url
      if (!image && /^mailto:/i.test(url)) return url
      return undefined
    }

    function renderInlineMarkdown(source, keyPrefix = 'md-inline') {
      const s = String(source)
      const nodes = []
      let buffer = ''
      let counter = 0
      const flush = () => { if (buffer !== '') { nodes.push(buffer); buffer = '' } }
      const nextKey = () => keyPrefix + '-' + (counter++)
      const add = (type, props = {}, ...children) => {
        nodes.push(h(type, { ...props, key: nextKey() }, ...children))
      }
      let i = 0
      while (i < s.length) {
        const ch = s[i]
        if (ch === '\\' && i + 1 < s.length) { buffer += s[i + 1]; i += 2; continue }
        if (ch === '`') {
          let j = i + 1
          while (s[j] === '`') j++
          const fence = '`'.repeat(j - i)
          const end = s.indexOf(fence, j)
          if (end >= 0) {
            flush()
            add('code', { className: 'dsh-cpa-md-inline-code' }, s.slice(j, end))
            i = end + fence.length
            continue
          }
          buffer += ch
          i++
          continue
        }
        if (ch === '!' && s[i + 1] === '[') {
          const match = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(s.slice(i))
          if (match) {
            const safe = safeMarkdownUrl(match[2], true)
            flush()
            if (safe !== undefined) add('img', { className: 'dsh-cpa-md-image', src: safe, alt: match[1], loading: 'lazy' })
            else buffer += match[1]
            i += match[0].length
            continue
          }
        }
        if (ch === '[') {
          const match = /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(s.slice(i))
          if (match) {
            const safe = safeMarkdownUrl(match[2], false)
            flush()
            if (safe !== undefined) {
              add('a', { className: 'dsh-cpa-md-link', href: safe, target: '_blank', rel: 'noopener noreferrer' },
                ...renderInlineMarkdown(match[1], nextKey()))
            } else {
              buffer += match[1]
            }
            i += match[0].length
            continue
          }
        }
        if (s.startsWith('**', i) || s.startsWith('__', i)) {
          const marker = s.slice(i, i + 2)
          const end = s.indexOf(marker, i + 2)
          if (end > i + 2) {
            flush()
            add('strong', {}, ...renderInlineMarkdown(s.slice(i + 2, end), nextKey()))
            i = end + 2
            continue
          }
        }
        if (s.startsWith('~~', i)) {
          const end = s.indexOf('~~', i + 2)
          if (end > i + 2) {
            flush()
            add('del', {}, ...renderInlineMarkdown(s.slice(i + 2, end), nextKey()))
            i = end + 2
            continue
          }
        }
        if ((ch === '*' || ch === '_') && s[i + 1] !== ch) {
          const end = s.indexOf(ch, i + 1)
          if (end > i + 1) {
            flush()
            add('em', {}, ...renderInlineMarkdown(s.slice(i + 1, end), nextKey()))
            i = end + 1
            continue
          }
        }
        buffer += ch
        i++
      }
      flush()
      return nodes
    }

    function splitMarkdownTableRow(line) {
      let row = line.trim()
      if (row.startsWith('|')) row = row.slice(1)
      if (row.endsWith('|')) row = row.slice(0, -1)
      return row.split('|').map((cell) => cell.trim())
    }

    function isMarkdownTableSeparator(line) {
      return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
    }

    let mermaidBlockSeq = 0

    function sanitizeMermaidSvg(svg) {
      if (typeof svg !== 'string' || svg === '') return ''
      let out = svg
      out = out.replace(/<\s*(script|iframe|object|embed|foreignObject)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      out = out.replace(/<\s*(script|iframe|object|embed|foreignObject)\b[^>]*\/?\s*>/gi, '')
      out = out.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      out = out.replace(/\s(?:href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript|data):[^"]*"|'\s*(?:javascript|data):[^']*'|(?:javascript|data):[^\s>]+)/gi, '')
      out = out.replace(/\sstyle\s*=\s*(?:"[^"]*"|'[^']*')/gi, (match) => match
        .replace(/url\s*\(\s*(['"]?)\s*(?:javascript|data):[^)]*\)/gi, '')
        .replace(/expression\s*\([^)]*\)/gi, ''))
      return out
    }

    function createMermaidRenderManager(deps = {}) {
      const loadRenderer = deps.loadRenderer
      let loaderPromise = null
      let queue = Promise.resolve()
      const getRenderer = () => {
        if (loaderPromise === null) {
          loaderPromise = Promise.resolve().then(() => {
            if (typeof loadRenderer !== 'function') throw new Error('mermaid-renderer-unavailable')
            return loadRenderer()
          }).then((module) => {
            if (module && typeof module.renderMermaidSvg === 'function') return module.renderMermaidSvg
            if (typeof module === 'function') return module
            if (module && module.default && typeof module.default.renderMermaidSvg === 'function') {
              return module.default.renderMermaidSvg.bind(module.default)
            }
            throw new Error('mermaid-renderer-unavailable')
          })
        }
        return loaderPromise
      }
      const render = (source, id, colorScheme) => {
        if (typeof source !== 'string' || source.length > MAX_MERMAID_SOURCE) {
          return Promise.reject(new Error('mermaid-source-too-large'))
        }
        const task = async () => {
          const renderer = await getRenderer()
          const result = await renderer(source, String(id), colorScheme === 'dark' ? 'dark' : 'default')
          return sanitizeMermaidSvg(result)
        }
        const run = queue.then(task, task)
        queue = run.then(() => undefined, () => undefined)
        return run
      }
      return { render }
    }

    function createMermaidBlockController(deps = {}) {
      let generation = 0
      let current = { status: 'loading', source: '', svg: null, error: null, id: null }
      const nextId = typeof deps.nextId === 'function'
        ? deps.nextId
        : () => 'dsh-cpa-mermaid-' + (++mermaidBlockSeq)
      const set = (patch) => {
        current = { ...current, ...patch }
        if (typeof deps.onState === 'function') deps.onState(current)
      }
      const load = (source, colorScheme) => {
        const gen = ++generation
        const id = nextId()
        set({ status: 'loading', source, svg: null, error: null, id })
        const renderFn = deps.render
        if (typeof renderFn !== 'function') {
          set({ status: 'error', error: 'unavailable', svg: null })
          return Promise.resolve(current)
        }
        return Promise.resolve()
          .then(() => renderFn(source, id, colorScheme === 'dark' ? 'dark' : 'default'))
          .then((svg) => {
            if (gen !== generation) return current
            if (typeof svg !== 'string' || svg === '') throw new Error('mermaid-invalid-output')
            set({ status: 'ready', svg: sanitizeMermaidSvg(svg), error: null })
            return current
          })
          .catch(() => {
            if (gen !== generation) return current
            set({ status: 'error', svg: null, error: 'unavailable' })
            return current
          })
      }
      const cancel = () => { generation += 1 }
      return { load, cancel, getState: () => current }
    }

    function mermaidElement(props) {
      const state = props && typeof props === 'object' ? props : {}
      const t = typeof state.t === 'function' ? state.t : (key) => key
      const source = typeof state.source === 'string' ? state.source : ''
      if (state.status === 'error') {
        return h('div', { className: 'dsh-cpa-mermaid dsh-cpa-mermaid-error' },
          h('div', { role: 'alert' }, t('files.mermaidError')),
          h('pre', { className: 'dsh-cpa-md-pre' },
            h('code', { className: 'dsh-cpa-md-code' },
              ...renderCodeTokens(tokenizeCode(source, 'plain')))))
      }
      if (state.status === 'ready') {
        return h('div', {
          className: 'dsh-cpa-mermaid',
          role: 'img',
          'aria-label': t('files.mermaidLabel'),
          dangerouslySetInnerHTML: { __html: sanitizeMermaidSvg(state.svg || '') },
        })
      }
      return h('div', { className: 'dsh-cpa-mermaid dsh-cpa-mermaid-loading', role: 'status' },
        t('files.mermaidLoading'))
    }

    function MermaidBlock(props) {
      const { source, render, colorScheme, t } = props
      const [state, setState] = React.useState({
        status: 'loading', source: '', svg: null, error: null, id: null,
      })
      const renderRef = React.useRef(render)
      renderRef.current = render
      const controllerRef = React.useRef(null)
      if (controllerRef.current === null) {
        controllerRef.current = createMermaidBlockController({
          render: (text, id, scheme) => {
            const current = renderRef.current
            if (typeof current !== 'function') return Promise.reject(new Error('mermaid-renderer-unavailable'))
            return current(text, id, scheme)
          },
          onState: setState,
        })
      }
      React.useEffect(() => {
        const controller = controllerRef.current
        if (!controller) return undefined
        controller.load(source, colorScheme)
        return () => { controller.cancel() }
      }, [source, colorScheme])
      return mermaidElement({ status: state.status, source, svg: state.svg, error: state.error, t })
    }

    function renderMarkdown(text, keyPrefix = 'md', options) {
      const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let i = 0
      let blockKey = 0
      const addBlock = (type, props, ...children) => {
        blocks.push(h(type, { key: keyPrefix + '-' + (blockKey++), ...props }, ...children))
      }
      while (i < lines.length) {
        const line = lines[i]
        if (/^\s*$/.test(line)) { i++; continue }
        const fenceMatch = /^\s*(```|~~~)\s*([^`]*)$/.exec(line)
        if (fenceMatch) {
          const fence = fenceMatch[1][0]
          const info = fenceMatch[2].trim().split(/\s+/)[0] || ''
          const code = []
          i++
          const close = fence === '`' ? /^\s*```+\s*$/ : /^\s*~~~+\s*$/
          while (i < lines.length && !close.test(lines[i])) { code.push(lines[i]); i++ }
          if (i < lines.length) i++
          if (info.toLowerCase() === 'mermaid' && options && typeof options.renderMermaid === 'function') {
            const blockId = keyPrefix + '-mermaid-' + blockKey
            addBlock('div', { className: 'dsh-cpa-md-mermaid-block' },
              options.renderMermaid(code.join('\n'), blockId))
            continue
          }
          const lang = languageOfFence(info)
          addBlock('pre', { className: 'dsh-cpa-md-pre' },
            h('code', { className: 'dsh-cpa-md-code' }, ...renderCodeTokens(tokenizeCode(code.join('\n'), lang))))
          continue
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line)
        if (heading) {
          const level = Math.min(heading[1].length, 6)
          addBlock('h' + level, { className: 'dsh-cpa-md-heading' },
            ...renderInlineMarkdown(heading[2], keyPrefix + '-h' + blockKey))
          i++
          continue
        }
        if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
          addBlock('hr', { className: 'dsh-cpa-md-hr' })
          i++
          continue
        }
        if (/^\s*>/.test(line)) {
          const quote = []
          while (i < lines.length && /^\s*>/.test(lines[i])) {
            quote.push(lines[i].replace(/^\s*>\s?/, ''))
            i++
          }
          addBlock('blockquote', { className: 'dsh-cpa-md-quote' },
            ...renderMarkdown(quote.join('\n'), keyPrefix + '-q' + blockKey, options))
          continue
        }
        if (line.includes('|') && i + 1 < lines.length && isMarkdownTableSeparator(lines[i + 1])) {
          const header = splitMarkdownTableRow(line)
          i += 2
          const rows = []
          while (i < lines.length && !/^\s*$/.test(lines[i]) && lines[i].includes('|')) {
            rows.push(splitMarkdownTableRow(lines[i]))
            i++
          }
          addBlock('table', { className: 'dsh-cpa-md-table' },
            h('thead', { key: 'head' },
              h('tr', {},
                ...header.map((cell, index) =>
                  h('th', { key: index }, ...renderInlineMarkdown(cell, keyPrefix + '-th' + index))))),
            rows.length > 0
              ? h('tbody', { key: 'body' },
                ...rows.map((row, rowIndex) =>
                  h('tr', { key: rowIndex },
                    ...header.map((_, cellIndex) =>
                      h('td', { key: cellIndex },
                        ...renderInlineMarkdown(row[cellIndex] || '', keyPrefix + '-td' + rowIndex + '-' + cellIndex))))))
              : null)
          continue
        }
        if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) {
          const ordered = /^\s*\d+[.)]\s+/.test(line)
          const items = []
          let itemIndex = 0
          while (i < lines.length && /^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[i])) {
            const itemMatch = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(lines[i])
            let itemText = itemMatch[1]
            let task = null
            const checkbox = /^\[([ xX])\]\s+(.*)$/.exec(itemText)
            if (checkbox) {
              task = checkbox[1].toLowerCase() === 'x' ? '☑' : '☐'
              itemText = checkbox[2]
            }
            items.push(h('li', { key: keyPrefix + '-li' + itemIndex },
              task === null ? null : h('span', { className: 'dsh-cpa-md-task' }, task + ' '),
              ...renderInlineMarkdown(itemText, keyPrefix + '-li' + itemIndex)))
            itemIndex++
            i++
          }
          addBlock(ordered ? 'ol' : 'ul', { className: 'dsh-cpa-md-list' }, ...items)
          continue
        }
        const paragraph = [line]
        i++
        while (i < lines.length && !/^\s*$/.test(lines[i])
          && !/^\s*(```|~~~)/.test(lines[i])
          && !/^#{1,6}\s+/.test(lines[i])
          && !/^\s*>/.test(lines[i])
          && !/^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[i])
          && !/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(lines[i])) {
          paragraph.push(lines[i])
          i++
        }
        addBlock('p', { className: 'dsh-cpa-md-p' },
          ...renderInlineMarkdown(paragraph.join('\n'), keyPrefix + '-p' + blockKey))
      }
      return blocks
    }

    function splitReviewHunkRows(hunk) {
      const rows = []
      let oldNo = hunk && Number.isFinite(hunk.oldStart) ? hunk.oldStart : 0
      let newNo = hunk && Number.isFinite(hunk.newStart) ? hunk.newStart : 0
      let deletions = []
      let additions = []
      const flush = () => {
        const count = Math.max(deletions.length, additions.length)
        for (let index = 0; index < count; index++) {
          const left = deletions[index]
          const right = additions[index]
          rows.push({
            left: left === undefined ? null : left,
            right: right === undefined ? null : right,
          })
        }
        deletions = []
        additions = []
      }
      const lines = hunk && Array.isArray(hunk.lines) ? hunk.lines : []
      for (const raw of lines) {
        const line = typeof raw === 'string' ? raw : String(raw ?? '')
        const marker = line.charAt(0)
        const text = line.slice(1)
        if (marker === '-') {
          deletions.push({ no: oldNo, text, kind: 'del' })
          oldNo += 1
        } else if (marker === '+') {
          additions.push({ no: newNo, text, kind: 'add' })
          newNo += 1
        } else {
          flush()
          rows.push({
            left: { no: oldNo, text, kind: 'context' },
            right: { no: newNo, text, kind: 'context' },
          })
          oldNo += 1
          newNo += 1
        }
      }
      flush()
      return rows
    }

    function cpaDiffTreeIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
        h('path', { d: 'M3 2v12' }),
        h('path', { d: 'M3 4h5a2 2 0 0 1 2 2v3' }),
        h('path', { d: 'M3 10h5a2 2 0 0 0 2-2V6' }),
        h('circle', { cx: 10, cy: 9, r: 1.4 }))
    }

    function diffSplitBody(diff, text, wrap) {
      const rows = [
        h('div', { key: 'split-head', className: 'dsh-cpa-diff-split-header' },
          h('div', { className: 'dsh-cpa-diff-split-cell' }, text('files.reviewOld')),
          h('div', { className: 'dsh-cpa-diff-split-cell' }, text('files.reviewNew'))),
      ]
      const hunks = diff && Array.isArray(diff.hunks) ? diff.hunks : []
      for (let hunkIndex = 0; hunkIndex < hunks.length; hunkIndex++) {
        const hunk = hunks[hunkIndex] || {}
        const oldStart = Number.isFinite(hunk.oldStart) ? hunk.oldStart : 0
        const oldLines = Number.isFinite(hunk.oldLines) ? hunk.oldLines : 0
        const newStart = Number.isFinite(hunk.newStart) ? hunk.newStart : 0
        const newLines = Number.isFinite(hunk.newLines) ? hunk.newLines : 0
        rows.push(h('div', {
          key: 'hunk-' + hunkIndex, className: 'dsh-cpa-diff-hunk-header',
        }, '@@ -' + oldStart + ',' + oldLines + ' +' + newStart + ',' + newLines + ' @@'))
        const sideRows = splitReviewHunkRows(hunk)
        for (let rowIndex = 0; rowIndex < sideRows.length; rowIndex++) {
          const row = sideRows[rowIndex]
          const cell = (side, key) => {
            const value = row[side]
            const cls = value === null || value === undefined
              ? ' dsh-cpa-diff-empty'
              : (value.kind === 'add' ? ' dsh-cpa-diff-add'
                : (value.kind === 'del' ? ' dsh-cpa-diff-del' : ''))
            return h('div', { key, className: 'dsh-cpa-diff-split-cell' + cls },
              h('span', { className: 'dsh-cpa-diff-num' }, value === null || value === undefined ? '' : String(value.no)),
              h('span', { className: 'dsh-cpa-diff-text' }, value === null || value === undefined ? '' : value.text))
          }
          rows.push(h('div', {
            key: 'row-' + hunkIndex + '-' + rowIndex,
            className: 'dsh-cpa-diff-split-row',
          }, cell('left', 'left'), cell('right', 'right')))
        }
      }
      return h('div', {
        className: 'dsh-cpa-review-body' + (wrap === true ? ' dsh-cpa-review-wrap' : ''),
      }, ...rows)
    }

    function ChangeReviewPanel(props) {
      const { state, t, onSelect, onClose, onToggleWrap } = props
      if (!state || state.status === 'idle') return null
      const text = typeof t === 'function' ? t : (key) => key
      const summary = state.summary
      const files = summary && Array.isArray(summary.files) ? summary.files : []
      const current = files[state.index]
      const header = h('div', { className: 'dsh-cpa-review-header' },
        h('span', { className: 'dsh-cpa-review-title' }, text('files.reviewTitle')),
        files.length > 0
          ? h('select', {
            className: 'dsh-cpa-review-select',
            'aria-label': text('files.reviewSelect'),
            value: String(state.index),
            onChange: (event) => {
              const value = event && event.target ? Number(event.target.value) : 0
              if (typeof onSelect === 'function' && Number.isSafeInteger(value)) onSelect(value)
            },
          }, ...files.map((file, index) => {
            const label = file && (file.display || file.path) ? (file.display || file.path) : '#' + (index + 1)
            return h('option', { key: index, value: String(index) }, label)
          }))
          : current && (current.display || current.path)
            ? h('span', { className: 'dsh-cpa-review-title' }, current.display || current.path)
            : null,
        h('button', {
          type: 'button',
          className: 'dsh-cpa-ide-tool' + (state.wrap === true ? ' dsh-cpa-ide-tool-active' : ''),
          'aria-pressed': state.wrap === true,
          'aria-label': text('files.reviewWrap'),
          title: text('files.reviewWrap'),
          onClick: () => { if (typeof onToggleWrap === 'function') onToggleWrap() },
        }, text('files.reviewWrap')),
        h('button', {
          type: 'button',
          className: 'dsh-cpa-ide-tool',
          onClick: () => { if (typeof onClose === 'function') onClose() },
        }, text('files.reviewBack')))
      let body
      if (state.status === 'loading') {
        body = h('div', { className: 'dsh-cpa-review-status', role: 'status' }, text('files.reviewLoading'))
      } else if (state.status === 'error') {
        body = h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          text('files.reviewError'))
      } else if (state.diffStatus === 'loading' || state.diffStatus === 'idle') {
        body = h('div', { className: 'dsh-cpa-review-status', role: 'status' }, text('files.reviewLoading'))
      } else if (state.diffStatus === 'error') {
        body = h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          text('files.reviewError'))
      } else if (!state.diff) {
        body = h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          text('files.reviewError'))
      } else if (state.diff.kind === 'binary') {
        body = h('div', { className: 'dsh-cpa-review-status' }, text('files.reviewBinary'))
      } else if (state.diff.kind === 'oversized') {
        body = h('div', { className: 'dsh-cpa-review-status' }, text('files.reviewOversized'))
      } else if (state.diff.kind === 'text' && Array.isArray(state.diff.hunks)) {
        body = diffSplitBody(state.diff, text, state.wrap === true)
      } else {
        body = h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          text('files.reviewError'))
      }
      return h('div', { className: 'dsh-cpa-review', 'data-cpa-review': '' }, header, body)
    }

    function gitDiffErrorText(state, text) {
      const code = state && typeof state.error === 'string' ? state.error : ''
      if (code === 'forgePanel/not-a-checkout') return text('files.diffNotRepo')
      if (code === 'forgePanel/diff-too-large') return text('files.diffTooLarge')
      if (code === 'git-diff-unavailable') return text('files.diffUnavailable')
      return text('files.diffError')
    }

    function reviewGitDiffState(reviewState) {
      if (!reviewState || reviewState.status === 'idle') return null
      const summary = reviewState.summary
      const summaryFiles = summary && Array.isArray(summary.files) ? summary.files : []
      const files = summaryFiles.map((file, index) => {
        const selected = index === reviewState.index
        const diff = selected ? reviewState.diff : null
        const kind = diff ? diff.kind : null
        const path = file && typeof file.path === 'string' && file.path !== ''
          ? file.path
          : (file && typeof file.display === 'string' && file.display !== '' ? file.display : '#' + (index + 1))
        const added = file && Number.isFinite(file.added) ? file.added
          : (file && Number.isFinite(file.additions) ? file.additions : 0)
        const deleted = file && Number.isFinite(file.deleted) ? file.deleted
          : (file && Number.isFinite(file.deletions) ? file.deletions : 0)
        return {
          path,
          display: file && typeof file.display === 'string' && file.display !== '' ? file.display : path,
          status: 'modified',
          additions: added,
          deletions: deleted,
          binary: Boolean(file && file.binary === true) || kind === 'binary',
          oversized: Boolean(file && file.oversized === true) || kind === 'oversized',
          untracked: false,
          hunks: selected && kind === 'text' && diff && Array.isArray(diff.hunks) ? diff.hunks : [],
        }
      })
      const current = files[reviewState.index]
      return {
        sessionId: reviewState.sessionId,
        status: reviewState.status,
        diffStatus: reviewState.status === 'ready' ? (reviewState.diffStatus || 'ready') : undefined,
        error: reviewState.status === 'error' ? 'review-error' : null,
        files,
        omitted: 0,
        selectedPath: current ? current.path : null,
        wrap: reviewState.wrap === true,
        treeVisible: reviewState.treeVisible !== false,
        collapsed: Array.isArray(reviewState.collapsed) ? reviewState.collapsed : [],
      }
    }

    function GitDiffPanel(props) {
      const { state, t, onToggleWrap, onToggleTree } = props
      if (!state || state.sessionId === null) return null
      const text = typeof t === 'function' ? t : (key) => key
      const files = Array.isArray(state.files) ? state.files : []
      const current = files.find((file) => file && file.path === state.selectedPath) || null
      const header = h('div', { className: 'dsh-cpa-review-header' },
        h('span', { className: 'dsh-cpa-review-title', title: current ? current.path : '' },
          current ? current.path : text('files.gitDiff')),
        h('button', {
          type: 'button',
          className: 'dsh-cpa-ide-tool' + (state.wrap === true ? ' dsh-cpa-ide-tool-active' : ''),
          'aria-pressed': state.wrap === true,
          'aria-label': text('files.reviewWrap'),
          title: text('files.reviewWrap'),
          onClick: () => { if (typeof onToggleWrap === 'function') onToggleWrap() },
        }, text('files.reviewWrap')),
        h('button', {
          type: 'button',
          className: 'dsh-cpa-ide-tool' + (state.treeVisible === true ? ' dsh-cpa-ide-tool-active' : ''),
          'aria-pressed': state.treeVisible === true,
          'aria-label': text('files.diffToggleTree'),
          title: text('files.diffToggleTree'),
          onClick: () => { if (typeof onToggleTree === 'function') onToggleTree() },
        }, cpaDiffTreeIcon()))
      let body
      if (state.status === 'loading' || state.status === 'idle') {
        body = h('div', { className: 'dsh-cpa-review-status', role: 'status' }, text('files.diffLoading'))
      } else if (state.status === 'error') {
        body = h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          gitDiffErrorText(state, text))
      } else if (files.length === 0) {
        body = h('div', { className: 'dsh-cpa-review-status' }, text('files.diffEmpty'))
      } else if (current === null) {
        body = h('div', { className: 'dsh-cpa-review-status' }, text('files.diffLoading'))
      } else if (state.diffStatus === 'loading' || state.diffStatus === 'idle') {
        body = h('div', { className: 'dsh-cpa-review-status', role: 'status' }, text('files.reviewLoading'))
      } else if (state.diffStatus === 'error') {
        body = h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          text('files.reviewError'))
      } else if (current.binary === true) {
        body = h('div', { className: 'dsh-cpa-review-status' }, text('files.reviewBinary'))
      } else if (current.oversized === true) {
        body = h('div', { className: 'dsh-cpa-review-status' }, text('files.reviewOversized'))
      } else if (Array.isArray(current.hunks)) {
        body = diffSplitBody({ kind: 'text', hunks: current.hunks }, text, state.wrap === true)
      } else {
        body = h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          text('files.diffError'))
      }
      return h('div', { className: 'dsh-cpa-review', 'data-cpa-git-diff': '' }, header, body)
    }

    function buildGitDiffTree(files) {
      const root = { dirs: new Map(), files: [], count: 0 }
      for (const file of Array.isArray(files) ? files : []) {
        if (!file || typeof file.path !== 'string' || file.path === '') continue
        const parts = file.path.split('/').filter((part) => part !== '')
        if (parts.length === 0) continue
        let node = root
        for (let index = 0; index < parts.length - 1; index++) {
          const name = parts[index]
          let dir = node.dirs.get(name)
          if (dir === undefined) {
            dir = {
              name,
              path: parts.slice(0, index + 1).join('/'),
              dirs: new Map(),
              files: [],
              count: 0,
            }
            node.dirs.set(name, dir)
          }
          node = dir
        }
        node.files.push(file)
      }
      const countFiles = (node) => {
        let total = node.files.length
        for (const dir of node.dirs.values()) total += countFiles(dir)
        node.count = total
        return total
      }
      countFiles(root)
      return root
    }

    function GitDiffTree(props) {
      const { state, t, onSelect, onToggleDir } = props
      const text = typeof t === 'function' ? t : (key) => key
      if (!state || state.sessionId === null) return null
      const files = Array.isArray(state.files) ? state.files : []
      if (state.status === 'loading' || state.status === 'idle') {
        return h('div', { className: 'dsh-cpa-review-status', role: 'status' }, text('files.diffLoading'))
      }
      if (state.status === 'error') {
        return h('div', { className: 'dsh-cpa-review-status dsh-cpa-review-error', role: 'alert' },
          gitDiffErrorText(state, text))
      }
      if (files.length === 0) {
        return h('div', { className: 'dsh-cpa-review-status' }, text('files.diffEmpty'))
      }
      const collapsed = new Set(Array.isArray(state.collapsed) ? state.collapsed : [])
      const root = buildGitDiffTree(files)
      const statusOf = (file) => file.untracked === true ? 'untracked' : file.status
      const badgeOf = (file) => {
        const status = statusOf(file)
        return status === 'added' ? 'A'
          : status === 'deleted' ? 'D'
            : status === 'renamed' ? 'R'
              : status === 'untracked' ? 'U'
                : 'M'
      }
      const badgeClassOf = (file) => {
        const status = statusOf(file)
        return status === 'added' || status === 'untracked' ? 'added'
          : status === 'deleted' ? 'deleted'
            : status === 'renamed' ? 'renamed' : 'modified'
      }
      const fileRow = (file, depth) => h('button', {
        key: 'file-' + file.path,
        type: 'button',
        role: 'treeitem',
        className: 'dsh-cpa-diff-tree-row' + (state.selectedPath === file.path ? ' dsh-cpa-diff-tree-active' : ''),
        title: file.path,
        'aria-selected': state.selectedPath === file.path,
        style: { paddingLeft: (8 + depth * 14) + 'px' },
        onClick: () => { if (typeof onSelect === 'function') onSelect(file.path) },
      },
        h('span', { className: 'dsh-cpa-diff-tree-status dsh-cpa-diff-tree-' + badgeClassOf(file) }, badgeOf(file)),
        h('span', { className: 'dsh-cpa-diff-tree-path' }, file.path.split('/').filter(Boolean).pop() || file.path),
        file.binary === true
          ? h('span', { className: 'dsh-cpa-diff-tree-counts' }, 'bin')
          : h('span', { className: 'dsh-cpa-diff-tree-counts' },
            h('span', { className: 'dsh-cpa-diff-tree-added' }, '+' + String(file.additions ?? 0)),
            ' ',
            h('span', { className: 'dsh-cpa-diff-tree-deleted' }, '−' + String(file.deletions ?? 0))))
      const renderNode = (node, depth) => {
        const children = []
        const dirs = Array.from(node.dirs.values()).sort((a, b) =>
          a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
        for (const dir of dirs) {
          const isCollapsed = collapsed.has(dir.path)
          const rows = [
            h('button', {
              key: 'dir-row-' + dir.path,
              type: 'button',
              role: 'treeitem',
              className: 'dsh-cpa-diff-tree-row dsh-cpa-diff-tree-dirrow',
              'aria-expanded': !isCollapsed,
              title: dir.path,
              style: { paddingLeft: (8 + depth * 14) + 'px' },
              onClick: () => { if (typeof onToggleDir === 'function') onToggleDir(dir.path) },
            },
              h('span', { className: 'dsh-cpa-diff-tree-chevron' }, isCollapsed ? '▸' : '▾'),
              h('span', { className: 'dsh-cpa-diff-tree-dirname' }, dir.name + '/'),
              h('span', { className: 'dsh-cpa-diff-tree-dircount' }, String(dir.count))),
          ]
          if (!isCollapsed) rows.push(...renderNode(dir, depth + 1))
          children.push(h('div', { key: 'dir-' + dir.path }, ...rows))
        }
        const orderedFiles = node.files.slice().sort((a, b) =>
          a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
        for (const file of orderedFiles) children.push(fileRow(file, depth))
        return children
      }
      return h('div', {
        className: 'dsh-cpa-diff-tree',
        role: 'tree',
        'aria-label': text('files.diffTree'),
      }, ...renderNode(root, 0))
    }

    function ProjectFilesTerminal(props) {
      const { model, component, theme, t, restart } = props
      const [, forceRender] = React.useState(0)
      React.useEffect(() => {
        if (!model || !model.state || typeof model.state.subscribe !== 'function') return undefined
        return model.state.subscribe(() => forceRender((count) => count + 1))
      }, [model])
      const tabInfoRef = React.useRef(null)
      if (tabInfoRef.current === null) {
        tabInfoRef.current = {
          tab: {
            id: MODAL_TERMINAL_KEY,
            visible: true,
            actions: { openTab: () => { if (typeof restart === 'function') restart() } },
          },
        }
      }
      const tabInfo = tabInfoRef.current
      const useTabInfo = () => tabInfo
      const useTerminal = (key, selector) => {
        const value = model && model.state && typeof model.state.getSnapshot === 'function'
          ? model.state.getSnapshot()
          : undefined
        return typeof selector === 'function' ? selector(value) : value
      }
      const view = () => model
      const useTheme = (selector) => typeof selector === 'function' ? selector(theme) : theme
      return h(component, { useTabInfo, useTerminal, useTheme, view, t })
    }

    function ProjectFilesModalHost(props) {
      const state = props.useModal((value) => value)
      const treeState = props.useTree(state && state.sessionId !== null ? state.sessionId : null, (value) => value)
      const viewerState = props.useViewer(state && state.sessionId !== null ? state.sessionId : null, (value) => value)
      const transport = typeof props.useFilesTransport === 'function'
        ? props.useFilesTransport((value) => value)
        : { status: 'ready' }
      if (!state || state.open !== true) return null
      const {
        useModal: _useModal,
        useTree: _useTree,
        useViewer: _useViewer,
        useFilesTransport: _useFilesTransport,
        setModalView,
        ...rest
      } = props
      return h(ProjectFilesModal, {
        ...rest,
        key: state.sessionId,
        state,
        treeState,
        viewerState,
        transport,
        view: state.view === 'terminal' || state.view === 'diff' ? state.view : 'files',
        onViewChange: setModalView,
      })
    }

    function ProjectFilesModal(props) {
      const {
        state,
        treeState,
        viewerState,
        transport,
        useProjects,
        openProject,
        close,
        refresh,
        toggleDirectory,
        openFile,
        pinFile,
        closeFile,
        setActiveFile,
        loadMoreFile,
        reloadFile,
        setWrap,
        setMarkdownSource,
        openInPreview,
        canOpenPreview,
        t,
        renderFactorySlot,
        useModalTerminal,
        setTerminalActive,
        restartTerminal,
        useTheme,
        terminalT,
        getTerminalComponent,
        renderMermaidSvg,
        useChangeReview,
        closeChangeReview,
        selectChangeReviewIndex,
        toggleChangeReviewWrap,
        toggleChangeReviewTree,
        toggleChangeReviewDir,
        refreshChangeReview,
        useGitDiff,
        loadGitDiff,
        refreshGitDiff,
        selectGitDiffFile,
        toggleGitDiffDir,
        toggleGitDiffWrap,
        toggleGitDiffTree,
      } = props
      const sessionId = state.sessionId
      const snapshot = typeof useProjects === 'function' ? useProjects(sessionId, (value) => value) : {}
      const transportStatus = transport && typeof transport.status === 'string' ? transport.status : 'ready'
      const [internalView, setInternalView] = React.useState('files')
      const view = props.view === 'files' || props.view === 'terminal' || props.view === 'diff'
        ? props.view : internalView
      const setView = (next) => {
        if (typeof props.onViewChange === 'function') props.onViewChange(next)
        setInternalView(next)
      }
      const terminalState = typeof useModalTerminal === 'function'
        ? useModalTerminal((value) => value)
        : { sessionId: null, key: MODAL_TERMINAL_KEY, contentId: null, model: null, available: false, phase: 'idle', error: null }
      const themeSnapshot = typeof useTheme === 'function' ? useTheme((value) => value) : FALLBACK_THEME
      const mermaidColorScheme = themeSnapshot && themeSnapshot.active
        && themeSnapshot.active.colorScheme === 'dark' ? 'dark' : 'default'
      const terminalText = typeof terminalT === 'function' ? terminalT() : null
      const terminalComponent = typeof getTerminalComponent === 'function' ? getTerminalComponent() : null
      const reviewState = typeof useChangeReview === 'function' ? useChangeReview((value) => value) : null
      const reviewActive = reviewState !== null && reviewState !== undefined
        && reviewState.sessionId === sessionId && reviewState.status !== 'idle'
      const gitDiffState = typeof useGitDiff === 'function' ? useGitDiff((value) => value) : null
      const reviewDiffState = reviewActive ? reviewGitDiffState(reviewState) : null
      const activeDiffState = reviewActive ? reviewDiffState : gitDiffState
      const activeDiffTreeActive = view === 'diff' && activeDiffState !== null && activeDiffState !== undefined
        && activeDiffState.treeVisible !== false
      const loadGitDiffRef = React.useRef(loadGitDiff)
      loadGitDiffRef.current = loadGitDiff
      React.useEffect(() => {
        if (view !== 'diff') return
        const load = loadGitDiffRef.current
        if (typeof load === 'function') load(sessionId)
      }, [sessionId, view])
      const setTerminalActiveRef = React.useRef(setTerminalActive)
      setTerminalActiveRef.current = setTerminalActive
      React.useEffect(() => {
        const activate = setTerminalActiveRef.current
        if (typeof activate === 'function') activate(view === 'terminal' ? sessionId : null)
      }, [sessionId, view])
      React.useEffect(() => () => {
        const activate = setTerminalActiveRef.current
        if (typeof activate === 'function') activate(null)
      }, [sessionId])
      React.useEffect(() => {
        if (transportStatus === 'ready' && state.open === true && treeState && treeState.error) {
          if (typeof refresh === 'function') refresh()
        }
      }, [transportStatus])
      const dialogRef = React.useRef(null)
      const previousFocus = React.useRef(null)
      const closeRef = React.useRef(close)
      const lastTreeOpenRef = React.useRef({ path: '', time: 0 })
      closeRef.current = close
      React.useEffect(() => {
        const doc = typeof document !== 'undefined' ? document : undefined
        if (!doc) return
        previousFocus.current = doc.activeElement
        if (dialogRef.current && typeof dialogRef.current.focus === 'function') dialogRef.current.focus()
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            if (typeof event.stopPropagation === 'function') event.stopPropagation()
            if (typeof closeRef.current === 'function') closeRef.current()
            return
          }
          if (event.key !== 'Tab') return
          const rootElement = dialogRef.current
          if (rootElement === null || typeof rootElement.querySelectorAll !== 'function') return
          const focusable = Array.from(
            rootElement.querySelectorAll('button:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'),
          )
          if (focusable.length === 0) {
            event.preventDefault()
            if (typeof rootElement.focus === 'function') rootElement.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = doc.activeElement
          if (event.shiftKey && (active === first || active === rootElement)) {
            event.preventDefault()
            if (typeof last.focus === 'function') last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            if (typeof first.focus === 'function') first.focus()
          }
        }
        doc.addEventListener('keydown', onKeyDown, true)
        return () => {
          doc.removeEventListener('keydown', onKeyDown, true)
          const previous = previousFocus.current
          if (previous && previous.isConnected !== false && typeof previous.focus === 'function') previous.focus()
        }
      }, [])
      const projects = projectFilesFromSnapshot(snapshot)
      const root = treeState && typeof treeState.root === 'string' ? treeState.root : ''
      const optionProjects = projects.slice()
      if (root !== '' && !optionProjects.some((project) => project.root === root)) {
        const title = state.title || (treeState && treeState.title) || baseName(root)
        optionProjects.unshift({ root, name: title })
      }
      const options = []
      for (const project of optionProjects) {
        options.push(h('option', { key: project.root, value: project.root },
          project.name + ' — ' + abbreviatePath(project.root, snapshot.home)))
      }
      const tree = treeState || { root: null, title: '', entries: [], directories: {}, expanded: [], error: null }
      const viewer = viewerState || { sessionId: null, tabs: [], activePath: null, files: {}, wrap: false }
      const activeFile = viewer.activePath !== null && viewer.files ? viewer.files[viewer.activePath] : null
      const activeLanguage = activeFile && typeof activeFile.path === 'string'
        ? languageOfFile(activeFile.path)
        : 'plain'
      const activeIsMarkdown = activeLanguage === 'markdown'
      const markdownPreview = activeIsMarkdown && viewer.markdownSource !== true
      const treeLoading = tree.directories
        ? Object.values(tree.directories).some((value) => value && value.loading === true)
        : false
      const previewAvailable = typeof canOpenPreview === 'function' ? canOpenPreview(sessionId) === true : false
      let liveMessage = ''
      if (transportStatus === 'loading') liveMessage = t('files.loading')
      else if (treeLoading) liveMessage = t('files.loading')
      else if (tree.error) liveMessage = tree.error
      else if (activeFile && activeFile.loading) liveMessage = t('files.loading')
      else if (activeFile && activeFile.error) liveMessage = activeFile.error
      let treeContent = null
      if (root !== '') {
        if (typeof renderFactorySlot === 'function') {
          treeContent = renderFactorySlot('sidebar.files.tree', {
            root,
            entries: (Array.isArray(tree.entries) ? tree.entries : []).map((entry) => ({
              path: entry.path,
              name: entry.name,
              meta: {
                kind: entry.kind,
                hidden: entry.name.startsWith('.') ? true : undefined,
              },
            })),
            expanded: Array.isArray(tree.expanded) ? tree.expanded : [],
            directories: tree.directories || { [root]: { loading: true } },
            current: viewer.activePath || undefined,
            onToggle: (entry, expanded) => {
              if (typeof toggleDirectory === 'function') toggleDirectory(entry.path, expanded)
            },
            onOpen: (entry) => {
              if (typeof setView === 'function') setView('files')
              const now = Date.now()
              const last = lastTreeOpenRef.current
              if (last.path === entry.path && now - last.time < 500) {
                lastTreeOpenRef.current = { path: '', time: 0 }
                if (typeof pinFile === 'function') pinFile(entry.path)
                return
              }
              lastTreeOpenRef.current = { path: entry.path, time: now }
              if (typeof openFile === 'function') openFile(entry.path, entry.name)
            },
          }, {
            fallback: h('p', { className: 'dsh-cpa-files-status' }, t('files.treeUnavailable')),
          })
        } else {
          treeContent = h('p', { className: 'dsh-cpa-files-status' }, t('files.treeUnavailable'))
        }
      }
      const tabs = Array.isArray(viewer.tabs) ? viewer.tabs : []
      let editor
      if (activeFile === null || activeFile === undefined) {
        editor = null
      } else if (activeFile.loading && activeFile.text === '') {
        editor = h('div', { className: 'dsh-cpa-ide-empty' }, h('p', { role: 'status' }, t('files.loading')))
      } else if (activeFile.error && activeFile.text === '') {
        editor = h('div', { className: 'dsh-cpa-ide-empty' },
          h('p', { className: 'dsh-cpa-ide-error', role: 'alert' }, activeFile.error),
          h('div', { className: 'dsh-cpa-ide-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-cpa-ide-tool',
              onClick: () => { if (typeof reloadFile === 'function') reloadFile(activeFile.path) },
            }, t('files.retry')),
            previewAvailable
              ? h('button', {
                type: 'button',
                className: 'dsh-cpa-ide-tool',
                onClick: () => { if (typeof openInPreview === 'function') openInPreview(sessionId, activeFile.path) },
              }, t('files.openPreview'))
              : null))
      } else {
        const statusNodes = []
        if (activeFile.error) {
          statusNodes.push(h('div', { key: 'error', className: 'dsh-cpa-ide-code-error', role: 'alert' }, activeFile.error))
        }
        if (activeFile.loading) {
          statusNodes.push(h('div', { key: 'loading', className: 'dsh-cpa-ide-code-status', role: 'status' }, t('files.loading')))
        }
        if (!activeFile.loading && !activeFile.error && activeFile.eof !== true) {
          statusNodes.push(h('button', {
            key: 'more',
            type: 'button',
            className: 'dsh-cpa-ide-loadmore',
            onClick: () => { if (typeof loadMoreFile === 'function') loadMoreFile(activeFile.path) },
          }, t('files.loadMore')))
        }
        if (markdownPreview) {
          const renderMermaid = typeof renderMermaidSvg === 'function'
            ? (source, key) => h(MermaidBlock, {
              key,
              source,
              render: renderMermaidSvg,
              colorScheme: mermaidColorScheme,
              t,
            })
            : null
          editor = h('div', { className: 'dsh-cpa-ide-markdown' },
            h('div', { key: 'content', className: 'dsh-cpa-md' },
              ...renderMarkdown(activeFile.text, 'md', renderMermaid === null ? undefined : { renderMermaid })),
            ...statusNodes)
        } else {
          const tokenLines = activeFile.text === '' ? [] : codeTokenLines(activeFile.text, activeLanguage)
          editor = h('div', {
            className: 'dsh-cpa-ide-code' + (viewer.wrap === true ? ' dsh-cpa-ide-code-wrap' : ''),
            role: 'region',
            'aria-label': activeFile.path,
          },
            ...tokenLines.map((tokens, index) => h('div', { key: index, className: 'dsh-cpa-ide-line' },
              h('span', { className: 'dsh-cpa-ide-ln', 'aria-hidden': 'true' }, String(index + 1)),
              h('span', { className: 'dsh-cpa-ide-text' },
                ...(tokens.length === 0 ? [' '] : renderCodeTokens(tokens))))),
            ...statusNodes)
        }
      }
      let terminalContent = null
      if (view === 'terminal') {
        if (!terminalState || terminalState.available !== true || terminalState.phase === 'unavailable'
          || terminalComponent === null || terminalComponent === undefined) {
          terminalContent = h('div', { key: 'unavailable', className: 'dsh-cpa-terminal-status', role: 'status' },
            t('files.terminalUnavailable'))
        } else if (terminalState.model === null || terminalState.model === undefined) {
          terminalContent = h('div', { key: 'loading', className: 'dsh-cpa-terminal-status', role: 'status' },
            t('files.terminalLoading'))
        } else {
          terminalContent = h('div', { key: 'terminal-body', className: 'dsh-cpa-terminal-body' },
            h(ProjectFilesTerminal, {
              model: terminalState.model,
              component: terminalComponent,
              theme: themeSnapshot || FALLBACK_THEME,
              t: typeof terminalText === 'function' ? terminalText : ((key) => key),
              restart: restartTerminal,
            }))
        }
      }
      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('div', {
          key: 'overlay',
          className: 'dsh-cpa-ide-root',
          'data-window-drag-exclude': '',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && typeof close === 'function') close()
          },
        },
          h('div', { key: 'mask', className: 'dsh-cpa-mask', 'aria-hidden': 'true' }),
          h('div', {
            key: 'dialog',
            className: 'dsh-cpa-ide-dialog',
            'data-window-drag-exclude': '',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': t('files.title'),
            'aria-busy': transportStatus === 'loading' || treeLoading
              || (activeFile !== null && activeFile !== undefined && activeFile.loading === true)
              || (view === 'diff' && activeDiffState !== null && activeDiffState !== undefined
                && (activeDiffState.status === 'loading' || activeDiffState.status === 'idle'
                  || activeDiffState.diffStatus === 'loading' || activeDiffState.diffStatus === 'idle')),
            tabIndex: -1,
            ref: dialogRef,
          },
            h('p', { className: 'dsh-cpa-sr-only', role: 'status', 'aria-live': 'polite' }, liveMessage),
            h('div', { key: 'header', className: 'dsh-cpa-ide-header' },
              h('div', { key: 'picker', className: 'dsh-cpa-files-picker' },
                cpaRepoIcon(),
                h('select', {
                  key: 'select',
                  className: 'dsh-cpa-files-select',
                  value: root,
                  disabled: optionProjects.length === 0 || transportStatus !== 'ready',
                  'aria-label': t('files.project'),
                  onChange: (event) => {
                    const value = event && event.target ? event.target.value : ''
                    const project = optionProjects.find((item) => item.root === value)
                    if (project && typeof openProject === 'function') openProject(sessionId, project.root, project.name)
                  },
                }, ...options)),
              h('span', { className: 'dsh-cpa-ide-rootpath', title: root }, root),
              h('div', { key: 'view-switch', className: 'dsh-cpa-view-switch', role: 'group', 'aria-label': t('files.title') },
                h('button', {
                  key: 'files',
                  type: 'button',
                  className: 'dsh-cpa-view-button',
                  'aria-pressed': view === 'files',
                  onClick: () => setView('files'),
                }, t('files.viewFiles')),
                h('button', {
                  key: 'terminal',
                  type: 'button',
                  className: 'dsh-cpa-view-button',
                  'aria-pressed': view === 'terminal',
                  onClick: () => setView('terminal'),
                }, t('files.viewTerminal')),
                h('button', {
                  key: 'diff',
                  type: 'button',
                  className: 'dsh-cpa-view-button dsh-cpa-view-icon'
                    + (view === 'diff' ? ' dsh-cpa-view-button-active' : ''),
                  'aria-pressed': view === 'diff',
                  'aria-label': t('files.gitDiff'),
                  title: t('files.gitDiff'),
                  onClick: () => setView('diff'),
                }, cpaDiffTreeIcon())),
              h('button', {
                key: 'refresh',
                type: 'button',
                className: 'dsh-cpa-ide-iconbutton',
                title: t('files.refresh'),
                'aria-label': t('files.refresh'),
                onClick: () => {
                  if (view === 'diff' && reviewActive) {
                    if (typeof refreshChangeReview === 'function') refreshChangeReview()
                  } else if (view === 'diff' && typeof refreshGitDiff === 'function') {
                    refreshGitDiff()
                  } else if (typeof refresh === 'function') {
                    refresh()
                  }
                },
              }, cpaRefreshIcon()),
              h('button', {
                key: 'close',
                type: 'button',
                className: 'dsh-cpa-ide-iconbutton',
                title: t('files.close'),
                'aria-label': t('files.close'),
                onClick: () => { if (typeof close === 'function') close() },
              }, cpaCloseIcon())),
            h('div', { key: 'body', className: 'dsh-cpa-ide-body' },
              h('section', { key: 'main', className: 'dsh-cpa-ide-main' },
                view === 'diff'
                  ? h('div', { key: 'git-diff', className: 'dsh-cpa-ide-diff' },
                    h(GitDiffPanel, {
                      state: activeDiffState,
                      t,
                      onToggleWrap: reviewActive ? toggleChangeReviewWrap : toggleGitDiffWrap,
                      onToggleTree: reviewActive ? toggleChangeReviewTree : toggleGitDiffTree,
                    }))
                  : null,
                view === 'terminal'
                  ? h('div', {
                    key: 'terminal',
                    className: 'dsh-cpa-ide-terminal',
                    'data-cpa-terminal': '',
                    role: 'region',
                    'aria-label': t('files.viewTerminal'),
                  },
                    h('div', { key: 'hint', className: 'dsh-cpa-terminal-hint' }, t('files.terminalHint')),
                    terminalContent)
                  : null,
                view === 'files' && tabs.length > 0
                  ? h('div', { key: 'tabs', className: 'dsh-cpa-ide-tabs' },
                  h('div', { key: 'tablist', className: 'dsh-cpa-ide-tablist' },
                    ...tabs.map((path) => {
                      const file = viewer.files ? viewer.files[path] : undefined
                      const name = file && typeof file.name === 'string' && file.name !== '' ? file.name : baseName(path)
                      const active = viewer.activePath === path
                      const preview = file && file.preview === true
                      return h('div', {
                        key: path,
                        className: 'dsh-cpa-ide-tab'
                          + (active ? ' dsh-cpa-ide-tab-active' : '')
                          + (preview ? ' dsh-cpa-ide-tab-preview' : ''),
                        title: path,
                      },
                        h('button', {
                          type: 'button',
                          className: 'dsh-cpa-ide-tab-main',
                          title: preview ? t('files.pinTabHint') + ' — ' + path : path,
                          onClick: () => { if (typeof setActiveFile === 'function') setActiveFile(path) },
                          onDoubleClick: () => { if (typeof pinFile === 'function') pinFile(path) },
                        }, name),
                        h('button', {
                          type: 'button',
                          className: 'dsh-cpa-ide-tab-close',
                          title: t('files.closeTab'),
                          'aria-label': t('files.closeTab') + ': ' + name,
                          onClick: (event) => {
                            if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                            if (typeof closeFile === 'function') closeFile(path)
                          },
                        }, cpaCloseIcon()))
                    })),
                  h('div', { key: 'tabtools', className: 'dsh-cpa-ide-tabtools' },
                    activeFile !== null && activeFile !== undefined && !markdownPreview
                      ? h('button', {
                        type: 'button',
                        className: 'dsh-cpa-ide-tool' + (viewer.wrap === true ? ' dsh-cpa-ide-tool-active' : ''),
                        title: t('files.wrap'),
                        'aria-label': t('files.wrap'),
                        onClick: () => { if (typeof setWrap === 'function') setWrap(viewer.wrap !== true) },
                      }, t('files.wrap'))
                      : null))
                  : null,
                view === 'files' && activeFile !== null && activeFile !== undefined
                  ? h('div', { key: 'filebar', className: 'dsh-cpa-ide-filebar' },
                    h('span', { className: 'dsh-cpa-ide-filepath', title: activeFile.path }, activeFile.path),
                    activeIsMarkdown
                      ? h('button', {
                        type: 'button',
                        className: 'dsh-cpa-ide-tool',
                        title: markdownPreview ? t('files.markdownSource') : t('files.markdownPreview'),
                        'aria-label': markdownPreview ? t('files.markdownSource') : t('files.markdownPreview'),
                        onClick: () => {
                          if (typeof setMarkdownSource === 'function') setMarkdownSource(markdownPreview)
                        },
                      }, markdownPreview ? t('files.markdownSource') : t('files.markdownPreview'))
                      : null,
                    previewAvailable
                      ? h('button', {
                        type: 'button',
                        className: 'dsh-cpa-ide-tool',
                        title: t('files.openPreview'),
                        'aria-label': t('files.openPreview'),
                        onClick: () => { if (typeof openInPreview === 'function') openInPreview(sessionId, activeFile.path) },
                      }, t('files.openPreview'))
                      : null)
                  : null,
                view === 'files'
                  ? h('div', { key: 'editor', className: 'dsh-cpa-ide-editor' }, editor)
                  : null),
              h('aside', { key: 'explorer', className: 'dsh-cpa-ide-explorer' },
                h('div', { key: 'tree', className: 'dsh-cpa-ide-explorer-body' },
                  activeDiffTreeActive
                    ? h(GitDiffTree, {
                      state: activeDiffState,
                      t,
                      onSelect: reviewActive
                        ? (path) => {
                          const files = reviewState && reviewState.summary
                            && Array.isArray(reviewState.summary.files) ? reviewState.summary.files : []
                          const index = files.findIndex((file) => file
                            && (file.path === path || file.display === path))
                          if (index >= 0 && typeof selectChangeReviewIndex === 'function') {
                            selectChangeReviewIndex(index)
                          }
                        }
                        : selectGitDiffFile,
                      onToggleDir: reviewActive ? toggleChangeReviewDir : toggleGitDiffDir,
                    })
                    : treeContent))))))
    }

    function FilesProjectSwitcher(props) {
      const { useProjects, openProjectFiles, t } = props
      const snapshot = typeof useProjects === 'function' ? useProjects((value) => value) : {}
      const projects = projectFilesFromSnapshot(snapshot)
      if (projects.length === 0) return null
      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('select', {
          key: 'select',
          className: 'dsh-cpa-files-switch',
          value: '',
          'aria-label': t('files.switchProject'),
          title: t('files.switchProject'),
          onChange: (event) => {
            const value = event && event.target ? event.target.value : ''
            const project = projects.find((item) => item.root === value)
            if (project && typeof openProjectFiles === 'function') {
              openProjectFiles(project.root, project.name)
            }
          },
        },
          h('option', { value: '' }, t('files.switchProject')),
          ...projects.map((project) => h('option', { key: project.root, value: project.root },
            project.name + ' — ' + abbreviatePath(project.root, snapshot.home)))))
    }

    function ProjectFilesGuideCard(props) {
      const { title, description, kind, openWorkspace, useTabInfo } = props
      const info = typeof useTabInfo === 'function' ? useTabInfo() : null
      const label = description === undefined ? title : title + ' ' + description
      return h('button', {
        type: 'button',
        className: 'dsh-cpa-guide-entry',
        'aria-label': label,
        title,
        onClick: () => {
          const opened = typeof openWorkspace === 'function' ? openWorkspace() : false
          if (opened === true) return
          const tab = info && info.tab
          if (tab && tab.actions && typeof tab.actions.openTab === 'function') {
            try {
              tab.actions.openTab(kind, { replaceTab: true })
              if (typeof tab.actions.close === 'function') tab.actions.close()
            } catch {
              // The fallback is best-effort when the guide tab has already closed.
            }
          }
        },
      },
        h('span', { className: 'dsh-cpa-guide-icon', 'aria-hidden': 'true' }, cpaIcon('workspace')),
        h('span', { className: 'dsh-cpa-guide-text' },
          h('span', { className: 'dsh-cpa-guide-title' }, title),
          description === undefined
            ? null
            : h('span', { className: 'dsh-cpa-guide-desc' }, description)))
    }

    function isWorkspaceRootRegistered(ctx, root) {
      const state = ctx.workspaces && ctx.workspaces.list ? ctx.workspaces.list.getSnapshot() : undefined
      const items = state && Array.isArray(state.items) ? state.items : []
      const key = pathKey(root)
      return items.some((workspace) =>
        workspace && typeof workspace.path === 'string' && pathKey(workspace.path) === key)
    }

    const __testing = {
      normalizeAbsolute,
      parentOf,
      isWithin,
      pathKey,
      matchWorkspace,
      abbreviatePath,
      createStore,
      splitByWorkspace,
      discoverGitRoot,
      resolvePending,
      mapLimit,
      readPrompted,
      writePrompted,
      rememberPrompt,
      normalizeSuppressed,
      createSuppressionManager,
      sessionFileAddress,
      parseWorkspaceFileAddress,
      parseChangeReviewAddress,
      isWorkspaceFilesPrefix,
      isWorkspaceFilesCommand,
      workspaceTreeFileClick,
      isTerminalNewShortcut,
      isTerminalKeyTarget,
      collectShortcutTargets,
      MODAL_TERMINAL_KEY,
      modalTerminalContentId,
      createModalTerminalCoordinator,
      projectFilesFromSnapshot,
      projectFilesTabKey,
      createProjectFilesManager,
      createProjectFileViewerManager,
      createChangeReviewManager,
      createGitDiffManager,
      fileErrorText,
      languageOfFile,
      languageOfFence,
      tokenizeCode,
      codeTokenLines,
      renderMarkdown,
      sanitizeMermaidSvg,
      createMermaidRenderManager,
      createMermaidBlockController,
      mermaidElement,
      MermaidBlock,
      MAX_MERMAID_SOURCE,
      createPromptManager,
      createSessionController,
      buildRows,
      EnvironmentRow,
      RegistrationOverlay,
      SuppressionOverlay,
      ProjectFilesModalHost,
      ProjectFilesModal,
      ProjectFilesTerminal,
      ChangeReviewPanel,
      GitDiffPanel,
      GitDiffTree,
      buildGitDiffTree,
      reviewGitDiffState,
      splitReviewHunkRows,
      ProjectFilesGuideCard,
      FilesProjectSwitcher,
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'workspaces', 'remote'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        const storage = browserStorage()
        let overlayAvailable = false
        const controllers = new Map()
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'cross-project-access.locale')
        const suppression = createSuppressionManager({ form: null })
        const filesTransport = createStore({ status: 'loading' })
        const filesUi = createStore({ available: false })
        const listProjectDirectory = async (sessionId, root, dir, signal) => {
          if (filesTransport.get().status !== 'ready') {
            return {
              ok: false,
              error: { code: 'cross-project-files/unavailable', message: t('files.unavailable') },
            }
          }
          const remote = typeof ctx.get === 'function' ? ctx.get('remote.crossProjectFiles') : undefined
          if (!remote || typeof remote.list !== 'function') {
            return {
              ok: false,
              error: { code: 'cross-project-files/unavailable', message: t('files.unavailable') },
            }
          }
          try {
            return await remote.list(sessionId, root, dir, signal)
          } catch (error) {
            return { ok: false, error }
          }
        }
        const projectFilesManager = createProjectFilesManager({ list: listProjectDirectory, t })
        const readProjectFile = async (sessionId, path, offset, signal) => {
          const remote = typeof ctx.get === 'function' ? ctx.get('remote.workspaceFiles') : undefined
          if (!remote || typeof remote.read !== 'function') {
            return { ok: false, error: { code: 'cross-project-files/read-unavailable' } }
          }
          try {
            return await remote.read(sessionId, path, { offset }, signal)
          } catch (error) {
            return { ok: false, error }
          }
        }
        const viewerManager = createProjectFileViewerManager({ read: readProjectFile, t })
        const modalStore = createStore({ open: false, sessionId: null, root: null, title: '', view: 'files' })
        const changeReviewManager = createChangeReviewManager({
          fetchJson: async (url, signal) => {
            if (typeof fetch !== 'function') throw new Error('review-fetch-unavailable')
            const response = await fetch(url, { signal })
            if (!response || response.ok === false) throw new Error('review-fetch-failed')
            return response.json()
          },
        })
        ctx.effect(() => () => { changeReviewManager.dispose() }, 'cross-project-access.change-review')
        let forgePanelService = null
        if (typeof ctx.inject === 'function') {
          ctx.inject(['remote.forgePanel'], (scope) => {
            const bind = () => {
              let service = null
              try {
                if (scope && typeof scope.get === 'function') service = scope.get('remote.forgePanel')
                if (!service && scope && scope.remote && scope.remote.forgePanel) service = scope.remote.forgePanel
              } catch {
                service = null
              }
              forgePanelService = service || null
              return () => {
                if (forgePanelService === service) forgePanelService = null
              }
            }
            if (scope && typeof scope.effect === 'function') {
              scope.effect(bind, 'cross-project-access.forge-panel')
            } else {
              bind()
            }
          })
        }
        const gitDiffManager = createGitDiffManager({
          loadDiff: async (sessionId, signal) => {
            let panel = forgePanelService
            if (!panel) {
              try {
                if (ctx.remote && ctx.remote.forgePanel
                  && typeof ctx.remote.forgePanel.localDiff === 'function') {
                  panel = ctx.remote.forgePanel
                }
              } catch {
                panel = null
              }
            }
            if (!panel && typeof ctx.get === 'function') {
              try { panel = ctx.get('remote.forgePanel') } catch { panel = null }
            }
            if (!panel || typeof panel.localDiff !== 'function') throw new Error('git-diff-unavailable')
            const result = await panel.localDiff(sessionId, { kind: 'uncommitted' }, signal)
            if (result && typeof result === 'object' && 'ok' in result) {
              if (result.ok !== true) {
                throw new Error(result.error && typeof result.error.code === 'string'
                  ? result.error.code : 'git-diff-failed')
              }
              return result.value
            }
            return result
          },
        })
        ctx.effect(() => () => { gitDiffManager.dispose() }, 'cross-project-access.git-diff')
        let bypassModalOpenResource = false
        ctx.effect(() => {
          const remote = ctx.remote
          if (!remote || typeof remote.$mount !== 'function') {
            filesTransport.set({ status: 'unavailable' })
            return () => {}
          }
          let active = true
          let disposeContribution = null
          filesTransport.set({ status: 'loading' })
          let mounting
          try {
            mounting = Promise.resolve(remote.$mount(FILES_REMOTE_CONTRIBUTION))
          } catch {
            filesTransport.set({ status: 'unavailable' })
            return () => {}
          }
          mounting.then((dispose) => {
            if (!active) {
              if (typeof dispose === 'function') {
                const result = dispose()
                if (result && typeof result.catch === 'function') result.catch(() => {})
              }
              return
            }
            disposeContribution = dispose
            filesTransport.set({ status: 'ready' })
          }, () => {
            if (active) filesTransport.set({ status: 'unavailable' })
          })
          return () => {
            active = false
            if (typeof disposeContribution === 'function') {
              const result = disposeContribution()
              if (result && typeof result.catch === 'function') result.catch(() => {})
            }
          }
        }, 'cross-project-access.project-files-remote')
        ctx.effect(() => () => { projectFilesManager.dispose() }, 'cross-project-access.project-files-manager')
        ctx.effect(() => () => { viewerManager.dispose() }, 'cross-project-access.project-files-viewer')
        const promptManager = createPromptManager({
          storage,
          t,
          getRemote: () => (typeof ctx.get === 'function' ? ctx.get('remote.workspace') : undefined),
          isOverlayAvailable: () => overlayAvailable,
          isRegistered: (root) => isWorkspaceRootRegistered(ctx, root) || suppression.isSuppressed(root),
          isPromptGated: () => suppression.isLoading(),
          isSessionMounted: (sessionId) => {
            const controller = controllers.get(sessionId)
            return controller !== undefined && controller.canShowPrompt() === true
          },
        })
        ctx.effect(() => {
          const off = suppression.store.subscribe(() => {
            for (const controller of controllers.values()) controller.evaluate()
            if (typeof promptManager.resume === 'function') promptManager.resume()
          })
          return () => {
            off()
            suppression.dispose()
          }
        }, 'cross-project-access.suppression')
        const bindSuppressionForm = (scope) => {
          let form = null
          try {
            const configForms = scope && scope.configForms !== undefined
              ? scope.configForms
              : (scope && typeof scope.get === 'function' ? scope.get('configForms') : undefined)
            if (configForms && typeof configForms.get === 'function') {
              form = configForms.get(SETTINGS_NAMESPACE)
            }
          } catch {
            form = null
          }
          suppression.setForm(form)
          if (form !== null && scope && typeof scope.effect === 'function') {
            scope.effect(() => () => { suppression.clearForm(form) }, 'cross-project-access.configForm')
          }
        }
        if (typeof ctx.inject === 'function') {
          ctx.inject(['configForms'], (scope) => { bindSuppressionForm(scope) })
        } else {
          let fallbackForm = null
          try {
            const configForms = typeof ctx.get === 'function' ? ctx.get('configForms') : undefined
            if (configForms && typeof configForms.get === 'function') {
              fallbackForm = configForms.get(SETTINGS_NAMESPACE)
            }
          } catch {
            fallbackForm = null
          }
          suppression.setForm(fallbackForm)
        }
        const controllerOf = (sessionId) => {
          let controller = controllers.get(sessionId)
          if (controller === undefined) {
            controller = createSessionController(ctx, sessionId, promptManager, {
              isSuppressed: (root) => suppression.isSuppressed(root),
              getSuppressed: () => suppression.store.get().entries,
            })
            controllers.set(sessionId, controller)
          }
          return controller
        }
        const useSessionProjects = (sessionId, selector) => {
          const controller = controllerOf(sessionId)
          const value = controller.face().useCross(selector)
          React.useEffect(() => { controller.ensure() }, [controller])
          return value
        }
        const EMPTY_TREE_STATE = {
          root: null,
          title: '',
          entries: [],
          directories: {},
          expanded: [],
          entriesByDir: {},
          generation: 0,
          navigationRevision: null,
          error: null,
        }
        const EMPTY_VIEWER_STATE = { sessionId: null, tabs: [], activePath: null, files: {}, wrap: false }
        const sidebarRightOf = () => (typeof ctx.get === 'function' ? ctx.get('sidebarRight') : undefined)
        const previewOpenable = (sessionId) => {
          const sidebarRight = sidebarRightOf()
          if (!sidebarRight || typeof sidebarRight.openResource !== 'function') return false
          const mounted = sidebarRight.mounted && typeof sidebarRight.mounted.getSnapshot === 'function'
            ? sidebarRight.mounted.getSnapshot()
            : undefined
          return mounted === undefined || mounted === sessionId
        }
        const openInPreview = (sessionId, path) => {
          const sidebarRight = sidebarRightOf()
          if (!sidebarRight || typeof sidebarRight.openResource !== 'function') return false
          const mounted = sidebarRight.mounted && typeof sidebarRight.mounted.getSnapshot === 'function'
            ? sidebarRight.mounted.getSnapshot()
            : undefined
          if (mounted !== undefined && mounted !== sessionId) return false
          bypassModalOpenResource = true
          try {
            sidebarRight.openResource(sessionFileAddress(sessionId, path))
            return true
          } catch {
            return false
          } finally {
            bypassModalOpenResource = false
          }
        }
        const openProjectFiles = (sessionId, root, name, view = 'files') => {
          if (!overlayAvailable || typeof root !== 'string' || root.trim() === '') return false
          const treeRoot = treePath(root)
          const title = typeof name === 'string' && name !== '' ? name : baseName(treeRoot)
          modalStore.set({
            open: true,
            sessionId,
            root: treeRoot,
            title,
            view: view === 'terminal' || view === 'diff' ? view : 'files',
          })
          changeReviewManager.close()
          viewerManager.reset(sessionId)
          projectFilesManager.open(sessionId, 'modal', root, title)
          return true
        }
        const sessionRootInfo = (sessionId) => {
          const sessionsState = ctx.sessions && ctx.sessions.list ? ctx.sessions.list.getSnapshot() : undefined
          const projection = sessionsState && sessionsState.projectionsBySession
            ? sessionsState.projectionsBySession[sessionId]
            : undefined
          const view = projection && projection.values ? projection.values.crossProjectAccess : undefined
          const wsState = ctx.workspaces && ctx.workspaces.list ? ctx.workspaces.list.getSnapshot() : undefined
          const items = wsState && Array.isArray(wsState.items) ? wsState.items : []
          const workspace = items.find((item) =>
            item && Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
          let root
          let title
          if (view && typeof view.root === 'string' && view.root !== '') {
            root = view.root
            if (workspace && typeof workspace.title === 'string' && workspace.title !== '') {
              title = workspace.title
            } else if (Array.isArray(view.registered)) {
              const registered = view.registered.find((item) =>
                item && typeof item.root === 'string' && pathKey(item.root) === pathKey(root))
              if (registered && typeof registered.title === 'string' && registered.title !== '') {
                title = registered.title
              }
            }
          } else if (workspace && typeof workspace.path === 'string' && workspace.path !== '') {
            root = workspace.path
            if (typeof workspace.title === 'string' && workspace.title !== '') title = workspace.title
          }
          if (root === undefined) return null
          return {
            root: treePath(root),
            title: typeof title === 'string' && title !== '' ? title : baseName(root),
          }
        }
        const openSessionWorkspace = (sessionId, view = 'files') => {
          const info = sessionRootInfo(sessionId)
          if (info === null) return false
          return openProjectFiles(sessionId, info.root, info.title, view)
        }
        const openWorkspaceForCurrentSession = () => {
          const current = modalStore.get()
          if (current.open === true) return true
          const sidebarRight = sidebarRightOf()
          const mounted = sidebarRight && sidebarRight.mounted
            && typeof sidebarRight.mounted.getSnapshot === 'function'
            ? sidebarRight.mounted.getSnapshot()
            : undefined
          const sessionId = typeof mounted === 'string' && mounted !== '' ? mounted : current.sessionId
          if (typeof sessionId !== 'string' || sessionId === '') return false
          return openSessionWorkspace(sessionId)
        }
        const openWorkspaceFileInModal = (pathValue, rootValue, sessionOverride) => {
          const sidebarRight = sidebarRightOf()
          const mounted = sidebarRight && sidebarRight.mounted
            && typeof sidebarRight.mounted.getSnapshot === 'function'
            ? sidebarRight.mounted.getSnapshot()
            : undefined
          const current = modalStore.get()
          const sessionId = typeof sessionOverride === 'string' && sessionOverride !== ''
            ? sessionOverride
            : (typeof mounted === 'string' && mounted !== '' ? mounted : current.sessionId)
          if (typeof sessionId !== 'string' || sessionId === '') return false
          const path = treePath(typeof pathValue === 'string' ? pathValue : '')
          if (path === '') return false
          const info = sessionRootInfo(sessionId)
          let root = treePath(typeof rootValue === 'string' ? rootValue : '')
          if (root === '' && info !== null) root = info.root
          if (root === '' || !isWithin(root, path)) return false
          const title = info !== null && pathKey(info.root) === pathKey(root) ? info.title : baseName(root)
          if (current.open === true && current.sessionId === sessionId
            && typeof current.root === 'string' && pathKey(current.root) === pathKey(root)) {
            if (current.view !== 'files') modalStore.set({ ...current, view: 'files' })
            changeReviewManager.close()
            viewerManager.openFile(sessionId, path, baseName(path))
            return true
          }
          if (!openProjectFiles(sessionId, root, title)) return false
          viewerManager.openFile(sessionId, path, baseName(path))
          return true
        }
        const openWorkspaceFileAddressInModal = (sessionIdValue, address) => {
          const parsed = parseWorkspaceFileAddress(address)
          if (parsed === null) return false
          const sidebarRight = sidebarRightOf()
          const mounted = sidebarRight && sidebarRight.mounted
            && typeof sidebarRight.mounted.getSnapshot === 'function'
            ? sidebarRight.mounted.getSnapshot()
            : undefined
          const fallback = typeof mounted === 'string' && mounted !== '' ? mounted : modalStore.get().sessionId
          const sessionId = parsed.scope === 'session'
            ? parsed.sessionId
            : (typeof sessionIdValue === 'string' && sessionIdValue !== '' ? sessionIdValue : fallback)
          if (typeof sessionId !== 'string' || sessionId === '') return false
          const info = sessionRootInfo(sessionId)
          if (info === null) return false
          let filePath = parsed.path
          if (typeof filePath !== 'string' || filePath === '') return false
          if (!/^[/\\]/u.test(filePath) && !/^[A-Za-z]:[/\\]/u.test(filePath)) {
            filePath = childTreePath(info.root, filePath)
          }
          filePath = treePath(filePath)
          if (filePath === '') return false
          return openWorkspaceFileInModal(filePath, info.root, sessionId)
        }
        const openChangeReviewInModal = (address, options) => {
          const parsed = parseChangeReviewAddress(address)
          if (parsed === null) return false
          const info = sessionRootInfo(parsed.sessionId)
          if (info === null) return false
          if (!openProjectFiles(parsed.sessionId, info.root, info.title, 'diff')) return false
          const rawIndex = options && options.params ? options.params.index : undefined
          const index = Number.isSafeInteger(rawIndex) && rawIndex >= 0 ? rawIndex : 0
          changeReviewManager.open(parsed.sessionId, parsed.seq, parsed.turn, index)
          return true
        }
        const openSidebarResourceInModal = (sessionIdValue, address, options) => {
          if (openChangeReviewInModal(address, options)) return true
          if (openWorkspaceFileAddressInModal(sessionIdValue, address)) return true
          return false
        }
        if (typeof ctx.inject === 'function') {
          ctx.inject(['sidebarRight'], (scope) => {
            const bind = () => {
              const sidebar = scope && scope.sidebarRight !== undefined ? scope.sidebarRight : sidebarRightOf()
              if (!sidebar) return () => {}
              const originalOpen = typeof sidebar.openResource === 'function' ? sidebar.openResource : null
              const originalOpenIn = typeof sidebar.openResourceIn === 'function' ? sidebar.openResourceIn : null
              const openWrapper = originalOpen === null ? null : function openResourceModalWrapper(address, options) {
                if (!bypassModalOpenResource && openSidebarResourceInModal(null, address, options)) return undefined
                return originalOpen.apply(this, arguments)
              }
              const openInWrapper = originalOpenIn === null ? null : function openResourceInModalWrapper(targetSessionId, address, options) {
                if (openSidebarResourceInModal(targetSessionId, address, options)) return undefined
                return originalOpenIn.apply(this, arguments)
              }
              try {
                if (openWrapper !== null) sidebar.openResource = openWrapper
                if (openInWrapper !== null) sidebar.openResourceIn = openInWrapper
              } catch {
                if (openWrapper !== null && sidebar.openResource === openWrapper) {
                  try { sidebar.openResource = originalOpen } catch {}
                }
                if (openInWrapper !== null && sidebar.openResourceIn === openInWrapper) {
                  try { sidebar.openResourceIn = originalOpenIn } catch {}
                }
                return () => {}
              }
              return () => {
                if (openWrapper !== null && sidebar.openResource === openWrapper) {
                  try { sidebar.openResource = originalOpen } catch {}
                }
                if (openInWrapper !== null && sidebar.openResourceIn === openInWrapper) {
                  try { sidebar.openResourceIn = originalOpenIn } catch {}
                }
              }
            }
            if (scope && typeof scope.effect === 'function') {
              scope.effect(bind, 'cross-project-access.files-open-resource')
            } else {
              bind()
            }
          })
        }
        const openTerminalForCurrentSession = () => {
          const current = modalStore.get()
          const sidebarRight = sidebarRightOf()
          const mounted = sidebarRight && sidebarRight.mounted
            && typeof sidebarRight.mounted.getSnapshot === 'function'
            ? sidebarRight.mounted.getSnapshot()
            : undefined
          const sessionId = typeof mounted === 'string' && mounted !== '' ? mounted : current.sessionId
          if (typeof sessionId !== 'string' || sessionId === '') return false
          if (current.open === true && current.sessionId === sessionId) {
            if (current.view === 'terminal') {
              closeProjectFiles()
              return true
            }
            modalStore.set({ ...current, view: 'terminal' })
            return true
          }
          return openSessionWorkspace(sessionId, 'terminal')
        }
        const setModalView = (next) => {
          const current = modalStore.get()
          const view = next === 'terminal' || next === 'diff' ? next : 'files'
          if (!current.open || current.view === view) return
          modalStore.set({ ...current, view })
        }
        const mermaidRenderManager = createMermaidRenderManager({
          loadRenderer: () => {
            if (typeof require !== 'function' || typeof require.async !== 'function') {
              return Promise.reject(new Error('mermaid-renderer-unavailable'))
            }
            return require.async('./client.mermaid.js')
          },
        })
        const terminalCoordinator = createModalTerminalCoordinator({
          getWebTerminals: () => (typeof ctx.get === 'function' ? ctx.get('webTerminals') : undefined),
          getSidebarRight: () => sidebarRightOf(),
          getTerminalComponent: () => {
            const slots = ctx.slots
            if (!slots || typeof slots.entriesOfSlot !== 'function') return null
            try {
              const entries = slots.entriesOfSlot('sidebar.right.pane.tab')
              if (!Array.isArray(entries)) return null
              const winner = entries.find((entry) => entry && entry.options
                && entry.options.key === '@deepseek-ai/dsh-client-ui-sidebar-terminal')
              return winner && winner.component ? winner.component : null
            } catch {
              return null
            }
          },
          subscribeTerminalSlot: (listener) => {
            const slots = ctx.slots
            if (!slots || typeof slots.subscribe !== 'function') return () => {}
            try { return slots.subscribe('sidebar.right.pane.tab', listener) } catch { return () => {} }
          },
          getTheme: () => (typeof ctx.get === 'function' ? ctx.get('theme') : undefined),
          subscribeTheme: (listener) => (typeof ctx.on === 'function' ? ctx.on('theme/change', listener) : () => {}),
          bindLocale: () => (ctx.locale && typeof ctx.locale.bind === 'function'
            ? ctx.locale.bind('sidebarTerminal')
            : (key) => key),
        })
        if (typeof ctx.inject === 'function') {
          ctx.inject(['webTerminals'], (scope) => {
            const bind = () => terminalCoordinator.bindWebTerminals(scope && scope.webTerminals)
            if (scope && typeof scope.effect === 'function') {
              scope.effect(bind, 'cross-project-access.terminal-web-terminals')
            } else {
              bind()
            }
          })
        }
        ctx.effect(() => () => { terminalCoordinator.dispose() }, 'cross-project-access.modal-terminal')
        ctx.effect(() => {
          const targets = collectShortcutTargets()
          if (targets.length === 0) {
            return () => {}
          }
          let pending = false
          let timer = null
          const clearPending = () => {
            pending = false
            if (timer !== null) {
              if (typeof clearTimeout === 'function') clearTimeout(timer)
              timer = null
            }
          }
          const onKeyDown = (event) => {
            if (isTerminalNewShortcut(event)) {
              const handled = openTerminalForCurrentSession()
              if (handled) {
                clearPending()
                if (typeof event.preventDefault === 'function') event.preventDefault()
                if (typeof event.stopPropagation === 'function') event.stopPropagation()
                return
              }
            }
            if (isTerminalKeyTarget(event && event.target)) {
              clearPending()
              return
            }
            if (pending) {
              if (isWorkspaceFilesCommand(event)) {
                clearPending()
                if (typeof event.preventDefault === 'function') event.preventDefault()
                if (typeof event.stopPropagation === 'function') event.stopPropagation()
                openWorkspaceForCurrentSession()
                return
              }
              if (isWorkspaceFilesPrefix(event)) {
                clearPending()
                if (typeof event.preventDefault === 'function') event.preventDefault()
                if (typeof event.stopPropagation === 'function') event.stopPropagation()
                return
              }
              clearPending()
              return
            }
            if (!isWorkspaceFilesPrefix(event)) return
            pending = true
            if (typeof event.preventDefault === 'function') event.preventDefault()
            if (typeof event.stopPropagation === 'function') event.stopPropagation()
            if (typeof setTimeout === 'function') {
              timer = setTimeout(() => {
                pending = false
                timer = null
              }, 1200)
            }
          }
          const onClick = (event) => {
            const file = workspaceTreeFileClick(event)
            if (file === null) return
            if (!openWorkspaceFileInModal(file.path, file.root)) return
            if (typeof event.preventDefault === 'function') event.preventDefault()
            if (typeof event.stopPropagation === 'function') event.stopPropagation()
          }
          for (const target of targets) {
            target.addEventListener('keydown', onKeyDown, true)
            target.addEventListener('click', onClick, true)
          }
          return () => {
            clearPending()
            for (const target of targets) {
              try {
                target.removeEventListener('keydown', onKeyDown, true)
              } catch {
                // The target went away with its frame.
              }
              try {
                target.removeEventListener('click', onClick, true)
              } catch {
                // The target went away with its frame.
              }
            }
          }
        }, 'cross-project-access.workspace-files-shortcut')
        if (typeof ctx.inject === 'function') {
          ctx.inject(['shortcuts'], (scope) => {
            const shortcuts = scope && scope.shortcuts
            if (!shortcuts || typeof shortcuts.register !== 'function') return
            const register = () => shortcuts.register({
              id: 'cross-project-access.workspaceFiles',
              label: () => t('files.shortcutLabel'),
              aliases: ['workspace files', 'project files', 'ide'],
              defaults: {
                'desktop:macos': { code: 'Comma', modifiers: ['primary', 'shift'] },
                'desktop:windows': { code: 'Comma', modifiers: ['primary', 'shift'] },
                'desktop:linux': { code: 'Comma', modifiers: ['primary', 'shift'] },
                'web:macos': { code: 'Comma', modifiers: ['primary', 'shift'] },
                'web:windows': { code: 'Comma', modifiers: ['primary', 'shift'] },
                'web:linux': { code: 'Comma', modifiers: ['primary', 'shift'] },
              },
              regions: ['page', 'editable', 'terminal'],
              modals: ['sidebar'],
              resolve: (context) => {
                if (context && context.modal !== null && context.modal !== undefined && context.modal !== 'sidebar') {
                  return { status: 'blocked', reason: t('files.shortcutLabel') }
                }
                return { status: 'handled', run: () => { openWorkspaceForCurrentSession() } }
              },
            })
            if (typeof scope.effect === 'function') {
              scope.effect(register, 'cross-project-access.workspace-files-shortcut-command')
            } else {
              register()
            }
          })
        }
        const closeProjectFiles = () => {
          const current = modalStore.get()
          modalStore.set({ ...current, open: false, view: 'files' })
          viewerManager.clear()
          changeReviewManager.close()
          gitDiffManager.clear()
        }
        const refreshProjectFiles = () => {
          const current = modalStore.get()
          if (!current.open || current.sessionId === null) return
          projectFilesManager.refresh(current.sessionId, 'modal')
          viewerManager.reloadActive()
          const review = changeReviewManager.store.get()
          if (review.sessionId !== null) changeReviewManager.reload()
        }
        const toggleProjectDirectory = (path, expanded) => {
          const current = modalStore.get()
          if (current.sessionId === null) return
          projectFilesManager.toggleDirectory(current.sessionId, 'modal', path, expanded)
        }
        const openModalFile = (path, name) => {
          const current = modalStore.get()
          if (current.sessionId === null) return
          changeReviewManager.close()
          viewerManager.openFile(current.sessionId, path, name)
        }
        ctx.slots.inject('sidebar.right.tab.files.actions', () => ctx.slots.register({
          name: 'sidebar.right.tab.files.actions',
          id: 'cross-project-access.files-switcher',
          order: 20,
          locale: NS,
          inject: (sessionId) => ({
            useProjects: (selector) => useSessionProjects(sessionId, selector),
            openProjectFiles: (root, name) => openProjectFiles(sessionId, root, name),
          }),
        }, FilesProjectSwitcher))
        ctx.slots.inject('sidebar.right.tab.guide.entry', () => ctx.slots.register({
          name: 'sidebar.right.tab.guide.entry',
          key: '@deepseek-ai/dsh-client-ui-sidebar-files',
          locale: NS,
          inject: (sessionId) => ({
            openWorkspace: () => openSessionWorkspace(sessionId),
          }),
        }, ProjectFilesGuideCard))
        ctx.effect(() => () => {
          for (const controller of controllers.values()) controller.dispose()
          controllers.clear()
          promptManager.dispose()
        }, 'cross-project-access.controllers')
        ctx.slots.inject('shell.overlay', () => {
          const disposeDialog = ctx.slots.register({
            name: 'shell.overlay',
            id: 'cross-project-access.dialog',
            locale: NS,
            inject: () => ({
              dialog: promptManager.store,
              confirm: promptManager.confirm,
              cancel: promptManager.cancel,
            }),
          }, RegistrationOverlay)
          const disposeSuppressed = ctx.slots.register({
            name: 'shell.overlay',
            id: 'cross-project-access.suppressed',
            locale: NS,
            inject: () => ({ manager: suppression }),
          }, SuppressionOverlay)
          const disposeFilesModal = ctx.slots.register({
            name: 'shell.overlay',
            id: 'cross-project-access.files-modal',
            locale: NS,
            inject: () => ({
              useModal: (selector) => useStore(modalStore, selector),
              useTree: (sessionId, selector) => useStore(projectFilesManager.store, (state) =>
                selector(sessionId === null
                  ? EMPTY_TREE_STATE
                  : (state.tabs[projectFilesTabKey(sessionId, 'modal')] ?? EMPTY_TREE_STATE))),
              useViewer: (sessionId, selector) => useStore(viewerManager.store, (state) =>
                selector(sessionId === null || state.sessionId !== sessionId ? EMPTY_VIEWER_STATE : state)),
              useProjects: (sessionId, selector) => useSessionProjects(sessionId, selector),
              useFilesTransport: (selector) => useStore(filesTransport, selector),
              useModalTerminal: (selector) => useStore(terminalCoordinator.store, selector),
              useChangeReview: (selector) => useStore(changeReviewManager.store, selector),
              closeChangeReview: () => changeReviewManager.close(),
              selectChangeReviewIndex: (index) => changeReviewManager.select(index),
              toggleChangeReviewWrap: () => changeReviewManager.toggleWrap(),
              toggleChangeReviewTree: () => changeReviewManager.toggleTree(),
              toggleChangeReviewDir: (path) => changeReviewManager.toggleDir(path),
              refreshChangeReview: () => changeReviewManager.reload(),
              useGitDiff: (selector) => useStore(gitDiffManager.store, selector),
              loadGitDiff: (sessionId) => gitDiffManager.load(sessionId, false),
              refreshGitDiff: () => gitDiffManager.reload(),
              selectGitDiffFile: (path) => gitDiffManager.select(path),
              toggleGitDiffDir: (path) => gitDiffManager.toggleDir(path),
              toggleGitDiffWrap: () => gitDiffManager.toggleWrap(),
              toggleGitDiffTree: () => gitDiffManager.toggleTree(),
              setTerminalActive: (sessionId) => terminalCoordinator.setActive(sessionId),
              closeTerminal: () => terminalCoordinator.close(),
              restartTerminal: () => terminalCoordinator.restart(),
              useTheme: (selector) => useStore(terminalCoordinator.themeStore, selector),
              terminalT: () => terminalCoordinator.localeT(),
              getTerminalComponent: () => terminalCoordinator.getTerminalComponent(),
              renderMermaidSvg: (source, id, colorScheme) => mermaidRenderManager.render(source, id, colorScheme),
              setModalView: (view) => setModalView(view),
              openProject: (sessionId, root, name) => openProjectFiles(sessionId, root, name),
              close: closeProjectFiles,
              refresh: refreshProjectFiles,
              toggleDirectory: toggleProjectDirectory,
              openFile: openModalFile,
              pinFile: (path) => viewerManager.pinFile(path),
              closeFile: (path) => viewerManager.closeFile(path),
              setActiveFile: (path) => viewerManager.setActiveFile(path),
              loadMoreFile: (path) => viewerManager.loadMoreFile(path),
              reloadFile: (path) => viewerManager.reloadFile(path),
              setWrap: (value) => viewerManager.setWrap(value),
              setMarkdownSource: (value) => viewerManager.setMarkdownSource(value),
              openInPreview,
              canOpenPreview: previewOpenable,
            }),
          }, ProjectFilesModalHost)
          overlayAvailable = true
          filesUi.set({ available: true })
          suppression.setOverlayAvailable(true)
          for (const controller of controllers.values()) controller.evaluate()
          if (typeof promptManager.resume === 'function') promptManager.resume()
          return () => {
            overlayAvailable = false
            filesUi.set({ available: false })
            if (typeof promptManager.suspend === 'function') promptManager.suspend()
            suppression.setOverlayAvailable(false)
            for (const controller of controllers.values()) controller.evaluate()
            if (typeof disposeDialog === 'function') disposeDialog()
            if (typeof disposeSuppressed === 'function') disposeSuppressed()
            if (typeof disposeFilesModal === 'function') disposeFilesModal()
          }
        })
        ctx.slots.inject('conversation.session.panel.environment.row', () => ctx.slots.register({
          name: 'conversation.session.panel.environment.row',
          id: 'cross-project-access.external',
          order: 5,
          locale: NS,
          inject: (sessionId) => ({
            ...controllerOf(sessionId).face(),
            useSuppression: (selector) => useStore(suppression.store, selector),
            useFilesFeature: (selector) => useStore(filesUi, selector),
            suppress: (root) => suppression.suppress(root),
            unsuppress: (root) => suppression.unsuppress(root),
            openSuppressManager: () => suppression.openManage(),
            openFiles: (root, name) => openProjectFiles(sessionId, root, name),
          }),
        }, EnvironmentRow))
      },
      __testing,
    }
  },
})

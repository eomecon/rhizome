# 项目文件弹窗终端与 Mermaid 实现计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在项目文件弹窗中加入 DSH 原生终端视图，并在 Markdown 预览中支持懒加载 Mermaid 图表渲染。

**Architecture:** 终端通过插件级 `modalTerminalCoordinator` 管理 `webTerminals` 模型、窗口保留包装器和生命周期，弹窗只渲染视图并订阅协调器快照；Mermaid 通过包内 `require.async('./client.mermaid.js')` 懒加载打包库，`renderMarkdown` 通过可选回调委托给 `MermaidBlock`。两处都保持现有文件视图、右侧边栏终端和普通 Markdown 行为不变。

**Tech Stack:** Hand-written DSH Web client module (`client.js`), React via `require('react')`, DSH client slots/services (`webTerminals`, `sidebarRight`, `theme`, `shortcuts`), Node test runner, esbuild + Mermaid for a generated package-local chunk.

**Spec:** `docs/superpowers/specs/2026-12-16-cross-project-access-design.md` (sections 6.6 and 6.7)

---

## Chunk 1: 弹窗终端视图

### Task 1: 声明新依赖与测试桩

**Files:**
- Modify: `packages/cross-project-access/package.json` (`dsh.client.inject`、`files`、`devDependencies` 稍后在 Mermaid 任务补全)
- Modify: `packages/cross-project-access/test/package.test.js`
- Modify: `packages/cross-project-access/test/plugin.test.js` (`makeApplyContext`)

- [ ] **Step 1: 更新 package 测试和 fixture**
  - 修改 `packages/cross-project-access/package.json` 的 `dsh.client.inject`，加入：
    `@deepseek-ai/dsh-api-terminal-controller`、`@deepseek-ai/dsh-client-ui-sidebar-terminal`、`@deepseek-ai/dsh-client-ui-theme`、`@deepseek-ai/dsh-client-shortcuts`。
  - 在 `package.test.js` 的 inject 列表加入：
    `@deepseek-ai/dsh-api-terminal-controller`、`@deepseek-ai/dsh-client-ui-sidebar-terminal`、`@deepseek-ai/dsh-client-ui-theme`、`@deepseek-ai/dsh-client-shortcuts`。
  - 在 `makeApplyContext` 增加选项 `provideTerminal = false`、`provideTheme = false` 和 fake `sidebarRight.openTabs`（`snapshotStore([])`，支持 option `sidebarTabs`）；fake `ctx.slots` 增加 `entriesOfSlot(name) => slotEntries`、`subscribe(name, listener) => () => {}`；`ctx.inject` 增加 `webTerminals` 分支，调用 coordinator 的绑定回调并记录 cleanup；返回 `terminal`、`terminalEffects` 等测试用句柄。
  - 增加 fake `theme`（`getTheme()` 返回主题快照，`ctx.on('theme/change', listener)` 可触发更新）和终端槽位 `sidebar.right.pane.tab` 的 `entriesOfSlot`/`subscribe` 测试句柄，供 Task 2/4 使用。
  - 保持 Fake `slots.entriesOfSlot` 默认返回 `[]`；默认 `provideTerminal = false` 时现有测试的行为不变。
- [ ] **Step 2: 运行现有测试**
  `pnpm test`，要求现有 123 个测试通过。

### Task 2: 终端协调器核心

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

在 `client.js` 工厂内新增常量与工厂：
- `MODAL_TERMINAL_KEY = 'cross-project-access.files-modal.terminal'`
- `modalTerminalContentId(sessionId) => MODAL_TERMINAL_KEY + ':' + sessionId`
- `createModalTerminalCoordinator(deps)`，导出到 `__testing`。
- `isTerminalKeyTarget(target)`：当 `target` 是提供 `closest` 的元素且 `closest('[data-cpa-terminal], [data-sidebar-terminal], .xterm') !== null` 时返回 true；非对象、无 `closest`、或 `closest` 抛错时返回 false；供弹窗键盘处理和 tmux 快捷监听共用，导出到 `__testing`。

协调器接口必须实现 spec 6.6：
```js
const coordinator = createModalTerminalCoordinator({
  getWebTerminals: () => service,
  getSidebarRight: () => sidebarRight,
  getTerminalComponent: () => entry.component,
  subscribeTerminalSlot: listener => dispose,
  getTheme: () => themeService,
  subscribeTheme: listener => dispose,
  bindLocale: () => t,
})
// coordinator.store.getSnapshot()/subscribe(listener)
// surface: { sessionId, key, contentId, model, available, phase, error, component, theme, t }
// methods: ensure(sessionId), restart(), close(), snapshot(), updateRetention(),
//          setActive(sessionId | null), bindWebTerminals(service), getTerminalComponent(), localeT(), dispose()
```

实现要求：
- `available = Boolean(service && sidebarRight?.openTabs?.getSnapshot && component)`；`phase` 为 `idle` / `creating` / `ready` / `unavailable`。
- `ensure(sessionId)` 在已有不同 session 时先关闭旧模型；使用服务级 `service.view(sessionId, key, contentId)`；成功更新 `model`、`sessionId`、`contentId`、`phase='ready'`；失败记录错误并进入 `unavailable`。
- `restart()` 调用 `close()` 后再确保同一 session 的新模型。
- `close()` 调用服务级 `service.close(sessionId, key, contentId)`（不是 `TerminalView.close()`），清除模型并调用 `updateRetention()`。
- 槽位/主题/Availability 监听由协调器持有并在 `dispose()` 释放；谓词从 false 变 true 且 `activeSessionId === sessionId` 时自动 `ensure(sessionId)`；谓词从 true 变 false 时关闭并清除模型。
- 新增到 `__testing`：`createModalTerminalCoordinator`、`MODAL_TERMINAL_KEY`、`modalTerminalContentId`、`isTerminalKeyTarget`。

- [ ] **Step 1: 先写失败测试**
  在 `test/plugin.test.js` 增加协调器单测（使用 fake webTerminals/sidebar/theme/slot）：
  1. 首次 `ensure('s1')` 调用 `view('s1', key, contentId)`，快照 `phase === 'ready'`。
  2. 同一 session 再次 `ensure` 复用同一模型；不同 session 先 `close` 旧模型。
  3. `restart()` 先 close 再 view；`close()` 使用服务级 close。
  4. `available` 三条件缺失时为 `unavailable`；服务/组件恢复且处于 active 时自动 `ensure`。
  5. `updateRetention()` 在 `sidebarRight.openTabs` 不可读时跳过调用，不传 `[]`。
  6. `snapshot()` 返回 `{ sessionId, key, contentId, model, available, phase, error }` 的完整形状；`setActive(sessionId)` / `setActive(null)` 驱动懒创建和自动创建；`bindLocale()` 返回的 `localeT` 可用；`dispose()` 后旧槽位/主题监听不再更新状态或调用 `ensure`。
  7. `isTerminalKeyTarget` 对 `[data-cpa-terminal]`、`[data-sidebar-terminal]`、`.xterm`、无 `closest`、null 和抛错目标的返回值。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`（预期 `createModalTerminalCoordinator` 未定义/断言失败）。
- [ ] **Step 3: 实现协调器核心**
  在 `client.js` 中实现上述工厂和 `__testing` 导出；暂不接弹窗。
- [ ] **Step 4: 测试通过**
  `node --test packages/cross-project-access/test/plugin.test.js`；再跑 `pnpm test`。
- [ ] **Step 5: 提交**
  `git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js && git commit -m "feat: add modal terminal coordinator"`

### Task 3: `retainTabs` 包装器与 `webTerminals` 绑定

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: 写失败测试**
  覆盖：
  - 绑定服务后包装器保留 `this` 和返回值；调用方传入 `[sidebarTab]` 且有弹窗模型时，实际调用带 `[sidebarTab, { sessionId, tabId: key, contentId, kind: 'terminal' }]`。
  - 无模型时原样转发。
  - 外层已有其他包装器时，卸载/替换不覆盖外层，当前包装器变为直通。
  - 服务替换/消失时协调器清除旧模型、恢复旧包装（当前方法仍是本插件包装器时）并在新服务上重新安装。
  - 服务不可用时不安装包装器；服务到达时安装。
  - 插件卸载时用最近缓存的侧栏终端页签调用一次 `retainTabs`，并在当前方法仍是本插件包装器时恢复原方法；弹窗终端关闭但插件仍运行时不恢复包装器。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 实现 apply 接线**
  - 在 `apply` 内创建协调器；`ctx.inject(['webTerminals'], scope => { const dispose = coordinator.bindWebTerminals(scope.webTerminals); if (typeof scope.effect === 'function') scope.effect(() => dispose, 'cross-project-access.terminal-web-terminals') })` 绑定服务，store/wrapper 都在 `bindWebTerminals` 内管理；测试桩无 `scope.effect` 时保存返回的 disposer 到 fixture cleanup。
  - 主题由协调器通过 `getTheme: () => ctx.get('theme')`（真实接口 `getTheme()`，不是 SnapshotStore）和 `subscribeTheme: listener => ctx.on('theme/change', listener)` 获取，`subscribeTheme` 的 disposer 存入协调器并在 `dispose()`/服务替换时释放；主题变化只更新协调器 store。
  - 为 `ProjectFilesModalHost` 增加可选 `useTerminal`、`setTerminalActive`、`closeTerminal`、`restartTerminal`、`useTheme`、`terminalT`、`getTerminalComponent` 注入；旧的测试 fixture 未提供时必须安全降级。Mermaid 的 `renderMermaid` 注入留在 Chunk 2 Task 7，不在本任务改动。
- [ ] **Step 4: 测试通过**
  `pnpm test`。
- [ ] **Step 5: 提交**
  `git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js && git commit -m "feat: preserve modal terminal through webTerminals"`

### Task 4: 弹窗视图切换、终端渲染与键盘隔离

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: 写失败测试**
  覆盖：
  - `ProjectFilesModal` 顶部“文件/终端”按钮有 `aria-pressed`，默认文件视图；点击切换视图不丢失 `tabs`/`activePath`。
  - 终端视图下左侧主区域显示终端区域和提示文案，项目选择器/刷新/右侧文件树仍可见；文件树点击文件切回文件视图并调用 `openFile`。
  - 使用 fake terminal component 渲染：传入 `useTabInfo`、`useTerminal(key, selector?)`、`useTheme(selector)`、`view(key)` 函数、`t`；`view` 是函数并返回当前 model。
  - 终端不可用/组件缺失显示本地化提示；有模型时切换文件视图不调用 `close`。
  - Escape/Tab 目标在 `[data-cpa-terminal]`、`[data-sidebar-terminal]` 或 `.xterm` 内时不关闭弹窗、不拦截焦点循环；tmux 快捷监听对终端目标不调用 `preventDefault`/`stopPropagation`。
  - 终端内“新建终端”动作触发 `restart()`。
  - 弹窗关闭或 session 切换调用 `coordinator.close()`。
  - 终端视图下项目选择器按文件视图规则重载文件树并清空文件标签，但不切换终端视图、不重启/改变终端；刷新按钮只刷新文件树和活动文件，不重启终端。
  - 重新打开弹窗默认文件视图，首次进入终端才创建模型；终端面板有 `role="region"` 和本地化 `aria-label`。
  - 合成 `useTabInfo().tab.actions.openTab('terminal', { replaceTab: true })` 触发 `restart()`；`useTerminal(key, selector)` 支持 selector；`useTheme` 主题变化时重渲染并覆盖缺省字体回退。
  - `client.js` 的 `zh`/`en` 字典都存在新增终端键，测试断言键集合一致。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 实现 UI 与键盘**
  - 在 `ProjectFilesModal` 中增加本地 `view` 状态、按钮、`useEffect` 设置 active/关闭清理、终端区域渲染 `ProjectFilesTerminal` 组件；终端容器加 `data-cpa-terminal`。
  - 实现 `ProjectFilesTerminal`：`useTabInfo()` 返回 `{ tab: { id: key, visible: true, actions: { openTab: (kind, options) => restart() } } }`；`view(key)` 是忽略 key 并返回当前模型的函数；`useTerminal(key, selector?)` 订阅模型状态并应用可选 selector；`useTheme(selector)` 使用当前主题快照；`t` 来自 `sidebarTerminal` 绑定。`Mermaid` 的 `renderMarkdown`/MermaidBlock 留到 Chunk 2。
  - 增强 `isWorkspaceFilesPrefix` 路径的监听：若 `isTerminalKeyTarget(event.target)` 为真，`clearPending()` 后直接返回；弹窗 keydown 同样放行终端目标。
  - 添加必要 CSS（`.dsh-cpa-view-switch`、`.dsh-cpa-view-button`、`.dsh-cpa-ide-terminal`、`.dsh-cpa-terminal-hint` 等）和本地化文案。
  - 更新 `__testing` 导出 `ProjectFilesTerminal`、`isTerminalKeyTarget` 等。
  - 在 `client.js` 内用清晰的分区注释组织新增代码（`modal terminal coordinator` / `modal terminal view` / `terminal keyboard helpers`），保持协调器逻辑与弹窗 UI 分离，避免与现有文件视图代码混杂。
- [ ] **Step 4: 测试通过**
  `pnpm test`（预期 123 + 新测试全部通过）。
- [ ] **Step 5: 更新 README 并提交**
  更新 `README.md`、`README.zh.md` 的终端视图说明、行为和限制；`git commit -m "feat: add terminal view to project files modal"`。

## Chunk 2: Markdown Mermaid 渲染

### Task 5: Mermaid 懒加载 chunk 与构建脚本

**Files:**
- Create: `packages/cross-project-access/mermaid-entry.js`
- Create: `packages/cross-project-access/scripts/build-mermaid.mjs`
- Create: `packages/cross-project-access/client.mermaid.js` (generated and committed)
- Modify: `packages/cross-project-access/package.json`
- Modify: `packages/cross-project-access/test/package.test.js`

- [ ] **Step 1: 写 package 失败测试**
  在 `package.test.js` 增加：
  - `pkg.files` 包含 `client.mermaid.js`；`pkg.scripts['build:mermaid'] === 'node scripts/build-mermaid.mjs'`；`pkg.dependencies` 不新增运行时依赖；`pkg.devDependencies` 包含 `mermaid` 和 `esbuild`。
  - 读取 `client.mermaid.js`，断言包含 `window.__ModuleLoader__.load`、`chunk:'client.mermaid.js'`（允许空白差异）和 `id:'@eomecon/dsh-cross-project-access'`；`mermaid-entry.js` 与构建脚本存在。
  - 断言生成的 `client.mermaid.js` 导出渲染函数（例如 `exports.renderMermaid` 或等价导出符号）；断言 `mermaid-entry.js` 中不存在 `fetch(`、`XMLHttpRequest` 或网络 URL 加载路径。
  运行 `node --test packages/cross-project-access/test/package.test.js`，确认失败。
- [ ] **Step 2: 安装构建依赖并写入口**
  使用 `mermaid` 与 `esbuild` 作为 devDependencies；`mermaid-entry.js` 导出 `renderMermaid(source, id, theme)`：
  - 源码长度上限固定为常量 `MAX_MERMAID_SOURCE = 100000` 字符；超限时拒绝且不调用 `mermaid.render`；测试验证该阈值。
  - 模块级串行 Promise 队列；
  - `mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: theme === 'dark' ? 'dark' : 'default' })`；
  - `mermaid.render(id, source)` 后做 SVG 主动内容清理（移除 script、`on*` 属性、`javascript:` href/src）并返回 SVG 字符串；
  - 不依赖 React 或网络请求。
  - 构建脚本使用 esbuild 打包为 CJS，再包裹 DSH chunk 注册格式：
    `window.__ModuleLoader__.load({ id: '@eomecon/dsh-cross-project-access', chunk: 'client.mermaid.js', factory(require) { var module = { exports: {} }; var exports = module.exports; ...; return module.exports; } })`。
  - 构建脚本和入口不加入任何网络请求代码。
  - `package.json` 增加 `build:mermaid` 脚本、`client.mermaid.js` 到 `files`，并把生成文件提交。
- [ ] **Step 3: 生成 chunk 并验证**
  `cd packages/cross-project-access && pnpm exec node scripts/build-mermaid.mjs`（或在根目录执行等价命令）；检查 `client.mermaid.js` 存在且 `node --check client.mermaid.js` 通过；运行 `node --test packages/cross-project-access/test/package.test.js`。
- [ ] **Step 4: 提交**
  `git add packages/cross-project-access/mermaid-entry.js packages/cross-project-access/scripts/build-mermaid.mjs packages/cross-project-access/client.mermaid.js packages/cross-project-access/package.json packages/cross-project-access/test/package.test.js && git commit -m "feat: bundle lazy mermaid renderer chunk"`。

### Task 6: `renderMarkdown`、`MermaidBlock` 与懒加载渲染器

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: 写失败测试**
  在 `test/plugin.test.js` 覆盖：
  - `renderMarkdown('```mermaid\ngraph TD\nA-->B\n```', 'md', { renderMermaid(source, key) { ... } })` 调用回调并保留源码 key；`~~~mermaid` 同上；没有 `options.renderMermaid` 时回退现有高亮 `pre`/`code`。
  - 大小写不敏感的 `Mermaid` 围栏、信息串带额外 token 的 `mermaid title` 围栏；同一文档两个 Mermaid 块传给渲染器的 ID 不同。
  - 引用块内的 Mermaid 围栏递归透传 `options`。
  - `MermaidBlock`/`mermaidElement` 的 loading/ready/error 元素状态、`role="status"` / `role="alert"`、错误时回退代码、SVG 清理函数移除 script/事件属性/`javascript:`。
  - 渲染管理器：懒加载只调用一次 loader、chunk 加载失败/缺少 render 函数时拒绝、串行队列、过期结果/取消处理；成功返回已清理 SVG。
  - 默认没有 Mermaid 围栏时不会调用 `require.async('./client.mermaid.js')`。
  - 错误 UI 只显示本地化错误文本，不包含内部 `error.message` 或堆栈；源码超过 `MAX_MERMAID_SOURCE` 时渲染器拒绝。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 实现 Markdown 集成**
  - `renderMarkdown(text, keyPrefix = 'md', options)`：在围栏分支检测 `mermaid`（`info.toLowerCase()`）；有 `options.renderMermaid` 时插入 `div.dsh-cpa-md-mermaid-block` 包裹回调结果，否则保留原高亮代码；引用递归透传 `options`。
  - 新增 `sanitizeMermaidSvg(svg)`、`createMermaidRenderManager(deps)`（懒加载一次 + 串行队列 + 错误分类）、`MermaidBlock`（props：`source`、`render`、`theme`、`t`；内部 generation/cancel、唯一 id、loading/ready/error；SVG 用 `dangerouslySetInnerHTML: { __html: sanitize }`；错误回退高亮代码）。
  - 在 `apply` 内创建 `renderMermaid`：`require.async('./client.mermaid.js')` 懒加载并缓存；缺失 `require.async`/模块/`renderMermaid` 导出时拒绝；导出 `sanitizeMermaidSvg`、`createMermaidRenderManager`、`MermaidBlock`、`mermaidElement` 到 `__testing`。
  - 新增中英文文案 `files.mermaidLoading`、`files.mermaidError`、`files.mermaidLabel`；错误展示只使用本地化通用文案，不展示 Mermaid 内部错误信息/堆栈。
- [ ] **Step 4: 测试通过**
  `node --check packages/cross-project-access/client.js && pnpm test`。
- [ ] **Step 5: 提交**
  `git commit -m "feat: render mermaid fences in markdown preview"`

### Task 7: 弹窗接入 Mermaid、主题与错误回退

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`
- Modify: `packages/cross-project-access/README.md`
- Modify: `packages/cross-project-access/README.zh.md`

- [ ] **Step 1: 写失败测试**
  - `ProjectFilesModal` 的 Markdown 预览传入 `renderMermaid` 回调，Mermaid 围栏渲染 `MermaidBlock`；源码视图不调用 Mermaid loader。
  - 主题从协调器/主题快照传入，主题 `active.colorScheme` 变化时 `MermaidBlock` 重新渲染。
  - 只有 Mermaid fence 才触发懒加载；终端协调器主题回退作为回归检查（终端主题回退测试属于 Chunk 1 Task 4）。
  - 错误 fallback 与现有 Markdown 快照回归。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 接入弹窗**
  - 在 `ProjectFilesModal` 的 `markdownPreview` 分支调用 `renderMarkdown(activeFile.text, 'md', { renderMermaid })`；`renderMermaid` 构造 `MermaidBlock`，传入 `source`、生产 `render` 函数、当前主题、`t`。
  - 补充 Mermaid CSS：`.dsh-cpa-md-mermaid-block`、`.dsh-cpa-mermaid`、SVG `max-width: 100%`、loading/error 状态样式。
  - 主题从 `themeStore`/协调器快照读取；主题变化时组件重渲染；error 回退原有代码高亮。
- [ ] **Step 4: 测试通过**
  `pnpm test`；`node --check packages/cross-project-access/client.js`；`node --check packages/cross-project-access/client.mermaid.js`。
- [ ] **Step 5: 文档与提交**
  在 README/README.zh 更新 Mermaid、终端、依赖和限制说明；提交 `git commit -m "feat: show mermaid diagrams in markdown preview"`。

### Final Verification

- [ ] 运行 `pnpm test`，确认全部测试通过（含原有 123 个）。
- [ ] 运行 `node --check packages/cross-project-access/client.js`、`node --check packages/cross-project-access/client.mermaid.js`、`node --check packages/cross-project-access/mermaid-entry.js`。
- [ ] 用 `git show HEAD:packages/cross-project-access/client.js | grep -n "require("`（或 `git diff <plan-base>..HEAD -- packages/cross-project-access/client.js`）检查 `client.js` 没有引入除 `react` 外的运行时 `require`；Mermaid 只通过 `require.async('./client.mermaid.js')` 懒加载。
- [ ] 检查插件 manifest、README、locale、发布文件列表一致；按流程重新加载插件。

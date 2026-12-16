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
- [ ] **Step 3: 提交**
  `git add packages/cross-project-access/package.json packages/cross-project-access/test/package.test.js packages/cross-project-access/test/plugin.test.js && git commit -m "feat: declare terminal client dependencies and fixtures"`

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
// store snapshot: { sessionId, key, contentId, model, available, phase, error } (7 fields only)
// coordinator-level accessors/methods: getTerminalComponent()/localeT() 和独立 themeStore 读取；
// themeStore 也有 getSnapshot()/subscribe(listener)，主题变化只更新 themeStore 与依赖它的 useTheme 订阅，
// 不向 7 字段 store snapshot 增加 theme/t/component；methods: ensure(sessionId), restart(), close(), snapshot(), updateRetention(),
//          setActive(sessionId | null), bindWebTerminals(service), getTerminalComponent(), localeT(), dispose()
```

实现要求：
- `available` 需安全读取 `sidebarRight.openTabs.getSnapshot()`（用 try/catch；缺失或抛错视为不可读），并要求 service 与 component 同时存在；`phase` 为 `idle` / `creating` / `ready` / `unavailable`。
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
  4. `available` 三条件缺失时为 `unavailable`；`openTabs.getSnapshot()` 抛错时为不可读/unavailable；服务/组件恢复且处于 active 时自动 `ensure`；已有模型时谓词 true→false 必须通过服务级 close 关闭终端、清除模型、phase 变 `unavailable`、按缓存更新/释放保留，恢复 true 后在 active 状态自动 `ensure`。
  5. `updateRetention()` 在 `sidebarRight.openTabs` 不可读时跳过调用，不传 `[]`；`webTerminals.view(...)` 抛错时记录 `error` 并进入 `unavailable`，不保留模型；成功恢复后 `error` 清空且 `ensure` 返回模型。
  6. `snapshot()` 返回 `{ sessionId, key, contentId, model, available, phase, error }` 的完整形状；`setActive(sessionId)` 只记录当前终端视图的 session，**不调用 `ensure`**，`setActive(null)` 清除 active；首次 `ensure` 和 active 状态下可用性 false→true 才创建模型；`bindLocale()` 返回的 `localeT` 可用；`dispose()` 先通过服务级 `close` 关闭并清除当前模型，再恢复/释放监听，之后旧槽位/主题监听不再更新状态或调用 `ensure`。
  7. `isTerminalKeyTarget` 对 `[data-cpa-terminal]`、`[data-sidebar-terminal]`、`.xterm`、无 `closest`、null 和抛错目标的返回值。
  8. 固定 key/contentId 在正常 `close()` 后再次 `ensure` 调用 `view` 创建新模型；模拟刷新后已有绑定（fake `view` 返回已有模型）时复用既有绑定模型。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`（预期 `createModalTerminalCoordinator` 未定义/断言失败）。
- [ ] **Step 3: 实现协调器核心**
  在 `client.js` 中实现上述工厂（明确 `setActive` 只记录状态、不创建模型；`ensure` 才创建；`dispose` 先服务级 close 清除模型，再释放监听和包装器）和 `__testing` 导出；暂不接弹窗。`isTerminalKeyTarget` 按 Task 2 开头的匹配规则实现。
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
  - webTerminals 消失时释放主题/槽位监听，服务重新到达时重新订阅；`ensure`/`close` 经协调器用过滤后的侧栏终端页签调用包装器，`openTabs` 不可读时保留缓存。
  - 服务替换且弹窗当前在终端视图时，在新服务上用同一 key/contentId 创建新模型；当前在文件视图时只清除旧模型、不提前创建。
  - apply 级 slot 测试：fake slots 使用可变 `slotEntries` 和可触发 listeners；通过 `entriesOfSlot` 选中 `@deepseek-ai/dsh-client-ui-sidebar-terminal` 的 live winner（忽略同 key 被遮蔽条目和其他 key）；组件晚注册/替换时 modal 可重新渲染并选择新组件，移除时关闭模型并显示 unavailable。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 实现 apply 接线**
  - 在 `apply` 内创建协调器；`ctx.inject(['webTerminals'], scope => { scope.effect(() => coordinator.bindWebTerminals(scope.webTerminals), 'cross-project-access.terminal-web-terminals') })` 绑定服务，store/wrapper 都在 `bindWebTerminals` 内管理；测试 fixture 的 `scope` 始终带 `ctx.effect`，因此 cleanup 可被记录。
  - 主题由协调器通过 `getTheme: () => ctx.get('theme')`（真实接口 `getTheme()`，不是 SnapshotStore）和 `subscribeTheme: listener => ctx.on('theme/change', listener)` 获取，真实主题快照写入协调器独立的 `themeStore`（不是 7 字段 coordinator.store）；`subscribeTheme` 的 disposer 存入协调器并在 `dispose()`/服务替换时释放。
  - 终端组件通过 `getTerminalComponent: () => { const winner = ctx.slots.entriesOfSlot('sidebar.right.pane.tab').find(entry => entry.options.key === '@deepseek-ai/dsh-client-ui-sidebar-terminal'); return winner ? winner.component : null }` 读取 live winner 的 `component`（不调用 `entry.inject`，不使用 `entries()`）；`subscribeTerminalSlot: listener => ctx.slots.subscribe('sidebar.right.pane.tab', listener)` 负责晚注册/替换/移除时重新计算可用性和刷新 store；移除时协调器关闭模型。
  - 本地化通过 `bindLocale: () => { const bind = ctx.locale && typeof ctx.locale.bind === 'function' ? ctx.locale.bind('sidebarTerminal') : null; return bind || (key => key) }` 注入；注入名 `terminalT` 为 `coordinator.localeT`（不是快照字段）。
  - 为 `ProjectFilesModalHost` 增加可选注入：`useModalTerminal`（订阅 coordinator.store 的 7 字段快照）、`setTerminalActive`、`closeTerminal`、`restartTerminal`、`useTheme`（订阅 coordinator.themeStore 并应用 selector）、`terminalT`、`getTerminalComponent`；旧的测试 fixture 未提供时必须安全降级。`ProjectFilesModal` 只使用这些注入；`ProjectFilesTerminal` 内部用模型 `model.state` 实现传给原生 terminal body 的 `useTerminal(key, selector?)`，与 `useModalTerminal` 区分。Mermaid 的 `renderMermaid` 注入留在 Chunk 2 Task 7，不在本任务改动。
- [ ] **Step 4: 测试通过**
  `pnpm test`。
- [ ] **Step 5: 提交**
  `git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js && git commit -m "feat: preserve modal terminal through webTerminals"`

### Task 4: 弹窗视图切换、终端渲染与键盘隔离

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: 写失败测试**
  先升级 `test/plugin.test.js` 的 React 测试桩为可重渲染的最小 harness（保存每组件 hook 状态，支持 `useState` setter 触发重渲染、effect 执行/cleanup、`useRef`/`useCallback`/`useMemo`/`useSyncExternalStore`），或为视图和终端适配器提取可纯测的控制器；不引入真实 DOM。覆盖：
  - `ProjectFilesModal` 顶部“文件/终端”按钮有 `aria-pressed`，默认文件视图；点击切换视图不丢失 `tabs`/`activePath`。
  - 终端视图下左侧主区域显示终端区域和提示文案，项目选择器/刷新/右侧文件树仍可见；文件树点击文件切回文件视图并调用 `openFile`。
  - 使用 fake terminal component 渲染：传入 `useTabInfo`、`useTerminal(key, selector?)`（内部基于 `model.state`）、`useTheme(selector)`（来自 coordinator.themeStore）、`view(key)` 函数、`t`；`view` 是函数并返回当前 model；`useModalTerminal` 读取 coordinator.store。
  - 终端不可用/组件缺失显示本地化提示；有模型时切换文件视图不调用 `close`，并且元素树中终端组件子树消失、再次切回终端视图才重新出现并复用同一模型（无 DOM 环境下用元素树/渲染计数代替 DOM 挂载断言）。
  - 终端视图下项目选择器重载文件树并清空文件标签、保持终端视图且不重启终端；刷新按钮刷新文件树/活动文件而不重启终端、不切换视图。
  - 重新打开弹窗默认文件视图，首次进入终端才创建模型；终端面板有 `role="region"` 和本地化 `aria-label`；`useTabInfo().tab.actions.openTab('terminal', { replaceTab: true })` 触发 `restart()`；原生 terminal body 的 `useTerminal(key, selector)` 支持 selector。
  - 终端容器具有确定高度/`min-height: 0` 的布局约束（检查生成元素 className 和 CSS 字符串片段），终端视图下文件树仍保留。
  - 主题 `active.colorScheme` 变化时终端包装组件重渲染并调用 `useTheme` 选择器（light→dark→light）；`useTheme` 在主题服务缺失时返回包含 `fontFamilies.terminal`、`fontSizes.terminal` 的回退快照。
  - Escape/Tab 目标在 `[data-cpa-terminal]`、`[data-sidebar-terminal]` 或 `.xterm` 内时不关闭弹窗、不拦截焦点循环；tmux 快捷监听对终端目标不调用 `preventDefault`/`stopPropagation`。
  - 终端内“新建终端”动作触发 `restart()`。
  - 弹窗关闭或 session 切换调用 `coordinator.close()`。
  - tmux 前缀在等待期间收到终端目标按键时清除 pending，且不消费该按键。
  - `client.js` 的 `zh`/`en` 字典都存在新增终端键，测试断言键集合一致。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 实现 UI 与键盘**
  - 在 `ProjectFilesModal` 中增加本地 `view` 状态、按钮、`useEffect` 设置 active/关闭清理、终端区域渲染 `ProjectFilesTerminal` 组件；终端容器加 `data-cpa-terminal`。
  - 实现 `ProjectFilesTerminal`：`useTabInfo()` 返回 `{ tab: { id: key, visible: true, actions: { openTab: (kind, options) => restart() } } }`；`view(key)` 是忽略 key 并返回当前模型的函数；`useTerminal(key, selector?)` 订阅模型状态并应用可选 selector；`useTheme(selector)` 使用当前主题快照；`t` 来自 `sidebarTerminal` 绑定。`Mermaid` 的 `renderMarkdown`/MermaidBlock 留到 Chunk 2。
  - 视图生命周期：仅在终端视图时 `setTerminalActive(sessionId)`，文件视图/卸载时 `setTerminalActive(null)`；`closeTerminal()` 只在弹窗关闭或 session 切换时调用，不在文件/终端视图切换时调用；`setActive` 不创建模型。
  - 增强 `isWorkspaceFilesPrefix` 路径的监听：在 `onKeyDown` 最开头、pending/command 逻辑之前检查 `isTerminalKeyTarget(event.target)`，为真时 `clearPending()` 后直接返回且不调用 `preventDefault`/`stopPropagation`；弹窗 keydown 同样优先放行终端目标。
  - 添加必要 CSS（`.dsh-cpa-view-switch`、`.dsh-cpa-view-button`、`.dsh-cpa-ide-terminal`、`.dsh-cpa-terminal-hint` 等），终端容器使用 determinate height + `min-height: 0` 弹性布局；在 `client.js` 的 `zh`/`en` 字典同步新增终端视图、提示、不可用、加载中文案，并测试缺失键检查。
  - 更新 `__testing` 导出 `ProjectFilesTerminal`、`isTerminalKeyTarget` 等。
  - 在 `client.js` 内用清晰的分区注释组织新增代码（`modal terminal coordinator` / `modal terminal view` / `terminal keyboard helpers`），保持协调器逻辑与弹窗 UI 分离，避免与现有文件视图代码混杂。
- [ ] **Step 4: 测试通过**
  `pnpm test`（预期 123 + 新测试全部通过）。
- [ ] **Step 5: 更新 README 并提交**
  更新 `README.md`、`README.zh.md` 的终端视图说明、行为和限制；`git add packages/cross-project-access/README.md packages/cross-project-access/README.zh.md packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js && git commit -m "feat: add terminal view to project files modal"`。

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
  - 用 fake `window.__ModuleLoader__.load` 捕获 chunk 工厂，断言注册的 id/chunk 名正确；调用工厂（提供抛出异常的 require stub）后断言返回对象包含可调用函数 `renderMermaidSvg`（构建脚本将 Mermaid bundle 延迟到首次调用后再求值，避免测试需要 DOM）；断言 `mermaid-entry.js` 和 `scripts/build-mermaid.mjs` 中不存在 `fetch(`、`XMLHttpRequest`、`import(` 网络 URL 或 `http://`/`https://` 字符串（不检查打包后的 Mermaid 库内部字符串）。
  运行 `node --test packages/cross-project-access/test/package.test.js`，确认失败。
- [ ] **Step 2: 安装构建依赖并写入口**
  先执行 `pnpm --filter @eomecon/dsh-cross-project-access add -D mermaid esbuild`（或等价地修改 package.json 后 `pnpm install`；若 pnpm 提示 esbuild 构建脚本批准，按 pnpm 提示处理），并提交更新后的根 `pnpm-lock.yaml`。使用 `mermaid` 与 `esbuild` 作为 devDependencies；`mermaid-entry.js` 导出 `renderMermaidSvg(source, id, colorScheme)`（`colorScheme` 取 `'dark' | 'default'`）：
  - `mermaid-entry.js` 与 `client.js` 渲染管理器独立做防御性源码长度上限（都使用 `MAX_MERMAID_SOURCE = 100000`）；权威限制和测试入口在 Task 6 的 client.js 渲染管理器。
  - 模块级串行 Promise 队列；`mermaid.initialize(...)` 和 `mermaid.render(...)` 都在串行区段内执行，避免全局配置交叉；
  - `mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: colorScheme === 'dark' ? 'dark' : 'default' })`；
  - `mermaid.render(id, source)` 后返回原始 SVG 字符串，主动内容清理统一在 `client.js` 的 `sanitizeMermaidSvg` 在插入 DOM 前执行（入口仍依赖 Mermaid 严格安全模式）；
  - 不依赖 React 或网络请求。
  - 构建脚本使用 esbuild `format: 'iife'`、`globalName: '__dshMermaidBundle'` 打包入口，再包裹 DSH chunk 注册格式：`factory` 返回 `{ renderMermaidSvg }`，其中 `renderMermaidSvg` 在首次调用时才在函数内求值 iife bundle（并缓存 Promise），因此包测试可安全地只断言导出函数而无需 DOM；不依赖外部 `require`。示例：
    `window.__ModuleLoader__.load({ id: '@eomecon/dsh-cross-project-access', chunk: 'client.mermaid.js', factory(require) { let loaded = null; const load = () => { if (loaded === null) loaded = Promise.resolve().then(() => { <iife bundle>; return __dshMermaidBundle }); return loaded }; return { async renderMermaidSvg(source, id, colorScheme) { return (await load()).renderMermaidSvg(source, id, colorScheme) } } } })`。
  - 构建脚本和入口不加入任何网络请求代码。
  - `package.json` 增加 `build:mermaid` 脚本、`client.mermaid.js` 到 `files`，并把生成文件提交。
- [ ] **Step 3: 生成 chunk 并验证**
  `pnpm --dir packages/cross-project-access run build:mermaid`；检查 `client.mermaid.js` 存在且 `node --check packages/cross-project-access/client.mermaid.js` 通过；运行 `node --test packages/cross-project-access/test/package.test.js`。
- [ ] **Step 4: 提交**
  `git add packages/cross-project-access/mermaid-entry.js packages/cross-project-access/scripts/build-mermaid.mjs packages/cross-project-access/client.mermaid.js packages/cross-project-access/package.json packages/cross-project-access/test/package.test.js pnpm-lock.yaml && git commit -m "feat: bundle lazy mermaid renderer chunk"`。

### Task 6: `renderMarkdown`、`MermaidBlock` 与懒加载渲染器

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: 写失败测试**
  在 `test/plugin.test.js` 覆盖：
  - `renderMarkdown('```mermaid\ngraph TD\nA-->B\n```', 'md', { renderMermaid(source, key) { ... } })` 调用回调并保留源码 key；`~~~mermaid` 同上；没有 `options.renderMermaid` 时回退现有高亮 `pre`/`code`。
  - 大小写不敏感的 `Mermaid` 围栏、信息串带额外 token 的 `mermaid title` 围栏；同一文档两个 Mermaid 块传给渲染器的 ID 不同。
  - 引用块内的 Mermaid 围栏递归透传 `options`；`~~~mermaid` 围栏显式断言与三反引号同样渲染。
  - `MermaidBlock`/`mermaidElement` 的 loading/ready/error 元素状态、`role="status"` / `role="alert"`、错误时回退代码、SVG 清理函数移除 script/事件属性/`javascript:`/`data:` 和 `<foreignObject>`/`<iframe>`/`<object>`/`<embed>` 等活动内容。
  - `mermaidElement({ status, source, svg, error, t })` 是 `MermaidBlock` 使用的纯元素构建函数：loading 返回带 `role="status"` 和 `className="dsh-cpa-mermaid dsh-cpa-mermaid-loading"` 的本地化加载节点，ready 返回带 `role="img"`、本地化 `aria-label`、`className="dsh-cpa-mermaid"` 和 `dangerouslySetInnerHTML` 的 SVG 容器，error 返回 `className="dsh-cpa-mermaid dsh-cpa-mermaid-error"`、`role="alert"` 的本地化错误节点和源码 pre/code 回退；`MermaidBlock` 通过状态更新调用它。测试桩用 `require.async` fake、可控的 effect 捕获和该纯函数覆盖状态；错误节点只含本地化错误，不含 `error.message`/堆栈。
  - 渲染管理器：懒加载只调用一次 loader、chunk 加载失败/缺少 render 函数时拒绝、串行队列、过期结果/取消处理；成功返回已清理 SVG。
  - 默认没有 Mermaid 围栏时不会调用 `require.async('./client.mermaid.js')`。
  - 错误 UI 只显示本地化错误文本，不包含内部 `error.message` 或堆栈；渲染管理器对超过 `MAX_MERMAID_SOURCE` 的源码在调用 renderer 前拒绝；`createMermaidBlockController` 验证切换 source/colorScheme 后的过期结果丢弃、卸载 cancel、唯一渲染 ID、缺少 render prop 的 error 降级。MermaidBlock 只消费 `colorScheme` prop，不直接订阅 `theme/change`；主题订阅由 `coordinator.themeStore` 持有，`theme/change` 仅在插件卸载/服务替换时释放（弹窗关闭的订阅验证放 Task 7）。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 实现 Markdown 集成**
  - `renderMarkdown(text, keyPrefix = 'md', options)`：在围栏分支检测 `mermaid`（`info.toLowerCase()`）；有 `options.renderMermaid` 时插入 `div.dsh-cpa-md-mermaid-block` 包裹回调结果，否则保留原高亮代码；引用递归透传 `options`。
  - 新增 `MAX_MERMAID_SOURCE = 100000`、`sanitizeMermaidSvg(svg)`（权威清理层：移除 script、`on*` 属性，处理 `href`/`xlink:href`/`src`/`style` 中的 `javascript:` 和危险 `url(...)`；测试覆盖这些向量）、`createMermaidBlockController({ render, onState, nextId? })`（生成每个块唯一 ID、`load(source, colorScheme)` 传 colorScheme、generation/cancel、丢弃过期结果、缺少 render 时进入 error）、`createMermaidRenderManager({ loadRenderer })` 返回 `{ render(source, id, colorScheme) }`（懒加载一次、串行队列、`MAX_MERMAID_SOURCE` 守卫、调用 renderer(source, id, colorScheme) 后用 `sanitizeMermaidSvg` 清理结果、错误分类）、`mermaidElement({ status, source, svg, error, t })`（纯元素构建器）、`MermaidBlock`（props：`source`、`render`、`colorScheme`、`t`；内部 controller，effect 依赖 source/colorScheme/render，loading/ready/error；SVG 用 `dangerouslySetInnerHTML: { __html: sanitizedSvg }`；错误回退高亮代码）。`MermaidBlock` 调用 `mermaidElement` 构建输出；主题变化通过新的 effect 重新 `controller.load` 并丢弃旧 generation。
  - 在 `apply` 内创建 `createMermaidRenderManager`，其 `loadRenderer` 通过 `require.async('./client.mermaid.js')` 懒加载并缓存，检查模块导出 `renderMermaidSvg`；缺失 `require.async`/模块/导出时拒绝。导出 `MAX_MERMAID_SOURCE`、`sanitizeMermaidSvg`、`createMermaidBlockController`、`createMermaidRenderManager`、`MermaidBlock`、`mermaidElement` 到 `__testing`。
  - 新增中英文文案 `files.mermaidLoading`、`files.mermaidError`、`files.mermaidLabel`，并测试 zh/en 键集合一致；错误展示只使用本地化通用文案，不展示 Mermaid 内部错误信息/堆栈。
  - 在 `client.js` 中为 Mermaid 逻辑添加清晰分区注释（`mermaid sanitizer` / `mermaid render manager` / `mermaid block`），与终端协调器、文件视图代码分开。
- [ ] **Step 4: 测试通过**
  `node --check packages/cross-project-access/client.js && pnpm test`。
- [ ] **Step 5: 提交**
  `git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js && git commit -m "feat: render mermaid fences in markdown preview"`

### Task 7: 弹窗接入 Mermaid、主题与错误回退

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`
- Modify: `packages/cross-project-access/README.md`
- Modify: `packages/cross-project-access/README.zh.md`

- [ ] **Step 1: 写失败测试**
  - `ProjectFilesModal` 的 Markdown 预览传入 `renderMermaid` 回调，Mermaid 围栏渲染 `MermaidBlock`；源码视图不调用 Mermaid loader。
  - 名称与接线明确：`apply` 创建 `mermaidRenderManager`，通过 overlay inject 暴露 `renderMermaidSvg(source, id, colorScheme)`；`ProjectFilesModal` 构造 `renderMarkdown` 的 `options.renderMermaid(source, key)` 回调，返回 `MermaidBlock` 元素并传入 `source`、`render: renderMermaidSvg`、`colorScheme`、`t`。测试断言 apply→modal host inject 暴露该函数，预览使用它，源码视图不调用。
  - 主题来源明确为 Task 3 注入的 `useTheme(selector)`（订阅 coordinator.themeStore）；modal 计算 `colorScheme = useTheme(s => s.active?.colorScheme === 'dark' ? 'dark' : 'default')` 并传给 `MermaidBlock`；测试显式模拟主题 store 的 `light → dark → light` 变化，借助 React harness 断言组件重渲染且 renderer 分别收到 `default`/`dark`/`default`；主题服务缺失时回退默认主题；弹窗关闭/卸载后断言 modal 不再订阅 coordinator.themeStore，而插件卸载/服务替换释放 `theme/change` 监听。
  - 错误 fallback：渲染失败时预览出现 `role="alert"` 的本地化错误和包含源码的 pre/code，且 Error message 不出现；现有 Markdown 快照回归。
- [ ] **Step 2: 运行测试确认失败**
  `node --test packages/cross-project-access/test/plugin.test.js`。
- [ ] **Step 3: 接入弹窗**
  - 在 `apply` 的 overlay inject 增加 `renderMermaidSvg`；`ProjectFilesModalHost` 透传给 `ProjectFilesModal`。`ProjectFilesModal` 通过注入的 `useTheme(selector)` 计算 `colorScheme`，在 `markdownPreview` 分支调用 `renderMarkdown(activeFile.text, 'md', { renderMermaid: (source, key) => h(MermaidBlock, { key: key, source, render: renderMermaidSvg, colorScheme: colorScheme, t }) })`。
  - 补充 Mermaid CSS：`.dsh-cpa-md-mermaid-block`、`.dsh-cpa-mermaid`、`.dsh-cpa-mermaid-loading`、`.dsh-cpa-mermaid-error`、SVG `max-width: 100%`、loading/error 状态样式。
  - 主题变化时 `useTheme` 订阅触发 modal/MermaidBlock 重渲染；error 回退原有代码高亮；主题订阅随 modal 关闭/插件卸载释放。
- [ ] **Step 4: 测试通过**
  `pnpm test`；`node --check packages/cross-project-access/client.js`；`node --check packages/cross-project-access/client.mermaid.js`。
- [ ] **Step 5: 文档与提交**
  在 README/README.zh 更新 Mermaid、终端、依赖和限制说明；提交 `git add packages/cross-project-access/README.md packages/cross-project-access/README.zh.md packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js && git commit -m "feat: show mermaid diagrams in markdown preview"`。

### Final Verification

- [ ] 运行 `pnpm test`，确认全部测试通过（含原有 123 个）。
- [ ] 运行 `node --check packages/cross-project-access/client.js`、`node --check packages/cross-project-access/client.mermaid.js`、`node --check packages/cross-project-access/mermaid-entry.js`。
- [ ] 在最终提交后或对工作区文件运行 `grep -n "require(" packages/cross-project-access/client.js` 检查 `client.js` 没有引入除 `react` 外的运行时 `require`；Mermaid 只通过 `require.async('./client.mermaid.js')` 懒加载。
- [ ] 检查插件 manifest、README、locale、发布文件列表一致：运行 `node --test packages/cross-project-access/test/package.test.js`，并核对 `package.json` 的 `files` 与实际要发布的 `client.js`、`client.mermaid.js`、locale、README、LICENSE 一致；按流程重新加载插件。
- [ ] 若环境提供 `plugin_manager`，禁用一个再启用 `include:cross-project-access`，确认没有加载错误；否则在最终报告中说明只完成了测试和源码验证。

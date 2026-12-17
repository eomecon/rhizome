# 跨项目访问可见性、文件浏览、终端与 Markdown 图表插件设计

日期：2026-12-16
状态：已确认

## 1. 背景与目标

DSH 当前的模型是“一个工作区 = 一个已注册的项目目录”，会话只属于一个工作区，文件沙箱和写入边界由会话的工作目录决定。跨项目协作时，用户或模型经常在会话中直接指定另一个项目的路径；读取本身不受沙箱限制，这些跨项目访问在当前界面中不可见，用户看不到会话碰过哪个项目。

本插件是一个纯插件方案，不改 DSH 本体，不引入虚拟工作区或跨工作区会话归属。本规格覆盖已实现的跨项目可见性、注册提示和只读项目文件大弹窗，以及新增的弹窗内终端视图；终端视图作为独立增量实现，文件视图继续保持只读。功能包含：

1. 从会话日志推断当前会话的工具调用**尝试访问**过哪些当前工作区之外的路径。
2. 在 Web 页面右侧 Environment 区域显示这些外部项目及访问级别（只读/读写）。
3. 对未注册的 git 根项目，自动弹出一次确认窗，用户确认后注册为 DSH 工作区。
4. 只显示项目：已注册的工作区显示其工作区标题和路径；未注册的 git 根项目显示并提示注册；不属于任何项目的路径完全隐藏，不显示也不提示注册。
5. 用户可以按项目根目录屏蔽项目；屏蔽列表保存在 Host 配置中，同一 Host 下的浏览器共享，并支持在 Environment 中管理恢复。
6. 提供覆盖在应用上的大型项目文件弹窗，只读浏览当前会话的外部项目文件和 Markdown/代码内容（6.5，已实现）。
7. 在项目文件弹窗中增加“文件 / 终端”视图切换，扩展同一弹窗为当前会话工作区的单终端视图；右侧边栏原有终端保留（6.6，新增增量）。
8. 在项目文件弹窗的 Markdown 预览中渲染 ```mermaid 围栏代码块为 Mermaid 图表；其他 Markdown 场景不变（6.7，新增增量）。

实现计划覆盖 6.6 终端视图和 6.7 Mermaid 渲染两个增量及 5.1/5.5/6.3/7/9.3/9.4/10 的依赖、文案、清单和测试更新；本规格 1–4、6.1–6.5 的现有行为是回归约束，不在本次增量中重写。

访问统计口径是**尝试访问**：以 `tool/call` 事件的参数为准，不等待执行结果。调用后续成功、失败、被沙箱或审批拒绝，都会显示，因为用户需要知道模型尝试访问了什么。界面中每行的悬停说明注明“按工具调用参数统计的尝试访问”。

### 非目标

- 不实现虚拟工作区，不改变会话与工作区的归属关系。
- 不改变任何权限模型：读文件仍不受沙箱限制，跨项目写入仍走现有审批。
- 不拦截、不阻止工具调用。
- 不解析 shell 命令的路径（见限制）。
- 不跟踪远端 execution host 上的访问（见限制）。
- 不计入 fork 继承的旧前缀（见 4.3）。
- 文件视图不提供编辑、写入或文件系统监听；终端视图只复用现有终端能力，不改变终端权限、沙箱或工作区，也不提供多终端或按文件项目切换 cwd。
- 不把 Mermaid 渲染接入聊天消息或其他 DSH Markdown 场景，也不在浏览器运行时从网络/CDN 加载 Mermaid。

## 2. 术语

- **当前工作区根**：会话创建时记录在 `SessionHeader.cwd` 里的规范化绝对路径，即会话所属项目的根目录。即使会话随后通过 `workspace-root/change` 改变了当前工作目录，这个根保持不变。
- **外部路径**：工具调用中解析出的绝对路径，且不在当前工作区根之下。
- **外部项目**：外部路径所属的项目。项目可以是：
  - 已注册工作区：DSH 工作区注册表中已存在的目录；
  - 未注册 git 项目：外部路径向上找到的 git 仓库根（存在 `.git` 目录或 `.git` 文件），但没有对应的已注册工作区；
  - 其他外部路径：不属于以上两类的路径；用于内部归类，但界面不显示，也不提示注册。
- **访问级别**：`read` 或 `write`。`write` 表示该路径被写类工具访问过；`read` 表示只被读类工具访问过；同一路径既读又写时记为 `write`，界面显示“读写”。

## 3. 总体架构

插件包位于 `packages/cross-project-access/`，包名为 `@eomecon/dsh-cross-project-access`。包含两个入口：

1. **Host 入口**（`index.js`）：注册一个 session projection，从会话日志纯函数地提取外部路径；同时提供只读的 `crossProjectFiles/list` 服务供项目文件弹窗列出一层目录。
2. **Client 入口**（`client.js`）：读取该 projection，对路径做项目分类，注册 Environment 行，并渲染自动注册确认窗、屏蔽管理界面、项目文件大弹窗及其终端视图。

Host 入口额外导出 schemastery `Config`，包含 volatile 字段 `suppressed: string[]`（项目根目录规范化路径，默认空数组），并把该字段通过 DSH 设置配置表单暴露给浏览器。Client 通过 Cordis `ctx.inject(['configForms'], ...)` 取得 `configForms` 服务，再调用 `configForms.get('cross-project-access')` 读写该字段；该设置由 Host 持久化并跨浏览器共享。

新增一个只读的自定义 Host Remote `crossProjectFiles/list`：Host 提供普通 Cordis service（带 `typertRemote` 绑定与 `remoteMethods` 原型标记），走 Gateway 的 SRC 发现；Client 手写最小 Typert Remote contribution 并通过 `ctx.remote.$mount(...)` 挂载，不需要构建步骤生成 Typert 产物。Client 端其余能力使用 DSH 现有的公开 Remote 和服务：

- `remote.directoryPicker.list(path)`：列出一个 Host 目录的直接子目录，用来在外部路径的祖先目录中查找 `.git` 目录。该命名空间始终由 workspace-controller 生成并挂载；具体后端可能不支持列表，此时调用返回 `RemoteError("directory-picker/unavailable")`。能力不可用时的行为见 5.3。
- `remote.workspaceFiles.stat(sessionId, path)`：检测 `.git` 文件（git worktree / submodule 的情况）。该服务对 workspace 之外的绝对路径也可只读调用。
- `remote.workspace.create({ path })`：注册工作区。
- `ctx.workspaces.list`：读取已注册工作区列表。
- `ctx.remote.$host.home`：Host home 目录，用于路径缩写为 `~`；在首个连接帧到达前为 `undefined`。
- `crossProjectFiles/list(sessionId, root, dir, signal)`：本插件新增的只读目录列表 Remote，返回单层 `entries`（文件/目录/其他）和 `truncated`。

选择理由：projection 遵循“会话日志是唯一事实来源”，历史会话和刷新后都能还原；分类和 UI 留在 Client；文件列表使用只读 Remote 且服务端校验项目根边界，避免使用会向会话日志追加命令事件的 slash command 桥接。

## 4. Host 端：`crossProjectAccess` projection

### 4.1 定义

- key：`crossProjectAccess`
- `stateVersion`：`1`
- 依赖：`sessionProjections`（插件 `inject` 声明）。
- `stateSchema` 和 `wire.viewSchema`：用 zod（与 DSH 自身的 projection 定义一致）分别对 state 和 wire view 做结构校验。
- `wire.summary: false`：该值只供打开的会话在 Environment 行中读取，不进入会话列表摘要。
- 配置：导出 schemastery `Config`，`suppressed` 为 volatile 数组字段；Host 通过 `settings.configure({ auto: false })` 关闭自动生成的设置页。

### 4.2 状态与 wire view

```jsonc
// state
{
  "inherited": 0,                      // init 收到的 inheritedEventCount
  "cwd": "/home/user/projects/app",    // 下一次工具调用的本地工作目录；header.cwd 缺失时为 null
  "remote": false,                     // 最近一次执行主机选择是否为远端
  "view": {                            // wire view 就是 state.view，引用在内部变化时复用
    "root": "/home/user/projects/app", // 规范化绝对路径；header.cwd 缺失时为 null
    "accesses": [                      // 外部路径，按首次出现顺序
      { "path": "/home/user/projects/lib", "access": "read" }
    ],
    "truncated": false,                // accesses 是否因容量上限被截断
    "remoteSkipped": false             // 历史中是否出现过远端执行主机选择
  }
}
```

- wire view 是 `state.view` 本身，不包含 `inherited`、`cwd`、`remote`。
- 折叠只改变 `cwd` 或 `remote`（而 wire 字段不变）时，必须复用同一个 `state.view` 引用，避免无意义发布。

### 4.3 折叠规则

`init(header, inheritedEventCount)`：

- `inherited` = `inheritedEventCount`。
- `root`：`header.cwd` 经 `node:path` 规范化后的绝对路径；缺失或不是绝对路径时为 `null`。
- `cwd` 初始等于 `root`。
- `view`：`{ root, accesses: [], truncated: false, remoteSkipped: false }`。
- `remote` = `false`。

**继承前缀**：`event.seq < state.inherited` 的事件全部忽略（包括 `workspace-root/change` 和 `tool/call`）。fork 或迁移得到的会话不把来源会话的旧工具调用按新 `root` 重算，避免把旧工作区内部的访问误报成跨项目访问。只统计 fork 之后新提交的事件。

`apply(state, event)` 是纯同步函数，不访问文件系统；不关心的事件必须返回原 state 引用。

1. **`workspace-root/change`**
   - `event.data.cwd` 是本地工作目录，规范化为绝对路径后更新 `state.cwd`（仅当值变化时创建新 state）。
   - `event.data.host !== undefined` 表示切换到远端 execution host：`remote = true`；若此前 `view.remoteSkipped` 为 `false`，创建新的 `view`（复用原 `accesses` 数组）把 `remoteSkipped` 置为 `true`。
   - 不带 `host` 的事件表示回到本地：`remote = false`；`view.remoteSkipped` 保持历史值，`view` 引用不变。
   - 后续 `tool/call` 仅在 `remote === false` 时处理。

2. **`tool/call`**
   - `event.data.arguments` 是 JSON 字符串；解析失败或不是对象时忽略。
   - 仅当 `view.root !== null`、`remote === false`、`cwd !== null` 时处理。
   - 记录的是**尝试访问**：只看 `tool/call` 参数，不等待也不读取 `tool/result`；失败、被拒绝的调用与成功调用同样记录。
   - 按 `event.data.name` 提取路径与访问级别：

     | 工具名 | 参数 | 访问级别 |
     | --- | --- | --- |
     | `read`、`read_image` | `file_path` | `read` |
     | `write`、`edit` | `file_path` | `write` |
     | `glob`、`grep` | `path`（字符串；缺省或空串时用当前 `cwd`） | `read` |
     | `apply_patch` | `input` 中的 `*** Add File: `、`*** Update File: `、`*** Delete File: `、`*** Move to: ` 行尾路径 | `write` |

   - 其他工具（包括 `bash`、`pwsh`、`terminal`、`str_replace_editor`）一律忽略。
   - 路径解析：`file_path`、`path` 和 patch 路径都相对当前 `cwd` 解析（`node:path.resolve`）；结果必须是绝对路径。解析不到或为空时忽略该路径。
   - 过滤：解析后的路径等于 `root` 或在 `root` 之下的，属于内部路径，忽略。判定使用路径段边界，`/a/proj2` 不属于 `/a/proj`。路径比较遵循 Host 平台规则：Windows 上盘符和路径比较不区分大小写，POSIX 区分大小写。实现通过一个接受平台模式（`posix` / `win32`）的纯路径比较辅助函数完成，测试可在 Linux 上同时覆盖两种规则。
   - 去重与升级：以规范化后的路径键（Windows 上大小写折叠）为键；首次出现加入 `view.accesses`；已存在时若新级别为 `write` 且旧级别为 `read`，原地升级为 `write`，并保持首次出现顺序；同一路径不重复加入。只有 wire view 字段变化时才创建新的 `view` 对象。
   - 容量：`view.accesses` 最多 100 条不同路径。达到上限后，忽略新的不同路径并置 `truncated = true`；仍允许把已有条目的 `read` 升级为 `write`。

   `apply_patch` 只按行首前缀解析，不校验补丁其余语法；无法解析的行忽略。同一调用提取到多条路径时按它们在参数中出现的顺序依次处理。

### 4.4 模块边界与异步注册

Host 入口以 `export async function apply(ctx)` 注册 projection：

- `inject = ['sessionProjections']`；在 `apply` 开头 `await ctx.sessionProjections.register({...})`。
- `register` 返回可等待的 handle；注册失败时 rejection 从 `apply` 传播，Cordis 将插件激活标记为失败，插件不保持激活状态。不能用同步 `try/catch` 捕获。
- 插件卸载时由插件所在的 fiber 释放注册；`apply` 不自行保留异步资源或定时器。
- Host 入口另外导出测试需要的纯函数（折叠辅助函数、路径解析/包含/平台比较函数），不依赖 Cordis。导出签名为 `export const inject` 与 `export async function apply`，不额外导出默认对象。

注册失败或缺少 `sessionProjections` 时插件不激活，不影响 DSH 其他功能。测试中模拟 `sessionProjections.register` 返回 rejected Promise，断言 `await apply(ctx)` 被拒绝。

### 4.5 `crossProjectFiles/list` 只读目录服务

- Host 在 `ctx.provide` 可用时提供普通 service `crossProjectFiles`（对象带 `typertRemote = { service, serviceKey: 'crossProjectFiles', namespace: 'crossProjectFiles' }`，原型带 `@deepseek-ai/dsh-typert-protocol/remote-methods` 标记 `list` 为 direct）；Gateway 通过 SRC 发现方法与参数名。
- 方法签名：`async list(sessionId, root, dir, signal)`。返回 `{ path, entries: [{ name, type: 'file' | 'directory' | 'other' }], truncated }`。
- 允许的根：
  - 当前会话 `crossProjectAccess` view 的 `root`；
  - 已注册工作区根，且至少一个 `accesses` 路径位于该根下；
  - Git 根（含 `.git` 目录或文件），且至少一个 `accesses` 路径位于该根下。
  其余根返回错误；`dir` 必须在根内；相对路径、NUL、非目录和不可读目录返回错误。
- 不修改文件，不改变会话工作区或权限；读取使用 Node `fs.promises`，单层最多 1,000 项，超出时按名称排序后截断并标记 `truncated`；支持请求取消检查。
- 根和请求目录分别用 `realpath` 解析后仍须满足包含关系；解析到根目录之外的符号链接目录在列表中分类为 `other`，展开时直接拒绝，防止越过允许项目根。
- 失败以普通错误返回；Client 在项目文件弹窗内显示本地化错误文本，不影响 Environment 行和注册提示。
- Client 贡献契约：`ctx.remote.$mount` 接收 `{ package: '@eomecon/dsh-cross-project-access', descriptors: [{ id: '@eomecon/dsh-cross-project-access#crossProjectFiles/list', namespace: 'crossProjectFiles', method: 'list', service: 'crossProjectFiles', invocation: { kind: 'direct' }, parameters: [{ name: 'sessionId' | 'root' | 'dir', wire: <同名>, source: 'json', codec, strictCodec }], cancellation: { parameter: 'signal' }, result: codec }] }`；每个 parameter 和 result 的 codec 使用 `mode: 'strict'`、`typeSymbol` 指向 descriptor 的稳定符号、`create()` 返回含 `parse`/`optional`/`nonoptional` 的 schema 桩、`jsonSchema: {}`。该 descriptor 与 Host 的 `typertRemote`/`remoteMethods` 标记一一对应，参考 `client.js` 中的 `FILES_REMOTE_CONTRIBUTION`；测试断言 descriptor 的 `package`、`descriptors[0].id`、`namespace`、`method`、`service`、`invocation.kind`、参数名、取消参数和结果/参数 codec 字段。

## 5. Client 端：分类与控制器

Client 不对会话事件做任何折叠，只读取 `ctx.sessions.list` 快照中 `projectionsBySession[sessionId].values.crossProjectAccess`。

### 5.1 服务依赖与入口

Client 入口返回 `{ inject, apply }`：

- **必需服务**：`slots`、`locale`、`sessions`、`workspaces`、`remote`。Cordis 在缺少任一必需服务时不激活插件。
- **可选能力**（缺失时降级）：
  - `remote.directoryPicker` 及其 `list` 方法、`remote.workspaceFiles` 及其 `stat` 方法、`remote.workspace` 及其 `create` 方法：它们是 `remote` 服务下按需出现的命名空间，通过 `ctx.get(...)` 探测；缺失或调用返回能力错误时按 5.5 处理。
  - 这些可选命名空间由 `dsh-api-remotes` 异步挂载；在每次分类和弹窗检查时用 `ctx.get(...)` 重新探测，不只在 `apply` 时探测一次。
  - `configForms` 服务（由 `@deepseek-ai/dsh-client-ui-settings` 提供）：通过可选 `ctx.inject(['configForms'], ...)` 绑定，晚到或替换时重新绑定；缺失或对应配置表单不可用时，屏蔽按钮和管理入口隐藏，项目显示与注册提示照常工作。Client manifest 的 `dsh.client.inject` 声明该包以保证加载顺序。
  - `sidebar.files.tree`、`sidebar.right.tab.files.actions`、`sidebar.right.tab.guide.entry` 和 `conversation.session.panel.fold` 槽位：文件树通过 `renderFactorySlot('sidebar.files.tree', ...)` 消费（不是注册），缺少 Factory 时弹窗文件树显示本地化不可用提示；文件页头项目切换器、文件引导卡片替换、Environment 折叠控件通过 `ctx.slots.inject(...)` 可选注册，槽位不存在时只影响对应界面（文件引导卡片缺失时保留内置卡片）。右侧边栏服务用于弹窗里的“在预览中打开”、终端视图存在时读取 `sidebarRight.openTabs` 中的终端页签来计算窗口保留列表，以及包装 `sidebarRight.openResource` / `openResourceIn` 把内置工作区文件树、对话页文件链接和回合改动 diff 转到弹窗；通过 `ctx.get('sidebarRight')` / 可选 `ctx.inject(['sidebarRight'], ...)` 运行时探测。Client manifest 的 `dsh.client.inject` 声明 `@deepseek-ai/dsh-client-ui-sidebar-right` 和 `@deepseek-ai/dsh-client-ui-sidebar-files` 以保证加载顺序。
  - `shell.overlay` 的可用性谓词统一为：`ctx.slots.spec('shell.overlay') !== undefined` 或 `ctx.slots.inject('shell.overlay', ...)` 的注册回调已经执行（它是槽位声明，不是 Cordis 服务，不能用 `ctx.get('shell.overlay')` 探测）；`filesUi.available` 是该谓词的 store 镜像，供 Environment 行的“查看文件”按钮和内部弹窗入口读取。谓词为假时不注册弹窗、不显示“查看文件”按钮，也不显示“管理已屏蔽项目”入口。
  - `webTerminals` 服务（`@deepseek-ai/dsh-api-terminal-controller`）：通过可选 `ctx.inject(['webTerminals'], ...)` 绑定，负责创建/关闭弹窗终端模型和包装窗口保留方法；缺失时终端视图显示不可用提示。Client manifest 的 `dsh.client.inject` 声明该包和 `@deepseek-ai/dsh-client-ui-sidebar-terminal` 以保证终端服务与 UI 加载顺序。
  - `theme` 服务（`@deepseek-ai/dsh-client-ui-theme`）：通过 `ctx.get('theme')` 与 `ctx.on('theme/change', ...)` 可选读取主题快照（真实接口是 `getTheme()` 加 `theme/change` 事件，不是 SnapshotStore）；缺失时终端使用最小字体回退快照。manifest 中对 theme 包的 inject 只是加载顺序声明，不使插件等待或硬依赖该服务。
  - `shortcuts` 服务（`@deepseek-ai/dsh-client-shortcuts`）：通过可选 `ctx.inject(['shortcuts'], ...)` 注册“工作区文件”命令；缺失时不注册标准命令，自定义前缀快捷键仍可用。Client manifest 的 `dsh.client.inject` 声明该包以保证加载顺序。
  - `sidebar.right.pane.tab` 槽位中的内置终端 body 组件：以 key `@deepseek-ai/dsh-client-ui-sidebar-terminal` 通过 `ctx.slots.entriesOfSlot('sidebar.right.pane.tab')` 运行时查找 live winner（不使用会包含被遮蔽条目的 `entries()`），并用 `ctx.slots.subscribe('sidebar.right.pane.tab', ...)` 感知晚注册/替换/移除；槽位或组件缺失时终端视图显示不可用提示。Client manifest 的 `dsh.client.inject` 声明 `@deepseek-ai/dsh-client-ui-sidebar-terminal`。
  - `ctx.remote.$host.home`：是必需 `remote` 服务上的普通属性，不是 Cordis 服务，首个连接帧到达前为 `undefined`；其变化通过订阅 `connection/reset`（见 5.4）重新发布到界面。
- `sessions`、`workspaces` 的快照通过 `ctx.effect` 订阅；订阅句柄随插件卸载释放。

### 5.2 路径匹配工具

在 `client.js` 内实现不依赖 Node、不访问 DOM 的纯函数，并把它们暴露在 Client 工厂返回对象的 `__testing` 属性中（见 9.3）：

- `normalizeAbsolute(path)`：统一分隔符，折叠 `.`、`..` 和重复分隔符；保留 POSIX 根 `/`、Windows 盘符根和 UNC 根。
- `parentOf(path)`：返回父目录；到达根时返回自身。
- `isWithin(root, path, platform?)`：按路径段边界判断；`platform` 为 `'posix'` 或 `'win32'`，默认按路径形态判断；Windows 盘符和路径比较不区分大小写，POSIX 区分。
- `matchWorkspace(path, workspaces, currentWorkspaceId, platform?)`：在所有已注册工作区中找路径最长匹配（段边界）；排除 `currentWorkspaceId` 对应的工作区。返回工作区或 `undefined`。

当前工作区（会话所属工作区）通过 `ctx.workspaces.list` 快照中 `sessionIds` 包含该 `sessionId` 的工作区确定；找不到时不做排除。

### 5.3 项目分类算法

输入：`crossProjectAccess` 的 `root`、`accesses`、`truncated`、`remoteSkipped`；已注册工作区列表；`sessionId`；可选的 `remote.directoryPicker`、`remote.workspaceFiles`。

1. 对每个 `access` 条目：
   - 先尝试 `matchWorkspace(path, workspaces, currentWorkspaceId)`。命中则归入该已注册工作区，合并访问级别（任一 `write` 即 `write`）。
   - 未命中则尝试发现 git 根：从该路径开始向上逐级检查候选目录，最多 64 级：
     - 对候选目录调用 `remote.directoryPicker.list(candidate)`；成功时检查返回的 `entries` 中是否有 `name === '.git'` 的目录项。
     - 对候选目录调用 `remote.workspaceFiles.stat(sessionId, candidate + '/.git')`；成功（普通文件存在）也算找到。
     - 任一命中即停止，该候选目录为 git 根。
     - `.git` 所在候选目录等于当前工作区根时不算外部项目。
   - **目录列表错误语义**：
     - `directory-picker/unavailable`：该 Host 未提供可用的目录列表能力。停止整个会话的 git 根发现，进入降级状态（见 5.5），不再发起目录列表或 `stat` 调用。
     - `directory-picker/unreadable`：候选路径不可列出或不是目录，属于路径级失败，继续检查父目录。
     - 其他 Remote 错误：停止该路径的向上查找，该路径作为未匹配路径内部保留。
   - **`stat` 错误语义**：`workspace-file/not-found`、`workspace-file/not-regular-file` 视为没有 `.git` 文件；其他错误视为没有 `.git` 文件，继续目录列表检测，不改变分类；`remote.workspaceFiles` 不可用时跳过全部 `.git` 文件检测。
   - 找到 git 根后，归入未注册 git 项目：名称为 git 根最后一段目录名，合并访问级别。
   - 两者都未找到的路径归入内部“其他外部路径”，按首次出现顺序保留，最多保留 100 条不同路径；它们不显示。
2. 结果由三组有序条目组成：已注册工作区（按首次命中顺序）、未注册 git 项目（按首次命中顺序）、其他外部路径（内部保留但不显示）。条目本身不记录路径数量。
   - 项目根目录位于 Host 屏蔽列表中的条目在展示和弹窗之前过滤掉。
3. 目录列表和 `stat` 结果按“候选目录”缓存于当前分类代数内；输入变化或会话控制器销毁时全部失效。并发请求上限为 4；每次分类带递增代数，过期的异步结果丢弃。首版接受每次输入变化后重新列出候选目录的开销（每个会话的外部路径上限 100 条、每路径最多 64 级），不做跨代数缓存。

### 5.4 控制器与刷新触发

每个打开的会话（Environment 行被挂载时）对应一个按 `sessionId` 缓存的客户端控制器。控制器持有本会话的分类快照 store，并向行组件提供订阅入口（与 exec-host 的 `inject(sessionId) => { hooks, ensure }` 模式一致）。控制器随插件卸载释放。

刷新规则：

- 控制器在首次被需要时开始订阅 `ctx.sessions.list`、`ctx.workspaces.list` 和 `connection/reset`（`ctx.on`）；订阅句柄随控制器/插件释放。
- 工作区就绪门禁：只有当工作区快照 `phase === 'ready'` 且 `state !== 'error'` 时才允许分类和自动弹确认窗。`phase === 'pending'` 时即使 `items` 为空也不能把路径判为未注册，控制器保持 `idle`。`phase !== 'ready'` 且 `state === 'error'` 时控制器为 `unavailable`。`phase === 'ready'` 后若出现刷新错误，保留最近一次 ready 基线的分类结果，但不自动弹注册窗（行内注册按钮也暂时隐藏），直到快照恢复为无错误；工作区快照恢复为无错误（`state` 离开 `error`；`phase` 是单调的 `pending → ready`，不会回到 `pending`）时触发重新分类。
- projection 读取：当 `projectionsBySession[sessionId]` 缺失、无 `crossProjectAccess` 值或 `state === 'loading'` 时，调用一次 `ctx.sessions.refreshProjections(sessionId)`；每个控制器生命周期内对同一缺失状态只调用一次，后续靠快照更新。显式刷新尚未完成且没有可用值时，`phase === 'idle'`；刷新结束后仍无可用值，或快照 `state` 为 `error` / `migration-required` 时，`phase === 'unavailable'`。
- 只要存在可用的 `crossProjectAccess` 值且工作区门禁允许，任何投影值引用变化或工作区列表（含路径、标题、`sessionIds`）变化都触发重新分类。输入未变则不重算。
- `connection/reset` 触发时重新发布快照（`ctx.remote.$host.home` 等 Host 事实可能变化）；工作区与投影输入引用未变时不重新分类，界面上的 `~` 缩写随新 home 更新。
- 当工作区列表变化使某个 git 根变为已注册工作区时，对应条目从“未注册 git 项目”移到“已注册工作区”，未注册集合随之缩小；确认窗打开前再次检查当前工作区列表，已注册的根不再弹窗。
- 快照状态包含 `phase`：`idle`、`classifying`、`ready`、`degraded`、`unavailable`。
  - `idle`：等待工作区基线就绪、等待显式投影刷新完成，或尚未读取；不分类、不提示，行不渲染。
  - `unavailable`：投影状态为 `error` / `migration-required`、显式刷新结束后仍无可用值，或工作区基线未就绪且处于 `error`；不分类、不提示，行不渲染。
  - `classifying`：已同步算出已注册工作区条目，异步 git 发现进行中；行显示已注册工作区条目、`truncated` 和 `remoteSkipped` 提示，未决的外部路径暂不显示，待异步完成后只把未注册 git 项目显示出来。
  - `ready`：分类完成；行显示全部条目。
  - `degraded`：目录列表能力不可用；未匹配已注册工作区的路径内部归入其他外部路径但不显示，不显示未注册 git 项目，不弹注册确认窗。
- 输入变化产生新分类代数时：取消上一代进行中的远程请求（`AbortController`），立即发布新一代的同步阶段快照，上一代的异步结果即使晚到也丢弃。
- 挂载跟踪：Environment 行组件在 `useEffect` 中调用 `controller.attach()`，清理函数调用 `controller.detach()`；控制器维护 `mountedCount`。自动注册确认窗只在 `mountedCount > 0`、`phase === 'ready'`、工作区快照就绪且无错误时弹出或推进队列；面板隐藏使 `mountedCount` 回到 0 时不弹新窗，已经显示在页面上的对话框不因面板隐藏而关闭。面板重新显示时 `attach()` 立即检查尚未提示的未注册 git 项目并补弹。
- 在注册确认窗触发判断中只使用 `phase === 'ready'`、工作区门禁允许且会话已挂载的结果。

### 5.5 降级规则

- `remote.directoryPicker` 不存在，或其 `list` 调用返回 `directory-picker/unavailable`：进入 `degraded`；已注册工作区仍正常匹配，其余路径内部归入“其他外部路径”但不显示，不弹注册确认窗。该降级对整个会话控制器生效，不再重试目录列表。
- `remote.directoryPicker` 的 `list` 返回 `directory-picker/unreadable`：路径级失败，继续向上查找父目录。
- `remote.workspaceFiles` 不存在：跳过 `.git` 文件检测，只检测 `.git` 目录。
- `remote.workspace` 不存在：仍显示未注册 git 项目行，但不自动弹注册确认窗，行内也不显示“注册为工作区”按钮。
- `shell.overlay` 槽位声明不存在（`ctx.slots.spec('shell.overlay')` 为 `undefined`，且 `ctx.slots.inject('shell.overlay', ...)` 的注册回调未执行）：不自动弹窗，也不显示行内注册按钮。
- 工作区基线未就绪（`phase === 'pending'`）或刷新错误：按 5.4 保持 `idle` / `unavailable` 或暂不自动提示；不会基于不完整的空列表弹出注册确认窗。
- `workspaces` 服务是必需依赖；缺失时整个 Client 插件不激活（由 Cordis `inject` 决定）。
- 终端视图的唯一可用性谓词：`webTerminals` 服务可用、`sidebarRight.openTabs.getSnapshot` 可读取且 `sidebar.right.pane.tab` 中存在 key `@deepseek-ai/dsh-client-ui-sidebar-terminal` 的组件。谓词为假时终端视图显示本地化不可用提示，不创建终端；文件视图不受影响。`retainTabs` 包装器的生命周期只取决于 `webTerminals` 是否存在，而不取决于这个 UI 谓词（`webTerminals` 存在但终端插件/组件缺失时仍为未来终端保留包装器）。`webTerminals` 缺失时内置终端插件通常也无法激活，因此不承诺右侧边栏终端仍可用；`theme`/`shortcuts` 缺失不影响该谓词。若终端模型已经存在后谓词变为假，尽力关闭弹窗终端、清除模型引用并显示不可用提示，不再保留该终端的窗口 hold。
- 文件界面降级：`shell.overlay` 不可用时隐藏项目文件入口和文件弹窗；`sidebar.files.tree` Factory 缺失时弹窗文件树显示不可用提示；`sidebar.right.tab.files.actions` 缺失时只是没有页头切换器；`sidebar.right.tab.guide.entry` 缺失时使用内置“工作区文件”引导卡；`conversation.session.panel.fold` 缺失时 Environment 行不折叠（全部显示）。
- `theme` 服务缺失：终端使用等宽字体和默认字号的最小回退快照，输入和连接不受影响。
- `shortcuts` 服务缺失：不注册标准快捷键命令，自定义 tmux 前缀监听仍保留。

## 6. Client 端：界面与交互

### 6.1 Environment 行

注册到 `conversation.session.panel.environment.row`，id 为 `cross-project-access.external`，order 为 5（内置项目行 order 0 之后，exec-host 行 order 10 之前），locale 命名空间为本插件。

- 一个 slot entry 内渲染多个宿主样式的行；每行带 `data-session-panel-row`，内部使用 `data-row-part="body" | "icon" | "lines" | "content" | "detail" | "trailing"` 结构，沿用面板的行样式和空态隐藏逻辑。
- 没有项目条目、没有被屏蔽项目、且 `remoteSkipped` 与 `truncated` 都为 `false` 时不渲染任何行。
- 每个条目渲染一行：
  - 已注册工作区：显示工作区标题、缩写路径（`ctx.remote.$host.home` 可用时把 home 缩写为 `~`，否则显示完整路径）、访问标签“只读”或“读写”。
  - 未注册 git 项目：显示目录名、缩写路径、访问标签、“未注册”标记；当 `remote.workspace` 和 `shell.overlay` 可用时显示“注册为工作区”文本按钮，点击重新打开确认窗。
  - 项目行在屏蔽可用时还显示“屏蔽”文本按钮；屏蔽写入 Host 配置后该行消失，并阻止对应项目的注册确认窗。
  - 项目行在 shell overlay 可用（`overlayAvailable`，即 `filesUi.available` 的镜像）时还显示“查看文件”图标按钮（带项目名 `aria-label`）；点击打开项目文件大弹窗并定位到该项目。overlay 不可用时按钮不渲染。
  - 非项目路径不渲染任何行。
  - 每行的 `title`/悬停说明包含“按工具调用参数统计的尝试访问”。
- 存在被屏蔽项目且 `shell.overlay` 可用时，末尾显示一行弱化的“已屏蔽 N 项”，带“管理”文本按钮；`configForms` 不可用或不可写时按钮隐藏或禁用。点击后打开屏蔽管理对话框，列出被屏蔽项目并逐项提供“取消屏蔽”。
- 当条目总数使放不下的行数至少为 2（即总数至少为 7）时，只显示前 5 个，并使用 `conversation.session.panel.fold` Component Factory 渲染折叠控件（`renderFactorySlot('conversation.session.panel.fold', { expanded, label, name, onToggle })`）；放不下的行数少于 2 时全部显示。折叠状态保存在该会话控制器/组件本地 store 中，面板隐藏后重新显示时保留。
- `truncated === true` 时在末尾显示“还有更多路径未列出”。
- `remoteSkipped === true` 时显示一行弱化的提示：“未跟踪远端执行主机上的访问”。
- 样式使用 `--dsw-alias-*` 主题 token；不引用 Harness Client 包作为模块；图标使用内联 SVG。

### 6.2 自动注册确认窗

- 通过 `shell.overlay` 注册一个全局模态组件（与现有插件一致的做法），由 client 侧共享的对话框 store 驱动；同一时刻最多一个对话框，多个未注册 git 项目排队。`shell.overlay` 不存在时禁用所有弹窗与行内注册按钮。
- 触发条件：当前会话控制器发布 `phase === 'ready'`、`mountedCount > 0`，工作区快照 `phase === 'ready'` 且 `state !== 'error'`，存在未注册的 git 项目，该 git 根当前不在已注册工作区列表中、也不在 Host 屏蔽列表中，该组合 `(sessionId, gitRoot)` 未记录在浏览器的提示记录中，且 `remote.workspace` 可用。满足时自动打开确认窗。
- 提示记录存于 `localStorage`，键为 `dsh.crossProjectAccess.prompted.v1`，值为 `sessionId + '\0' + gitRoot` 的字符串数组，最多保留 200 条，超出时丢弃最旧记录（按写入顺序的 FIFO）。用户点击取消/关闭或注册成功时写入；注册失败时不写入，以便重试。
- 对话框内容：
  - 标题：“注册为工作区？”
  - 说明：显示项目目录名和完整路径，说明确认后会把它添加为 DSH 工作区；当前会话的工作目录和权限不会改变。
  - 按钮：“取消”和“注册为工作区”；注册中禁用按钮并显示忙碌文案。
  - 支持 Escape 和遮罩点击取消（仅在非忙碌时）；打开时焦点进入对话框，关闭后焦点回到触发前的位置。
- 确认时调用 `remote.workspace.create({ path: gitRoot })`：
  - 返回 `{ workspace, created }`。`created === true` 或 `created === false`（路径已注册）都视为已注册：关闭对话框，写入提示记录；工作区列表通过现有流更新（若 `created === false` 且列表尚未包含该工作区，按工作区列表变化触发重新分类）。
  - 失败：在对话框内显示本地化错误。`workspace/invalid-path` 显示“该目录不能作为工作区”的说明；其他错误显示通用失败文案，并附上 Host 返回的消息。可重试或取消；失败不写提示记录。
  - `create` 不会返回 `workspace/name-conflict`（该错误仅由重命名产生）。多个工作区可以同名：Environment 行始终同时显示标题和缩写路径，因此同名工作区不会产生歧义。
- 确认窗依赖 Environment 行控制器处于挂载状态（Session panel 可见）。面板隐藏时不弹新窗；面板再次打开时 `attach()` 按上述规则补弹一次。

### 6.3 文案与本地化

- 运行时文案通过 `ctx.locale` 注册中英文（`zh`、`en`），命名空间 `crossProjectAccess`。
- 插件卡片文案在 `locale/zh.json`、`locale/en.json` 中提供 `meta.title` 和 `meta.description`。
- 不把动态路径拼进本地化字符串后再翻译；路径作为参数传入。

### 6.4 项目屏蔽

- Host 配置字段 `suppressed: string[]` 保存规范化后的项目根目录路径，默认 `[]`，最多保留 200 条（超出时丢弃最旧记录，按写入顺序 FIFO）。
- Client 通过可选注入 `configForms` 服务并调用 `get('cross-project-access')` 订阅配置快照、写回该字段；配置表单晚到或替换时重新绑定，旧服务卸载时保留最近一次已接受的屏蔽列表用于过滤。写入失败时在管理对话框内显示本地化错误，不假装成功。
- 配置状态为 `loading` 时自动注册确认窗暂缓，并禁止屏蔽操作；用户手动点击行内“注册为工作区”仍可打开确认窗，配置就绪后若项目被屏蔽则移除该对话框且不写提示记录。状态不可用或不可写时，屏蔽控件隐藏或禁用，普通显示功能不受影响；已加载的屏蔽列表继续生效。
- 匹配规则：按项目根目录路径比较（`pathKey`，Windows 大小写不敏感）；已注册工作区和未注册 git 项目都适用。取消屏蔽后条目重新出现；若该项目从未记录过提示，未注册 git 项目会再次参与自动确认窗流程。
- 被屏蔽项目的注册确认窗不得显示：已排队或正在显示（非忙碌）的对话框会被移除或重新排队并按屏蔽规则跳过，且不写入“已提示”记录。正在提交注册（busy）的对话框保持现状，直到注册操作结束。
- 管理对话框通过 `shell.overlay` 注册，支持列表、逐项取消屏蔽、Escape/遮罩关闭（非忙碌时）、焦点进入与恢复，以及写入中的禁用状态。
- `configForms` 服务或 `shell.overlay` 不可用时，屏蔽按钮与管理入口隐藏或禁用；屏蔽过滤仍依据已加载的 Host 配置生效。

### 6.5 项目文件大弹窗（IDE 风格）

- Client 手写最小 `crossProjectFiles/list` Remote contribution，在 `apply` 的 effect 中通过 `ctx.remote.$mount(...)` 挂载并随插件卸载释放；`filesTransport` store 状态为 `loading` / `ready` / `unavailable`，列表调用前检查该状态。服务不可用或挂载失败时弹窗显示本地化错误。
- 大型弹窗通过 `shell.overlay` 注册，id 为 `cross-project-access.files-modal`，组件为 `ProjectFilesModalHost` / `ProjectFilesModal`。Environment 行的“查看文件”和内置 Files 页 `sidebar.right.tab.files.actions` 的项目切换器调用同一个 `openProjectFiles(sessionId, root, name)` 打开弹窗并加载目录；不再注册右侧边栏 `cross-project-files` 页签类型和页签 body。右侧边栏用于“在预览中打开”内置文件预览页签，并在终端视图存在时为终端窗口保留提供当前打开的终端页签列表。
- 点击内置工作区文件树（Files 页或预览旁的目录树）中的文件行时，页面级 capture `click` 监听通过 `[data-files-entry="file"][data-files-path]` 和祖先 `[data-files-navigator]`/`data-files-root` 识别目标（排除弹窗自身的 `.dsh-cpa-ide-root` 文件树），在当前会话的弹窗中打开该文件并阻止 React 的 `openResource` 处理，从而不打开或激活右侧边栏预览。作为不依赖 DOM 事件时序的兜底，插件还在 `sidebarRight` 服务上包装 `openResourceIn`（可选注入，服务替换/卸载时仅当当前方法仍是本插件包装器才恢复），把 `dsh-resource://file/session/...` 或 `dsh-resource://file/absolute/...` 地址解析为目标会话与文件路径并转到弹窗；非文件资源原样透传，无法解析或无法定位会话根目录时调用原方法保留右侧边栏预览。对话页通过 `ctx.sidebarRight.openResource` 打开的文件链接同样被转到弹窗普通文件视图；回合改动资源 `dsh-resource://changes-review/session/<sessionId>/<seq>/<turn>`（可带 `params.index`）打开弹窗的 `diff` 视图，数据来自回合改动 manager，经 `reviewGitDiffState` 适配后由同一 `GitDiffPanel` / `GitDiffTree` 渲染（右侧显示该轮改动文件树），不再在文件视图显示旧的 `ChangeReviewPanel`。弹窗自身的“在预览中打开”调用通过内部旁路标志跳过拦截，仍打开右侧边栏内置预览；计划等非文件资源原样透传。监听随全局快捷监听一起在页面和可访问同源 frame 上安装、卸载。
- `sidebar.right.tab.guide.entry` 以 key `@deepseek-ai/dsh-client-ui-sidebar-files` 注册自定义卡片 `ProjectFilesGuideCard`，替换内置“工作区文件”引导卡片；点击时用当前 Session 的 `view.root`（或工作区列表中的路径）和标题调用 `openProjectFiles`，失败时回退到 `tab.actions.openTab('files', { replaceTab: true })` 打开内置 Files 页。
- `apply` 通过 `collectShortcutTargets` 在页面 window（缺失时 `document`）以及可访问的同源父窗口/frame 上注册 capture 阶段 `keydown` 监听，实现 tmux 风格前缀组合键：前缀为 `code === 'KeyB'`（Ctrl 或 Cmd 按下、不带 Alt/Shift）或备用 `code === 'KeyE'`/`'KeyX'`（Ctrl 或 Cmd + Shift、不带 Alt），非重复/非 composing 且未取消时消费该键并进入 1.2 秒等待；等待期间再按 `code === 'KeyP'`（不带 Alt，允许仍按住 Ctrl/Cmd）则消费并打开当前工作区弹窗，按其他键或再次按前缀则取消等待，超时自动清除。监听不检查一般目标元素类型，页面或同源 frame 聚焦即可触发。先识别锁定的终端快捷键 `Ctrl+Backquote`（`code === 'Backquote'`、Ctrl 按下、不带 Meta/Alt/Shift、非重复/非 composing 且未取消）：若能定位当前 Session 的弹窗，则消费该键并阻止默认行为与传播——弹窗关闭时以终端视图打开，弹窗在同一 Session 的文件视图时切到终端视图，弹窗已在终端视图时再次按下调用关闭弹窗（只隐藏弹窗并保留终端模型/进程，不调用服务级 close），之后再次按下重新打开同一终端视图；已有弹窗终端模型时只复用，不创建第二个，且不新建右侧边栏终端页签。该判断位于终端目标放行之前，因此焦点在终端内也会生效。其余事件目标位于终端区域时放行（若此前有等待前缀则清除等待）：终端区域包括弹窗终端的 `[data-cpa-terminal]`、内置终端 body 的 `[data-sidebar-terminal]` 以及 xterm 的 `.xterm` 元素（可用 `Element.closest` 判断），不抢占 shell 的 Ctrl+B/Ctrl+P 等按键。打开时用右侧边栏当前显示 Session（缺失时回退到上次打开的 Session）调用 `openSessionWorkspace`；弹窗已打开时仅阻止默认行为，不重置当前标签。
- 同时通过可选 `ctx.inject(['shortcuts'], ...)` 注册标准 DSH 快捷键命令 `cross-project-access.workspaceFiles`：标签“工作区文件”，默认绑定 `Ctrl+Shift+,` / `Cmd+Shift+,`（`Comma` + `primary` + `shift`，所有 web/desktop profile 均通过 DSH Web 组合键白名单且不与其他默认命令冲突）；`regions` 为 `page`/`editable`/`terminal`，`modals` 允许 `sidebar`，`resolve` 非 sidebar 模态时阻止，否则调用 `openWorkspaceForCurrentSession`。DSH 快捷键服务会把命令显示在设置中供用户重新绑定，并负责页面级键盘分发。
- 弹窗尺寸为 `min(1500px, 96vw)` × `min(940px, 92vh)`；顶部有项目下拉、根路径、刷新和关闭按钮；左侧为文件标签栏、当前文件路径条和代码区，右侧为约 300px 的文件树。弹窗打开后立即加载并显示右侧文件树；未选中文件时左侧保持空白（不显示标签栏、文件栏或提示文案），选中文件后才显示标签和代码。点击遮罩或按 Escape 关闭并归还焦点；弹窗使用 `role="dialog"`、`aria-modal`、焦点循环、`aria-live` 状态和 `aria-busy`。
- 项目下拉列出当前 Session 控制器的 `registered` 与 `git` 项目（屏蔽项已过滤），当前根不在列表时用 `title`/路径末段补一个选项；选择项目后重载新树并清空当前打开的文件标签。
- 文件树复用 `renderFactorySlot('sidebar.files.tree', input, { fallback })`；Factory 缺失时显示本地化不可用提示。目录展开按需调用 `crossProjectFiles/list` 获取单层列表，缓存到当前根代数内；切换项目或卸载时丢弃过期结果并取消请求。活动文件作为 `current` 传入以高亮行；隐藏文件（点开头）总是作为 `hidden` 行弱化显示，不提供隐藏开关。
- 回合改动数据：`apply` 创建 `changeReviewManager`（`createChangeReviewManager` 也暴露给单测），通过浏览器同源 `fetch` 读取 `changes.summary?sessionId=...&seq=...` 与 `changes.diff?sessionId=...&seq=...&index=...`；状态包含 `sessionId`/`seq`/`turn`/`index`/`summary`/`status`（`idle`/`loading`/`ready`/`error`）/`diff`/`diffStatus`/`wrap`/`treeVisible`/`collapsed`，支持文件切换、刷新、换行、diff 树切换/文件夹折叠、关闭和卸载取消，旧请求结果丢弃。弹窗注入 `useChangeReview`/`closeChangeReview`/`selectChangeReviewIndex`/`toggleChangeReviewWrap`/`toggleChangeReviewTree`/`toggleChangeReviewDir`/`refreshChangeReview`。`changes-review` 入口打开弹窗的 `diff` 视图，经 `reviewGitDiffState` 把回合摘要和当前对比适配为 `GitDiffPanel`/`GitDiffTree` 使用的状态：右侧显示该轮改动文件树（可折叠），左侧显示选中文件的两栏 diff，支持换行、diff 树切换和刷新；点击文件树普通文件或打开文件动作关闭回合 diff，切换终端视图隐藏但保留状态。不提供右侧边栏改动视图的左右对比、原生打开和审阅评论。
- 文件视图 manager 持有 `sessionId`、打开标签列表、活动文件、每个文件的 `text`/`lines`/`loading`/`error`/`eof`/`nextOffset`/`preview` 以及自动换行状态。点击文件调用 `openFile(sessionId, path, name)`，通过 `remote.workspaceFiles.read(sessionId, path, { offset }, signal)` 读取第一页；新文件复用唯一的 `preview: true` 预览标签并替换其位置，已打开的文件直接激活；双击树中的文件（500ms 内两次打开）或双击标签调用 `pinFile(path)` 将预览转为独立标签；标签栏用斜体区分预览标签。长文件在底部提供“加载更多”，读取下一页并追加；切换已有标签不重复读取；刷新按钮重新加载树和活动文件；关闭标签/弹窗/切换项目时取消在途读取并清理标签。
- 代码区使用等宽字体、行号、可选自动换行和轻量语法高亮：按扩展名/围栏语言映射到 JavaScript/TypeScript、JSON、CSS、HTML、Shell、Python、Go、Rust、Java/C、YAML/TOML、SQL、Ruby、PHP 等，使用字符扫描器标记注释、字符串、数字、关键字、函数、标签/属性、标点和运算符；未识别语言退化为普通文本。Markdown 文件默认渲染标题、段落、列表/任务列表、引用、行内代码、粗体/斜体/删除线、安全链接/图片、围栏代码块（带语法高亮）、表格和分隔线，并通过文件栏按钮在预览与源码视图间切换；原始 HTML 和相对图片地址不会注入/渲染。语言为 `mermaid` 的围栏在预览模式按 6.7 渲染为图表，源码模式仍显示原始代码。非文本/二进制/缺失/过大的文件把 Remote 错误映射为本地化错误，提供“重试”和（右侧边栏可用时）“在预览中打开”，后者用 `sidebarRight.openResource(sessionFileAddress(sessionId, path))` 打开 DSH 内置预览页签。
- 树状态 manager 以 `(sessionId, 'modal')` 为键保存 `root`、`title`、扁平 `entries`、`expanded`、`directories`、请求代数与错误；`open`/`toggleDirectory`/`refresh`/`dispose` 可单测。
- 弹窗文件视图不创建 Session，不改变会话工作区或权限；文件视图只读，不监听文件系统变更，不提供编辑或搜索。终端视图运行在当前会话已有的工作区和沙箱/权限边界内，可能通过 shell 命令写入文件，这是原有终端能力而非文件视图新增的写能力。

### 6.6 弹窗内终端视图

- 弹窗顶部 header 增加“文件 / 终端”双视图切换，默认显示文件视图；使用两个带 `aria-pressed` 的切换按钮（每个按钮有清晰的本地化可访问名称：`文件` / `终端`），终端面板使用 `role="region"` 和本地化 `aria-label`。切换视图不重置文件 manager 的标签、活动文件或树状态；在文件树中点击文件时如果当前处于终端视图，自动切回文件视图并打开该文件。弹窗视图状态保存在 `modalStore.view`（`'files' | 'terminal'`，打开时默认 `'files'`），通过 overlay 注入的 `setModalView` 同步；锁定的 `Ctrl+Backquote` 打开弹窗或切换已有弹窗时把它设为 `'terminal'`。
- 终端视图布局：顶部项目选择器、根路径、刷新和关闭按钮保持可见；右侧文件树保持可见且可交互；终端替换左侧主区域（文件标签栏、当前文件栏和代码区），不挤占文件树。文件树行点击仍可切回文件视图并打开文件；终端视图内显示提示文案说明“终端运行在当前会话工作区，切换项目只影响文件浏览”。
- 终端视图下项目选择器按文件视图规则重载文件树并清空文件标签，但不切换当前“终端”视图，也不重启或改变终端；刷新按钮只刷新文件树和活动文件，不重启终端、不改变终端视图。
- 终端运行在当前 Session 的工作区中（由 `webTerminals` 服务决定当前工作目录），弹窗内始终只有一个终端实例；弹窗文件项目选择器只影响文件浏览，不切换终端目录。右侧边栏原有终端类型、引导卡、快捷键和已打开终端保持不变，弹窗终端是独立实例。
- 终端采用懒创建：首次切到终端视图时，通过 `webTerminals.view(sessionId, key, contentId)` 创建模型，`key` 固定为 `cross-project-access.files-modal.terminal`，`contentId` 固定为 `'cross-project-access.files-modal.terminal:' + sessionId` 以保证内容身份全局唯一。模型由插件级 `modalTerminalCoordinator` 在弹窗打开期间持有，React 弹窗组件只通过协调器取得模型；切换回文件视图只卸载终端 DOM（终端 body 卸载时 detach），终端进程继续运行；再次切回终端视图复用协调器里的同一个模型。终端退出或被回收后点击“新建终端”时，协调器先关闭旧模型，再用同一 key/contentId 创建新模型（close 会删除绑定，因此新模型获得新的 Host 终端身份，key/contentId 保持不变）。
- 关闭弹窗（关闭按钮、遮罩、Escape 在非终端焦点下，或终端视图下再按一次 `Ctrl+Backquote`）只卸载终端 DOM 并把协调器标记为非活跃，不调用 `webTerminals.close`；终端模型和进程继续运行，`retainTabs` 包装器继续为它保留窗口 hold。重新打开弹窗默认回到文件视图，切到终端视图或按 `Ctrl+Backquote` 时复用同一个模型，不创建第二个终端。插件卸载、`webTerminals` 服务替换/消失、终端可用性谓词变假、切换到不同 Session 创建新终端或用户触发终端重建时，才通过服务级 `webTerminals.close` 关闭旧终端并释放其绑定/保留。
- 模型所有者：在 `apply` 中创建一个插件级 `modalTerminalCoordinator`，而不是让 React 组件直接持有唯一模型引用。工厂 `createModalTerminalCoordinator(deps)`（也通过 `__testing` 暴露供单测）的 `deps` 提供 `getWebTerminals()`、`getSidebarRight()`、`getTerminalComponent()`（返回 `entriesOfSlot` 的 live winner 组件）、`getTheme()`、`subscribeTheme(listener)` 和 `bindLocale()`，均可晚到或返回 `undefined`。协调器提供：
  - `store`：`{ getSnapshot(), subscribe(listener) }`，快照形状为 `{ sessionId: string | null, key: string, contentId: string | null, model: TerminalView | null, available: boolean, phase: 'idle' | 'creating' | 'ready' | 'unavailable', error: string | null }`；弹窗通过现有 `useStore`/订阅方式读取，模型或可用性变化时通知；
  - `ensure(sessionId)`：懒创建并返回 `TerminalView`，登记为当前弹窗模型；若已有不同 `sessionId` 的模型则先按 `close()` 关闭旧模型再创建，因此同时只存在一个弹窗终端；
  - `restart()`：按 6.6 的关闭/重建流程用同一 key/contentId 创建新模型；
  - `close()`：调用服务级 `webTerminals.close(sessionId, key, contentId)`（不是 `TerminalView.close()`，确保删除持久化绑定和缓存视图）、清除模型并调用 `updateRetention()` 释放保留；
  - `updateRetention()`：读取当前侧栏 `kind === 'terminal'` 页签列表并缓存；可读时用该侧栏列表调用包装器（包装器在协调器有当前模型时追加弹窗项，因此这里不传弹窗项，避免重复追加）；若 `sidebarRight.openTabs` 暂时不可读则跳过本次 `retainTabs` 调用并保留上次缓存列表，不能用 `[]` 误释放侧栏终端 hold；
  - 当前模型是否存在由协调器同步记录，供 `retainTabs` 包装器读取。
  协调器同时负责 slot 组件查找、主题/本地化注入所需服务读取，以及 `webTerminals` 服务替换/消失时的清理与重建。弹窗组件通过注入的协调器方法设置活跃 Session 与重建模型，只订阅 `store`；关闭弹窗只调用 `setActive(null)`，不关闭模型。保留包装器同步读取协调器的“当前弹窗模型是否存在”。终端关闭后协调器清除模型但保留已安装的包装器，下次 `ensure` 复用包装器。`theme/change` 监听和 `sidebar.right.pane.tab` 槽位订阅由协调器/插件 effect 持有，在服务替换或插件卸载时释放，旧监听不得在清理后更新状态。
- 浏览器刷新行为：弹窗终端使用固定的 `contentId`，而 `webTerminals.view` 会沿用终端控制器持久化的内容绑定；因此**浏览器在弹窗终端存在时刷新页面**会走 DSH 原生恢复路径，用户手动重新打开弹窗并进入终端视图（或按 `Ctrl+Backquote`）时可能重新连接刷新前的 Host 终端，而不是保证创建新进程；插件不会在刷新后自动重新打开弹窗。正常关闭弹窗不会删除该绑定；只有在插件卸载、服务替换/消失、可用性丢失、切换到不同 Session 创建新终端或用户触发重建时调用服务级 `webTerminals.close`，之后首次进入终端才创建新终端。该刷新恢复行为沿用 DSH 终端控制器，不由本插件额外持久化或清理；测试断言使用固定 key/contentId 创建，显式关闭后再次创建走新模型。
- `webTerminals` 服务替换或消失：服务替换时协调器清除旧模型引用并尽力通过旧服务的服务级 `webTerminals.close(sessionId, key, contentId)` 关闭旧终端，恢复旧包装（仅当当前方法仍是本插件包装器）并在新服务到达时重新安装包装；服务消失（未替换）时同样清除旧模型引用、尽力关闭旧终端、若当前方法仍是本插件包装器则恢复原方法，并释放主题/槽位监听，之后显示不可用提示。如果弹窗当前在终端视图且 UI 可用性谓词仍为真，则在新服务上按同一 key/contentId 懒创建新终端模型并显示加载/原生状态；如果当前在文件视图或服务已消失，只清除旧模型；服务重新到达后，若弹窗已经在终端视图则自动 `ensure(sessionId)`，否则等用户切到终端视图时创建。`webTerminals` 缺失期间显示不可用提示；服务重新到达时重新安装包装器。
- 原生界面复用内置终端插件在 `sidebar.right.pane.tab` 中以 key `@deepseek-ai/dsh-client-ui-sidebar-terminal` 注册的终端 body 组件（当前实现为懒加载 xterm 的 `LazyTerminalBody`；该包不公开导出 `TerminalBody`）。插件在渲染时通过 `ctx.slots.entriesOfSlot('sidebar.right.pane.tab')` 选择 key `@deepseek-ai/dsh-client-ui-sidebar-terminal` 的当前 live winner 条目并读取其 `component`（不调用该条目的 `inject`，不使用会把被遮蔽条目也返回的 `entries()`）；通过 `ctx.slots.subscribe('sidebar.right.pane.tab', ...)` 维护可用组件版本，槽位晚注册或组件替换时重新渲染，移除时关闭/释放弹窗终端并显示降级提示。弹窗向该组件提供（以下形状与当前内置 `TerminalBody` 的实现耦合，升级时需同步验证）：
  - 合成的 `useTabInfo()`：返回 `{ tab: { id: key, visible: true, actions: { openTab: (kind, options) => ... } } }`，其中 `openTab('terminal', { replaceTab: true })` 触发弹窗终端重建；
  - `useTerminal(key, selector?)`：`key` 参数忽略，从当前 `TerminalView.state` 读取快照；传入 `selector` 时返回 `selector(snapshot)`；弹窗通过 `React.useSyncExternalStore` 或等价的订阅/重渲染实现，测试桩可使用 `useState` + `useEffect`；
  - `view(key)`：函数，忽略 `key` 参数并返回当前弹窗终端模型（不是模型值本身），满足内置 `TerminalBody` 的 `view(tab.id)` 调用方式；
  - `useTheme(selector)`：订阅 `ctx.on('theme/change', ...)` 并通过可选 `theme.getTheme()` 读取快照，返回 `selector(snapshot)`；服务缺失时返回包含 `fontFamilies.terminal` 和 `fontSizes.terminal` 的最小回退快照；主题变化时弹窗重渲染并让终端重新测量/更新颜色；
  - `t`：绑定终端插件已注册的 `sidebarTerminal` 文案命名空间；
  - 终端容器带 `data-cpa-terminal` 标记，外层样式保证终端组件获得确定的高度和 `min-height: 0` 的弹性布局。
  如果终端插件未加载、槽位组件缺失、`webTerminals` 服务不可用或 `sidebarRight.openTabs` 不可读取，终端视图按 5.5 的唯一可用性谓词显示本地化“终端不可用”提示，不创建终端，文件视图不受影响。
- 可用性谓词恢复：协调器在谓词从假变为真时（例如终端槽位组件晚注册/替换、`webTerminals` 重新到达、`sidebarRight.openTabs` 恢复可读）立即更新 `store.available`；若弹窗当前在终端视图则自动调用 `ensure(sessionId)` 并显示加载态，若当前在文件视图则不提前创建终端，等用户切到终端视图时再创建。谓词从真变假时按 5.5 关闭并清除模型、显示不可用提示；再次变真按此规则懒创建/自动创建，测试覆盖这两次转换。
- 窗口保留：内置终端插件每次订阅 `sidebarRight.openTabs` 变化都会用仅含侧栏终端页签的列表调用 `webTerminals.retainTabs(...)`，全量替换并会释放未列出的终端 hold；仅靠后订阅再合并会在订阅顺序变化时丢失弹窗终端的 hold。为保证确定性，插件在 `webTerminals` 可用时包装其实例的 `retainTabs` 方法并**在插件生命周期内保持包装**（与 UI 可用性谓词无关）：包装器保存当时的 `retainTabs` 引用和接收者，接收调用方传入的页签列表，在协调器存在当前弹窗终端模型时同步追加弹窗合成项 `{ sessionId, tabId: key, contentId, kind: 'terminal' }` 后调用原始方法；没有弹窗终端时原样转发。包装器在 `webTerminals` 服务到达时安装。**恢复规则统一为：在服务替换、服务消失或插件卸载时，仅当当前方法仍是本插件的包装器时才恢复原方法；若已有其他插件在本包装器之上继续包装，则不覆盖当前方法，只清除协调器状态使本包装器变为直通，避免破坏外层链；保留原函数的 `this` 接收者和返回值。** 服务被替换/消失时按上述生命周期处理。创建弹窗终端时用当前侧栏终端页签调用一次（经包装器）；关闭弹窗只隐藏终端，不调用服务级 close 也不改变保留列表，包装器继续为存活的弹窗终端追加合成项；只有真正关闭/释放弹窗终端（显式 close、可用性丢失、服务替换/消失、重建、切换 Session 或插件卸载）时才**不恢复包装器**，清除协调器中的模型引用并用最近缓存的侧栏终端页签（当前可读则刷新缓存）调用一次 `retainTabs`，包装器按“无弹窗终端”原样转发以释放 hold；下次创建终端仍复用同一包装器。插件卸载时按统一恢复规则处理，并用最近缓存的侧栏终端页签调用一次。该方法包装是受控兼容层，卸载或服务替换时必须正确处理叠层。
- 键盘隔离：弹窗的 Escape/焦点循环监听在事件目标位于 `[data-cpa-terminal]`、`[data-sidebar-terminal]` 或 `.xterm` 内时直接放行，`Tab`/`Shift+Tab` 和 `Escape` 交给终端；自定义 tmux 前缀监听同样放行这些终端目标。终端内提示文案说明“终端运行在当前会话工作区，切换项目只影响文件浏览”。

### 6.7 Markdown 预览中的 Mermaid 渲染

- 范围仅限项目文件弹窗的 Markdown 预览。`renderMarkdown(text, keyPrefix, options)` 增加可选的第三参数 `options`；围栏信息（`info` 的首个 token，大小写不敏感）为 `mermaid` 时：若 `options.renderMermaid` 是函数则调用 `options.renderMermaid(source, key)` 生成块内容；否则退回现有带语法高亮的 `pre`/`code` 渲染。Markdown 引用等递归调用必须透传 `options`。源码视图（`markdownSource === true`）仍显示原有代码视图，不触发 Mermaid 加载。
- 新增 `MermaidBlock` React 组件，接收 `source`、`renderMermaid(source, id)`（或等价注入的渲染函数）、主题依赖和本地化 `t`。组件状态为 `loading` / `ready` / `error`：`loading` 显示本地化加载文案（`role="status"`）；`ready` 将 Mermaid 生成的 SVG 插入独占容器（容器带本地化 `aria-label`）；`error` 显示本地化错误（`role="alert"`）并回退显示原围栏的代码高亮内容。组件用递增 generation/取消标记丢弃卸载后或新一次渲染的过期结果；每个块使用唯一渲染 ID。多个块的渲染通过模块级串行队列执行，避免 Mermaid 全局渲染状态并发冲突。
- 懒加载与构建：`client.js` 在首次需要渲染 Mermaid 时调用 `require.async('./client.mermaid.js')`，不包含 Mermaid 围栏的 Markdown 不加载该 chunk。`mermaid-entry.js` 通过 esbuild 打包生成 `client.mermaid.js`，生成文件必须以 DSH 包内 chunk 格式注册：`window.__ModuleLoader__.load({ id: '@eomecon/dsh-cross-project-access', chunk: 'client.mermaid.js', factory(require) { ... return { renderMermaidSvg } } })`，`factory` 返回含 `renderMermaidSvg` 的对象，并在首次异步调用时才求值打包的 Mermaid 代码。构建脚本位于 `scripts/build-mermaid.mjs`，开发依赖为 `mermaid` 和 `esbuild`；生成文件提交到仓库并列入 `package.json` 的 `files`。chunk 加载失败或模块缺少渲染函数时按错误/回退处理，不回退到网络加载。
- Mermaid 安全与主题：初始化固定 `startOnLoad: false`、`securityLevel: 'strict'`、`suppressErrorRendering: true`，限制过大的图表源码；渲染出的 SVG 在插入 DOM 前移除脚本节点、事件处理属性和 `javascript:` 链接等主动内容，标签文本不以原始 HTML 注入（Markdown 渲染器本身仍不注入原始 HTML）。图表主题从可选 `theme` 服务及 `theme/change` 事件读取当前明暗主题，服务缺失时使用默认主题；主题变化时处于预览中的图表重渲染。新增 `ctx.on('theme/change', ...)` 监听随 Mermaid 组件/插件卸载释放；Mermaid 渲染不发起网络请求。
- 文案：在 `crossProjectAccess` 命名空间新增中英文的 Mermaid 加载中、渲染失败、图表标签等文案；失败时不把 Mermaid 内部错误堆栈直接展示给用户。
- 测试：`renderMarkdown` 识别 `mermaid` 围栏（含大小写和 `~~~` 围栏）、透传 `options`、无回调时回退高亮代码块、引用内围栏递归透传；`MermaidBlock` 覆盖 loading→ready、语法/渲染错误回退、chunk 加载失败、过期异步结果丢弃、唯一 ID、主题变化重渲染、SVG 主动内容清理；`client.js` 默认不加载 Mermaid chunk，只有遇到 Mermaid 围栏才调用 `require.async('./client.mermaid.js')`；不涉及 Mermaid 的现有 Markdown 快照测试保持通过。

### 6.8 弹窗内 Git 改动视图

- 弹窗顶部“文件 / 终端”视图切换旁增加树图标按钮（本地化 `aria-label`，`aria-pressed` 表示当前视图），作为第三个视图 `diff`；`modalStore.view` 支持 `files`/`terminal`/`diff`，打开弹窗默认 `files`。进入该视图时右侧边栏文件树可切换为改动文件树。
- `apply` 创建插件级 `gitDiffManager`（`createGitDiffManager` 也通过 `__testing` 暴露）：通过可选 `ctx.remote.forgePanel.localDiff(sessionId, { kind: 'uncommitted' }, signal)` 读取当前工作树相对 `HEAD` 的改动（含未跟踪文件；`ctx.get('remote.forgePanel')` 作为测试/兼容回退），Forge 服务不可用时进入错误状态。store 包含 `sessionId`/`status`（`idle`/`loading`/`ready`/`error`）/`files`/`omitted`/`selectedPath`/`wrap`/`treeVisible`；支持加载（同一 Session 已加载时不重复请求）、文件选择、换行切换、diff 树切换、刷新和卸载/关闭清理，过期请求丢弃；刷新时若原选中文件仍存在则保留选择，否则选第一个文件。
- 弹窗注入 `useGitDiff`/`loadGitDiff`/`refreshGitDiff`/`selectGitDiffFile`/`toggleGitDiffWrap`/`toggleGitDiffTree`；进入 `diff` 视图时按当前 Session 懒加载改动，若当前存在回合改动（`reviewActive`）则以 `reviewGitDiffState` 适配后的回合数据作为 `activeDiffState`，否则使用 `gitDiffState`；刷新按钮在该视图按来源调用 `refreshChangeReview` 或 `refreshGitDiff`。左主区域渲染 `GitDiffPanel`：标题栏显示当前文件路径、换行按钮和 diff 树切换按钮，内容覆盖加载/错误/空/二进制/过大状态，文本改动复用 6.5 的左右两栏 diff 渲染（删除行与新增行配对、默认换行并可切换）。右侧区域在 `activeDiffState.treeVisible` 为真时渲染 `GitDiffTree`（按路径构建层级目录树，文件夹可独立折叠并显示文件数，文件行显示 A/D/R/U/M 状态字母、增删行数或 `bin` 和当前选中状态，点击选择文件：Git 来源调用 `selectGitDiffFile`，回合来源按路径映射到 `selectChangeReviewIndex`），为假时显示普通项目文件树；关闭弹窗清理 `gitDiffManager`。该视图只读，不提供暂存/取消暂存、基准分支选择、提交历史或原生打开；Forge 面板不可用时显示本地化错误。
- 测试：`createGitDiffManager` 的加载/选中/换行/diff 树切换/刷新/清理/错误和过期结果丢弃；`GitDiffPanel` 的加载/错误/空/二进制/过大/两栏 diff 与换行；`GitDiffTree` 的状态字母、计数、选中、选择回调、层级目录树和文件夹折叠；弹窗 `diff` 视图树图标按钮、`GitDiffPanel` 和改动树/普通树切换；弹窗关闭清理；`forgePanel.localDiff` 注入与刷新。

## 7. 错误处理

- Host：
  - 缺少 `sessionProjections`：插件不激活（`inject` 控制）。
  - `sessionProjections.register` 异步拒绝：`await apply` 抛出，Cordis 标记插件激活失败；同步 `try/catch` 不用于捕获。
  - 会话没有 `cwd`（`root === null`）：projection 正常注册，wire view 的 `accesses` 为空，UI 不渲染。
- Client：
  - 必需服务 `slots`、`locale`、`sessions`、`workspaces`、`remote` 任一缺失：Client 插件不激活（Cordis `inject` 控制）。
  - 工作区快照未就绪或处于错误：按 5.4 门禁处理，不基于不完整列表分类或弹窗。
  - `remote.directoryPicker` 缺失或返回 `directory-picker/unavailable`：按 5.5 降级。
  - Host 配置表单不可用、不可写或写入失败：屏蔽控件隐藏/禁用，管理对话框内显示错误；不影响项目显示与注册提示。
  - `crossProjectFiles/list` 不可用、挂载失败、根/路径校验失败、目录不存在或不可读：项目文件弹窗将已知 Host 错误映射为本地化错误（未知错误使用通用失败提示，不直接展示内部前缀），不影响 Environment 行、屏蔽和注册提示；列表请求按请求代数丢弃过期结果，卸载或弹窗关闭时中止。
  - 文件读取失败（非文本、非普通文件、不存在、过大、未挂载 workspaceFiles）：代码区显示本地化错误，保留重试和（右侧边栏可用时）在预览中打开。
  - 终端可用性按 5.5 的唯一谓词判断（`webTerminals` + `sidebarRight.openTabs` + `sidebar.right.pane.tab` 终端组件）；不可用时显示本地化不可用提示，不创建终端，不影响文件视图；终端模型存在后可用性丢失时关闭并清除模型后显示提示；终端创建/连接/退出错误由原生 `TerminalBody` 展示，并可重试或新建终端。
  - Mermaid chunk 加载失败、模块缺少渲染函数、语法错误或渲染失败：对应 `MermaidBlock` 显示本地化错误并回退展示原始高亮代码，不影响同一文档的其他 Markdown 块；不发起网络加载。
  - 路径级目录列表失败：不中断其他路径的分类。
  - `remote.workspaceFiles` 失败：不影响 `.git` 目录检测。
  - 注册失败：留在对话框内，不关闭、不写提示记录，不清空其他外部项目。
  - 异步分类期间输入变化或卸载：取消进行中的请求，丢弃过期代数结果，不发布陈旧快照。
  - 插件卸载：释放 sessions/workspaces 订阅和配置表单订阅，取消远程请求，卸载手动挂载的 Remote contribution，清空控制器、项目文件 manager、缓存、屏蔽状态和对话框队列；关闭弹窗终端、释放 `theme/change` 监听和 `sidebar.right.pane.tab` 槽位订阅、释放弹窗终端的窗口保留，并按 6.6 的叠层规则恢复被包装的 `webTerminals.retainTabs`（若当前方法仍是本插件包装器；否则保持本包装器直通且不覆盖外层包装）。

## 8. 已知限制

1. **不解析 shell 命令**：`bash`、`pwsh`、`terminal` 等工具的 `command` 文本不做路径提取，因此 shell 里的跨项目读写不会显示。这是首版最大的漏报来源。
2. **只处理顶层 `tool/call`**：子代理会话、嵌套 `tool/ptc-dispatch`、其他不经过 `tool/call` 的工具执行不会计入。
3. **尝试而非结果**：显示的是工具调用参数中的尝试访问，不代表访问成功；失败的调用也会显示。
4. **不计继承前缀**：fork/迁移会话的继承事件（`seq < inheritedEventCount`）全部忽略，只统计 fork 之后的访问。
5. **远端 execution host 不跟踪**：出现过 `workspace-root/change` 带 `host` 选择时，该段期间的访问被跳过，UI 显示弱化提示；只看到本地记录的访问。
6. **路径为词法规范化**：projection 用 `node:path` 做词法规范化，不解析符号链接；已注册工作区的最终匹配依赖客户端路径比较和目录列表返回的路径。
7. **git 根发现依赖 Host 目录列表能力**：原生目录选择器或其他不提供 `directoryPicker/list` 的后端会退化为不识别未注册 git 项目（未匹配路径隐藏，且不弹注册窗）。
8. **只读访问不受限制**：插件只展示事实；读跨项目文件不会因此被阻止或要求审批。
9. **自动弹窗依赖 Session panel 挂载**：面板不可见时不弹窗，面板显示时补弹。
10. **提示记录是浏览器本地的**：另一个浏览器或清空 localStorage 后会再次提示；屏蔽列表则保存在 Host 设置中，跨浏览器共享。
11. **分类开销**：每次影响输入的投影或工作区变化都会重新列出候选目录，首版不做跨代数缓存。
12. **屏蔽依赖 Host 配置表单**：未组合设置插件或配置表单不可用时，用户无法通过界面屏蔽项目；屏蔽只隐藏展示和注册提示，不改变权限或工具行为。
13. **项目文件视图只读，终端沿用会话权限**：文件视图没有 shell overlay 时不显示项目文件入口；文件树 Factory 缺失时显示不可用提示；“在预览中打开”依赖右侧边栏；文件视图不监听文件系统变更，只能手动刷新，没有搜索、编辑或写文件能力；语法高亮和 Markdown 渲染是轻量实现（非完整语言服务，Markdown 不渲染原始 HTML/相对图片），Mermaid 围栏按 6.7 通过懒加载库渲染；文件标签仅保存在内存中；点开头的隐藏文件总是弱化显示且树宽度固定。终端视图运行 shell 命令，写入能力受当前会话既有沙箱和权限约束，不属于文件视图能力。
14. **项目文件列表的根限制**：Host 只允许当前工作区、已注册工作区或包含当前会话已访问路径的 Git 根；如果客户端传入其他外部目录会被拒绝。单个目录层最多返回 1,000 项，超出时标记截断。
15. **弹窗终端是单实例且依赖内置终端插件**：终端始终运行在当前会话工作区，不能按文件项目切换 cwd；关闭弹窗只隐藏进程，不提供多终端标签；`Ctrl+Backquote` 锁定为打开该弹窗终端并复用已有终端，不新建侧栏终端页签；插件卸载、服务/可用性丢失、新终端会话或显式重建/关闭才会结束终端。浏览器刷新不会执行关闭，可能通过 DSH 终端控制器的持久化内容绑定恢复刷新前的 Host 终端；复用内置终端槽位组件和包装 `webTerminals.retainTabs` 属于兼容性边界，终端插件升级导致槽位形态或保留机制变化时需同步适配。右侧边栏终端与弹窗终端相互独立。
16. **Mermaid 只覆盖弹窗 Markdown 预览**：仅支持 `mermaid` 围栏的图表渲染，不渲染聊天消息或其他 Markdown 场景；需要额外发布并加载体积较大的 `client.mermaid.js` 懒加载 chunk；渲染依赖浏览器 DOM，Node 单元测试使用注入的渲染桩而非真实 Mermaid；遵循 Mermaid 严格安全模式，部分依赖不安全特性的图表语法可能不可用。

## 9. 测试计划

全部测试用 `node --test packages/*/test/*.test.js` 运行，不依赖浏览器或 DOM。

### 9.1 Host projection 测试

- 覆盖每种工具参数到路径/访问级别的提取：`read`、`read_image`、`write`、`edit`、`glob`、`grep`、`apply_patch`（Add/Update/Delete/Move）。
- 相对路径按调用时的 `cwd` 解析；`workspace-root/change` 改变 `cwd` 后，后续调用使用新 `cwd`；相对路径在 `cwd` 为 `null` 时忽略。
- 内部路径不记录；前缀边界测试：`/a/proj` 下的访问不记录，`/a/proj2/x` 记录。
- 去重、首次出现顺序、`read` 升级为 `write`；同一调用多条路径。
- 容量 100：第 101 条不同路径被忽略并置 `truncated`，已有条目的 read→write 升级仍生效。
- 非法 JSON 参数、缺失字段、非字符串路径、未知工具均不改变状态；不相关事件返回同一 state 引用。
- `header.cwd` 缺失时 wire view 的 `accesses` 为空。
- `workspace-root/change` 带 `host` 置 `remote` 和 `view.remoteSkipped` 并跳过远端期间的工具调用；回到本地后继续收集；`remoteSkipped` 保持为 true；仅 `cwd`/`remote` 变化时 `view` 引用保持不变。
- `seq < inheritedEventCount` 的继承事件不参与折叠，`root` 以 header.cwd 为准，fork 之后的访问才被记录。
- Windows 规则测试通过纯 helper 显式传入 `win32` 平台模式，覆盖大小写不敏感的包含判定和去重键。
- 尝试语义：只有 `tool/call`、没有对应 `tool/result` 的事件也记录；不因后续结果事件改变。
- 异步注册：`apply` 等待 `sessionProjections.register`；模拟 rejected Promise 时断言 `await apply(ctx)` 被拒绝。

### 9.2 Client 纯函数测试

- `normalizeAbsolute`：POSIX、Windows 盘符路径、UNC 路径、`.`/`..`/重复分隔符。
- `parentOf`：普通目录、根 `/`、Windows 盘符根、UNC 根。
- `isWithin`：相同路径、子路径、前缀相似的兄弟目录（`/a/proj2`）、Windows 大小写。
- `matchWorkspace`：最长前缀优先、嵌套工作区、排除当前工作区、无匹配。
- 分类分组：多个路径归入同一工作区/同一 git 项目；read/write 合并；注册工作区优先于 git 根；只保留其他路径。

### 9.3 Client 控制器与 UI 测试

**模块加载边界**：`client.js` 保持 DSH Web 的自包含模块格式 `window.__ModuleLoader__.load({ id, factory(require) { ... } })`，不导出 ESM。Node 测试用测试桩加载它：

1. 设置 `globalThis.window = { __ModuleLoader__: { load(def) { captured = def } } }`，然后导入 `client.js`（利用动态 import 的副作用执行注册）。
2. 调用 `captured.factory(requireStub)` 得到插件对象；`requireStub` 对 `'react'` 返回轻量 stub（提供 `createElement` 以及组件用到的 `useState`/`useEffect`/`useRef`/`useSyncExternalStore` 最小实现，并按实际实现补充 `useCallback`/`useMemo`/`useLayoutEffect` 等 hook），其余模块不在测试中使用。
3. 插件对象除 `inject`、`apply` 外附带 `__testing` 属性，暴露 `normalizeAbsolute`、`parentOf`、`isWithin`、`matchWorkspace`、分类函数、控制器工厂、视图模型构建函数、`createModalTerminalCoordinator`（供测试直接构造并断言 `ensure`/`restart`/`close`/`snapshot`/`updateRetention`）和 React 组件函数；集成测试也可通过 `apply` 注入的协调器接口捕获同一实例。DSH 的模块加载器只读取 `inject`/`apply`，忽略额外属性。
4. 测试不启动浏览器、不挂载真实 DOM；UI 测试断言视图模型和用 stub React 构造的元素树/字符串结果。

用例：

- 通过模拟的 slots、sessions、workspaces、remote 服务验证：
  - projection 快照更新驱动重新分类；工作区列表变化（新增、移除、标题/路径变化）驱动重新分类；
  - 行按 order 5 注册，无数据时渲染空；`phase` 为 `unavailable` 时不渲染；
  - `classifying` 阶段只显示已注册工作区条目，未决路径暂不显示；`ready` 阶段显示全部；
  - 未注册 git 项目自动弹窗一次，记住已提示的组合，取消后不再弹；从行内按钮可重新打开确认窗；
  - 工作区快照 `phase === 'pending'` 时不分类、不弹窗；`state === 'error'` 且未就绪时为 `unavailable`；就绪后恢复并重新分类；已就绪后刷新错误时保留最近 ready 基线但不自动弹窗、隐藏行内注册按钮，恢复后重新分类；
  - 投影缺失/loading 且显式刷新进行中为 `idle`；刷新结束仍无值或状态为 `error`/`migration-required` 时为 `unavailable`；
  - 面板卸载（`mountedCount === 0`）时不弹新窗，重新挂载时补弹尚未提示的未注册 git 项目；已打开的对话框不因卸载关闭；
  - 确认注册调用 `workspace.create({ path })`：`created: true` 与 `created: false` 都关闭对话框并写提示记录；失败时保留弹窗、显示错误并可重试、不写提示记录；
  - 弹窗打开前检查工作区列表，已注册的 git 根不弹；
  - Escape、遮罩点击（非忙碌）取消并写提示记录；忙碌时不关闭；
  - `localStorage` 中提示记录超过 200 条时按 FIFO 淘汰最旧；
  - `directoryPicker.list` 返回 `directory-picker/unavailable` 时进入 `degraded`，不再请求，不弹窗；返回 `directory-picker/unreadable` 时继续向上；
  - `remote.workspaceFiles` 缺失时只检测 `.git` 目录；`.git` 文件形式（`stat` 成功）也能发现 git 根；
  - `remote.workspace` 缺失时不弹窗且无注册按钮；`shell.overlay` 槽位缺失时同样禁用弹窗与注册按钮；
  - 并发上限 4；输入变化取消旧请求并丢弃旧代数结果；
  - 会话切换使用独立控制器且缓存隔离；插件卸载时取消请求、取消订阅、清理对话框和缓存；
  - 界面状态：`remoteSkipped` 与 `truncated` 行；条目总数 6 时不折叠（放不下的行数为 1，少于 2），7 条时折叠为前 5 条加“还有 2 个”控件；`connection/reset` 后 home 到达使 `~` 缩写更新；尝试访问说明出现在悬停文本中。
  - 非项目路径不显示任何行；Host 配置表单加载中暂不弹窗；屏蔽项目后行与确认窗消失，排队/当前（非忙碌）对话框被跳过且不写提示记录；取消屏蔽后条目恢复；管理对话框列出、逐项取消屏蔽、写入失败显示错误、Escape/遮罩关闭；配置表单缺失时屏蔽控件隐藏且项目显示照常。
  - Host 项目文件列表：仅允许当前工作区、注册工作区（包含已访问路径）和含 `.git` 的 Git 根；目录越界、相对路径、未知会话、非目录、非注册根和解析到根外的符号链接被拒绝；返回排序后的文件/目录条目和截断标志。
  - Client 项目文件：Remote contribution 手动挂载/卸载及 descriptor 字段校验；IDE 弹窗、内置文件页头切换器、工作区文件引导卡片和 Environment 查看文件按钮注册（overlay 缺失时按钮不显示）；引导卡片点击打开当前工作区弹窗，失败回退内置 Files 页；Ctrl+B / Cmd+B 前缀后再按 P 打开当前工作区弹窗，单独按键或按其他键取消，弹窗已打开时不重置标签；同源父窗口/frame 目标收集；DSH shortcuts 服务命令注册及 `resolve` 分发；树 manager 加载/展开/刷新/错误映射/旧代数丢弃/卸载取消；文件视图 manager 分页读取/加载更多/预览标签复用/固定标签/关闭/错误映射；弹窗渲染项目下拉、文件树、代码行号/语法高亮、自动换行、Markdown 预览/源码切换、刷新/关闭/预览按钮；无项目时切换器返回空；点击内置工作区文件树文件行打开弹窗并阻止侧栏预览，弹窗自身树/非文件行/空路径不拦截，打开失败时保留侧栏回退；`sidebarRight.openResource` / `openResourceIn` 包装解析 session/absolute 文件地址并打开弹窗、非文件资源透传、卸载恢复原方法；对话页文件链接和 `changes-review` diff 地址转弹窗、`changes-review` 地址解析/导入摘要与对比、diff 视图加载/错误/二进制/过大/左右两栏 diff 渲染、换行切换、文件切换与关闭、弹窗“在预览中打开”旁路仍走侧边栏；弹窗 Git 改动视图的树图标切换、`forgePanel.localDiff` 加载与刷新、改动文件树/普通树切换、选中/换行/错误/空状态。
  - Client 终端弹窗（终端相关用例放在 `test/plugin.test.js`，协调器单测可直接使用 `__testing.createModalTerminalCoordinator`）：文件/终端视图切换按钮 `aria-pressed` 状态与终端面板 `aria-label`、终端视图只替换左侧主区域且保留项目选择器/文件树；首次进入终端时懒创建 `webTerminals.view` 模型并传入固定 key/contentId；切换视图卸载终端 DOM 但复用协调器模型且不丢失文件 manager 状态，切换不同 session 时关闭旧模型，关闭弹窗不调用 `webTerminals.close` 且保留进程/模型，重新打开或按 Ctrl+Backquote 复用同一终端；`Ctrl+Backquote` 拦截（含终端目标、重复键和修饰键筛选）、弹窗 `view` 状态与单终端复用、终端视图中再次按下收起弹窗而不关闭进程、文件视图中切换到终端、不新建侧栏终端；终端退出后的重建；`view(key)` 函数契约、通过 `entriesOfSlot` 选择 live winner 的终端槽位组件晚注册/替换/移除、主题变化重渲染及监听释放、本地化、合成 `useTabInfo`/`useTerminal` 接入；`webTerminals`/`sidebarRight.openTabs`/终端组件按 5.5 唯一谓词缺失时显示不可用提示，以及模型存在后可用性丢失时关闭模型、恢复可用后终端视图自动 `ensure`；`modalTerminalCoordinator` 的 `ensure`/`restart`/`close`/`snapshot`/`updateRetention` 与终端视图/插件生命周期联动，`updateRetention` 只传侧栏终端列表而不重复追加弹窗项，`sidebarRight.openTabs` 暂不可读时跳过调用并保留缓存；`retainTabs` 包装器在侧栏终端页签变化、终端真正关闭和插件卸载时合并/恢复保留列表，不依赖订阅顺序，保留 `this` 和返回值，终端关闭后包装仍保留并在下次创建复用，服务替换/消失时按当前方法是否仍为包装器执行恢复或直通并重新安装，已有其他包装器叠层时不被覆盖；固定 contentId 在显式关闭后重新创建新模型、模拟刷新后的既有绑定恢复；终端内 Tab/Escape 不被弹窗焦点循环或关闭逻辑拦截，tmux 前缀监听放行 `[data-cpa-terminal]`/`[data-sidebar-terminal]`/`.xterm` 目标；文件树点击文件自动切回文件视图。
  - Client Mermaid（用例放在 `test/plugin.test.js`）：`renderMarkdown` 对 mermaid 围栏（三个反引号或波浪线，大小写不敏感）、`options.renderMermaid` 透传/缺省回退高亮代码块、引用内围栏递归透传；`MermaidBlock` 的 loading/ready/error、语法/渲染错误回退、chunk 加载失败、过期异步结果丢弃、唯一 ID、串行队列、主题变化重渲染、SVG 主动内容清理，以及缺少渲染函数时的降级；默认不加载 Mermaid chunk，只有遇到 Mermaid 围栏才调用 `require.async('./client.mermaid.js')`；现有 Markdown 快照回归。

### 9.4 包级检查

- 现有迁移插件测试保持通过。
- 插件 card 的 locale JSON 能解析，`meta.title`/`meta.description` 存在；`package.json` 的 `files`、exports、`dsh.bundle.patch`、`dsh.client`（含 `inject` 列表）和 `engines.dsh` 完整。
- `package.test.js` 断言 Mermaid 生成 chunk 已列入 `files`、`mermaid-entry.js`/构建脚本存在且 `client.mermaid.js` 注册了正确的包内 chunk id；`client.mermaid.js` 通过语法检查。
- README 与 README.zh 描述实际行为、安装方式和限制。

## 10. 交付物

```text
packages/cross-project-access/
  package.json
  cordis.patch.yml
  index.js
  client.js
  locale/en.json
  locale/zh.json
  icon.svg
  LICENSE
  README.md
  README.zh.md
  client.mermaid.js
  mermaid-entry.js
  scripts/build-mermaid.mjs
  test/projection.test.js
  test/classification.test.js
  test/files.test.js
  test/plugin.test.js
  test/package.test.js
docs/superpowers/specs/2026-12-16-cross-project-access-design.md
```

- `package.json`：
  - `type: "module"`；`exports` 包含 `.`、`./client`、`./locale/*.json`、`./icon`；`files` 列出运行时文件、locale、icon 和 README。
  - `engines.dsh`: `^0.3.0-rc.2`。
  - `dsh.bundle.patch` 指向 `./cordis.patch.yml`；`dsh.client.platform: "web"`，`dsh.client.inject` 至少包含 `@deepseek-ai/dsh-api-remotes`、`@deepseek-ai/dsh-api-session-controller`、`@deepseek-ai/dsh-api-workspace-controller`、`@deepseek-ai/dsh-api-workspace-files`、`@deepseek-ai/dsh-client-ui-layout`、`@deepseek-ai/dsh-client-ui-session-panel`、`@deepseek-ai/dsh-client-ui-settings`、`@deepseek-ai/dsh-client-ui-sidebar-right`、`@deepseek-ai/dsh-client-ui-sidebar-files`、`@deepseek-ai/dsh-api-terminal-controller`、`@deepseek-ai/dsh-client-ui-sidebar-terminal`、`@deepseek-ai/dsh-client-ui-theme`、`@deepseek-ai/dsh-client-shortcuts`，用于确保终端模型、终端组件、主题、快捷键和文案在弹窗使用前加载。
  - `dependencies` 包含 `zod`（`4.6.6`）和与 DSH 同版本的 `@deepseek-ai/schemastery`（`3.20.0`）；项目文件 Remote 通过仓库自带协议形状手写 contribution，不增加其他运行时依赖。
  - `devDependencies` 包含 `mermaid` 和 `esbuild`，用于生成提交到仓库的 `client.mermaid.js`；`files` 包含 `client.mermaid.js`；`scripts.build:mermaid` 指向 `scripts/build-mermaid.mjs`；运行时不在浏览器加载网络资源。
- 仓库根 README 与 README.zh 的插件列表增加本插件条目。
- `test/package.test.js` 需要同步断言新增的 `dsh.client.inject` 包名（包括 `@deepseek-ai/dsh-api-terminal-controller`、`@deepseek-ai/dsh-client-ui-sidebar-terminal`、`@deepseek-ai/dsh-client-ui-theme`、`@deepseek-ai/dsh-client-shortcuts`）、Mermaid 发布文件和构建脚本，以及 `package.json` 的 `files` 列表。


## DSH 版本与客户端兼容性

- `engines.dsh` 覆盖已发布的 DSH 0.2.x 与 0.3.x（`>=0.2.0-rc.1` 到 `<0.4.0`，按预发布系列分段）。`dsh.client.inject` 只列 0.2.0 起均存在的客户端包，不依赖 0.2.3-alpha.1 才引入的 `@deepseek-ai/dsh-client-ui-session-panel`；会话面板槽位通过 `ctx.slots.inject(...)` 按存在性注册。
- 客户端继续使用 `platform: "web"`，同时覆盖浏览器 Web 与内嵌 Web UI 的 Desktop；`RegistrationOverlay`、`SuppressionOverlay` 和项目文件弹窗根节点/对话框声明 `data-window-drag-exclude`，适配 macOS Desktop 的窗口拖动区域规则。
- 对 Forge `remote.forgePanel`、终端服务、配置表单、设置、快捷键、主题等可选能力使用 `ctx.inject` / `ctx.get` 运行时探测，缺失时隐藏对应入口或显示本地化不可用状态，不阻断插件激活。
- 客户端模块只从共享模块表 `require('react')`，不依赖 React 19 专属 API，兼容 0.2.x 的 React 18 与 0.3.x 的 React 19。

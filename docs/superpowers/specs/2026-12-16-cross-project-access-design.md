# 跨项目访问可见性插件设计

日期：2026-12-16
状态：已确认

## 1. 背景与目标

DSH 当前的模型是“一个工作区 = 一个已注册的项目目录”，会话只属于一个工作区，文件沙箱和写入边界由会话的工作目录决定。跨项目协作时，用户或模型经常在会话中直接指定另一个项目的路径；读取本身不受沙箱限制，这些跨项目访问在当前界面中不可见，用户看不到会话碰过哪个项目。

本插件是一个纯插件方案，不改 DSH 本体，不引入虚拟工作区或跨工作区会话归属，只增加**可见性**和**注册提示**：

1. 从会话日志推断当前会话工具调用访问过哪些当前工作区之外的路径。
2. 在 Web 页面右侧 Environment 区域显示这些外部项目及访问级别（只读/读写）。
3. 对未注册的 git 根项目，自动弹出一次确认窗，用户确认后注册为 DSH 工作区。
4. 已注册的工作区显示其工作区标题和路径；不属于任何工作区的路径归入“其他外部路径”，不静默丢弃。

### 非目标

- 不实现虚拟工作区，不改变会话与工作区的归属关系。
- 不改变任何权限模型：读文件仍不受沙箱限制，跨项目写入仍走现有审批。
- 不拦截、不阻止工具调用。
- 不解析 shell 命令的路径（见限制）。
- 不跟踪远端 execution host 上的访问（见限制）。

## 2. 术语

- **当前工作区根**：会话创建时记录在 `SessionHeader.cwd` 里的规范化绝对路径，即会话所属项目的根目录。即使会话随后通过 `workspace-root/change` 改变了当前工作目录，这个根保持不变。
- **外部路径**：工具调用中解析出的绝对路径，且不在当前工作区根之下。
- **外部项目**：外部路径所属的项目。项目可以是：
  - 已注册工作区：DSH 工作区注册表中已存在的目录；
  - 未注册 git 项目：外部路径向上找到的 git 仓库根（存在 `.git` 目录或 `.git` 文件），但没有对应的已注册工作区；
  - 其他外部路径：不属于以上两类的路径。
- **访问级别**：`read` 或 `write`。`write` 表示该路径被写类工具访问过；`read` 表示只被读类工具访问过；同一路径既读又写时记为 `write`，界面显示“读写”。

## 3. 总体架构

插件包位于 `packages/cross-project-access/`，包名为 `@eomecon/dsh-cross-project-access`。包含两个入口：

1. **Host 入口**（`index.js`）：注册一个 session projection，从会话日志纯函数地提取外部路径。
2. **Client 入口**（`client.js`）：读取该 projection，对路径做项目分类，注册 Environment 行，并渲染自动注册确认窗。

不新增自定义 Host Remote。Client 端只使用 DSH 现有的公开 Remote：

- `remote.directoryPicker.list(path)`：列出一个 Host 目录的直接子目录，用来在外部路径的祖先目录中查找 `.git` 目录。该能力在 Web 的目录选择器 browse 后端存在；不存在时自动降级（见 7.3）。
- `remote.workspaceFiles.stat(sessionId, path)`：检测 `.git` 文件（git worktree / submodule 的情况）。
- `remote.workspace.create({ path })`：注册工作区。
- `ctx.workspaces.list`：读取已注册工作区列表。

选择理由：projection 遵循“会话日志是唯一事实来源”，历史会话和刷新后都能还原；分类和 UI 留在 Client，不引入需要生成步骤的 Typert Remote；避免使用会向会话日志追加命令事件的 slash command 桥接。

## 4. Host 端：`crossProjectAccess` projection

### 4.1 定义

- key：`crossProjectAccess`
- `stateVersion`：`1`
- 依赖：`sessionProjections`（插件 `inject` 声明）。
- schema：用 zod（与 DSH 自身的 projection 定义一致）。state 和 wire view 都做结构校验。
- `wire.summary: false`：该值只供打开的会话在 Environment 行中读取，不进入会话列表摘要。

### 4.2 状态与 wire view

```jsonc
// state
{
  "root": "/home/user/projects/app",   // 规范化绝对路径；header.cwd 缺失时为 null
  "cwd": "/home/user/projects/app",    // 下一次工具调用的本地工作目录；初始等于 root
  "remote": false,                     // 最近一次执行主机选择是否为远端
  "remoteSkipped": false,              // 历史中是否出现过远端执行主机选择
  "accesses": [                        // 外部路径，按首次出现顺序
    { "path": "/home/user/projects/lib", "access": "read" }
  ],
  "truncated": false                   // accesses 是否因容量上限被截断
}

// wire view
{
  "root": "/home/user/projects/app",
  "accesses": [
    { "path": "/home/user/projects/lib", "access": "read" }
  ],
  "truncated": false,
  "remoteSkipped": false
}
```

`cwd` 和 `remote` 是内部状态，不进入 wire view。

### 4.3 折叠规则

`init(header, inheritedEventCount)`：

- `root`：`header.cwd` 经 `node:path` 规范化后的绝对路径；缺失或不是绝对路径时为 `null`。
- `cwd` 初始等于 `root`。
- `accesses` 为空，`truncated`、`remote`、`remoteSkipped` 均为 `false`。

`apply(state, event)` 是纯同步函数，不访问文件系统；不关心的事件必须返回原 state 引用。

1. **`workspace-root/change`**
   - `event.data.cwd` 是本地工作目录，规范化为绝对路径后更新 `state.cwd`。
   - `event.data.host !== undefined` 表示切换到远端 execution host：`remote = true`、`remoteSkipped = true`；后续 `tool/call` 在 `remote === true` 时跳过。
   - 不带 `host` 的事件表示回到本地：`remote = false`；`remoteSkipped` 保持历史值。

2. **`tool/call`**
   - `event.data.arguments` 是 JSON 字符串；解析失败或不是对象时忽略。
   - 仅当 `root !== null`、`remote === false`、`cwd !== null` 时处理。
   - 按 `event.data.name` 提取路径与访问级别：

     | 工具名 | 参数 | 访问级别 |
     | --- | --- | --- |
     | `read`、`read_image` | `file_path` | `read` |
     | `write`、`edit` | `file_path` | `write` |
     | `glob`、`grep` | `path`（字符串；缺省或空串时用当前 `cwd`） | `read` |
     | `apply_patch` | `input` 中的 `*** Add File: `、`*** Update File: `、`*** Delete File: `、`*** Move to: ` 行尾路径 | `write` |

   - 其他工具（包括 `bash`、`pwsh`、`terminal`、`str_replace_editor`）一律忽略。
   - 路径解析：`file_path`、`path` 和 patch 路径都相对当前 `cwd` 解析（`node:path.resolve`）；结果必须是绝对路径。解析不到或为空时忽略该路径。
   - 过滤：解析后的路径等于 `root` 或在 `root` 之下的，属于内部路径，忽略。判定使用路径段边界，`/a/proj2` 不属于 `/a/proj`。
   - 去重与升级：以规范化后的绝对路径为键；首次出现加入 `accesses`；已存在时若新级别为 `write` 且旧级别为 `read`，原地升级为 `write`，并保持首次出现顺序；同一路径不重复加入。
   - 容量：`accesses` 最多 100 条不同路径。达到上限后，忽略新的不同路径并置 `truncated = true`；仍允许把已有条目的 `read` 升级为 `write`。

   `apply_patch` 只按行首前缀解析，不校验补丁其余语法；无法解析的行忽略。同一调用提取到多条路径时按它们在参数中出现的顺序依次处理。

### 4.4 模块边界

Host 入口导出 `apply`、`inject` 以及测试需要的纯函数（例如折叠辅助函数、路径包含判断）。projection 注册在 `apply` 中完成，并随插件卸载释放。注册失败或缺少 `sessionProjections` 时插件不激活，不影响 DSH 其他功能。

## 5. Client 端：路径分类

Client 不对会话事件做任何折叠，只读取 `ctx.sessions.list` 快照中 `projectionsBySession[sessionId].values.crossProjectAccess`。

若该值不存在或状态为 `loading`，调用一次 `ctx.sessions.refreshProjections(sessionId)`；之后继续跟随快照变化。`state` 为 `error` 或 `migration-required` 时不显示行。

### 5.1 路径匹配工具

在 `client.js` 内实现不依赖 Node 的纯函数（可单独导出用于测试）：

- `normalizeAbsolute(path)`：统一分隔符，折叠 `.`、`..` 和重复分隔符；保留 POSIX 根 `/`、Windows 盘符根和 UNC 根。
- `parentOf(path)`：返回父目录；到达根时返回自身。
- `isWithin(root, path)`：按路径段边界判断，相对路径大小写按平台规则（Windows 盘符和路径比较不区分大小写，POSIX 区分）。
- `matchWorkspace(path, workspaces, currentWorkspaceId)`：在所有已注册工作区中找路径最长匹配（段边界）；排除 `currentWorkspaceId` 对应的工作区。返回工作区或 `undefined`。

当前工作区（会话所属工作区）通过 `ctx.workspaces.list` 快照中 `sessionIds` 包含该 `sessionId` 的工作区确定；找不到时不做排除。

### 5.2 项目分类算法

输入：`crossProjectAccess` 的 `root`、`accesses`、`truncated`、`remoteSkipped`；已注册工作区列表；`sessionId`。

1. 对每个 `access` 条目：
   - 先尝试 `matchWorkspace(path, workspaces, currentWorkspaceId)`。命中则归入该已注册工作区，合并访问级别（任一 `write` 即 `write`），访问路径数加一。
   - 未命中则尝试发现 git 根：从该路径开始向上逐级检查候选目录，最多 64 级：
     - 对候选目录调用 `remote.directoryPicker.list(candidate)`；成功时检查返回的 `entries` 中是否有 `name === '.git'` 的目录项。
     - 对候选目录调用 `remote.workspaceFiles.stat(sessionId, candidate + '/.git')`；成功（普通文件存在）也算找到。
     - 任一命中即停止，该候选目录为 git 根。
     - 候选目录不是目录、不可读或不存在时继续检查父目录；远端返回其他错误（非路径类失败）时停止该路径的向上查找。
     - `.git` 所在候选目录等于当前工作区根时不算外部项目。
   - 找到 git 根后，归入未注册 git 项目：名称为 git 根最后一段目录名，合并访问级别、计数。
   - 两者都未找到的路径归入“其他外部路径”，按首次出现顺序保留，最多保留 100 条不同路径。
2. 每个已注册工作区、每个未注册 git 项目、其他外部路径分别形成一行展示条目。条目前后顺序：已注册工作区按首次命中的顺序，然后是未注册 git 项目（按首次命中顺序），最后是其他外部路径。

目录列表和 `stat` 结果按“会话 + 候选目录”缓存，访问列表变化或会话切换时失效；并发请求上限为 4；结果带请求代数，过期的异步结果丢弃。

### 5.3 降级行为

- `remote.directoryPicker.list` 不存在时（例如挂载了原生目录选择器），跳过 git 根发现：已注册工作区仍正常匹配，其余路径归入“其他外部路径”，不弹注册确认窗。
- `remote.workspaceFiles.stat` 不存在或对 `.git` 文件检测失败时，不影响 `.git` 目录的检测；只可能漏掉 `.git` 文件形式的 worktree。
- `workspaces` 服务不可用时，无法匹配已注册工作区且无法确定当前工作区；整个行不渲染。

## 6. Client 端：界面与交互

### 6.1 Environment 行

注册到 `conversation.session.panel.environment.row`，id 为 `cross-project-access.external`，order 为 5（内置项目行 order 0 之后，exec-host 行 order 10 之前），locale 命名空间为本插件。

没有外部条目且 `remoteSkipped` 为 `false` 时组件返回空，不显示标题。

每个条目渲染一行：

- 已注册工作区：显示工作区标题；下方/同行显示缩写路径（宿主 home 缩写为 `~`，与现有行一致）；访问标签“只读”或“读写”。
- 未注册 git 项目：显示目录名、缩写路径、访问标签，并显示“未注册”标记和一个“注册为工作区”的文本按钮；点击该按钮重新打开注册确认窗。
- 其他外部路径：一行“其他外部路径” + 数量；旁边显示前三个缩写路径；提供 `title` 属性列出全部完整路径。
- 条目超过 5 个时，先显示前 5 个，再显示“还有 N 个”文本；点击后展开全部。
- `truncated === true` 时，在末尾显示“还有更多路径未列出”。
- `remoteSkipped === true` 时，显示一行弱化的提示：“未跟踪远端执行主机上的访问”。

样式使用 `--dsw-alias-*` 主题 token；不引用 Harness Client 包作为模块；图标使用内联 SVG。

### 6.2 自动注册确认窗

- 通过 `shell.overlay` 注册一个全局模态组件（与现有插件一致的做法），由 client 侧共享的对话框 store 驱动；同一时刻最多一个对话框，多个未注册 git 项目排队。
- 触发条件：当前会话的 Environment 行控制器完成了分类，且存在未注册的 git 项目，且该组合 `(sessionId, gitRoot)` 尚未记录在浏览器的提示记录中。自动打开确认窗。
- 提示记录存于 `localStorage`，键为 `dsh.crossProjectAccess.prompted.v1`，值为 `sessionId + '\0' + gitRoot` 的字符串数组，最多保留 200 条，超出时丢弃最旧记录。用户点击取消/关闭或注册成功时写入；注册失败时不写入，以便重试。
- 对话框内容：
  - 标题：“注册为工作区？”
  - 说明：显示项目目录名和完整路径，说明确认后会把它添加为 DSH 工作区；当前会话的工作目录和权限不会改变。
  - 按钮：“取消”和“注册为工作区”；注册中禁用按钮并显示忙碌文案。
  - 支持 Escape 和遮罩点击取消（仅在非忙碌时）；打开时焦点进入对话框，关闭后焦点回到触发前的位置。
- 确认时调用 `remote.workspace.create({ path: gitRoot })`：
  - 成功：关闭对话框，写入提示记录；工作区列表通过现有流自动更新，对应行变为已注册工作区显示。
  - 失败：在对话框内显示本地化错误；`workspace/invalid-path`、`workspace/name-conflict` 显示对应的说明文案，其他错误显示通用失败文案和 Host 返回的消息；可重试或取消。
- 确认窗依赖 Environment 行控制器处于挂载状态（Session panel 可见）。面板隐藏时不自动弹窗；面板再次打开时按上述规则补弹一次。

### 6.3 文案与本地化

- 运行时文案通过 `ctx.locale` 注册中英文（`zh`、`en`），命名空间 `crossProjectAccess`。
- 插件卡片文案在 `locale/zh.json`、`locale/en.json` 中提供 `meta.title` 和 `meta.description`。
- 不把动态路径拼进本地化字符串后再翻译；路径作为参数传入。

## 7. 错误处理

- projection 注册失败：插件不激活，记录标准插件错误，不影响其他插件。
- 缺少 `sessionProjections`、`workspaces`、`sessions`、`remote`、`slots`、`locale` 中任一必需服务：插件对应入口不激活；Client 入口缺 `remote.directoryPicker` 时按 5.3 降级。
- 会话没有 `cwd`：projection 不收集任何路径，wire view 的 `accesses` 为空，UI 不渲染。
- 某个路径的目录列表或 `stat` 请求失败：不中断其他路径的分类；失败路径要么归入其他外部路径，要么跳过本次向上查找（非路径类错误）。
- 注册失败：留在对话框内，不关闭、不写提示记录，不清空其他外部项目。
- 插件或组件卸载：取消所有进行中的目录列表和 `stat` 请求，清空缓存与对话框队列。

## 8. 已知限制

1. **不解析 shell 命令**：`bash`、`pwsh`、`terminal` 等工具的 `command` 文本不做路径提取，因此 shell 里的跨项目读写不会显示。这是首版最大的漏报来源。
2. **只处理顶层 `tool/call`**：子代理会话、嵌套 `tool/ptc-dispatch`、其他不经过 `tool/call` 的工具执行不会计入。
3. **远端 execution host 不跟踪**：出现过 `workspace-root/change` 带 `host` 选择时，该段期间的访问被跳过，UI 显示弱化提示；只看到本地记录的访问。
4. **路径为词法规范化**：projection 用 `node:path` 做词法规范化，不解析符号链接；已注册工作区的最终匹配依赖客户端路径比较和目录列表返回的路径。
5. **只读访问不受限制**：插件只展示事实；读跨项目文件不会因此被阻止或要求审批。
6. **自动弹窗依赖 Session panel 挂载**：面板不可见时不弹窗，面板显示时补弹。
7. **提示记录是浏览器本地的**：另一个浏览器或清空 localStorage 后会再次提示。

## 9. 测试计划

全部测试用 `node --test packages/*/test/*.test.js` 运行，不依赖浏览器。

### 9.1 Host projection 测试

- 覆盖每种工具参数到路径/访问级别的提取：`read`、`read_image`、`write`、`edit`、`glob`、`grep`、`apply_patch`（Add/Update/Delete/Move）。
- 相对路径按调用时的 `cwd` 解析；`workspace-root/change` 改变 `cwd` 后，后续调用使用新 `cwd`；相对路径在 `cwd` 为 `null` 时忽略。
- 内部路径不记录；前缀边界测试：`/a/proj` 下的访问不记录，`/a/proj2/x` 记录。
- 去重、首次出现顺序、`read` 升级为 `write`；同一调用多条路径。
- 容量 100：第 101 条不同路径被忽略并置 `truncated`，已有条目的 read→write 升级仍生效。
- 非法 JSON 参数、缺失字段、非字符串路径、未知工具均不改变状态；不相关事件返回同一 state 引用。
- `header.cwd` 缺失时 wire view 的 `accesses` 为空。
- `workspace-root/change` 带 `host` 置 `remote`/`remoteSkipped` 并跳过远端期间的工具调用；回到本地后继续收集；`remoteSkipped` 保持为 true。
- wire view 不包含内部字段 `cwd`、`remote`。

### 9.2 Client 纯函数测试

- `normalizeAbsolute`：POSIX、Windows 盘符路径、UNC 路径、`.`/`..`/重复分隔符。
- `parentOf`：普通目录、根 `/`、Windows 盘符根、UNC 根。
- `isWithin`：相同路径、子路径、前缀相似的兄弟目录（`/a/proj2`）、Windows 大小写。
- `matchWorkspace`：最长前缀优先、嵌套工作区、排除当前工作区、无匹配。
- 分类分组：多个路径归入同一工作区/同一 git 项目；read/write 合并；注册工作区优先于 git 根；只保留其他路径。

### 9.3 Client 控制器与 UI 测试

- 通过模拟的 slots、sessions、workspaces、remote 服务验证：
  - projection 快照更新驱动重新分类；
  - Environment 行按 order 5 注册，无数据时渲染空；
  - 未注册 git 项目自动弹窗一次，记住已提示的组合，取消后不再弹；
  - 确认注册调用 `workspace.create({ path })`，成功后关闭并更新展示；失败时保留弹窗并显示错误，允许重试；
  - `directoryPicker.list` 缺失时降级为其他外部路径且不弹窗；
  - 卸载时取消请求、清理对话框和缓存。
- 测试以 React 组件的实际输出或轻量渲染断言为准，不依赖浏览器环境。

### 9.4 包级检查

- 现有迁移插件测试保持通过。
- 插件 card 的 locale JSON 能解析，`meta.title`/`meta.description` 存在；`package.json` 的 `files`、exports、`dsh.bundle.patch` 和 `dsh.client` 完整。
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
  README.md
  README.zh.md
  test/projection.test.js
  test/classification.test.js
  test/plugin.test.js
docs/superpowers/specs/2026-12-16-cross-project-access-design.md
```

仓库根 README 与 README.zh 的插件列表增加本插件条目。`package.json` 的 `dependencies` 增加与 DSH 同版本的 `zod`，测试所需的模拟不引入其他运行时依赖。

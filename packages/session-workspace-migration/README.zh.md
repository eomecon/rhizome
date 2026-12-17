# 会话迁移到其他工作区

[English](README.md) | 简体中文

把 DSH 会话的已提交历史迁移到另一个已注册工作区。

## 安装

从 GitHub Packages 安装（需要具有 `read:packages` 权限的 GitHub token）：

```sh
npm config set @eomecon:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <GITHUB_TOKEN>
dsh plugin --profile web add @eomecon/dsh-session-workspace-migration
```

从本 monorepo 安装：

```sh
dsh plugin --profile web add ./packages/session-workspace-migration
```

也可以直接从本仓库的子目录安装：

```text
git+https://github.com/eomecon/rhizome.git#<commit>&path:/packages/session-workspace-migration
```

## 兼容性

同时支持两代 DSH API：

- **0.3.0-rc.2 及以上**使用 `SessionObservation.data`（`readEvents()` 和 `fork()`）。
- **0.2.2-rc.5** 的观察对象直接在 `events` 上暴露事件。插件改由 `sessionPersistence.create()` 持久化 fork 子会话，写入相同的继承前缀、继承标记和 fork 收尾事件，并在挂接目标工作区前关闭写句柄。这是仍可在 Node 24.14 上安装和运行的 Node 兼容版本线。

插件是纯 JavaScript，不依赖某个特定的 DSH 运行时包。`engines.dsh` 范围为 `^0.2.2-rc.5 || ^0.3.0-rc.2`。

## 使用

在普通会话行的 **...** 菜单或右键菜单中选择 **迁移到其他工作区**，在弹窗里选择目标工作区并确认。插件会在目标工作区创建一条继承完整历史的新会话，将其挂接到目标工作区，自动归档原会话，并打开新会话。

该操作由内部 slash 命令 `/migrate-workspace <workspaceId>` 支撑。该命令是 Web 操作与 Host 之间的桥接，也会出现在 slash 命令发现列表中。

## 限制

- 迁移后的会话会获得新的 session id；原会话保留并自动归档。
- 仅支持空闲的非空普通会话。正在运行的会话需要先停止。
- 不迁移 subagent 和侧边对话子会话；新会话会保留它们原有历史中的继承引用。
- 目标必须是已经注册且目录在当前 Host 上存在的工作区。
- 如果复制会话已落盘后挂接或归档失败，弹窗会报告部分完成的结果，原会话可能需要手动归档。

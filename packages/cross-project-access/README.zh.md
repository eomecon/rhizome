# 跨项目访问

在会话面板的 **Environment** 行中显示会话尝试访问的当前工作区之外的项目，并提示把未注册的 Git 根目录注册为 DSH 工作区。

## 安装

从本 monorepo 安装：

```sh
dsh plugin --profile web add ./packages/cross-project-access
```

从 GitHub Packages 安装（需要具有 `read:packages` 权限的 GitHub token）：

```sh
npm config set @eomecon:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <GITHUB_TOKEN>
dsh plugin --profile web add @eomecon/dsh-cross-project-access
```

## 使用

打开一个会话并显示它的会话面板。当会话尝试访问工作区根目录之外的路径时，**Environment** 下会出现对应的行：

- 已注册工作区显示标题、缩写路径和“只读”或“读写”标签。
- 未注册的 Git 根目录显示目录名、路径、“未注册”标记和“注册为工作区”按钮。同一浏览器中，每个会话的每个 Git 根目录会自动弹出一次确认窗。
- 其他外部路径合并为一行，显示数量、前三个路径，完整列表在悬停提示中。

访问统计只来自 `tool/call` 参数（`read`、`read_image`、`write`、`edit`、`glob`、`grep`、`apply_patch`），表示模型**尝试**访问，不代表执行成功。

确认窗通过现有工作区创建接口注册 Git 根目录，不改变当前会话的工作区、工作目录或权限。

## 限制

- 不解析 shell 命令（`bash`、`pwsh`、`terminal`），仅通过 shell 使用的路径不会显示。
- 只统计顶层 `tool/call`；子代理会话、嵌套 `tool/ptc-dispatch` 和不产生 `tool/call` 的工具不会计入。
- 忽略 fork 继承的事件（`seq < inheritedEventCount`），只统计 fork 之后的访问。
- 跳过远端执行主机上的访问，并用弱化提示说明。
- 路径只做词法规范化，不解析符号链接。
- Git 根发现依赖 Host 目录列表后端（`directoryPicker/list`）；不可用时未匹配路径归入其他外部路径，也不弹注册确认窗。
- 自动弹窗只在会话面板挂载时出现；之后打开面板会补弹。
- 提示记录保存在当前浏览器的 `localStorage` 中；换浏览器或清空存储后会再次提示。

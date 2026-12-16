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

打开一个会话并显示它的会话面板。**Environment** 只显示会话尝试访问当前工作区之外项目时对应的行：

- 已注册工作区显示标题、缩写路径和“只读”或“读写”标签。
- 未注册的 Git 根目录显示目录名、路径、“未注册”标记和“注册为工作区”按钮。同一浏览器中，每个会话的每个 Git 根目录会自动弹出一次确认窗。
- 不属于任何项目的路径不会显示。

访问统计只来自 `tool/call` 参数（`read`、`read_image`、`write`、`edit`、`glob`、`grep`、`apply_patch`），表示模型**尝试**访问，不代表执行成功。

确认窗通过现有工作区创建接口注册 Git 根目录，不改变当前会话的工作区、工作目录或权限。

## 屏蔽项目

当 Host 配置表单可写且 shell 浮层可用时，每个项目行都有“屏蔽”按钮。被屏蔽的项目保存在 DSH Host 中该插件的设置文档（`cross-project-access` 条目的 `suppressed` 字段），同一 Host 下的浏览器共享这份列表。被屏蔽的项目会从 **Environment** 中移除，不再弹出注册确认窗，排队中或已打开（非忙碌）的该项目的确认窗会关闭；若注册请求正在进行，则等请求结束后不会再重新打开该确认窗。

存在屏蔽项时，**Environment** 底部会显示一行弱化的“已屏蔽 N 项”，带“管理”按钮。管理对话框列出已屏蔽项目，并支持逐项取消屏蔽。屏蔽功能依赖 Host 配置表单和 shell 浮层；不可用时相关控件会隐藏或禁用，普通项目行仍正常显示。配置表单仍在加载时自动注册确认窗会暂缓弹出，手动点击“注册为工作区”仍可使用。

## 项目文件

每个项目行还提供“查看文件”操作；内置 Files 页头部会出现“切换项目”选择器。两者都会打开右侧边栏的“项目文件”页，并把文件树切换到所选项目根目录，不新建会话，也不改变当前会话的工作区、工作目录或权限。

项目选择器列出当前会话的 Environment 项目：已注册工作区和未注册 Git 项目；被屏蔽的项目不显示。点击文件仍使用普通预览页签打开，目录按单层列表展开，页面提供手动“刷新”。

Host 只允许列出当前工作区根、已注册工作区根，以及包含当前会话已访问路径的 Git 根。目录列表为只读，单层最多返回 1,000 项。该页面依赖右侧边栏和文件插件；列表服务不可用时显示错误而不是文件。

## 限制

- 不解析 shell 命令（`bash`、`pwsh`、`terminal`），仅通过 shell 使用的路径不会显示。
- 只统计顶层 `tool/call`；子代理会话、嵌套 `tool/ptc-dispatch` 和不产生 `tool/call` 的工具不会计入。
- 忽略 fork 继承的事件（`seq < inheritedEventCount`），只统计 fork 之后的访问。
- 跳过远端执行主机上的访问，并用弱化提示说明。
- 路径只做词法规范化，不解析符号链接。
- Git 根发现依赖 Host 目录列表后端（`directoryPicker/list`）；不可用时未匹配路径直接隐藏，也不弹注册确认窗。
- 自动弹窗只在会话面板挂载时出现；之后打开面板会补弹。
- 提示记录保存在当前浏览器的 `localStorage` 中；换浏览器或清空存储后会再次提示；屏蔽列表则跟随 Host 设置。
- 项目文件页只读，不监听文件系统变更，需要手动刷新，且没有搜索框。

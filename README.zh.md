# DSH 插件工作区

[English](README.md) | 简体中文

包含多个 DeepSeek Harness 插件的 monorepo。每个插件位于 `packages/` 下自己的目录中，拥有独立的 `package.json`、`cordis.patch.yml`、版本号、语言资源和图标。

## 插件列表

| 插件 | 包名 | 用途 |
|---|---|---|
| [会话迁移到其他工作区](packages/session-workspace-migration/README.zh.md) | `@eomecon/dsh-session-workspace-migration` | 在会话行菜单中把普通会话的完整历史迁移到另一个已注册工作区：在目标工作区创建新会话、自动归档原会话，并打开新会话。 |
| [跨项目访问](packages/cross-project-access/README.zh.md) | `@eomecon/dsh-cross-project-access` | 在会话环境行中显示尝试访问的外部项目，把未注册的 git 根目录注册为工作区，支持屏蔽项目，并在 IDE 风格弹窗中查看项目文件（含语法高亮、Markdown/Mermaid 预览、终端和 Git diff 树）。支持 DSH 0.2.x–0.3.x 的 Web 与桌面端。 |

## 目录结构

```text
packages/
  session-workspace-migration/   # 将会话历史迁移到其他工作区
  cross-project-access/          # 显示跨项目访问并提示注册
```

## 开发

在仓库根目录运行所有插件测试：

```sh
node --test packages/*/test/*.test.js
```

从插件目录安装到 DSH profile：

```sh
dsh plugin --profile web add ./packages/session-workspace-migration
```

通过 Web 插件管理器安装时，填写 `packages/` 下具体插件的绝对路径。

会话迁移插件同时支持 DSH `0.2.2-rc.5`（Node 兼容版本线）以及
`0.3.0-rc.2`/`0.3.0-rc.3`；两条 fork 写入路径见该插件的 README。

从 GitHub Packages 安装：

```sh
dsh plugin --profile web add @eomecon/dsh-session-workspace-migration
dsh plugin --profile web add @eomecon/dsh-cross-project-access
```

## 发布

推送与包版本匹配的标签后，GitHub Packages 工作流会发布对应包：

- `cross-project-access-v<version>` 发布 `@eomecon/dsh-cross-project-access`。
- `v<version>` 发布 `@eomecon/dsh-session-workspace-migration`。

更新说明见 [跨项目访问更新日志](packages/cross-project-access/CHANGELOG.zh.md)
及其 [英文版本](packages/cross-project-access/CHANGELOG.md)。安装到桌面端时，
把 `--profile web` 换成 `--profile desktop`。

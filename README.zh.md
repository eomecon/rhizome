# DSH 插件工作区

[English](README.md) | 简体中文

包含多个 DeepSeek Harness 插件的 monorepo。每个插件位于 `packages/` 下自己的目录中，拥有独立的 `package.json`、`cordis.patch.yml`、版本号、语言资源和图标。

## 目录结构

```text
packages/
  session-workspace-migration/   # 将会话历史迁移到其他工作区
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

从 GitHub Packages 安装：

```sh
dsh plugin --profile web add @eomecon/dsh-session-workspace-migration
```

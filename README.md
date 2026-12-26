# VC02 通知公告工作台

本地可运行原型，当前对应实验 7“交付准备与自测”。

## 启动说明

只按本节操作即可把程序运行起来。

### 1. 安装

- 准备 Node.js 20 或更高版本。本轮在 Node.js v24.24.0 上验证。
- 不需要运行 `npm install`，项目没有第三方运行时依赖，也不需要数据库。
- 收到源码压缩包后解压，进入包含 `app.html` 和 `scripts/` 的 `VC02_notice_workspace` 目录。

### 2. 配置

- 本项目不需要账号、口令、密钥或 `.env` 文件。
- 默认访问地址为 `http://127.0.0.1:4173/app.html`。
- 只有默认端口被占用时才需要改端口：PowerShell 运行 `$env:PORT=4180; node scripts/serve.mjs`，命令提示符运行 `set PORT=4180&& node scripts/serve.mjs`。

### 3. 启动

在源码目录打开终端，运行：

```text
node scripts/serve.mjs
```

看到 `[serve] 已启动：http://127.0.0.1:4173/app.html` 后，用浏览器打开该地址。不要使用 `file://`，以免不同浏览器对本地存储隔离规则不一致。

### 4. 停止

回到运行服务的终端按 `Ctrl+C`。看到 `[serve] 已停止，端口已释放` 后即可关闭终端；需要再次打开时，重新执行启动命令。

## 项目约定

- 字段与存储键：`docs/data-model.md`
- 发布接口：`docs/api.md`
- 数据模型：`docs/data-model.md`
- 工具权限边界：`docs/tool-boundaries.md`
- 项目上下文：`CONTEXT.md`
- 页面实现：`app.html`
- 启动服务：`scripts/serve.mjs`
- 冒烟测试：`tests/smoke-r5.mjs`
- R6 冒烟测试：`tests/smoke-r6.mjs`
- 发布契约测试：`tests/contract-publish.mjs`
- 助手记录契约测试：`tests/contract-assistant.mjs`
- 通知工具：`tools/notice-tool.mjs`

## 过程约束

- 项目规则：`AGENTS.md`
- 提交前检查：`scripts/harness-check.mjs`
- 钩子目录：`.githooks/`
- 依赖登记：`docs/dependencies.md`

启用提交前钩子：

```text
node scripts/install-hooks.mjs
```

提交前检查只检查暂存区；需要手工检查全仓库时运行：

```text
node scripts/harness-check.mjs
```

交付前运行完整质量门禁：

```text
node scripts/quality-gate.mjs
```

门禁会依次检查路径和敏感信息、JavaScript 语法、R6 冒烟、R7 主路径回归、发布契约和助手记录契约。任一项失败都会返回非 0 状态。

## 回归与源码包

- 主路径回归：`node tests/regression-r7.mjs`
- 10 问助手对照：`node tests/comparison.mjs`
- 独立启动检查：`node tests/startup-r7.mjs`
- 导出源码包：`node scripts/package-delivery.mjs ../../outputs/VC02_通知公告工作台_源码.zip`

源码包只使用 `git archive` 导出 Git 跟踪文件，不包含报告截图、`test-results/` 或浏览器配置，并在超过 10 MB 时返回非 0。

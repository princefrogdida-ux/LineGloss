# 开发环境与验证

[项目状态](PROJECT_STATUS.md) · [功能与测试索引](CUSTOMIZATION.md) · [仓库规则](../../AGENTS.md) · [测试规范](../testing.md)

## LineGloss 1.0.0 独立仓库

在本仓库根目录运行命令，先用 `git rev-parse --show-toplevel` 和 `git remote -v` 确认目标。项目的公开仓库是 [princefrogdida-ux/LineGloss](https://github.com/princefrogdida-ux/LineGloss)。历史工作区里的激活脚本和启动器会定位到另一份源码，请使用本仓库里的构建命令。

- Node.js 版本见 [.nvmrc](../../.nvmrc)，pnpm 版本见 [package.json](../../package.json) 的 `packageManager`，依赖以 [锁文件](../../pnpm-lock.yaml) 为准。Windows 已用 Node.js 24.14.0、pnpm 12.18.0 和 WXT 0.21.5 验证。
- Windows 上应保留仓库的 `.gitattributes`。固定字典按字节校验，换行符变化也会导致校验失败。
- `main` 和 `v1.0.0` 分别用于后续开发和本次发布。早期的提交、标签、外层启动器、浏览器配置及本地报告仅在历史工作区可用。
- 发布工作流会验证各目标。仅当仓库变量 `LINEGLOSS_PUBLISH_ALL` 设为 `true` 时，推送版本标签才会自动发布全套产物。文档站部署由 `LINEGLOSS_DEPLOY_PAGES` 独立控制。本版手动上传浏览器 ZIP 和校验文件，源码归档由 GitHub 生成。

### 克隆后准备环境

请先安装 Git、Node.js 22.23.4、pnpm 12.18.0 和 `rg`，在目标工作树中打开终端。

```powershell
git rev-parse --show-toplevel
node --version
pnpm --version
rg --version
pnpm install --frozen-lockfile
```

安装仅用于新仓库、依赖缺失或锁文件变化后。它会下载依赖并运行 `postinstall` 中的 `wxt prepare`。若本机命中了其他 pnpm，先运行 `Get-Command pnpm -All` 核对来源。不要为绕过版本冲突重写锁文件。

## 按任务选择命令

以下命令均从目标仓库根目录执行。先核实分支和已有改动。新的独立功能可在工作区干净且基线确认后，用 `git switch -c feat/reading-layout main` 这样的命令创建分支，按任务替换示例名称。切换分支会改变当前工作目录，已有未提交工作时先确认归属。

| 目的 | 命令或做法 |
| --- | --- |
| 定位模块 | `pnpm find:module -- richText` |
| 预览受影响的测试 | `pnpm test:for -- src/core/translation/richText.ts --dry-run` |
| 执行上述测试并看覆盖率 | `pnpm test:for -- src/core/translation/richText.ts --coverage` |
| 查看相对本地基线的影响 | `node scripts/testing/run-affected-tests.mjs --base main --plan-only --summary` |
| 日常组合检查 | `pnpm verify:dev -- --base main --compile`，追加 `--dry-run` 可先查看计划 |
| 类型检查和测试审计 | `pnpm compile`、`pnpm test:audit` |
| 文档 | `pnpm docs:build` 后运行 `pnpm docs:check`，涉及文档组件时补 `pnpm docs:typecheck` |
| 浏览器和共享代码 | `pnpm build`、`pnpm build:firefox`、`pnpm test:userscript`，最后一项包含构建及校验 |

这里的 `main` 适合从本地主干分出的功能分支。部分脚本默认使用 `origin/main`，当前浅克隆没有这个引用。若已在主干提交，改用任务开始前的实际基线，避免比较自身而漏检。原版标签用于长期对照。核对测试计划中的文件和用例数，零匹配需要排查。

### 第二轮 GitHub 阅读复验

独立 Chrome 中加载本工作树 `.output/chrome-mv3`，已有开发版需在扩展管理页点重新加载并刷新目标页。默认值用新临时配置检查，原配置中的显式高亮选择会保留。复核站点禁用、三种模式、缩放、动态恢复、单行尺寸及链接。实站和本地受控样本需分开统计。Windows 此次以无头 Chrome 和临时配置运行，未验证第二屏窗口位置。测试报告与复验脚本在上级工作区 `output/linegloss-regions-20261222-2020/`，不随独立仓库复制。

### Windows 出现 spawn ENOENT

2026-12-22 本机运行 `pnpm docs:build` 时提示 `spawn vitepress ENOENT`，实际依赖已安装。资源限制器通过 `shell: false` 启动子进程，Windows 的 `.cmd` 入口可能无法直接解析。先检查错误中的命令和对应文件。以下 VitePress 备用方式已在本机成功生成站点，保留了原有资源限制。

```powershell
Test-Path -LiteralPath .\node_modules\vitepress\bin\vitepress.js
$target = Join-Path ([System.IO.Path]::GetTempPath()) ("fluentread-docs-" + [guid]::NewGuid())
node scripts/testing/run-resource-safe.mjs -- node node_modules/vitepress/bin/vitepress.js build docs --outDir "$target"
Test-Path -LiteralPath (Join-Path $target 'index.html')
```

`--outDir` 用独立目录避免覆盖现有站点。需要运行 `pnpm docs:check` 时，先确认可以刷新默认的 `docs/.vitepress/dist`，去掉 `--outDir "$target"` 重新构建。校验器固定读取默认目录。若 Chrome 构建遇到 `spawn wxt ENOENT`，请在目标工作树运行 `node scripts/testing/run-resource-safe.mjs -- node node_modules/wxt/bin/wxt.mjs build`。

### 行间译本轮验证补充

2026-12-22 在本机 `pnpm verify:dev -- --base main --compile --dry-run` 可预览计划，实际运行可能报 `spawn pnpm ENOENT`。先分开执行编译、审计和声明检查。文档站默认目录重建后需补构建 Storybook，再核对站内链接。以下命令会刷新本工作树的本地构建目录。

```powershell
pnpm compile
pnpm verify:brand
pnpm sync:registries -- --check
pnpm test:audit
node scripts/testing/check-module-declarations.mjs
node scripts/testing/run-resource-safe.mjs -- node node_modules/wxt/bin/wxt.mjs build
node scripts/testing/run-resource-safe.mjs -- node node_modules/wxt/bin/wxt.mjs build -b firefox
pnpm build:userscript
node scripts/verify-userscript-build.mjs
node scripts/testing/run-resource-safe.mjs -- node node_modules/vitepress/bin/vitepress.js build docs
node scripts/testing/run-resource-safe.mjs -- node node_modules/storybook/dist/bin/dispatcher.js build --config-dir docs/development/storybook/config --output-dir docs/.vitepress/dist/storybook --disable-telemetry
pnpm docs:check
pnpm docs:typecheck
pnpm storybook:typecheck
```

本轮定向用例与报告见[二次开发记录](CUSTOMIZATION.md)。在本机可以核对 `coverage/affected-plan/target.mjs` 中的测试和覆盖范围，再用 `node scripts/testing/run-resource-safe.mjs -- node node_modules/vitest/vitest.mjs run --config coverage/affected-plan/target.mjs` 重放。该配置为本轮本地生成，其他工作树及后续改动需重新计算影响范围。

手动加载时请用独立浏览器配置。本轮沿用原扩展标识，在同一浏览器配置中可能与原版冲突。若本机 Chrome 忽略命令行加载参数，先在独立配置的扩展管理页确认“行间译”已启用。站点矩阵如出现 `PROFILE_INVALID`，先查临时目录归属与 Windows 路径校验，不能据此认定矩阵通过。

### Windows 文档测试的已知差异

只复查文档工具可运行 `node scripts/testing/run-resource-safe.mjs -- node node_modules/vitest/vitest.mjs run tests/documentationToolContracts.test.ts`。若出现 `EPERM`，先区分临时测试目录中的依赖联接和用例主动创建的文件符号链接。若出现 `Expected an unambiguous absolute temporary profile`，检查 `scripts/testing/owned-browser-close.cjs` 的 `profileIdentity`，当前允许的字符不包含 Windows 盘符冒号和反斜杠。核对具体失败用例后，在兼容的 Linux 环境复测。不要为通过测试放宽浏览器进程归属检查。

## 在 Chrome 查看当前构建

在当前工作树根目录构建，再在独立的浏览器配置中打开 `chrome://extensions`，启用开发者模式，选择「加载已解压的扩展程序」，加载 `.output\chrome-mv3`。重新构建后点击扩展卡片的重新加载，再刷新测试页。

```powershell
node scripts/testing/run-resource-safe.mjs -- node node_modules/wxt/bin/wxt.mjs build
```

- 使用不含敏感信息的英文样本，默认在线翻译会向服务方发送待译文本。默认快捷键 `Alt+T` 翻译整页，再按恢复。原文状态下鼠标指向段落，轻按 `Ctrl` 切换该段。若快捷键无响应，先核对扩展设置和浏览器冲突。
- 验证阅读功能时同时检查新配置与已有设置、翻译与恢复、双语与仅译文往返、链接地址和重复节点。弹窗和设置页可分开验证。对照 [功能与测试索引](CUSTOMIZATION.md) 增补专项。

**自动化验证**。遵循 [仓库规则](../../AGENTS.md) 与 [浏览器测试技能](../../.agents/skills/fluentread-browser-translation-test/SKILL.md)，使用临时配置。不要复用手动窗口或日常 Chrome。导航前开始采集内容脚本、页面、扩展 UI 和后台诊断，重载后重新连接。报告实际启动方式、焦点和窗口位置、测试范围、告警归属、采集缺口和证据目录。

## 复现合并前的完整验收

需要完整回归时，优先在隔离 Linux 原生文件系统中按锁文件安装依赖。历史 Windows 全量运行有平台差异，先查看本机 `output/premerge/REPORT.md` 与 `output/ci-d9814800/REPORT.md`。不要把旧失败数套用到当前提交。

1. 记录目标提交、工作树状态和工具版本。使用前述 Debian 环境，确认 `rg` 可用，避免复用 Windows 的 `node_modules`。若类型检查内存不足，可对照历史运行的 6144 MiB Node 堆预算。
2. 复现上次零跳过结果前，核实历史字体对象和真实 PDF 样本。工作区 `output/merge-check/CORPUS.md`、`corpus.sha256`、`input/complete.sh` 记录样本、校验值及环境变量。脚本含容器专用路径，先映射到实际输入和独立输出位置。缺失样本时如实报告覆盖缺口。
3. 在目标仓库先运行 `pnpm test:regression:all -- --dry-run`，再运行 `pnpm test:regression:all`。可用 `--artifacts-dir` 指定新的证据目录。保留退出码、`summary.md`、`report.json`、原始日志和覆盖率，逐项核对失败、跳过与告警。
4. 默认命令覆盖确定性回归。真实浏览器、在线网站和弱网需要另行验证，按 [测试规范](../testing.md) 选择范围。真实请求量与确定性测试通过率分别报告。

交接文件放在 `docs/development/`。该目录已由 [VitePress 配置](../.vitepress/config.ts) 排除在公开站点构建之外。更新后单独核对这些 Markdown 链接与文件路径，文档站构建不会检查被排除的页面。

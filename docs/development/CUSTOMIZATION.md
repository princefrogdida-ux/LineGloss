# 二次开发记录与源码索引

[当前状态与验收数据](PROJECT_STATUS.md) · [开发环境](DEVELOPMENT.md) · [后续计划](ROADMAP.md) · [总体架构](../architecture.md)

## 2026-12-24 1.0.1 稳定性修复

- [发布验证](https://github.com/princefrogdida-ux/LineGloss/actions/runs/51322108135) 与[定时验证](https://github.com/princefrogdida-ux/LineGloss/actions/runs/51465930656) 均有 32 项失败。16 个文件在 Windows 复现 31 项，另一个用例因路径分隔符差异把字典当作使用证据。现将源码路径规范化为正斜杠再排除字典。
- [首次候选验证](https://github.com/princefrogdida-ux/LineGloss/actions/runs/51549801302) 发现字幕实际菜单已经使用新品牌，但旧 CLI 仍要求旧品牌。同步修正实站、离线字幕验收脚本与设置中心检查，单独断言菜单品牌和原有四种字幕模式。
- [第二次候选验证](https://github.com/princefrogdida-ux/LineGloss/actions/runs/51551250128) 找到设置中心测试脚本的上层断言，现同步检查译文缓存提示和备份名称。语言审计在 Windows 统一输出路径并识别两种路径分隔符的 index 模块。只有确认未导入受审计入口，才省去绑定分析。在同一份源码上，优化前后 2,521 条静态引用、196 条动态调用及参数逐项一致。保留 30 秒限制。
- 两轮 Windows 临时无头 Chrome 验证分别覆盖公开 Trending 和本地 PR 样例。候选 `4cb3d5a` 的安装包在两次翻译后均恢复到 0 条译文。控件保持可点击，图片翻译标题通过简中、英文及切回简中的检查。未使用日常配置，未验证副屏放置、Edge 和 Firefox 实机加载。公开 PR 的侧栏 404 在无扩展对照中也能复现。使用本地 PDF 样本复验 6 个文件，374 例通过。
- 旧 UI 本地化入口只把独立的品牌键映射到 `common.brand`。清除两条已无来源的校正文案。保留含旧名称的用户文本、实际服务标识和诊断前缀。回归覆盖图片控件、弹窗、悬浮球、字幕、用户脚本与语言切换。
- [站点目录](../../src/core/site-adaptation/catalog/established.json) 保留时间线区域的徽标保护，去掉重复选择器。[交互控件测试](../../tests/translationControlOwnership.test.ts) 分别验证正文和全部节点范围下，GitHub 保护按钮但允许正文翻译，关闭适配后继续验证通用按钮的唯一翻译归属。
- PDF 字体与用户脚本五个语言文件的 SHA-256 来自上游固定版本的原始字节。复核方式为从上游仓库读取 [字体测试](../../tests/pdfReadingFontDownload.test.ts) 和[语言测试](../../tests/userscriptViteConfig.test.ts) 中指定提交与路径的 Git blob，再与本地文件逐字节比较。固定提交、路径、内容摘要均需一致，测试可脱离旧历史运行。

## 2026-12-23 独立发布 1.0.0

- **来源与范围**　原开发主干 `2c32b68f` 已含 GitHub 专业阅读、Trending 修复和高亮默认值。独立版更新扩展版本、仓库元数据、使用指南及发布流程，清理旧赞助配置。保留兼容标识、原始授权和独立组件版本。
- **可复验性**　`.gitattributes` 固定文本换行。原架构测试使用上游历史对象。现将相同基线的 131 个 Vue 文件路径和 blob 标识存入 [基线清单](../../tests/architecture/vue-baseline.json)，在[测试](../../tests/architecture/verificationOwnership.test.ts)中核对清单摘要并保留组件审计。
- **发布验证**　15 个相关测试文件共 2,223 例通过。发布工具与 CI 资源检查 56 例中 53 例通过，3 例在 Windows 创建符号链接时被拒绝。解压的 Chromium 包在公开 Trending 实测翻译 11 条已加载简介，恢复后残留 0 条。[实测截图](../../misc/screenshots/linegloss-trending.png) 来自本次发布包。其他运行结果与限制见[项目状态](PROJECT_STATUS.md)。

以下历史提交和报告路径属于原开发仓库。

本页先记录行间译及 GitHub 阅读改动，再列出原版至主干的历史差异。下文代码路径相对仓库根目录。

## 2026-12-23 GitHub Trending 仓库简介

前两轮成果提交为 `b3e3fb05`，本轮修复为 `8fd4a408`，两者已随 `bdb8be1d` 合入本地 `main`。以下历史验收保留执行时的工作区状态。

- 第二轮新增的区域检查会跳过无法识别的候选。热门仓库榜单用标题后相邻的普通段落显示简介，原规则漏掉了这种结构。只在 [GitHub 仓库说明规则](../../src/core/site-adaptation/catalog/established.json) 和 [短说明识别](../../src/core/translation/githubRegions.ts) 中补上对应选择器。保留其他区域的保护、三种模式和手动触发行为。
- [回归测试](../../tests/allNodesTranslationCore.test.ts)覆盖正文和全部节点两种范围、带链接的简介、无简介的卡片及非仓库段落。修复前两项均失败，修复后通过。相对 `b3e3fb05` 的受影响计划有 451 个文件，Windows 组合命令启动 pnpm 失败后用 Node 分项运行 14 个相关文件，共 2,555 例通过。githubRegions.ts 的语句、分支、函数、行均为 100%。审计、注册表、声明、类型检查、Chrome、Firefox、用户脚本构建及脚本校验通过。未跑完整计划。
- 公开 [Trending](https://github.com/trending) 使用临时无头 Chrome。可控响应下，快捷键悬浮及整页操作均完成翻译、恢复、重译、再恢复。默认配置滚动后 20 个仓库中 19 个有简介，19 条均翻译，恢复后无残留。真实服务单独验证首条公开简介，未评估其他服务。以上复测中未发现运行时错误、告警或采集失败。上级工作区 `output/linegloss-trending-20261223-1900/` 下的 updated、scroll1、online1 分别保存对应证据。

## 2026-12-22 第二轮 GitHub 分区域显示

- **入口和优先级**　设置的「网站规则 → 正文适配」提供智能、仅译文、双语模式及四个独立开关，默认开启。遵守站点禁用和安全边界。内置规则启用时，GitHub 分区优先于全局偏好。停用或用自定义规则覆盖后交回原路径。模式、预览及单行切换重用文本结果，更改保护策略需重新翻译。恢复推荐设置只操作该模块。
- **候选和渲染**　`src/core/site-adaptation/catalog/established.json` 识别标题、提交、正文和保护区。`src/core/translation/githubRegions.ts` 决定区域与切分位置，`githubReading.ts` 跳过技术标识及目标语内容。原版按普通富文本翻译提交，独立的编号链接未参与回填，左右括号进入请求，双语包装导致行高变化。现在按原文本槽回填，原链接和技术片段保留。无法判断的内容保留原文。
- **生命周期**　`src/features/full-page-translation/content/` 中的 runtime、liveTextTranslation、liveTextRender、renderer、state 和 displayMode 负责路由核对、在途响应、原位显示、重放及恢复。githubPresentation 委托指针和焦点，延迟 400 毫秒预览，截断时补完整译文。`src/app/content/page.css` 只约束已挂载的紧凑区域。
- **设置与兼容**　`SiteAdaptationSettings.vue`、`SiteRulePreview.vue` 和八种 line-gloss 消息展示有效策略。站点 schema、session 和配置 driveSync 兼容缺字段与旧禁用列表，云同步仅接受模式枚举及四个布尔选项。`src/core/config/model/` 在默认配置和旧值归一化两处关闭逐句高亮，显式 true 保留。标准用户脚本的内嵌语言差分沿用共享键列去重，固定字典、元数据与大小门槛不变。
- **回归**　重点用例为 allNodesTranslationCore、pageTranslationDisplayMode、liveTextTranslation、siteAdaptationRuntime、model、googleDriveConfig、settingsUiArchitecture、userscriptViteConfig。浏览器证据在工作区 `output/linegloss-regions-20261222-2020/`，布局见 layout1，失败重试见 incomplete2，动态导航见 stress1，重启设置见 restart1-preferences 与 restart1-reopen，公开页面见 sites1、sites2 和 title1。详情以验收报告为准。

**第二轮验收范围**　受影响计划 507 个文件。Windows 组合命令启动 pnpm 失败后，使用本机 Node 入口跑计划中 92 个文件（含四项架构检查）以及额外 8 个专项文件，合计 7,608 例通过。计划指定的 30 个文件在 statements、branches、functions、lines 上均为 100%，未执行全部 507 个文件。审计、注册表、声明、编译、品牌、Chrome、Firefox、用户脚本构建及原大小门槛校验均通过。文档与 Storybook 构建、链接检查和类型检查通过。最终构建的浏览器复测见 layout2、stress2、restart2-preferences、restart2-reopen、other1 及 nav1。普通网站保留自己的模式，明确禁用的站点不发请求。旧 PR 矩阵仍失败，详情与日志索引见工作区报告。

## 2026-12-22 行间译与 GitHub 阅读（第一轮）

验收对象为 `feat/linegloss-github-reading` 上基于 `f0efb826` 的未提交工作区。没有升级依赖、改变版本号或发布。旧版网站适配、双语排版、富文本和免费服务逻辑继续使用。

| 入口 | 本轮变化 | 重点回归 |
| --- | --- | --- |
| [弹窗](../../src/app/popup/PopupApp.vue)、[设置](../../src/app/options/OptionsApp.vue)、[设计变量](../../src/ui/styles/tokens.css)、[语言资源](../../src/core/i18n/messages/line-gloss/) | 行间译 · LineGloss 使用靛蓝双行图标。阅读指南显示当前快捷键和逐句对照用法，特色功能可跳转到相应设置。移除原作者赞赏、个人联系方式、推广入口与收款图资源。保留开源许可和来源说明 | `popupAppLifecycle`、`optionsAppNavigationLifecycle`、`designSystemTokens`、`userscriptLanguageBundles`、`userscriptMetadata` |
| [内置目录](../../src/core/site-adaptation/catalog/established.json)、[目录组装](../../src/core/site-adaptation/catalog.ts)、[候选引擎](../../src/core/translation/engine.ts)、[设置预览](../../src/features/settings/model/siteAdaptationEditor.ts) | 内置 GitHub 阅读规则启用且命中时，正文范围优先于全局“全部节点”和侧栏开关。验证后的规则更新保留本地 GitHub 规则。用户停用或替换后恢复相应配置，其他站点不改偏好 | `siteAdaptationCore`、`siteAdaptationCatalog`、`siteAdaptationRuntime`、`siteAdaptationSettings`、`allNodesTranslationCore` |
| [文本判断](../../src/core/translation/githubReading.ts)、[全文与悬浮](../../src/features/full-page-translation/content/runtime.ts)、[分区翻译](../../src/features/full-page-translation/content/sectionTranslation.ts) | 优先翻译 README、Issue、PR、讨论和发行说明正文与标题，保护代码、差异、交互控件、身份和下载区域。跳过独立命令、哈希、版本和平台名。目标为简体中文时减少夹有技术名词的中文说明重复翻译 | `translationCore`、`sectionTranslationCore`、`sectionTranslationRuntime`、`liveTextTranslation`、`hoverRemountRecovery`、`bilingualRemount` |
| [构建辅助](../../scripts/testing/wxt-vite-helpers.ts)、[脚本标识](../../userscript/metadata.ts) | 修复内容脚本尝试预载已合并删除的 CSS 产生的告警，不增加网页可访问资源。保留存储键、消息协议、扩展标识和用户脚本默认名称与命名空间，便于沿用现有配置。脚本本地化名称更新为新品牌 | `wxtConfigHelpers`、`userscriptViteConfig`、三种构建、页面与后台诊断 |

### 验证与边界

证据均在上级工作区 `output/linegloss-20261222-1708/`，只在此记录结果与相对位置。

- 类型检查、注册表一致性、测试审计、声明检查通过。Windows 组合命令出现 `spawn pnpm ENOENT`，受影响测试大批次另遇 ESM 路径错误。最终从 504 个计划测试文件中定向运行 60 个，4,263 个用例全部通过。19 个纳入本轮覆盖率统计的文件，语句 1,884、分支 1,645、函数 386、行 1,529 全覆盖。见 `logs/target4.log` 与 `logs/target4.json`。另用 Windows 本机临时目录完成 26 个品牌、文档与站点脚本专项用例，见 `logs/docsfixture-win2.log`。未完成全部受影响测试和全仓回归。
- Chrome MV3、Firefox MV2、用户脚本构建与脚本校验通过。文档、Storybook 构建与类型检查、站点检查通过，审核 93 页、6,062 个链接、972 个锚点、143 张图片。品牌校验覆盖八种语言及中英文 README、商店和社区文案，见 `logs/brandcheck.log`。站点静态复核含 Storybook 入口共 95 页，见 `product-static/report.json`。检查四类产物中已知旧收款资源、个人链接和失效的内容脚本样式引用，未命中，见 `build/artifact-check.json`。
- 用无头 Chrome 临时配置在导航前采集界面、内容脚本和后台诊断，无前台窗口，不改变焦点。见 `ui4/`、`read3/` 和 `read4/`。公开 GitHub 页面采用可控翻译响应。正文翻译、恢复、重译、再次恢复，抽样译文数依次为 1、0、1、0。中文安装表格未重复翻译。动态评论由本地样本验证。实站悬浮和搜索以 `read4/` 复测为准。记录到 GitHub 自身请求和日期组件诊断，最终专项未发现扩展自身错误或告警。未评测在线服务质量。
- 下一步见[开发计划](ROADMAP.md)，重点为 Windows 自动化与隔离矩阵复核、原反馈配色复现、跨浏览器和升级验证。旧合并报告不适用于本轮改动。

## 历史基线

以下记录 `v0.0.43` 至本地合并提交 `f0efb826` 的差异。全文翻译、划词、多服务框架和多数界面来自上游。该轮集中改进网页双语阅读、富文本和默认免费服务。

## 从页面到恢复原文

全文翻译的内容脚本集中在 [src/features/full-page-translation/content/](../../src/features/full-page-translation/content/)。下表中未带目录的文件均位于此处。

| 阶段 | 看哪里 | 调试时确认什么 |
| --- | --- | --- |
| 启动与发现 | [runtime.ts](../../src/features/full-page-translation/content/runtime.ts) 的 `autoTranslateEnglishPage`、`translateTarget`，`src/core/translation/engine.ts`，`fullPageQueue.ts` | 调用使用的语言、服务和范围快照，候选是否去重，动态 DOM 与可见区域是否进入队列 |
| 文本提取 | [serialization.ts](../../src/core/translation/serialization.ts) 的 `collectLiveTranslationTextSlots` 和 `createTranslationSourceSnapshot` | 文本槽是可回填的一段原文。核对实时文本与克隆结构的槽位、顺序和保护内容是否一致 |
| 组装请求 | [liveTextTranslation.ts](../../src/features/full-page-translation/content/liveTextTranslation.ts) 的 `createTranslationRequest`、`translationRequest.ts` | 区分双语、仅译文和控件路径，确认个人校订、行内代码及整段翻译的适用条件 |
| 服务与缓存 | `src/services/translation/client.ts`、`broker.ts`、`requestIdentity.ts`、`freeFallback.ts`，`src/providers/translation/` | 分开看在途去重、结果缓存、实际线路选择、超时重试与取消，避免把一次 UI 操作等同于一次网络请求 |
| 回填与切换 | [renderer.ts](../../src/features/full-page-translation/content/renderer.ts)、`liveTextRender.ts`、`bilingualReplay.ts`、`displayMode.ts` | 核对安全属性、链接对应、译文节点归属，切换时优先重放已拿到的翻译，防止重复插入 |
| 恢复 | `runtime.ts` 的 `restoreOriginalContent` → `orphanArtifacts.ts` 的 `restorePageTranslationContent` → `state.ts` 的 `restoreAllTranslations` | 取消标题和待处理会话，移除扩展插入的内容，恢复原节点、样式和点击行为，迟到的响应不能再次写入 |

## 已合并的行为与回归重点

### 1. 自然阅读和站点样式

- 新配置默认“文字 → 自然阅读”，仍可选择“加粗显示”。保留用户已有的保存值。双语样式不控制仅译文模式。设置入口和操作见 [译文外观与阅读辅助](../config/appearance.md)。
- [translation-display.css](../../src/ui/styles/translation-display.css) 使用系统字体、按原文计算的字号与预设间距。正文默认字重 400、行高 1.65、间距 0.3em。标题为 500、1.35、0.18em。列表与图注行高 1.5，表格 1.4。交换显示顺序时用 `data-fr-before-original` 调整间距方向，避免原文为裸文本节点时判断错误。
- 行高 1.20–2.40、间距 0–32 px 可以分别恢复自动。预览可切换浅色、深色与窄栏。按精确主机名最多保存 50 个站点，子域和父域分开。排查样式时依次核对站点覆盖、全局设置、自定义 CSS 与页面本身。
- 配置与应用分布在 `src/core/config/translationAppearance.ts`、`src/core/config/model/normalizeAppearanceAndReading.ts`、`src/app/content/translationAppearance.ts` 和 `src/app/content/pageStyles.ts`。设置和预览在 [TranslationStyleSettings.vue](../../src/features/settings/ui/TranslationStyleSettings.vue) 与 [TranslationStylePreview.vue](../../src/features/settings/ui/components/TranslationStylePreview.vue)。新增文案使用 `src/core/i18n/messages/translation-style/`。
- 先看 `tests/translationAppearance.test.ts`、`tests/translationAppearanceStyles.test.ts`、`tests/configDiff.test.ts` 和 `scripts/testing/run-translation-style-ui-test.cjs`。修改配置还要检查保存、重载、导入和同步。

### 2. 阅读交互、视口和引号

- `sentenceHighlight.ts` 处理鼠标与链接键盘焦点联动。开启逐句高亮后，按住 Shift 对照整段，松开恢复逐句，Esc 取消。测试合并句子、切换模式、离开段落和卸载清理。
- `viewportStability.ts` 选择滚动锚点时避开固定或吸顶导航，`renderingContainment.ts` 处理渲染隔离。复验视口上方插入译文、改变间距和恢复原文时的阅读位置。
- W3C 引语单行右引号来自 `blockquote.pull > p::after`。译文后置且确定是右引号时，`renderer.ts` 设置 `data-fr-closing-quote`，由 [page.css](../../src/app/content/page.css) 协调显示。前置、恢复以及普通段落应保留网页行为。避免全站隐藏伪元素。
- 对应用例见 `tests/bilingualSentenceHighlight.test.ts`、`tests/viewportStability.test.ts`、`tests/bilingualRenderingLifecycle.test.ts`。真实样本为 [W3C 无障碍简介](https://www.w3.org/WAI/fundamentals/accessibility-intro/)。

### 3. 富文本语序、链接和切换

1. [richText.ts](../../src/core/translation/richText.ts) 从可合并段落建立成对的范围标记。让链接、强调和数量随整句翻译，地址、事件和网页属性留在本地。超过 4,000 字符或 80 个文本槽、含特殊换行或标记冲突的输入有保护分支。不要直接向服务发送网页 HTML。
2. [freeRichText.ts](../../src/core/translation/freeRichText.ts) 区分内部请求和页面字面标记，适配免费线路支持的受限格式。还原时校验范围、嵌套、重复文本和换序。链接地址只从可信的本地结构还原，外部响应不得提供任意属性。
3. `liveTextTranslation.ts` 尽量复用完整译文，必要时去重并合批补译片段。独立标点留在本地。可直接重放整段时避免为显示切换预翻所有片段。无法可靠定位链接时，默认免费服务可能在段末保留可点击的原始文字，其他服务仍可能显示上标编号。
4. `src/core/translation/text.ts` 与显示切换逻辑共同保护句中带格式的数量，仍过滤独立时长。测试条件句、否定、数量、同名链接、句首链接、两链接换序、标记丢失以及原文 → 双语 → 仅译文 → 双语 → 原文。

主要测试为 [liveTextTranslation.test.ts](../../tests/liveTextTranslation.test.ts)、[translationSnapshotProtection.test.ts](../../tests/translationSnapshotProtection.test.ts)、`tests/pageTranslationDisplayMode.test.ts`、`tests/personalCorrectionDom.test.ts`。检查原链接节点和地址、译文链接范围、标记泄漏、请求次数和恢复后的页面结构。

### 4. 免费服务与弱网

- [freeFallback.ts](../../src/services/translation/freeFallback.ts) 的均衡模式会优先选择已启用的格式线路，富文本优先 Google HTML，其次微软。忙时等待上限为 2.4 秒且不超过单线路超时的一半。手动顺序模式保留用户选择。
- 两秒内三条不同线路出现连接故障时，均衡模式短暂退避两秒。429 和配额限制仍按各自的等待策略处理。正文优先，免费服务的 `titleTranslation.ts` 用 150 ms 合并标题变化，快速恢复时取消未发出的标题请求。
- 协同检查 `src/providers/translation/free-translation.ts`、`google.ts`、`microsoftTransport.ts`。不要为减少请求牺牲条件、否定、时间与数量含义。见 [翻译引擎说明](../config/translation-engines.md) 和 [历史实测](PROJECT_STATUS.md)。
- 对应用例为 `tests/freeBalancedRouting.test.ts`、`tests/free-translation.test.ts`、`tests/google.test.ts`、`tests/microsoftTransport.test.ts`、`tests/fullPageTitleTranslation.test.ts`。

## 用 Git 追溯决策

在仓库内用 `git show --stat 996b4e74` 查看单次范围，或用 `git diff v0.0.43 f0efb826 -- src/core/translation/richText.ts` 比较具体文件。

| 提交 | 解决的问题 |
| --- | --- |
| `b593e810` | 双语排版、逐句交互、富文本链接还原与免费路由的主体改造 |
| `e2bd40c4` | 区分网页字面标记和内部格式，保留条件短语上下文 |
| `cfca49a0` | 用户脚本的 Windows 模块路径及内嵌语言包压缩，见 `userscript/vite.config.ts` |
| `d9814800` | Windows 文档 URL 路径与语言切换校验，见 `scripts/verify-docs-build.mjs`。用作弱网比较基线 |
| `600bc945` | 句中数量、换序链接、网络故障退避和 Linux 测试浏览器退出判定 |
| `1e579b67` | 独立时长保护、富文本重试和并发线路等待预算 |
| `765abca8` | 含加粗数量的仅译文页面切回双语 |
| `996b4e74` | 首屏正文优先与标题合并调度，后由 `f0efb826` 合入本地主干 |

后续每次功能改动按“用户可见行为、关键入口、保留的边界、验证和未解决问题”补充对应小节。提交号在实际产生后补录。避免把一次外站实测写成所有服务的固定行为。

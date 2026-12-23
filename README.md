# <img src="./misc/linegloss.svg" alt="" width="42"> 行间译 · LineGloss

**原文与译文，逐行相伴。** &nbsp; Two languages, line by line.

[下载 v1.0.0](https://github.com/princefrogdida-ux/LineGloss/releases/tag/v1.0.0) · [简体中文使用指南](./misc/README_ZH.md) · [版本记录](./CHANGELOG.md) · [English](#english) · [反馈问题](https://github.com/princefrogdida-ux/LineGloss/issues)

行间译是一款开源浏览器翻译扩展。浏览 GitHub 热榜时，直接用中文扫读项目简介。打开仓库后，逐段对照 README 的原文和译文。两种场景用同一个快捷键 `Alt+T`，无需来回切换显示模式。

## 安装 1.0.0

| 浏览器 | 下载 | 安装方式 |
| --- | --- | --- |
| Chrome 137+、新版 Edge | [Chrome / Edge 安装包](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.0/LineGloss-1.0.0-Chrome-Edge.zip) | 解压后加载整个文件夹 |
| Firefox | [Firefox 临时加载包](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.0/LineGloss-1.0.0-Firefox.zip) | 解压后选择 `manifest.json`，重启后需重新加载 |

1. 下载上表中对应的 ZIP，解压到一个可以长期保留的文件夹。发布页中的 **Source code** 是给开发者的源码。
2. 在 Chrome 打开 `chrome://extensions`，或在 Edge 打开 `edge://extensions`。启用「开发者模式」，点击「加载已解压的扩展程序」，选择直接包含 `manifest.json` 的目录。
3. 固定行间译图标，刷新已经打开的网页。在弹窗中选好翻译服务和目标语言，点击「翻译」。再次点击即可恢复原文。

Firefox 包未经签名。请在 `about:debugging#/runtime/this-firefox` 选择临时载入附加组件，打开解压后的 `manifest.json`。[下载 SHA-256 校验值](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.0/SHA256SUMS.txt)

## 试读 GitHub

打开 [GitHub Trending](https://github.com/trending)，按 `Alt+T`。项目简介变为译文，仓库名、编程语言和星数保持原样。需要核对术语时，将鼠标停在译文上，或用键盘聚焦，约 400 毫秒后即可查看原文。

![行间译在 GitHub Trending 翻译项目简介，保留仓库链接、语言与星数](./misc/screenshots/linegloss-trending.png)

| 阅读区域 | 默认「智能分区域」的效果 |
| --- | --- |
| 热门仓库简介、列表中的短说明 | 只显示译文，保留紧凑排版 |
| README、Issue 正文和代码评审评论 | 原文与译文双语对照，便于核实技术细节 |
| 代码、文件名、编号链接和语言统计 | 保留原样，便于复制和跳转 |

在「设置 → 网站规则 → 正文适配 → GitHub 专业阅读」中，也可固定为「仅显示译文」或「双语对照」。这项偏好只在 `github.com` 上优先于全局显示设置，禁用翻译的网站规则仍生效。

## 日常阅读

- **整页和单段**　按 `Alt+T` 翻译整页或恢复原文。只想看一段时，在原文页面把指针移到该段，轻按 `Ctrl`。
- **划词和局部阅读**　选中文字查看译文，或用局部翻译只读正文和评论。弹窗的书本图标会显示阅读指南与当前快捷键。
- **自然阅读**　在「特色功能」中调整字号、行距和段落间距。译文中的链接保留原地址，方便从文档跳到示例。
- **逐句对照**　新安装默认关闭双语逐句高亮。开启后，在双语模式下悬停核对原句，按住 `Shift` 对照整段，按 `Esc` 清除高亮。
- **多种翻译服务**　可按语言与阅读场景选择服务。在线翻译会将待译文本发送给所选服务商。翻译私有仓库或敏感文档前，请先确认服务配置和[隐私说明](./docs/guide/privacy.md)。

## 从源码构建

准备 Git、Node.js 22.23.4 和 pnpm 12.18.0。以下命令检出本次发布的源码并构建 Chromium 版本。

```powershell
git clone --branch v1.0.0 https://github.com/princefrogdida-ux/LineGloss.git
Set-Location -LiteralPath .\LineGloss
pnpm install --frozen-lockfile
node scripts/testing/run-resource-safe.mjs -- node node_modules/wxt/bin/wxt.mjs build
```

加载 `.output/chrome-mv3`。构建 Firefox 时在最后一条命令末尾加上 `-b firefox`，加载 `.output/firefox-mv2`。参与开发请基于 `main` 新建分支，参见[开发环境与验证](./docs/development/DEVELOPMENT.md)和[项目状态](./docs/development/PROJECT_STATUS.md)。

## English

LineGloss is an open-source translation extension. Scan translated repository descriptions on GitHub Trending, then compare README paragraphs and review comments in both languages. Code, filenames and repository links stay intact.

1. Download and extract the [Chrome / Edge ZIP](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.0/LineGloss-1.0.0-Chrome-Edge.zip). Enable Developer mode at `chrome://extensions` or `edge://extensions`, choose **Load unpacked** and select the folder containing `manifest.json`.
2. For [Firefox](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.0/LineGloss-1.0.0-Firefox.zip), extract the unsigned build and load its `manifest.json` temporarily at `about:debugging#/runtime/this-firefox`. Repeat after restarting Firefox.
3. Refresh an open page, choose your target language and provider, then press `Alt+T` to translate or restore the page. Hover over a GitHub list translation to see the original. Online providers receive the text you translate. [Privacy policy](./PRIVACY.md)

## 开源与致谢

行间译基于 [FluentRead](https://github.com/FluentRead/FluentRead) 二次开发，感谢原作者和贡献者。本仓库从行间译开发主干的源码快照独立起步。主要改动包括靛蓝双行标识、阅读指南、自然阅读、链接保留和 GitHub 专业阅读。保留原有版权声明，按 [GPL-3.0](./LICENSE) 发布。

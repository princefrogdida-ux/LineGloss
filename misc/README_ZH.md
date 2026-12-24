# 行间译 · LineGloss 使用指南

原文与译文，逐行相伴。

[English / 仓库首页](../README.md) · [下载 v1.0.1](https://github.com/princefrogdida-ux/LineGloss/releases/tag/v1.0.1) · [隐私说明](../docs/guide/privacy.md)

## 首次安装

- **Chrome 137 及以上版本、近期的 Edge**　下载 [Chrome / Edge 包](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.1/LineGloss-1.0.1-Chrome-Edge.zip)，解压到固定目录。在 `chrome://extensions` 或 `edge://extensions` 打开开发者模式，点击「加载已解压的扩展程序」，选中直接包含 `manifest.json` 的文件夹。加载后保留这个目录。
- **Firefox**　下载 [Firefox 包](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.1/LineGloss-1.0.1-Firefox.zip) 并解压。打开 `about:debugging#/runtime/this-firefox`，点击「临时载入附加组件」，选择解压目录里的 `manifest.json`。此包未经签名，关闭浏览器后需重新加载。
- **校验文件**　从发布页下载 [SHA256SUMS.txt](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.1/SHA256SUMS.txt)。Windows 用户可在下载目录打开 PowerShell，执行 `Get-FileHash .\LineGloss-1.0.1-Chrome-Edge.zip -Algorithm SHA256`，核对对应文件的摘要。比较时可忽略字母大小写。

如果之前加载过原版或开发版，请先停用旧扩展，或用独立的浏览器配置测试。更新前先备份重要设置。更新已解压版本时，保留原加载路径，换入新版本文件后，在扩展管理页点击「重新加载」，再刷新网页。

## 用一个项目试读

1. 打开 [GitHub Trending](https://github.com/trending)。点击工具栏中的行间译图标，选好服务和目标语言，例如简体中文。需要密钥的服务请先按照设置页提示完成配置。
2. 点击「翻译」或按 `Alt+T`。列表中的仓库简介原位显示译文。指针停留约 400 毫秒或用键盘聚焦可查看原文，按 `Esc` 收起预览。
3. 点击一个项目名，进入仓库后按需启动翻译。README 和评审正文双语对照，代码、文件名和编号链接仍可直接使用。
4. 在已翻译的页面再按一次 `Alt+T` 恢复原文。快捷键如果改过，以弹窗书本图标中的阅读指南为准。

![GitHub Trending 实际阅读效果](./screenshots/linegloss-trending.png)

## 调整阅读方式

| 需求 | 操作 |
| --- | --- |
| 在 GitHub 固定看双语或译文 | 进入「设置 → 网站规则 → 正文适配 → GitHub 专业阅读」，选择双语对照、仅显示译文，或回到智能分区域。GitHub 设置优先于全局显示模式，网站禁用规则仍然有效。 |
| 只翻译一小段 | 原文状态下将指针放在段落上，轻按 `Ctrl`。也可以开启划词翻译，选中要翻译的内容。 |
| 只看正文或评论 | 在扩展菜单的鼠标悬浮翻译中选择「局部」，或在「特色功能」中启用局部翻译快捷键，通过 `Alt+R` 选择并确认区域。 |
| 调整阅读版式 | 在「特色功能」中设置自然阅读的字号、行距和段间距。 |
| 鼠标对照原句 | 双语逐句高亮在新安装时默认关闭。开启后，悬停对照原句，按住 `Shift` 核对整段，按 `Esc` 清除。已有明确选择会保留。 |

## 常见问题

**点击翻译后没有变化。** 先刷新普通网页，确认行间译已启用且有权访问该网站。浏览器内部页面和扩展商店通常限制扩展运行。再检查当前网站是否被禁用、目标语言是否与原文相同、服务配置是否可用。在线翻译会发送待译文本，请用公开内容测试。

**GitHub 有些位置仍显示英文。** 专业阅读会保留技术标识、代码块、统计数据和操作控件。如果 Trending 的英文项目简介也没有翻译，请先核对扩展版本、专业阅读开关和网站禁用规则，再刷新页面重试。

**如何反馈问题。** 到 [Issues](https://github.com/princefrogdida-ux/LineGloss/issues) 描述浏览器版本、扩展版本、公开页面地址、显示模式和复现步骤。请隐藏密钥、账号信息和私有仓库内容。

行间译基于 [FluentRead](https://github.com/FluentRead/FluentRead) 二次开发，保留原有版权声明，采用 [GPL-3.0](../LICENSE)。

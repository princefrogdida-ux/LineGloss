# 行间译版本记录

## [1.0.1](https://github.com/princefrogdida-ux/LineGloss/releases/tag/v1.0.1) · 2026-12-24

- 修复简体中文图片翻译等控件仍可能显示旧品牌的问题。切换界面语言后使用对应的行间译名称，保留用户输入的原文。
- 合并 GitHub 时间线徽标的重复保护规则。专业阅读保护操作按钮，关闭该模式后仍支持普通控件翻译。
- 修复独立源码包中字体和用户脚本语言文件的历史校验。保留上游固定版本及完整文件摘要，校验无需联网或导入旧仓库。
- 统一 Windows 和 Linux 的界面文案检查，清理已移除页面的旧文案。

## [1.0.0](https://github.com/princefrogdida-ux/LineGloss/releases/tag/v1.0.0) · 2026-12-23

行间译首次作为独立浏览器扩展公开发布。[下载和安装](./README.md) · [完整使用指南](./misc/README_ZH.md)

### 阅读体验

- 使用靛蓝双行标识。弹窗的阅读指南会显示当前快捷键，「特色功能」集中提供版式与阅读设置。
- 双语阅读支持调整字号、行距和段间距，译文链接保留原目标。新安装默认关闭双语逐句高亮，已明确开启的偏好保留。
- GitHub 专业阅读默认按区域决定显示方式。列表优先显示译文，悬停或键盘聚焦可看原文。README、Issue 正文和评审评论保留双语。代码、文件名与语言统计保持原样。
- 修复 GitHub Trending 的部分仓库简介被跳过的问题，保留原来的仓库链接、星数和操作按钮。

### 发布范围

- Chrome 与 Edge 共用解压加载包。Firefox 提供未签名的临时加载包。源码与两个浏览器包对应同一版本标签。校验值见 [SHA256SUMS.txt](https://github.com/princefrogdida-ux/LineGloss/releases/download/v1.0.0/SHA256SUMS.txt)。
- 1.0.0 是浏览器扩展版本。仓库内的用户脚本、Obsidian 和 Zotero 集成独立管理版本，本次未单独发布。
- 本版以原开发主干的 `2c32b68f` 为基础建立独立历史。保留原有版权标记和 [GPL-3.0 许可](./LICENSE)。详见[项目状态及验证范围](./docs/development/PROJECT_STATUS.md)。

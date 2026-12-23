# 构建与安装行间译

使用仓库锁定的 Node.js 与 pnpm，从仓库根目录运行以下命令。

```powershell
pnpm install --frozen-lockfile
pnpm build
```

在 Chrome 的 `chrome://extensions` 打开开发者模式，选择「加载已解压的扩展程序」，指向 `.output/chrome-mv3`。更新后重新加载扩展并刷新网页。建议使用独立的开发配置，避免与原版同时注入。

Edge 可加载同一目录。Firefox 使用 pnpm build:firefox 构建，从 about:debugging 临时加载 .output/firefox-mv2/manifest.json。

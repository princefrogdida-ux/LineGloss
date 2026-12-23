# Build and install LineGloss

Use the Node.js and pnpm versions pinned in the repository. From the repository root, run

```powershell
pnpm install --frozen-lockfile
pnpm build
```

Enable developer mode in `chrome://extensions` and load `.output/chrome-mv3` as an unpacked extension. Reload the extension and refresh your tabs after each update. Use a separate development profile to avoid running two copies.

For Edge, load the same folder in developer mode. For Firefox, run pnpm build:firefox and temporarily load .output/firefox-mv2/manifest.json via about:debugging.

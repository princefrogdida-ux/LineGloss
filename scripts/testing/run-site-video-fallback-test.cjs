#!/usr/bin/env node
// 验证文档首页只提供本地阅读指南，不再拉取旧介绍视频或外部播放器。
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const http = require('node:http')
const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const argument = (name, fallback) => {
  const index = process.argv.indexOf('--' + name)
  return index < 0 ? fallback : process.argv[index + 1]
}
const runtime = argument('playwright-root', process.env.PLAYWRIGHT_ROOT)
assert(runtime, 'Pass --playwright-root or PLAYWRIGHT_ROOT')
const { chromium } = createRequire(path.join(runtime, 'site-video-test.cjs'))('playwright')
const root = path.resolve(__dirname, '../..')
const dist = path.join(root, 'docs/.vitepress/dist')
const output = path.resolve(argument('output', path.join(os.tmpdir(), 'fluentread-site-video-fallback')))
fs.mkdirSync(output, { recursive: true })
const report = {
  ok: false,
  launchMode: 'headless-isolated-chromium',
  focusPolicy: 'no-foreground-window-or-user-profile',
  windowPlacement: 'headless',
  cases: [],
  pageErrors: [],
}
const server = http.createServer((request, response) => {
  let route
  try {route = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)}
  catch {response.writeHead(400); response.end('Invalid fixture URL'); return}
  if (route.endsWith('/')) route += 'index.html'
  let file = path.join(dist, route)
  if (!fs.existsSync(file)) file += '.html'
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404)
    response.end()
    return
  }
  response.setHeader('Content-Type', {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
    '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4',
  }[path.extname(file)] || 'application/octet-stream')
  fs.createReadStream(file).pipe(response)
})
let browser
async function runCase(name, scenario) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const requests = []
  context.on('request', request => requests.push(request.url()))
  const page = await context.newPage()
  page.on('pageerror', error => report.pageErrors.push(error.message))
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  try {
    await scenario({ context, page, requests })
    report.cases.push(name)
  } finally {
    await context.close()
  }
}
const native = page => page.locator('.bv-promo video')
const fallback = page => page.locator('.bv-promo iframe')
const videoUrl = '**/videos/fluentread-promo-zh.mp4'
async function beginLoading(page, base) {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' })
  await page.locator('.bv-promo').scrollIntoViewIfNeeded()
  await page.waitForFunction(() => document.querySelector('.bv-promo video')?.preload === 'auto')
}
;(async () => {
  await new Promise((resolve, reject) => {
    const onError = error => {server.off('listening', onListening); server.close(() => reject(error)); server.closeAllConnections();};
    const onListening = () => {server.off('error', onError); resolve();};
    server.once('error', onError); server.once('listening', onListening); server.listen(0, '127.0.0.1');
  })
  const base = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ headless: true, executablePath: argument('browser-path') })
  for (const prefix of ['', '/en']) {
    await runCase('Reading guide without external media ' + prefix, async ({page, requests}) => {
      await page.goto(base + prefix + '/', {waitUntil: 'networkidle'})
      const link = page.locator('.bv-reading a')
      assert.equal(await link.getAttribute('href'), prefix + '/guide/support')
      await link.scrollIntoViewIfNeeded()
      assert.equal(await page.locator('video, .bv-promo, .bv-sponsors').count(), 0)
      assert(!requests.some(url => url.includes('/videos/') || url.includes('player.bilibili.com')))
    })
  }
  assert.deepEqual(report.pageErrors, [])
  report.ok = true
})().catch(error => {
  report.error = error.stack
  process.exitCode = 1
}).finally(async () => {
  report.cleanupErrors = []
  try {await browser?.close()} catch (error) {report.cleanupErrors.push(`browser close: ${error.message}`); report.ok = false; process.exitCode = 1}
  try {await new Promise(resolve => {server.close(resolve); server.closeAllConnections()})} catch (error) {report.cleanupErrors.push(`server close: ${error.message}`); report.ok = false; process.exitCode = 1}
  try {fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2))} catch (error) {console.error(error); process.exitCode = 1}
  console.log(JSON.stringify(report))
})

// node ovr.cjs EP PORT -> ov_NN/o%05d.png (captions/title/flash on transparent bg)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = __dirname; const EP = +process.argv[2]; const PORT = +(process.argv[3] || 8600 + EP);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => { const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
server.listen(PORT);
(async () => {
  const tag = String(EP).padStart(2, '0'); const FD = path.join(ROOT, `ov_${tag}`); fs.mkdirSync(FD, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('[err]', e.message));
  await page.goto(`http://localhost:${PORT}/index.html?ep=${EP}&w=720&ov=1`);
  await page.waitForFunction('window.ready === true', null, { timeout: 300000 });
  const el = await page.$('#wrap');
  const total = await page.evaluate(() => window.TOTAL); const N = Math.ceil(total * 24);
  for (let i = 0; i < N; i++) { await page.evaluate((t) => window.renderAt(t), i / 24); await el.screenshot({ path: path.join(FD, `o${String(i).padStart(5, '0')}.png`), omitBackground: true }); }
  console.log('overlay', N); await browser.close(); server.close();
})();

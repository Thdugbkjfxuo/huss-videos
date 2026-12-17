// node exp.cjs EP PORT [shot...]  -> bl/epNN/shotXX.glb + meta.json ; also overlay frames ov_NN/
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = __dirname; const EP = +process.argv[2]; const PORT = +(process.argv[3] || 8500 + EP);
const only = process.argv.slice(4).map(Number);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => { const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
server.listen(PORT);
(async () => {
  const tag = String(EP).padStart(2, '0'); const OD = path.join(ROOT, 'bl', 'ep' + tag); fs.mkdirSync(OD, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { const s = m.text(); if (!/GL Driver|GPU stall|THREE.GLTFExporter/.test(s)) console.log('[page]', s.slice(0, 300)); });
  page.on('pageerror', (e) => console.log('[err]', e.message));
  await page.goto(`http://localhost:${PORT}/index.html?ep=${EP}&w=720`);
  await page.waitForFunction('window.ready === true', null, { timeout: 300000 });
  const n = await page.evaluate(() => window.DBG.SHOTS.length);
  const meta = fs.existsSync(path.join(OD, 'meta.json')) ? JSON.parse(fs.readFileSync(path.join(OD, 'meta.json'))) : { shots: [] };
  meta.total = await page.evaluate(() => window.TOTAL);
  for (let i = 0; i < n; i++) {
    if (only.length && !only.includes(i)) continue;
    const t0 = Date.now();
    const r = await page.evaluate((i) => window.exportShot(i), i);
    const f = `shot${String(i).padStart(2, '0')}.glb`;
    fs.writeFileSync(path.join(OD, f), Buffer.from(r.glb, 'base64'));
    delete r.glb; r.file = f; meta.shots[i] = r;
    console.log('shot', i, 'frames', r.f0, r.f1, (fs.statSync(path.join(OD, f)).size / 1e6).toFixed(1) + 'MB', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  }
  fs.writeFileSync(path.join(OD, 'meta.json'), JSON.stringify(meta, null, 1));
  await browser.close(); server.close();
})();

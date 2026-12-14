// Headless check of modules/lab_test.html: node modules/tests/shots.js [port] [outdir] [filter]
// Playwright 1.48 (playwright-core), Chromium with SwiftShader. Serves the repo root itself.
const path = require('path'), fs = require('fs'), http = require('http');
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/tmp/pw/node_modules/playwright-core'); }
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +(process.argv[2] || 8776), OUT = path.resolve(process.argv[3] || path.join(__dirname, 'shots')), FILTER = process.argv[4] || '';
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.css': 'text/css' };
fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const SHOTS = require('./shot_list.js');
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const results = [];
  for (const s of SHOTS) {
    if (FILTER && !s.name.includes(FILTER)) continue;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); const errs = [], warns = [];
    page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') warns.push(m.text()); });
    let val = null, err = null;
    try {
      await page.goto(`http://127.0.0.1:${PORT}/modules/lab_test.html${s.q || ''}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.ENOCH_LAB && window.ENOCH_LAB.ready, null, { timeout: 30000 });
      if (s.run) val = await page.evaluate(s.run);
      await page.waitForTimeout(s.wait || 2500);
      if (s.after) val = await page.evaluate(s.after);
      await page.screenshot({ path: path.join(OUT, s.name + '.png') });
    } catch (e) { err = String(e).slice(0, 300); }
    results.push({ name: s.name, pageerrors: errs, warns: warns.slice(0, 5), value: val, err });
    console.log(s.name, errs.length ? 'PAGEERR ' + errs.join(' | ') : 'ok', err || '', JSON.stringify(val || '').slice(0, 600));
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
  await browser.close(); srv.close();
})();

// Kanał, który stanął w trakcie oglądania, wraca sam (komputer i przeglądarka). Prawdziwy Chrome i serwer z tests/film-server.cjs.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { spawn, execFileSync } = require('node:child_process'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), srvFile = path.join(__dirname, 'film-server.cjs'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
(async () => {
  execFileSync(process.execPath, [srvFile, 'make'], { stdio: 'ignore' }); const film = spawn(process.execPath, [srvFile], { stdio: 'ignore' }), L = 'http://127.0.0.1:8099/zywo/';
  const srv = http.createServer((q, r) => { try { const p = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(fs.readFileSync(p)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--autoplay-policy=no-user-gesture-required'] }), errors = [];
  const p = await br.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  await p.addInitScript((l) => { for (const [k, v] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-welcomed', 'true'], ['paker-iptv-freeEpgAsked', 'true'], ['paker-iptv-settings', '{"lastOnStart":false,"epgOnStart":false,"listsOnStart":false}']]) localStorage.setItem(k, v); window.paker = { version: () => '9.9.9', platform: () => 'win32', setUA() {}, setLang() {}, setFullScreen() {}, openUrl() {} }; window.L = l; }, L);
  await p.goto('http://127.0.0.1:' + srv.address().port); await p.waitForFunction(() => window.IPTV && document.querySelector('#emptyAdd'));
  await p.click('#emptyAdd'); await p.click('#lType [data-t=file]').catch(() => {});
  await p.setInputFiles('#dlg input[type=file]', { name: 'k.m3u', mimeType: 'audio/x-mpegurl', buffer: Buffer.from('#EXTM3U\n' + ['urwany', 'cisza'].map((n) => `#EXTINF:-1 group-title="T",${n}\n${L}${n}.ts\n`).join('')) }); await p.click('#dlg [data-a=ok]');
  const t = () => p.evaluate(() => { const v = document.querySelector('#vid'); return [v.currentTime, v.videoWidth, v.getVideoPlaybackQuality().totalVideoFrames]; }), hits = async () => (await fetch(L + 'licznik')).json();
  const plays = async () => { const a = await t(); await p.waitForTimeout(1500); const b = await t(); return b[1] > 0 && b[0] > a[0] + 0.7 && b[2] > a[2] + 5; }, wait = async (what, s, ok) => { const e = Date.now() + s * 1000; while (Date.now() < e) { if (await ok()) return; await p.waitForTimeout(200); } throw new Error(what + ' ' + JSON.stringify([await t(), await hits(), await p.locator('#pvMsg').textContent()])); };
  for (const n of ['urwany', 'cisza']) {
    await p.locator('#rows .row', { hasText: n }).locator('.ch').click(); await wait(n + ': nie ruszył', 30, plays); await wait(n + ': bez ponownego połączenia', 45, async () => (await hits())[n] > 1); await wait(n + ': po wznowieniu stoi', 20, plays);
    await p.waitForTimeout(8000); assert.ok(await plays(), n + ': znów stanął'); assert.ok((await hits())[n] <= 3, n + ': za dużo połączeń ' + JSON.stringify(await hits())); console.log('✓ wrócił sam:', n);
  }
  assert.deepEqual(errors, []); await br.close(); film.kill(); srv.close(); console.log('PASS kanał wraca sam');  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

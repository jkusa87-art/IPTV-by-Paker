// Na komputerze ostatni kanał po uruchomieniu gra w zwykłym oknie, a nie na całym ekranie. Prawdziwy Chrome i serwer z tests/film-server.cjs.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { spawn, execFileSync } = require('node:child_process'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), srvFile = path.join(__dirname, 'film-server.cjs'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
(async () => {
  execFileSync(process.execPath, [srvFile, 'make'], { stdio: 'ignore' }); const film = spawn(process.execPath, [srvFile], { stdio: 'ignore' }), L = 'http://127.0.0.1:8099/zywo/';
  const srv = http.createServer((q, r) => { try { const p = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(fs.readFileSync(p)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--autoplay-policy=no-user-gesture-required'] }), errors = [];
  const p = await br.newPage({ viewport: { width: 1280, height: 780 } }); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  await p.addInitScript(() => { for (const [k, v] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-welcomed', 'true'], ['paker-iptv-freeEpgAsked', 'true']]) localStorage.setItem(k, v); if (!localStorage.getItem('paker-iptv-settings')) localStorage.setItem('paker-iptv-settings', '{"epgOnStart":false,"listsOnStart":false}'); window.pelny = []; window.paker = { version: () => '9.9.9', platform: () => 'win32', setUA() {}, setLang() {}, setFullScreen(on) { window.pelny.push(on); }, openUrl() {} }; });
  await p.goto('http://127.0.0.1:' + srv.address().port); await p.waitForFunction(() => window.IPTV && document.querySelector('#emptyAdd'));
  await p.click('#emptyAdd'); await p.click('#lType [data-t=file]').catch(() => {});
  await p.setInputFiles('#dlg input[type=file]', { name: 'k.m3u', mimeType: 'audio/x-mpegurl', buffer: Buffer.from('#EXTM3U\n' + ['urwany', 'cisza'].map((n) => `#EXTINF:-1 group-title="T",${n}\n${L}${n}.ts\n`).join('')) }); await p.click('#dlg [data-a=ok]');
  const state = () => p.evaluate(() => { const b = document.querySelector('#player').getBoundingClientRect(), v = document.querySelector('#vid'); return { full: window.pelny.includes(true), fs: document.documentElement.classList.contains('fsmode'), w: b.width, h: b.height, t: v.currentTime, muted: v.muted }; });
  const gra = () => p.waitForFunction(() => document.querySelector('#vid').currentTime > 0.5 && document.querySelector('#vid').videoWidth > 0, null, { timeout: 30000 });
  await p.locator('#rows .row', { hasText: 'cisza' }).locator('.ch').click(); await gra();
  await p.reload(); await gra(); await p.waitForTimeout(1000); let s = await state(); if (process.env.ZRZUT) await p.screenshot({ path: process.env.ZRZUT });
  assert.ok(!s.full && !s.fs, 'start na całym ekranie ' + JSON.stringify(s)); assert.ok(s.w > 100 && s.w < 1200 && s.h > 60 && !s.muted, 'podgląd ' + JSON.stringify(s)); console.log('✓ start w oknie', JSON.stringify(s));
  await p.locator('#player').dblclick({ position: { x: 20, y: 20 } }); s = await state(); assert.ok(s.full && s.fs && s.w === 1280, 'podwójne kliknięcie ' + JSON.stringify(s));
  for (let i = 0; i < 2 && (await state()).fs; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); } s = await state(); // pierwszy Esc chowa pasek informacji
  assert.ok(!s.fs && s.w < 1200, 'Esc ' + JSON.stringify(s)); console.log('✓ cały ekran i powrót');
  await p.evaluate(() => { const x = JSON.parse(localStorage.getItem('paker-iptv-settings')); x.showPreview = false; localStorage.setItem('paker-iptv-settings', JSON.stringify(x)); });
  await p.reload(); await gra(); s = await state(); assert.ok(!s.full && s.fs && s.w === 1280 && !s.muted, 'bez podglądu ' + JSON.stringify(s)); console.log('✓ bez podglądu obraz wypełnia okno');
  assert.deepEqual(errors, []); await br.close(); film.kill(); srv.close(); console.log('PASS start w oknie'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

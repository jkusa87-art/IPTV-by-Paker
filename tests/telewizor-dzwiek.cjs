// Telewizor z przeglądarką połączony z komputerem: kanał z dźwiękiem lub obrazem, którego przeglądarka nie zna, zamienia komputer. Prawdziwe strumienie, prawdziwe odtwarzanie. NODE_PATH=…/playwright CHROME_BIN=… PAKER_FFMPEG=…
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), { spawn, execFileSync } = require('node:child_process'), { chromium } = require('playwright'), make = require('../desktop/telewizor.js'), ffm = require('../desktop/ff.js');
const FF = process.env.PAKER_FFMPEG || ffm().binary(), T = fs.mkdtempSync(path.join(os.tmpdir(), 'tvd-')), X = '-c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 ';
const CH = { 1: ['H.264 + AAC', X + '-c:a aac'], 2: ['H.264 + AC-3', X + '-c:a ac3'], 3: ['MPEG-2 + MP2', '-c:v mpeg2video -b:v 3M -g 12 -c:a mp2'], 4: ['H.264 bez dźwięku', X + '-an'] };
const film = path.join(T, 'film.mkv'); execFileSync(FF, `-v error -f lavfi -i testsrc=size=640x360:rate=25 -f lavfi -i sine=frequency=500 -t 60 ${X}-c:a ac3 -y ${film}`.split(' '));
const kids = new Set(); let live = 0, most = 0;
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action'), J = (x) => r.end(JSON.stringify(x));
  if (u.pathname === '/player_api.php') return J(!a ? { user_info: { auth: 1 } } : a === 'get_live_categories' ? [{ category_id: '0', category_name: 'G' }] : a === 'get_live_streams' ? Object.keys(CH).map((i) => ({ num: +i, name: CH[i][0], stream_id: +i, category_id: '0' })) : []);
  const m = /\/(\d)\.ts$/.exec(u.pathname); if (!m) { r.writeHead(404); return r.end(); }
  live++; most = Math.max(most, live); const c = spawn(FF, `-v error -re -f lavfi -i testsrc=size=640x360:rate=25 -f lavfi -i sine=frequency=500 ${CH[m[1]][1]} -f mpegts pipe:1`.split(' ')); kids.add(c); r.writeHead(200, { 'content-type': 'video/mp2t' }); c.stdout.pipe(r); r.on('close', () => { live--; c.kill('SIGKILL'); kids.delete(c); }); });
(async () => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const P = 'http://127.0.0.1:' + srv.address().port, t = make({ root: path.join(__dirname, '../desktop/telewizor'), file: () => path.join(T, 't.json'), ua: () => 'Proba/1', check: () => true, ff: () => ffm({ binary: () => FF, ua: () => 'Proba/1' }) }), s = await t.start(); assert.ok(s.on);
  const base = new URL(s.urls[0] || 'http://127.0.0.1:8099').port, B = `http://127.0.0.1:${base}`, br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--autoplay-policy=no-user-gesture-required'] }), c = await br.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL' }), p = await c.newPage(), err = []; p.on('pageerror', (e) => err.push(e.message));
  await c.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  assert.equal((await c.request.get(B + '/ff?u=' + encodeURIComponent(P + '/u/p/2.ts'))).status(), 403); // bez kodu nic nie działa
  await p.addInitScript((x) => { localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-iptv-freeEpgAsked', 'true'); if (!localStorage.getItem('paker-iptv-lists')) localStorage.setItem('paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'T', type: 'xt', server: x, user: 'u', pass: 'p', on: true }])); }, P);
  await p.goto(`${B}/${s.code}`); await p.waitForFunction(() => /AC-3/.test(document.querySelector('#rows').textContent), null, { timeout: 20000 });
  const see = () => p.evaluate(() => { const v = document.querySelector('#vid'); return { t: v.currentTime, a: v.webkitAudioDecodedByteCount, v: v.webkitVideoDecodedByteCount, w: v.videoWidth, src: v.currentSrc.slice(0, 5) }; });
  const ways = () => p.evaluate(() => JSON.parse(localStorage.getItem('paker-iptv-ffch') || '{}'));
  for (const i of [1, 2, 3, 4]) {
    const n = await p.evaluate((name) => [...document.querySelectorAll('#rows .row')].findIndex((x) => x.textContent.includes(name)), CH[i][0]), t0 = Date.now(); let x = {}, ok = false; await p.locator('#rows .row').nth(n).locator('.ch').click();
    while (Date.now() - t0 < 60000) { await p.waitForTimeout(500); x = await see(); if (x.t > 6 && x.v > 0 && (i === 4 || x.a > 0)) { ok = true; break; } }
    console.log(CH[i][0], ok ? 'gra' : 'NIE GRA', ((Date.now() - t0) / 1000).toFixed(1) + ' s', JSON.stringify(x), JSON.stringify(Object.values(await ways()))); assert.ok(ok, CH[i][0] + ' ' + await p.locator('body').innerText().then((z) => z.slice(0, 300)));
  }
  { // drugie włączenie: program pamięta, że ten kanał zamienia komputer
    const n = await p.evaluate(() => [...document.querySelectorAll('#rows .row')].findIndex((x) => x.textContent.includes('AC-3'))), t0 = Date.now(); await p.locator('#rows .row').nth(n).locator('.ch').click(); await p.waitForFunction(() => { const v = document.querySelector('#vid'); return v.currentTime > 1 && v.webkitAudioDecodedByteCount > 0; }, null, { timeout: 30000 }); console.log('ponownie AC-3', ((Date.now() - t0) / 1000).toFixed(1) + ' s'); }
  assert.equal((await c.request.get(B + '/f/zly')).status(), 404); assert.ok((await (await c.request.get(B + '/ff?u=' + encodeURIComponent('file:///etc/passwd'))).json()).error);
  await p.close(); for (let i = 0; i < 20 && live; i++) await new Promise((ok) => setTimeout(ok, 500)); assert.equal(live, 0, 'po zamknięciu telewizora dostawca nie ma już połączeń'); assert.equal(most, 1, 'dostawca może pozwalać na jedno połączenie'); assert.deepEqual(err, []);
  await br.close(); t.stop(); srv.close(); for (const k of kids) k.kill('SIGKILL'); console.log('PASS dźwięk i obraz zamieniane przez komputer'); process.exit(0);
})().catch((e) => { console.error(e); for (const k of kids) k.kill('SIGKILL'); process.exit(1); });

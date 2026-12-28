// Prawdziwy program na komputer (Electron) z udawanym serwerem Xtream: każdy format musi dać obraz i dźwięk, a milczący serwer – jasny komunikat.
// NODE_PATH=…/playwright-core PAKER_FFMPEG=… SHOT=folder xvfb-run node tests/desktop-playback.cjs
const assert = require('node:assert/strict'), http = require('node:http'), path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { spawn, execFileSync } = require('node:child_process'), { _electron } = require('playwright-core');
const D = path.join(__dirname, '../desktop'), FF = process.env.PAKER_FFMPEG || path.join(D, 'ff', `${process.platform}-${process.arch}`, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-'));
const FMT = { 1: ['h264+aac', '-c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 -c:a aac'], 2: ['h264+ac3', '-c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 -c:a ac3'], 3: ['mpeg2+mp2', '-c:v mpeg2video -b:v 3M -g 12 -c:a mp2'], 4: ['h264+eac3', '-c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 -c:a eac3'], 5: ['hevc+aac', '-c:v libx265 -preset ultrafast -x265-params log-level=none -pix_fmt yuv420p -g 25 -c:a aac'], 6: ['h264 bez dźwięku', '-c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 -an'] };
const film = path.join(T, 'film.mkv'); execFileSync(FF, `-v error -f lavfi -i testsrc=size=640x360:rate=25 -f lavfi -i sine=frequency=500 -t 40 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 -c:a ac3 -y ${film}`.split(' '));
let live = 0, most = 0; const now = Math.floor(Date.now() / 1000), kids = new Set();
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), J = (o) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
  if (u.pathname === '/player_api.php') {
    const a = u.searchParams.get('action'), cat = u.searchParams.get('category_id');
    if (!a) return J({ user_info: { auth: 1, max_connections: '1' }, server_info: {} });
    if (a === 'get_live_categories') return J([{ category_id: '1', category_name: 'PL| POLAND VIP' }, { category_id: '2', category_name: 'PL| FILMOWE' }]);
    if (a === 'get_live_streams') return J([{ num: 27693, name: '##### PL VIP #####', stream_id: 99, category_id: '1' }, ...Object.keys(FMT).map((k) => ({ num: 27693 + +k, name: 'PL-VIP| ' + FMT[k][0], stream_id: +k, category_id: '1', epg_channel_id: k === '1' ? 'jeden.pl' : '' })), { num: 27800, name: 'PL-VIP| cisza', stream_id: 20, category_id: '1' }, { num: 27801, name: 'PL-VIP| odmowa', stream_id: 21, category_id: '1' }, { num: 27900, name: 'PL| Film 1', stream_id: 30, category_id: '2' }]);
    if (a === 'get_vod_categories') return J([{ category_id: '7', category_name: 'PL| KOMEDIE' }, { category_id: '8', category_name: 'DE| KINO' }]);
    if (a === 'get_vod_streams') { r.setHeader('content-type', 'application/json'); if (!cat) { r.write('[{"stream_id":501,"name":"Ucięty'); setTimeout(() => r.destroy(), 200); return; } return J(cat === '7' ? [{ stream_id: 501, name: 'Film polski', category_id: '7', container_extension: 'mkv' }] : [{ stream_id: 502, name: 'Film niemiecki', category_id: '8', container_extension: 'mp4' }]); }
    if (a === 'get_series_categories') return J([]); return J([]);
  }
  if (u.pathname === '/xmltv.php') { const f = (t) => new Date(t * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', b = now - (now % 1800); let s = '<tv><channel id="jeden.pl"><display-name>Jeden</display-name></channel>'; for (let i = 0; i < 12; i++) s += `<programme start="${f(b + i * 300)}" stop="${f(b + i * 300 + 300)}" channel="jeden.pl"><title>Bardzo długa nazwa krótkiego programu numer ${i}</title></programme>`; return r.end(s + '</tv>'); }
  const m = /^\/(?:live\/)?u\/p\/(\d+)/.exec(u.pathname), v = /^\/movie\//.test(u.pathname);
  if (v) { const st = fs.statSync(film), g = /bytes=(\d+)-/.exec(q.headers.range || ''), a = g ? +g[1] : 0; r.writeHead(g ? 206 : 200, { 'content-type': 'video/x-matroska', 'accept-ranges': 'bytes', 'content-length': st.size - a, ...(g ? { 'content-range': `bytes ${a}-${st.size - 1}/${st.size}` } : {}) }); fs.createReadStream(film, { start: a }).pipe(r); return; }
  if (!m) { r.statusCode = 404; return r.end(); }
  if (m[1] === '21') { r.statusCode = 403; return r.end(); } if (m[1] === '20') { r.writeHead(200, { 'content-type': 'video/mp2t' }); r.flushHeaders(); return; }
  live++; most = Math.max(most, live); r.writeHead(200, { 'content-type': 'video/mp2t' });
  const c = spawn(FF, `-v error -re -f lavfi -i testsrc=size=640x360:rate=25 -re -f lavfi -i sine=frequency=500:sample_rate=48000 ${FMT[m[1]][1]} -f mpegts pipe:1`.split(' ')); kids.add(c); c.stdout.pipe(r); r.on('close', () => { live--; c.kill('SIGKILL'); });
});
(async () => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = 'http://127.0.0.1:' + srv.address().port;
  const app = await _electron.launch({ executablePath: process.env.PAKER_ELECTRON || require(path.join(D, 'node_modules/electron')), args: ['--no-sandbox', '--user-data-dir=' + path.join(T, 'p'), D], env: { ...process.env, PAKER_FFMPEG: FF } });
  const p = await app.firstWindow(), errors = []; p.on('pageerror', (e) => errors.push(e.message)); await p.waitForTimeout(1500);
  await p.evaluate((u) => { localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-iptv-welcomed', 'true'); localStorage.setItem('paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'TEST', type: 'xt', server: u, user: 'u', pass: 'p', on: true }])); }, base); await p.reload();
  const ask = p.locator('#dlg', { hasText: 'epg.ovh' }); ask.waitFor({ timeout: 60000 }).then(() => ask.getByRole('button', { name: 'Anuluj' }).click()).then(() => console.log('✓ pyta o darmowy przewodnik')).catch(() => errors.push('brak pytania o przewodnik'));
  const shot = (n) => (process.env.SHOT ? p.screenshot({ path: `${process.env.SHOT}/pl-${n}.png` }).catch(() => {}) : 0);
  await p.waitForFunction(() => document.querySelectorAll('#glist .gn').length > 3, null, { timeout: 60000 }); await p.waitForTimeout(6000); await p.locator('#glist .gn', { hasText: 'POLAND VIP' }).click(); await p.waitForTimeout(2500);
  assert.deepEqual((await p.locator('#rows .row .num').allInnerTexts()).slice(0, 4), ['', '1', '2', '3']); console.log('✓ numery od 1 w grupie');
  // nazwa krótkiego programu rozwija się dopiero po najechaniu, a sąsiedzi pozostają osiągalni
  const cells = p.locator('#rows .row').nth(1).locator('.pg[data-k]'); if (await cells.count() > 3) { const bx = await cells.evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; })); for (let i = 1; i < bx.length; i++) assert.ok(bx[i][0] >= bx[i - 1][1] - 0.5, 'pozycje nie nachodzą'); for (const i of [1, 2]) { await p.mouse.move((bx[i][0] + bx[i][1]) / 2, (await cells.nth(i).boundingBox()).y + 10); await p.waitForTimeout(120); const t = await p.evaluate(() => { const e = document.querySelector('.pg[data-k]:hover'); return e && [e.textContent, e.firstElementChild.scrollWidth <= e.firstElementChild.clientWidth + 1, e.firstElementChild.getBoundingClientRect().width > e.getBoundingClientRect().width]; }); assert.ok(t && t[1] && t[2], JSON.stringify(t)); if (i === 2) await shot('przewodnik'); } console.log('✓ program rozwija się po najechaniu'); } else assert.fail('brak przewodnika');
  const state = () => p.evaluate(() => { const v = document.querySelector('#vid'); return { t: v.currentTime, w: v.videoWidth, vb: v.webkitVideoDecodedByteCount, ab: v.webkitAudioDecodedByteCount, m: document.querySelector('#pvMsg').textContent }; });
  const row = (n) => p.locator('#rows .row', { hasText: n }).locator('.ch');
  for (const k of Object.keys(FMT)) {
    const n = 'PL-VIP| ' + FMT[k][0], quiet = k === '6'; await row(n).click(); const t0 = Date.now(); let s, ok = false;
    while (Date.now() - t0 < 45000) { await p.waitForTimeout(500); s = await state(); if (s.t > 1.5 && s.w && s.vb > 0 && (quiet || s.ab > 0) && !s.m) { ok = true; break; } }
    await shot(k); assert.ok(ok, n + ' ' + JSON.stringify(s)); if (quiet) { await p.waitForTimeout(9000); for (let i = 0; i < 20; i++) { s = await state(); if (s.t > 1 && s.vb > 0) break; await p.waitForTimeout(500); } assert.ok(s.t > 1 && s.vb > 0, 'dalej gra ' + JSON.stringify(s)); } console.log('✓', FMT[k][0], ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  }
  assert.ok(most <= 1, 'połączeń naraz: ' + most); console.log('✓ nigdy więcej niż jedno połączenie');
  await row('PL-VIP| cisza').click(); await p.waitForFunction(() => /nie wysyła teraz obrazu/.test(document.querySelector('#pvMsg').textContent), null, { timeout: 70000 }); console.log('✓ milczący serwer: komunikat');
  await row('PL-VIP| odmowa').click(); await p.waitForFunction(() => /odrzucił połączenie \(HTTP 403\)/.test(document.querySelector('#pvMsg').textContent), null, { timeout: 60000 }); await shot('odmowa'); console.log('✓ odmowa: komunikat');
  // filmy: cała lista urywa się w połowie, więc program pobiera ją kategoriami
  await p.click('[data-nav=movies]'); await p.waitForTimeout(500); const t = await p.locator('#vod').innerText(); assert.ok(/Film polski/.test(t) && /Film niemiecki/.test(t), t); console.log('✓ filmy pobrane kategoriami'); await shot('filmy');
  await p.getByText('Film polski').first().click(); await p.waitForTimeout(400); await p.getByRole('button', { name: 'Odtwórz' }).click(); let s; for (let i = 0; i < 60; i++) { await p.waitForTimeout(500); s = await state(); if (s.t > 1 && s.w && s.ab > 0) break; } assert.ok(s.t > 1 && s.ab > 0, 'film z AC-3 ' + JSON.stringify(s)); await shot('film'); console.log('✓ film z dźwiękiem AC-3');
  // przycisk Wstecz w ustawieniach
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelector('#rail [data-nav=settings]').click()); await p.locator('#pBody .pi.f', { hasText: 'Listy kanałów' }).first().click(); await p.click('#pBack'); assert.equal(await p.locator('#pTitle').innerText(), 'Ustawienia'); assert.equal(await p.locator('#pBack').isVisible(), false); console.log('✓ przycisk Wróć');
  // zgoda na darmowy przewodnik naprawdę go włącza
  await p.click('#pClose'); await p.evaluate(() => localStorage.setItem('paker-iptv-freeEpgAsked', 'false')); await p.reload(); await p.waitForTimeout(6000); await p.keyboard.press('Escape'); await ask.waitFor({ timeout: 60000 }); await ask.getByRole('button', { name: 'Uzupełnij' }).click(); await p.waitForFunction(() => JSON.parse(localStorage.getItem('paker-iptv-settings') || '{}').epgFree === true, null, { timeout: 5000 }); console.log('✓ zgoda na darmowy przewodnik');
  assert.deepEqual(errors, []); await app.close(); for (const c of kids) c.kill('SIGKILL'); srv.close(); console.log('Odtwarzanie na komputerze: OK'); process.exit(0);
})().catch((e) => { console.error('BŁĄD', e); process.exit(1); });

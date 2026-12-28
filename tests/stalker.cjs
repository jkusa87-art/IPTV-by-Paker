// Prawdziwy program (Electron) i udawany portal Stalker: logowanie adresem MAC, kanały, przewodnik, jednorazowe adresy, wygasła sesja.
// NODE_PATH=…/playwright-core PAKER_FFMPEG=… SHOT=folder xvfb-run node tests/stalker.cjs
const assert = require('node:assert/strict'), http = require('node:http'), path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { spawn } = require('node:child_process'), { _electron } = require('playwright-core');
const D = path.join(__dirname, '../desktop'), FF = process.env.PAKER_FFMPEG || path.join(D, 'ff', `${process.platform}-${process.arch}`, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-st-'));
const MAC = '00:1A:79:12:34:56', now = Math.floor(Date.now() / 1000), kids = new Set(), used = new Set(), log = []; let token = '', n = 0, links = 0, reused = 0, cut = null, badUa = 0;
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action'), H = q.headers, J = (js) => { r.setHeader('content-type', 'text/javascript'); r.end(JSON.stringify({ js })); };
  if (u.pathname === '/portal.php') { r.statusCode = 404; return r.end('brak'); }
  if (u.pathname === '/server/load.php') {
    log.push(a); assert.equal(H['x-paker-portal'], undefined, 'nagłówek pomocniczy nie może wyjść poza program'); assert.match(H['user-agent'], /MAG200/); assert.match(H['x-user-agent'] || '', /MAG250/);
    if (!(H.cookie || '').includes('mac=' + encodeURIComponent(MAC))) return a === 'handshake' ? J({ token: 'obcy' }) : r.end('Authorization failed.');
    if (a === 'handshake') { token = 'T' + ++n; return J({ token }); }
    if (H.authorization !== 'Bearer ' + token) return r.end('Authorization failed.');
    if (a === 'get_profile') return J({ id: 5, name: 'test' });
    if (a === 'get_main_info') return J({ mac: MAC, phone: 'March 5, 2031, 12:00 am' });
    if (a === 'get_genres') return J([{ id: '*', title: 'All' }, { id: '1', title: 'PL| OGÓLNE' }, { id: '2', title: 'PL| SPORT' }]);
    if (a === 'get_all_channels') return J({ data: [1, 2, 3].map((i) => ({ id: String(i), name: 'Kanał ' + i, number: String(i), cmd: `ffmpeg http://localhost/ch/${i}_`, tv_genre_id: i === 3 ? '2' : '1', logo: i + '.png', censored: '0' })) });
    const p = (id) => [{ start_timestamp: now - 600, stop_timestamp: now + 3000, name: 'Program ' + id, descr: 'Opis' }, { start_timestamp: now + 3000, stop_timestamp: now + 6000, name: 'Następny ' + id }];
    if (a === 'get_epg_info') return J({ data: { 1: p(1), 2: p(2) } });
    if (a === 'get_short_epg') return J(p(u.searchParams.get('ch_id')));
    if (a === 'create_link') { const id = /ch\/(\d+)/.exec(u.searchParams.get('cmd'))[1]; return J({ id, cmd: `ffmpeg http://127.0.0.1:${srv.address().port}/play/${id}?once=${++links}` }); }
    return J(null);
  }
  const m = /^\/play\/(\d+)/.exec(u.pathname); if (!m) { r.statusCode = 404; return r.end(); }
  const k = u.searchParams.get('once'); if (used.has(k)) { reused++; r.statusCode = 403; return r.end(); } used.add(k); if (!/MAG200/.test(H['user-agent'])) badUa++;
  r.writeHead(200, { 'content-type': 'video/mp2t' });
  const c = spawn(FF, '-v error -re -f lavfi -i testsrc=size=640x360:rate=25 -re -f lavfi -i sine=frequency=500:sample_rate=48000 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 -c:a aac -f mpegts pipe:1'.split(' ')); kids.add(c); c.stdout.pipe(r); cut = () => { c.kill('SIGKILL'); }; r.on('close', () => c.kill('SIGKILL'));
});
(async () => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = 'http://127.0.0.1:' + srv.address().port;
  const app = await _electron.launch({ executablePath: process.env.PAKER_ELECTRON || require(path.join(D, 'node_modules/electron')), args: ['--no-sandbox', '--user-data-dir=' + path.join(T, 'p'), D], env: { ...process.env, PAKER_FFMPEG: FF } });
  const p = await app.firstWindow(), errors = []; p.on('pageerror', (e) => errors.push(e.message)); await p.waitForTimeout(1500);
  await p.evaluate(() => { localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-iptv-welcomed', 'true'); }); await p.reload();
  const shot = (x) => process.env.SHOT ? p.screenshot({ path: path.join(process.env.SHOT, x + '.png') }) : 0;
  const add = async (mac) => { await p.click('#emptyAdd'); await p.waitForSelector('#lType', { timeout: 8000 }); await p.click('#lType [data-t=st]'); await p.fill('#lPort', base.slice(7) + '/c/'); await p.fill('#lMac', mac); };
  const ok = async () => { await p.click('#dlg [data-a=ok]'); await p.waitForTimeout(500); if (await p.locator('#dlg [data-a=ok]').isVisible().catch(() => false)) await p.click('#dlg [data-a=ok]').catch(() => {}); };
  const text = () => p.evaluate(() => document.body.innerText);
  await add('00-1A-79-12-34'); await p.click('#dlg [data-a=ok]'); await p.waitForTimeout(300); assert(await p.locator('#lMac').isVisible(), 'za krótki MAC nie może przejść');
  await p.fill('#lMac', '00:1A:79:00:00:00'); await shot('st-form'); await ok(); await p.waitForTimeout(3000); await shot('st-zly'); assert.match(await text(), /nie przyjął tego adresu MAC|did not accept this MAC/, 'zły MAC musi dać jasny komunikat'); await shot('st-zly');
  console.log('OK zły MAC');
  await p.evaluate((mac) => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), v = localStorage.getItem(k); if (v && v.includes('00:1A:79:00:00:00')) localStorage.setItem(k, v.replaceAll('00:1A:79:00:00:00', mac)); } }, MAC);
  await p.reload(); await p.waitForFunction(() => /Kanał 1/.test(document.body.innerText), null, { timeout: 20000 }); await p.waitForFunction(() => /Program 1/.test(document.body.innerText), null, { timeout: 20000 });
  assert.match(await text(), /OGÓLNE/); console.log('OK kanały, grupy i przewodnik', [...new Set(log)].join(' ')); assert(log.includes('get_epg_info'));
  const plays = () => p.waitForFunction(() => { const v = document.querySelector('#vid'); return v && v.videoWidth === 640 && v.currentTime > 1.5 && !v.paused; }, null, { timeout: 30000 });
  const go = (name) => p.locator('#rows .row', { hasText: name }).locator('.ch').click();
  await go('Kanał 1'); await plays(); await shot('st-gra'); console.log('OK gra');
  token = 'wygasł'; await go('Kanał 2'); await p.waitForTimeout(1500); await plays(); console.log('OK wygasła sesja');
  await p.waitForTimeout(3000); const was = links; cut(); for (let i = 0; i < 40 && links === was; i++) await p.waitForTimeout(500); assert(links > was, 'po zerwaniu trzeba poprosić o nowy adres'); await p.waitForTimeout(2500); await plays(); console.log('OK wznowienie nowym adresem');
  assert.equal(reused, 0, 'jednorazowy adres użyty drugi raz'); assert.equal(badUa, 0, 'strumień bez przedstawienia się jak dekoder'); assert.deepEqual(errors, []);
  await app.close(); for (const c of kids) c.kill('SIGKILL'); srv.close(); console.log('OK Stalker'); process.exit(0);
})().catch((e) => { console.error(e); for (const c of kids) c.kill('SIGKILL'); process.exit(1); });

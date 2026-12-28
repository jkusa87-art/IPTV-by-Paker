// Portal Stalker w programie na Androida od strony interfejsu: nagłówki idą przez /proxy, a odtwarzacz dostaje zawsze świeży adres.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }, now = Math.floor(Date.now() / 1000), MAC = '00:1A:79:12:34:56';
(async () => {
  let links = 0; const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/proxy') {
      if (u.searchParams.has('ping')) return r.end('ok'); if (u.searchParams.has('img')) return r.end(); const t = new URL(u.searchParams.get('u')), a = t.searchParams.get('action'), J = (js) => r.end('200' + JSON.stringify({ js }));
      if (t.pathname !== '/stalker_portal/server/load.php') return r.end('404'); const h = JSON.parse(u.searchParams.get('h')); assert.match(h['User-Agent'], /MAG200/); assert.ok(h.Cookie.startsWith('mac=' + encodeURIComponent(MAC)));
      if (a === 'handshake') return J({ token: 'T' }); assert.equal(h.Authorization, 'Bearer T');
      if (a === 'get_profile') return J({ id: 1 }); if (a === 'get_genres') return J([{ id: '1', title: 'PL' }]); if (a === 'get_all_channels') return J(false);
      if (a === 'get_ordered_list') { const p = +t.searchParams.get('p'); return J({ total_items: 28, max_page_items: 14, data: Array.from({ length: 14 }, (_, i) => ({ id: (p - 1) * 14 + i + 1, name: 'Kanał ' + ((p - 1) * 14 + i + 1), cmd: 'ffrt http://localhost/ch/' + ((p - 1) * 14 + i + 1), tv_genre_id: '1' })) }); }
      if (a === 'get_epg_info') return J({ data: { 1: [{ start_timestamp: now - 60, stop_timestamp: now + 3600, name: 'Wiadomości' }] } }); if (a === 'create_link') return J({ cmd: 'ffmpeg http://dostawca.test/live?play=' + ++links }); return J(null);
    }
    try { const p = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(await fs.readFile(p)); } catch (e) { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const at = 'http://localhost:' + srv.address().port, br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const p = await (await br.newContext({ viewport: { width: 960, height: 540 }, locale: 'pl-PL' })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  await p.addInitScript(() => {
    for (const [k, v] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-welcomed', 'true'], ['paker-iptv-freeEpgAsked', 'true']]) localStorage.setItem(k, v);
    window.CALLS = []; const c = (n) => (...a) => { window.CALLS.push([n, ...a]); };
    window.PakerAndroid = { version: () => '9.9.9', isTv: () => true, openUrl() {}, setRect: c('rect'), exit() {}, seekTo() {}, seekBy() {}, togglePause() {}, play: c('play'), stop: c('stop'), fullScreen: c('full'), remember: c('remember'), replay() {}, playing: () => '', phoneStart: (h) => { window.PAGE = h; return 'http://192.168.0.2:1/k/'; }, phoneStop() {} };
  });
  const calls = (n) => p.evaluate((x) => window.CALLS.filter((c) => c[0] === x), n), shot = (n) => process.env.SHOT ? p.screenshot({ path: path.join(process.env.SHOT, n + '.png') }) : 0;
  const put = async (k, t) => { await p.locator(k).evaluate((e) => { e.focus(); e.readOnly = false; }); await p.fill(k, t); }; // na telewizorze pole otwiera się dopiero po OK
  await p.goto(at); await p.click('#emptyAdd'); await p.click('#lType [data-t=st]'); await shot('tv-st'); await put('#lPort', at.slice(7).replace('localhost', 'portal.test') + '/stalker_portal/c/'); await put('#lMac', '001a79123456');
  const fit = await p.evaluate(() => { const b = document.querySelector('#dlg [data-a=ok]').getBoundingClientRect(); return b.bottom <= innerHeight && b.top > 0; }); assert.ok(fit, 'przycisk „Dodaj” mieści się na telewizorze');
  await p.click('#dlg [data-a=ok]'); await p.waitForTimeout(300); if (await p.locator('#dlg [data-a=ok]').isVisible()) await p.click('#dlg [data-a=ok]');
  await p.waitForFunction(() => /Kanał 2/.test(document.body.innerText), null, { timeout: 20000 }); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('paker-iptv-lists'))[0].mac), MAC); await p.waitForFunction(() => /Wiadomości/.test(document.body.innerText), null, { timeout: 20000 });
  await p.locator('#rows .row', { hasText: 'Kanał 1' }).first().locator('.ch').click(); await p.waitForFunction(() => window.CALLS.some((c) => c[0] === 'play')); let k = await calls('play'); assert.equal(k[0][1], 'http://dostawca.test/live?play=1'); assert.match(k[0][2], /MAG200/); assert.equal(JSON.parse(k[0][3]).fresh, true);
  assert.equal((await calls('remember')).pop()[1], '', 'jednorazowego adresu nie zapamiętujemy na start');
  await p.evaluate(() => IPTV.onPlayer('expired', '')); await p.waitForFunction(() => window.CALLS.filter((c) => c[0] === 'play').length === 2); assert.equal((await calls('play'))[1][1], 'http://dostawca.test/live?play=2');
  await p.evaluate(() => IPTV.onPlayer('error', 'TIMEOUT')); await p.waitForFunction(() => window.CALLS.filter((c) => c[0] === 'play').length === 3, null, { timeout: 8000 }); assert.equal((await calls('play'))[2][1], 'http://dostawca.test/live?play=3');
  assert.deepEqual(errors, []); await br.close(); srv.close(); console.log('OK Stalker na Androidzie');
})().catch((e) => { console.error(e); process.exit(1); });

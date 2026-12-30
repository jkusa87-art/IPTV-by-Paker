// Bardzo duża lista (Xtream: 20 000 kanałów, 60 000 filmów, 12 000 seriali, przewodnik ok. 60 MB) na procesorze spowolnionym jak w telewizorze.
// Mierzy start, reakcję na pilota i najdłuższe zacięcia. BASE=folder sprawdza inną wersję, LIMIT=0 tylko mierzy.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), { chromium } = require('playwright');
const root = path.resolve(process.env.BASE || path.join(__dirname, '../shared')), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const NC = 20000, NM = 60000, NS = 12000, check = process.env.LIMIT !== '0';
const f = (t) => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', b0 = Date.now() - 3600000 * 10;
const cats = (n, p) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ category_id: String(i), category_name: p + ' ' + i })));
const live = JSON.stringify(Array.from({ length: NC }, (_, i) => ({ num: i + 1, name: (i % 200 < 8 ? 'PL| ' : 'DE| ') + 'Kanał ' + i, stream_id: i, stream_icon: 'http://logo.invalid/' + i + '.png', epg_channel_id: 'kanal' + i + '.pl', category_id: String(i % 200) })));
const movies = JSON.stringify(Array.from({ length: NM }, (_, i) => ({ num: i, name: 'Film numer ' + i + ' (20' + (10 + i % 15) + ')', stream_id: i, stream_icon: 'http://plakat.invalid/w600/' + i + '.jpg', rating: '7.' + i % 10, added: String(1700000000 + i), category_id: String(i % 60), container_extension: 'mkv' })));
const series = JSON.stringify(Array.from({ length: NS }, (_, i) => ({ num: i, name: 'Serial ' + i, series_id: i, cover: 'http://plakat.invalid/s/' + i + '.jpg', plot: 'Opis serialu '.repeat(30), category_id: String(i % 40), last_modified: '1700000000' })));
function* guide() {
  yield '<tv>'; let s = '';
  for (let i = 0; i < NC; i++) { s += `<channel id="kanal${i}.pl"><display-name>Kanal ${i}</display-name></channel>`; if (s.length > 200000) { yield s; s = ''; } }
  for (let i = 0; i < 6000; i++) { for (let k = 0; k < 24; k++) s += `<programme start="${f(b0 + k * 7200000)}" stop="${f(b0 + (k + 1) * 7200000)}" channel="kanal${i}.pl"><title lang="pl">Program ${k} kanału ${i}</title><desc lang="pl">${'Dłuższy opis audycji &amp; gości. '.repeat(7)}</desc></programme>`; if (s.length > 200000) { yield s; s = ''; } }
  yield s + '</tv>';
}
(async () => {
  let epgHits = 0;
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action');
    if (u.pathname === '/player_api.php') return r.end(!a ? '{"user_info":{"auth":1},"server_info":{}}' : a === 'get_live_categories' ? cats(200, 'PL| Grupa') : a === 'get_live_streams' ? live : a === 'get_vod_categories' ? cats(60, 'PL| Filmy') : a === 'get_vod_streams' ? movies : a === 'get_series_categories' ? cats(40, 'PL| Seriale') : a === 'get_series' ? series : '{}');
    if (u.pathname === '/xmltv.php') { epgHits++; for (const s of guide()) if (!r.write(s)) await new Promise((ok) => r.once('drain', ok)); return r.end(); }
    try { const p = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(await fs.readFile(p)); } catch (e) { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const at = 'http://localhost:' + srv.address().port, br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] }), errors = [];
  const ctx = await br.newContext({ viewport: { width: 960, height: 540 }, locale: 'pl-PL' }), p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  await p.addInitScript((u) => {
    localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-iptv-welcomed', 'true'); localStorage.setItem('paker-iptv-freeEpgAsked', 'true');
    if (!localStorage.getItem('paker-iptv-lists')) localStorage.setItem('paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'T', type: 'xt', server: u, user: 'u', pass: 'p', fmt: 'ts', on: true }]));
    window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
  }, at);
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const rows = () => p.waitForFunction(() => document.querySelectorAll('#rows .cn').length > 4, null, { timeout: 240000 });
  const epgOk = () => p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('paker-iptv-epgMeta') || '{}'); return m.count > 1000 && document.querySelectorAll('#rows .pg[data-k]').length > 4; }, null, { timeout: 400000 });
  const longs = () => p.evaluate(() => { const l = window.__long; window.__long = []; return { max: Math.max(0, ...l), sum: l.reduce((a, b) => a + b, 0) }; });
  const mem = async () => { await cdp.send('HeapProfiler.collectGarbage'); return p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576)); };
  const R = {}; let t = Date.now();
  await p.goto(at + '/'); await rows(); R.pierwszePobranie = Date.now() - t; await epgOk(); R.zPrzewodnikiem = Date.now() - t; R.zaciecia1 = await longs();
  const hits = epgHits; t = Date.now(); await p.reload(); await rows(); R.start = Date.now() - t; await p.waitForTimeout(9000); R.zaciecia2 = await longs(); R.przewodnikPonownie = epgHits - hits; R.pamiecStart = await mem();
  const press = async (k, n) => { const s = Date.now(); for (let i = 0; i < n; i++) await p.keyboard.press(k); await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => ok()))); return Math.round((Date.now() - s) / n); };
  await p.evaluate(() => document.querySelector('#rows .row').scrollIntoView()); R.klawiszKanaly = await press('ArrowDown', 40); await longs();
  t = Date.now(); await p.click('[data-nav=movies]'); await p.waitForFunction(() => document.querySelectorAll('#vgrid .vc').length > 20, null, { timeout: 60000 }); R.otwarcieFilmow = Date.now() - t; await p.waitForTimeout(6000);
  assert.match(await p.textContent('#vtitle'), /60000$/); await p.keyboard.press('ArrowRight'); R.klawiszFilmy = await press('ArrowRight', 30); R.klawiszWDol = await press('ArrowDown', 30); R.pamiecFilmy = await mem();
  // ostatni kanał startuje przed wczytaniem listy, a w tym czasie nie widać „Brak kanałów”
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('paker-iptv-settings') || '{}'); s.lastOnStart = true; localStorage.setItem('paker-iptv-settings', JSON.stringify(s)); });
  await p.click('[data-nav=live]'); await p.locator('#rows .row .ch').nth(2).click(); const id = await p.evaluate(() => JSON.parse(localStorage.getItem('paker-iptv-last')));
  await p.addInitScript(() => { window.__see = 0; const f = () => { const o = document.querySelector('#vid'), e = document.querySelector('#empty'); if (o && o.getAttribute('src') && window.__play == null) window.__play = document.querySelectorAll('#rows .cn').length; if (e && /Brak kana/.test(e.textContent)) window.__see++; }; new MutationObserver(f).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'src'] }); });
  await p.reload(); await rows(); await p.waitForTimeout(1500); const q = await p.evaluate(() => [window.__play, window.__see, document.documentElement.classList.contains('fsmode'), JSON.parse(localStorage.getItem('paker-iptv-last'))]); assert.deepEqual(q, [0, 0, false, id]); // na komputerze gra w podglądzie, nie na całym ekranie
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); if (await p.evaluate(() => document.documentElement.classList.contains('fsmode'))) await p.keyboard.press('Escape'); await p.locator('#rows .row.playing').waitFor({ timeout: 10000 });
  // drugie wejście w filmy po włączeniu programu: kategorie i plakaty z zapamiętanego ekranu
  t = Date.now(); await p.click('[data-nav=movies]'); await p.waitForFunction(() => document.querySelectorAll('#vgrid .vc').length > 20 && document.querySelectorAll('#vclist .gi').length > 60, null, { timeout: 60000 }); R.filmyDrugiRaz = Date.now() - t;
  console.log(JSON.stringify(R)); assert.deepEqual(errors, []);
  if (check) { assert.equal(R.przewodnikPonownie, 0, 'przewodnik pobrany drugi raz tuż po starcie'); assert.ok(R.klawiszFilmy < 150 && R.klawiszWDol < 250 && R.klawiszKanaly < 150, 'wolna reakcja na pilota'); assert.ok(R.zaciecia1.max < 6000, 'zacięcie przy pobieraniu'); assert.ok(R.filmyDrugiRaz < 1500, 'filmy otwierają się wolno'); }
  await br.close(); srv.close(); console.log('PASS duża lista');
})().catch((e) => { console.error(e); process.exit(1); });

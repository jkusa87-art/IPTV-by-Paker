// Szybki ekran telewizora od strony interfejsu: co strona wysyła programowi i jak wykonuje jego polecenia. Sam ekran sprawdza TvScreenTest na Androidzie.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const f = (t) => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', b = Math.floor(Date.now() / 1800000) * 1800000 - 1800000, cat = ['PL| OGÓLNE', 'PL| FILMOWE', 'PL| DOROŚLI'];
const live = Array.from({ length: 30 }, (_, i) => ({ num: i + 1, name: i ? 'PL| Kanał ' + i : '##### PL #####', stream_id: i, category_id: String(i % 3), epg_channel_id: 'k' + i, stream_icon: 'http://l.invalid/' + i + '.png' }));
const guide = '<tv>' + live.map((c, i) => (i ? `<channel id="k${i}"><display-name>K</display-name></channel>` + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<programme start="${f(b + k * 3600000)}" stop="${f(b + (k + 1) * 3600000)}" channel="k${i}"><title>P${i}/${k}</title><desc>Opis ${i}/${k}</desc></programme>`).join('') : '')).join('') + '</tv>';
(async () => {
  const srv = http.createServer(async (q, r) => {
    let u = new URL(q.url, 'http://x'), pre = ''; if (u.pathname === '/proxy') { if (u.searchParams.has('ping')) return r.end('ok'); if (u.searchParams.has('img')) return r.end(); u = new URL(u.searchParams.get('u')); pre = '200'; } const a = u.searchParams.get('action'), J = (x) => r.end(pre + JSON.stringify(x));
    if (u.pathname === '/player_api.php') return !a ? J({ user_info: { auth: 1 } }) : a === 'get_live_categories' ? J(cat.map((n, i) => ({ category_id: String(i), category_name: n }))) : a === 'get_live_streams' ? J(live) : J([]);
    if (u.pathname === '/xmltv.php') return r.end(pre + guide);
    try { const p = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(await fs.readFile(p)); } catch (e) { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const at = 'http://localhost:' + srv.address().port, br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const p = await (await br.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2, locale: 'pl-PL' })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  await p.addInitScript((u) => {
    for (const [k, v] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-welcomed', 'true'], ['paker-iptv-freeEpgAsked', 'true']]) localStorage.setItem(k, v);
    if (!localStorage.getItem('paker-iptv-lists')) { localStorage.setItem('paker-iptv-settings', '{"lastOnStart":false}'); localStorage.setItem('paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'T', type: 'xt', server: u, user: 'u', pass: 'p', on: true }])); }
    window.N = {}; window.EP = []; window.CALLS = []; const c = (n) => (...a) => { window.CALLS.push([n, ...a]); };
    window.PakerAndroid = { version: () => '9.9.9', isTv: () => true, openUrl() {}, setRect() {}, exit() {}, play: c('play'), stop: c('stop'), fullScreen: c('full'), remember: c('remember'), replay: c('replay'), playing: () => window.sessionStorage.getItem('gra') || '', natData: (k, j) => { const o = JSON.parse(j); if (k === 'ep0') window.EP = []; if (k === 'ep') window.EP.push(...o); window.N[k] = o; } };
  }, at);
  const N = (k) => p.evaluate((x) => window.N[x], k), nat = async (o) => { const r = await p.evaluate((x) => IPTV.nat(x), o); await p.waitForTimeout(80); return r; }, calls = (n) => p.evaluate((x) => window.CALLS.filter((c) => c[0] === x), n);
  await p.goto(at); await p.waitForFunction(() => window.N.ep1 && window.EP.length > 20 && window.N.list, null, { timeout: 30000 }); await p.waitForTimeout(300);
  const l = await N('list'); assert.equal(l.ch.length, 30); assert.equal(l.ch.find((c) => c[1].startsWith('#'))[3] & 4, 4); assert.deepEqual(l.gr.map((g) => g[1]), ['Ulubione', 'Wszystkie kanały', ...cat]); assert.ok(l.look.acc && l.look.t.none);
  const base = (await N('ep0')).base, ep = await p.evaluate(() => window.EP.find((x) => x[0].includes('L1:1'))); assert.equal(ep[1][2], 'P1/0'); assert.equal((base + ep[1][0]) * 60000, b);
  let pl = await N('place'); assert.ok(pl.on && pl.g[2] > 100 && pl.e[2] > 500 && pl.i[2] > 100, JSON.stringify(pl)); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#epg')).visibility), 'hidden'); assert.equal(await p.locator('#rows .row').count(), 0);
  // pilot w programie: wybór grupy i kanału, OK gra, drugie OK pełny ekran
  await nat({ do: 'group', g: 'L1|PL| FILMOWE' }); assert.equal((await N('state')).group, 'L1|PL| FILMOWE'); await nat({ do: 'row', g: 'L1|PL| FILMOWE', c: 'L1:4', i: 1 }); assert.equal(await nat({ do: 'desc', c: 'L1:4', s: b + 3600000 }), 'Opis 4/1');
  await nat({ do: 'ok', g: 'L1|PL| FILMOWE', c: 'L1:4', i: 1 }); assert.match((await calls('play'))[0][1], /\/4\.ts$/); assert.equal((await N('state')).play, 'L1:4'); assert.equal((await calls('remember')).pop()[1], ''); // ustawienie wyłączone: nic nie włączy się samo
  await nat({ do: 'ok', g: 'L1|PL| FILMOWE', c: 'L1:4', i: 1 }); assert.equal((await N('place')).on, false); assert.deepEqual((await calls('full')).pop(), ['full', true]);
  await p.evaluate(() => IPTV.key('back')); await p.evaluate(() => IPTV.key('back')); await p.waitForTimeout(200); pl = await N('place'); assert.ok(pl.on && pl.focus); assert.equal((await N('state')).sel, 'L1:4'); assert.equal((await N('state')).zone, 'rows');
  // menu kanału zabiera pilota, po ulubionych wraca, a gwiazdka trafia na listę
  await nat({ do: 'menu', g: 'L1|PL| FILMOWE', c: 'L1:4', i: 1 }); assert.equal((await N('place')).focus, false); await p.locator('#dlg .mi').first().click(); await p.waitForTimeout(200); assert.equal((await N('place')).focus, true); assert.equal((await N('list')).ch.find((c) => c[0] === 'L1:4')[3] & 1, 1);
  await nat({ do: 'rail' }); assert.equal((await N('place')).focus, false); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150); assert.equal((await N('place')).focus, true); assert.equal((await N('state')).zone, 'groups');
  // zablokowana grupa: bez listy kanałów, dopóki nie padnie PIN
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('paker-iptv-settings')); let h = 0x811c9dc5; for (const c of 'paker-iptv|1234') { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); } s.pin = (h >>> 0).toString(36); s.pinOn = true; localStorage.setItem('paker-iptv-settings', JSON.stringify(s)); localStorage.setItem('paker-iptv-locked', '["L1|PL| DOROŚLI"]'); });
  await p.reload(); await p.waitForFunction(() => window.N.list); await p.waitForTimeout(400); let g = (await N('list')).gr.find((x) => /DOROŚLI/.test(x[1])); assert.deepEqual([g[2], g[4].length], [2, 0]);
  await nat({ do: 'lock', g: g[0] }); await p.fill('#pIn', '1234'); await p.locator('#dlg [data-a=ok]').click(); await p.waitForTimeout(400); g = (await N('list')).gr.find((x) => /DOROŚLI/.test(x[1])); assert.equal(g[4].length, 10); assert.equal((await N('state')).group, g[0]); assert.equal((await N('place')).focus, true);
  // kanał włączony przez program przed stroną: strona go przejmuje, a nie włącza drugi raz
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('paker-iptv-settings')); s.lastOnStart = true; localStorage.setItem('paker-iptv-settings', JSON.stringify(s)); sessionStorage.setItem('gra', 'L1:4'); localStorage.setItem('paker-iptv-lastCh', localStorage.getItem('paker-iptv-lastCh')); localStorage.setItem('paker-iptv-last', '"L1:4"'); });
  await p.reload(); await p.waitForFunction(() => window.N.list); await p.waitForTimeout(400); assert.deepEqual([(await calls('play')).length, (await calls('replay')).length, (await calls('stop')).length], [0, 1, 0]); assert.equal((await N('state')).play, 'L1:4');
  // wyłączenie w ustawieniach przywraca listę rysowaną przez stronę
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('paker-iptv-settings')); s.fastTv = false; s.lastOnStart = false; localStorage.setItem('paker-iptv-settings', JSON.stringify(s)); sessionStorage.clear(); }); await p.reload(); await p.locator('#rows .row').first().waitFor(); assert.equal(await p.evaluate(() => Object.keys(window.N).length), 0);
  assert.deepEqual(errors, []); await br.close(); srv.close(); console.log('PASS szybki ekran telewizora: dane i polecenia');
})().catch((e) => { console.error(e); process.exit(1); });

// Dopasowanie przewodnika: grupy bez kraju, kanały innych krajów, urwany i błędny plik dostawcy, krótki program z Xtream, ukryte grupy.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), zlib = require('node:zlib'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const f = (t) => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', b = Date.now() - 1800000;
const guide = (l) => '<tv>' + l.map(([id, n]) => `<channel id="${id}"><display-name>${n}</display-name></channel>`).join('') + l.map(([id, n, t]) => `<programme start="${f(b)}" stop="${f(b + 7200000)}" channel="${id}"><title>${t}</title></programme>`).join('') + '</tv>';
const prov = guide([['Discovery.de', 'Discovery Channel', 'Auf Deutsch'], ['Discovery.pl', 'Discovery Channel HD', 'Rekiny'], ['A&amp;E.us', 'AE', 'Seria US'], ['Kuchnia.pl', 'CANAL+ Kuchnia', 'Gotowanie']]);
const S = [['PL| DISCOVERY FHD', '', 1], ['US| Inny A', 'A&E.us', 2], ['TVN24', '', 3], ['PL| KUCHNIA+ HD', '', 4], ['PL| Lokalna', '', 1]], cat = { 1: 'PL| OGÓLNE', 2: 'US| MIX', 3: 'NEWS', 4: 'PL| OGÓLNE' };
let mode = 'ok';
/* TVP 2: dostawca ma tylko wieczór, TVP 3: same zaślepki, a darmowe źródło – cały dzień. Logo TVP 1 HD nie działa, więc bierzemy je z TVP 1 FHD; TVP 2 ma je tylko w przewodniku. */
const H = 3600000, row = (id, from, to, t) => `<programme start="${f(Date.now() + from * H)}" stop="${f(Date.now() + to * H)}" channel="${id}"><title>${t}</title></programme>`, chan = (id, n, ic) => `<channel id="${id}"><display-name>${n}</display-name>${ic ? `<icon src="${ic}"/>` : ''}</channel>`;
const half = '<tv>' + chan('TVP2.pl', 'TVP 2') + chan('TVP3.pl', 'TVP 3') + row('TVP2.pl', 6, 8, 'Wieczorny film') + row('TVP3.pl', -1, 12, 'Brak informacji') + '</tv>';
const whole = '<tv>' + chan('t2', 'TVP 2', 'https://logo.invalid/tvp2.png') + chan('t3', 'TVP3') + [-1, 1, 3, 5, 7].map((h) => row('t2', h, h + 2, 'Dwójka ' + (h + 1)) + row('t3', h, h + 2, 'Trójka ' + (h + 1))).join('') + '</tv>';
async function gaps(br, at) {
  const p = await (await br.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL' })).newPage(), PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await p.route((u) => u.hostname !== 'localhost', (r) => { const u = new URL(r.request().url()); if (u.hostname === 'epg.ovh') return r.fulfill({ body: zlib.gzipSync(whole), headers: { 'access-control-allow-origin': '*' } }); if (/dobre|tvp2/.test(u.href)) return r.fulfill({ body: PNG, contentType: 'image/png' }); return r.abort(); });
  await p.addInitScript((u) => { localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-iptv-welcomed', 'true'); localStorage.setItem('paker-iptv-freeEpgAsked', 'true'); if (!localStorage.getItem('paker-iptv-lists')) { localStorage.setItem('paker-iptv-settings', JSON.stringify({ epgFree: true, lastOnStart: false })); localStorage.setItem('paker-iptv-lists', JSON.stringify([{ id: 'L2', name: 'T', type: 'm3u', url: u + '/tvp.m3u', on: true }])); } }, at);
  await p.goto(at + '/'); await p.waitForFunction(() => { const t = (document.querySelector('#rows') || {}).innerText || ''; return t.includes('Dwójka 0') && t.includes('Trójka 0'); }, null, { timeout: 15000 }); assert.ok(!(await p.locator('#rows .row', { hasText: 'TVP 3' }).innerText()).includes('Brak informacji'));
  const logo = (n) => p.locator('#rows .row', { hasText: n }).first().locator('img.cl').getAttribute('data-logo'); await p.waitForTimeout(500);
  assert.match(await logo('TVP 1 HD'), /dobre/); assert.match(await logo('TVP 2 HD'), /tvp2/); await p.context().close();
}
(async () => {
  const at0 = () => 'http://localhost:' + srv.address().port, srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action'), j = (x) => r.end(JSON.stringify(x));
    if (u.pathname === '/player_api.php') return !a ? j({ user_info: { auth: 1 } }) : a === 'get_live_categories' ? j([1, 2, 3].map((i) => ({ category_id: i, category_name: cat[i] }))) : a === 'get_live_streams' ? j(S.map(([n, e, c], i) => ({ name: n, epg_channel_id: e, category_id: c === 4 ? 1 : c, stream_id: i + 1 })))
      : a === 'get_short_epg' ? j({ epg_listings: u.searchParams.get('stream_id') === '5' ? [{ title: Buffer.from('Żywiec dziś').toString('base64'), description: '', start_timestamp: b / 1000 | 0, stop_timestamp: b / 1000 + 7200 | 0 }] : [] }) : j([]);
    if (u.pathname === '/tvp.m3u') return r.end('#EXTM3U url-tvg="' + at0() + '/half.xml"\n' + [['PL| TVP 1 HD', 'https://logo.invalid/zle.png'], ['PL| TVP 1 FHD', 'https://logo.invalid/dobre.png'], ['PL| TVP 2 HD', ''], ['PL| TVP 3', '']].map(([n, l], i) => `#EXTINF:-1 group-title="PL| OGÓLNE" tvg-logo="${l}",${n}\nhttps://x.invalid/${i}.ts\n`).join(''));
    if (u.pathname === '/half.xml') return r.end(half);
    if (u.pathname === '/xmltv.php') { if (mode === 'blad') { r.statusCode = 503; return r.end(); } if (mode === 'urwany') { r.setHeader('content-length', 99999); r.write(prov.slice(0, prov.indexOf('Gotowanie'))); return setTimeout(() => r.destroy(), 300); } return r.end(prov); }
    try { const p = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(await fs.readFile(p)); } catch (e) { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const at = 'http://localhost:' + srv.address().port, br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const p = await (await br.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL' })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => u.hostname !== 'localhost', (r) => (new URL(r.request().url()).hostname === 'epg.ovh' ? r.fulfill({ body: zlib.gzipSync(guide([['t', 'TVN 24', 'Fakty']])), headers: { 'access-control-allow-origin': '*' } }) : r.abort()));
  await p.addInitScript((u) => { localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-iptv-welcomed', 'true'); localStorage.setItem('paker-iptv-freeEpgAsked', 'true'); if (!localStorage.getItem('paker-iptv-lists')) { localStorage.setItem('paker-iptv-settings', JSON.stringify({ epgFree: true, lastOnStart: false })); localStorage.setItem('paker-iptv-group', '"@all"'); localStorage.setItem('paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'T', type: 'xt', server: u, user: 'u', pass: 'p', on: true }])); } }, at);
  const rows = () => p.locator('#rows').innerText(), see = async (...x) => { for (const t of x) await p.waitForFunction((v) => document.querySelector('#rows').innerText.includes(v), t, { timeout: 15000 }).catch(async () => assert.fail(mode + ': brak „' + t + '” w:\n' + await rows())); };
  await p.goto(at + '/'); await see('Rekiny', 'Seria US', 'Fakty', 'Gotowanie', 'Żywiec dziś'); assert.ok(!(await rows()).includes('Auf Deutsch'));
  const again = async (m) => { mode = m; const old = await p.evaluate(() => JSON.parse(localStorage.getItem('paker-iptv-epgMeta')).at); await p.click('[data-nav=settings]'); await p.locator('#pBody .pi.f', { hasText: 'Przewodnik TV' }).first().click(); await p.locator('#pBody .pi.f', { hasText: 'Aktualizuj przewodnik TV' }).first().click(); await p.waitForFunction((o) => JSON.parse(localStorage.getItem('paker-iptv-epgMeta')).at > o, old, { timeout: 30000 }); await p.waitForTimeout(400); const t = await p.locator('#pBody').innerText(); await p.click('#pClose'); return t; };
  assert.match(await again('blad'), /HTTP 503/); await see('Rekiny', 'Seria US', 'Fakty', 'Gotowanie'); // serwer dostawcy nie działa: zostaje poprzedni program
  await again('urwany'); await see('Rekiny', 'Seria US', 'Fakty', 'Gotowanie');
  await p.reload(); await see('Rekiny', 'Fakty', 'Gotowanie');
  await gaps(br, at);
  // program z innego kraju ustępuje własnemu, a zostaje, gdy własnego nie ma
  const far = await p.evaluate(() => { const t = Date.now(), a = (n) => [[t - 1e6, t + 3e7, n, '']], E = { 'HBO3.bg': a('Спешни случаи'), 'HBO3.pl': a('The Pitt'), 'x9': a('Спешни случаи'), 'HBO2.hr': a('Eleonora Velika') }, C = window.PakerIPTV, n = (x) => ({ '~PL|hbo3': 'HBO3.pl' })[x], g = (k) => E[k], f = (name, tvg) => C.epgFind({ name, tvg, group: 'PL| FILMOWE' }, g, n, true, 'PL', t); return [f('PL| HBO 3 HD', 'HBO3.bg'), f('PL| HBO 3 HD', 'x9'), f('PL| HBO 2 HD', 'HBO2.hr'), f('PL| HBO 3 FHD', 'HBO3.pl'), C.epgFind({ name: 'BG| HBO 3', tvg: 'HBO3.bg', group: 'BG| FILM' }, g, n, true, 'PL', t)]; });
  assert.deepEqual(far, ['HBO3.pl', 'HBO3.pl', 'HBO2.hr', 'HBO3.pl', 'HBO3.bg']);
  assert.deepEqual(errors, []); await br.close(); srv.close(); console.log('PASS dopasowanie przewodnika');
})().catch((e) => { console.error(e); process.exit(1); });

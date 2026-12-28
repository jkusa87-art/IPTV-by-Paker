// 2.9.0: lista dodana telefonem, własne kategorie, zakładki wyników szukania i karta listy.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }, shot = process.env.SHOTS;
const m3u = (n) => '#EXTM3U\n' + ['Sport', 'News'].map((g) => [1, 2, 3].map((i) => `#EXTINF:-1 group-title="${g}",${n} ${g} ${i}\nhttp://s.invalid/${n}/${g}${i}\n`).join('')).join('') + `#EXTINF:-1 group-title="Filmy",Sport film ${n} (2020)\nhttp://s.invalid/movie/${n}.mkv\n#EXTINF:-1 group-title="Seriale",Sport serial ${n} S01E01\nhttp://s.invalid/series/${n}.mkv\n`;
(async () => {
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), p0 = u.pathname, t = u.searchParams.get('u') || ''; r.setHeader('access-control-allow-origin', '*');
    if (p0 === '/proxy') { if (u.searchParams.get('ping')) return r.end('ok'); const m = /lista-(\w)/.exec(t); return r.end(m ? '200' + m3u(m[1]) : '404'); }
    if (/^\/lista-/.test(p0)) return r.end(m3u(p0.slice(7, 8)));
    try { const p = path.join(root, p0 === '/' ? 'index.html' : p0); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(await fs.readFile(p)); } catch (e) { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const at = 'http://localhost:' + srv.address().port, br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const open = async (tv, size) => {
    const ctx = await br.newContext({ viewport: size, locale: 'pl-PL' }), p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    await p.addInitScript((tv) => {
      for (const [k, v] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-welcomed', 'true'], ['paker-iptv-freeEpgAsked', 'true']]) localStorage.setItem(k, v);
      if (tv) { const f = { isTv: () => true, version: () => '2.9.0', phoneStart: (h) => { window.__html = h; return 'http://192.168.1.20:40123/abcdefghjkmn'; }, phoneStop: () => { window.__stop = (window.__stop || 0) + 1; } }; window.PakerAndroid = new Proxy(f, { get: (t, k) => t[k] || (['natData', 'playing', 'lastExit'].includes(k) ? undefined : () => '') }); }
    }, tv); await p.goto(at + '/'); await p.waitForTimeout(500); return p;
  };
  const snap = (p, n) => (shot ? p.screenshot({ path: path.join(shot, n + '.png') }) : null), store = (p, k) => p.evaluate((k) => JSON.parse(localStorage.getItem('paker-iptv-' + k)), k);
  /* telewizor: kod QR, telefon wysyła adres http, a lista dodaje się sama */
  const tv = await open(true, { width: 960, height: 540 }); await tv.locator('#emptyAdd').click(); await tv.locator('#lPhone').waitFor(); await tv.waitForTimeout(100); assert.equal(await tv.evaluate(() => document.activeElement.id), 'lPhone'); await snap(tv, 'tv-dodaj');
  await tv.locator('#lPhone').click(); await tv.locator('svg.qr').waitFor(); await snap(tv, 'tv-kod');
  const ph = await (await br.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true })).newPage(); let sent = ''; ph.on('pageerror', (e) => errors.push('telefon: ' + e.message)); const html = await tv.evaluate(() => window.__html);
  await ph.route('http://192.168.1.20:40123/**', (r) => { if (r.request().method() === 'POST') { sent = r.request().postData(); return r.fulfill({ body: 'ok' }); } return r.fulfill({ contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'" }, body: html }); });
  await ph.goto('http://192.168.1.20:40123/abcdefghjkmn'); await ph.click('#b'); assert.ok(await ph.isVisible('#server')); await ph.click('#a'); await ph.fill('#url', 'http://dostawca.invalid/lista-A.m3u'); await ph.fill('#name', 'Z telefonu <b>'); await snap(ph, 'telefon'); await ph.click('#go'); await ph.waitForFunction(() => /telewizor/i.test(document.querySelector('#m').textContent));
  await tv.evaluate((j) => window.pakerPhone(j), sent); await tv.waitForFunction(() => { const l = JSON.parse(localStorage.getItem('paker-iptv-lists') || '[]')[0]; return l && l.at; }, null, { timeout: 20000 });
  { const l = (await store(tv, 'lists'))[0]; assert.deepEqual([l.name, l.url, l.count, l.vod, l.series], ['Z telefonu <b>', 'http://dostawca.invalid/lista-A.m3u', 6, 1, 1]); assert.equal(await tv.evaluate(() => window.__stop), 1); assert.equal(await tv.evaluate(() => window.pakerPhone), null); }
  /* komputer: dwie listy, własna kategoria z obu */
  const p = await open(false, { width: 1200, height: 760 });
  const add = async (x) => { await p.waitForTimeout(120); await p.fill('#lName', 'Lista ' + x); await p.fill('#lUrl', at + '/lista-' + x + '.m3u'); await p.click('#dlg [data-a=ok]'); await p.click('#dlg [data-a=ok]'); await p.waitForFunction((n) => { const l = JSON.parse(localStorage.getItem('paker-iptv-lists') || '[]'); return l.length === n && l[n - 1].at; }, x === 'A' ? 1 : 2, { timeout: 8000 }).catch(async (e) => { await snap(p, 'blad'); throw e; }); };
  const item = (t) => p.locator('#pBody .pi.f', { hasText: t }).first();
  await p.click('#emptyAdd'); await add('A'); await p.click('[data-nav=settings]'); await item('Listy kanałów').click(); await item('Dodaj listę').click(); await add('B'); await p.waitForTimeout(300); await snap(p, 'karty');
  assert.match(await p.locator('.lcard').first().innerText(), /Lista A[\s\S]*M3U[\s\S]*Kanałów: 6 · filmy: 1 · seriale: 1[\s\S]*Zaktualizowano/);
  await p.click('#pBack'); await item('Własne kategorie').click(); await item('Nowa kategoria').click(); await p.fill('#pIn', 'Mój sport'); await p.click('#dlg [data-a=ok]');
  for (const n of [0, 1]) { await p.locator('#pBody .pi.f', { hasText: 'Sport' }).nth(n).click(); if (n) await p.locator('#pBody .pi.f', { hasText: 'B Sport 2' }).click(); else await item('Cała grupa').click(); await snap(p, 'wybor' + n); await p.click('#pBack'); }
  await p.click('#pBack'); assert.match(await p.locator('#pBody').innerText(), /Kanałów: 4/); await snap(p, 'kategoria'); await p.click('#pClose');
  await p.locator('#glist .gi', { hasText: 'Mój sport' }).click(); await p.waitForTimeout(200); await snap(p, 'grupy'); assert.deepEqual((await p.locator('#rows .cn').allInnerTexts()).map((x) => x.trim()), ['A Sport 1', 'A Sport 2', 'A Sport 3', 'B Sport 2']);
  await p.locator('#rows .row').nth(0).click({ button: 'right' }); await p.locator('.mi', { hasText: 'Usuń z tej kategorii' }).click(); await p.waitForTimeout(200); assert.equal(await p.locator('#rows .cn').count(), 3);
  await p.reload(); await p.locator('#glist .gi', { hasText: 'Mój sport' }).waitFor(); assert.match(await p.locator('#glist .gi', { hasText: 'Mój sport' }).innerText(), /3/);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('paker-iptv-settings') || '{}'); s.catsOnly = true; localStorage.setItem('paker-iptv-settings', JSON.stringify(s)); }); await p.reload(); await p.locator('#glist .gi', { hasText: 'Mój sport' }).waitFor(); assert.equal(await p.locator('#glist .gi', { hasText: 'News' }).count(), 0);
  /* szukanie: liczby w zakładkach */
  await p.click('[data-nav=search]'); await p.fill('#sIn', 'sport'); await p.waitForFunction(() => /Filmy\s*2/.test(document.querySelector('#sFil').innerText)); await snap(p, 'szukaj'); assert.match((await p.locator('#sFil').innerText()).replace(/\s+/g, ' '), /Wszystko 10 Filmy 2 Seriale 2 TV na żywo 6/);
  await p.locator('#sFil [data-k=series]').click(); assert.equal(await p.locator('#sRes .mi').count(), 2); assert.equal(await p.evaluate(() => document.activeElement.dataset.k), 'series'); await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => !!document.activeElement.closest('#sRes')), true); await p.keyboard.press('ArrowUp'); assert.equal(await p.evaluate(() => document.activeElement.dataset.k), 'series');
  assert.deepEqual(errors, []); await br.close(); srv.close(); console.log('PASS telefon, kategorie, szukanie, karty');
})().catch((e) => { console.error(e); process.exit(1); });

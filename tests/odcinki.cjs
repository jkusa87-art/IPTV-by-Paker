// Następny odcinek, „Teraz w TV” i pad od konsoli w prawdziwym Chromium. SHOT=folder zapisuje zrzuty.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp' };
const CH = [['PL| OGÓLNE', 'TVP 1', 'a', 'Mecz: Polska – Czechy', 'Sport'], ['PL| OGÓLNE', 'TVP 1 HD', 'a', '', ''], ['PL| FILMOWE', 'Kino Polska', 'b', 'Rejs', ''], ['PL| OGÓLNE', 'Polsat', 'c', 'Ranczo', 'serial komediowy'], ['PL| INFORMACYJNE', 'TVN24', 'd', 'Fakty po Faktach', ''], ['PL| DLA DZIECI', 'MiniMini', 'e', 'Reksio', ''], ['PL| OGÓLNE', 'Bez programu', 'z', '', '']];
const ser = (n) => `#EXTINF:-1 group-title="PL| SERIALE",Kapitan ${n}\nhttps://x.invalid/series/${encodeURIComponent(n)}.mp4\n`;
const m3u = (at) => `#EXTM3U url-tvg="${at}guide.xml"\n` + CH.map((c) => `#EXTINF:-1 tvg-id="${c[2]}" group-title="${c[0]}",${c[1]}\nhttps://x.invalid/${c[2]}${c[1].length}.ts\n`).join('') + ser('S01E01') + ser('S01E02') + ser('S02E01');
const f = (t) => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
const guide = () => '<tv>' + CH.filter((c) => c[3]).map((c) => `<channel id="${c[2]}"><display-name>${c[1]}</display-name></channel>`).join('') + CH.filter((c) => c[3]).map((c) => `<programme start="${f(Date.now() - 1800000)}" stop="${f(Date.now() + 1800000)}" channel="${c[2]}"><title>${c[3]}</title>${c[4] ? `<category lang="pl">${c[4]}</category>` : ''}</programme>`).join('') + '</tv>';
(async () => {
  let at = '';
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), real = u.pathname === '/proxy' ? new URL(u.searchParams.get('u') || u.searchParams.get('url') || at).pathname : u.pathname;
    if (real === '/lista.m3u') { r.setHeader('content-type', 'text/plain'); return r.end(m3u(at)); } if (real === '/guide.xml') { r.setHeader('content-type', 'text/xml'); return r.end(guide()); }
    try { const p = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(await fs.readFile(p)); } catch (e) { r.statusCode = 404; r.end(); }
  }); await new Promise((ok) => srv.listen(0, ok)); at = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  for (const [w, h, lang] of [[1280, 720, 'pl'], [390, 800, 'pl']]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, locale: 'pl-PL' }), p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    await p.addInitScript(([u, l]) => {
      const s = (k, v) => localStorage.setItem('paker-iptv-' + k, JSON.stringify(v)); s('lang', l); s('welcomed', true); s('freeEpgAsked', true); if (!localStorage.getItem('paker-iptv-lists')) s('lists', [{ id: 'l1', type: 'm3u', name: 'Test', url: u + 'lista.m3u', on: true }]); s('needUpdate', true);
      window.PADS = []; navigator.getGamepads = () => window.PADS;
      /* film udawany: długość i miejsce ustawia test */
      window.FILM = { t: 0, d: 1200 }; const V = HTMLMediaElement.prototype; Object.defineProperty(V, 'currentTime', { get: () => window.FILM.t, set: (x) => { window.FILM.t = x; } }); Object.defineProperty(V, 'duration', { get: () => window.FILM.d }); Object.defineProperty(V, 'paused', { get: () => false }); V.play = () => Promise.resolve();
    }, [at, lang]);
    const shot = (n) => process.env.SHOT ? p.screenshot({ path: `${process.env.SHOT}/${w}-${n}.png` }) : 0;
    await p.goto(at); await p.waitForFunction(() => document.querySelectorAll('#glist .gn').length > 3, null, { timeout: 15000 });
    await p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('paker-iptv-epgMeta') || '{}'); return m.count >= 5; }, null, { timeout: 15000 }); await p.waitForTimeout(500);
    /* Teraz w TV: rodzaj z przewodnika, a bez niego z grupy; ten sam kanał w dwóch jakościach raz */
    await p.click('[data-nav=now]'); await p.waitForSelector('#nRes [data-i]'); const titles = async () => (await p.locator('#nRes .mi>span:last-child>b').allInnerTexts()).sort().join('|');
    assert.equal(await titles(), 'Fakty po Faktach|Mecz: Polska – Czechy|Ranczo|Rejs|Reksio'); await shot('teraz');
    for (const [k, t] of [['m', 'Rejs'], ['s', 'Mecz: Polska – Czechy'], ['e', 'Ranczo'], ['n', 'Fakty po Faktach'], ['k', 'Reksio']]) { await p.click(`#nFil [data-k=${k}]`); assert.equal(await titles(), t); }
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); assert.ok(await p.evaluate(() => document.documentElement.classList.contains('fsmode') && /MiniMini/.test(document.querySelector('#osd').textContent))); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    /* następny odcinek */
    const sub = () => p.evaluate(() => (document.querySelector('#osd .ot') || {}).textContent || ''), next = () => p.locator('#next').isVisible(), film = (t) => p.evaluate((x) => { window.FILM.t = x; }, t), full = () => p.evaluate(() => document.documentElement.classList.contains('fsmode'));
    const open = async (n) => { await p.click('[data-nav=series]'); await p.click('#vgrid .vc'); await p.waitForSelector('#dlg [data-a=e0]'); await p.click(`#dlg [data-a=e${n}]`); await p.waitForTimeout(200); };
    await film(10); await open(0); assert.match(await sub(), /Sezon 1, odcinek 1/); await p.waitForTimeout(1300); assert.equal(await next(), false);
    await film(1180); await p.waitForSelector('#next:not([hidden])'); assert.match(await p.locator('#next').innerText(), /Następny odcinek za \d+ s[\s\S]*Sezon 1, odcinek 2/); await shot('nastepny');
    await film(5); await p.waitForTimeout(1200); assert.equal(await next(), false, 'cofnięcie filmu chowa okienko'); await film(1180); await p.waitForSelector('#next:not([hidden])');
    await p.keyboard.press('Enter'); assert.match(await sub(), /Sezon 1, odcinek 2/); assert.equal(await next(), false); assert.ok(await full());
    await film(1199); await p.evaluate(() => document.querySelector('#vid').dispatchEvent(new Event('ended'))); assert.match(await sub(), /Sezon 2, odcinek 1/, 'po końcu sezonu następny sezon');
    await film(1199); await p.waitForTimeout(1200); assert.equal(await next(), false, 'po ostatnim odcinku nie ma okienka'); await p.evaluate(() => document.querySelector('#vid').dispatchEvent(new Event('ended'))); assert.equal(await full(), false);
    /* Zamknij = odcinek kończy się jak dawniej; urwany w połowie też nie przeskakuje */
    await film(5); await open(0); await film(1180); await p.waitForSelector('#next:not([hidden])'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Enter'); assert.equal(await next(), false); await p.waitForTimeout(1200); assert.equal(await next(), false); await p.evaluate(() => document.querySelector('#vid').dispatchEvent(new Event('ended'))); assert.equal(await full(), false);
    await film(5); await open(0); await film(600); await p.evaluate(() => document.querySelector('#vid').dispatchEvent(new Event('ended'))); assert.equal(await full(), false);
    /* pad: krzyżak chodzi po menu, A otwiera, B zamyka */
    if (w > 600) {
      await p.click('[data-nav=live]'); await p.waitForTimeout(300); const pad = (i, on) => p.evaluate(([i, on]) => { window.PADS = [{ axes: [0, 0], buttons: Array.from({ length: 16 }, (_, k) => ({ pressed: on && k === i })) }]; window.dispatchEvent(new Event('gamepadconnected')); }, [i, on]), tap = async (i) => { await pad(i, true); await p.waitForTimeout(90); await pad(i, false); await p.waitForTimeout(90); };
      const sel = () => p.evaluate(() => (document.querySelector('#rail .ri.sel') || { dataset: {} }).dataset.nav); await tap(1); assert.equal(await sel(), 'live'); await tap(13); assert.equal(await sel(), 'now'); await tap(0); await p.waitForSelector('#nRes [data-i]'); await tap(13); await tap(1); assert.equal(await p.locator('#dlg').isVisible(), false); await tap(12); assert.equal(await sel(), 'live');
    }
    await c.close();
  }
  assert.deepEqual(errors, []); await b.close(); srv.close(); console.log('PASS następny odcinek, Teraz w TV, pad');
})().catch((e) => { console.error(e); process.exit(1); });

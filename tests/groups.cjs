// Zarządzanie grupami w prawdziwym Chromium: kraje, przełączniki, ukrywanie wszystkiego, nowe grupy, pilot i Wstecz. SHOT=folder zapisuje zrzuty.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp' };
const ch = (g, n) => `#EXTINF:-1 group-title="${g}",${n}\nhttps://x.invalid/${encodeURIComponent(g + n)}.ts\n`, film = (g, n) => `#EXTINF:-1 group-title="${g}",${n}\nhttps://x.invalid/movie/${encodeURIComponent(n)}.mp4\n`, ser = (g, n) => `#EXTINF:-1 group-title="${g}",${n} S01E01\nhttps://x.invalid/series/${encodeURIComponent(n)}.mkv\n`;
let extra = '';
const m3u = () => '#EXTM3U\n' + ch('4K UHD 3840P', 'Demo 4K') + ch('DE| SPORT', 'Sport1') + ch('DE| KINO', 'Kino 1') + ch('PL| SPORTOWE', 'TVP Sport') + ch('PL| INFORMACYJNE', 'TVN24') + ch('PL| INFORMACYJNE', 'Polsat News') + ch('CHRISTMAS', 'Xmas') + film('PL| KOMEDIE', 'Film polski') + film('DE| FILME', 'Film niemiecki') + ser('PL| SERIALE', 'Serial polski') + extra;
(async () => {
  const srv = http.createServer(async (q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/lista.m3u' || u.pathname === '/proxy') { r.setHeader('content-type', 'text/plain'); return r.end(u.searchParams.has('ping') ? 'ok' : (u.pathname === '/proxy' ? '200' : '') + m3u()); } try { const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname); r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.end(await fs.readFile(f)); } catch (e) { r.statusCode = 404; r.end(); } }); await new Promise((r) => srv.listen(0, r)); const at = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  for (const host of ['tv', 'desktop']) {
    const c = await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL' }), p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); extra = '';
    await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    await p.addInitScript(([h, u]) => { localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-iptv-welcomed', 'true'); localStorage.setItem('paker-iptv-freeEpgAsked', 'true'); if (!localStorage.getItem('paker-iptv-lists')) localStorage.setItem('paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'TREX', type: 'url', url: u + 'lista.m3u', on: true }])); if (h === 'tv') window.PakerAndroid = { version: () => '9.9.9', isTv: () => true, openUrl() {}, setRect() {}, exit() {} }; else window.paker = { version: () => '9.9.9', setUA() {}, openUrl() {} }; }, [host, at]);
    await p.goto(at); await p.waitForTimeout(800);
    const shot = (n) => process.env.SHOT ? p.screenshot({ path: `${process.env.SHOT}/${host}-${n}.png` }) : 0, item = (t) => p.locator('#pBody .pi.f', { hasText: t }).first(), title = () => p.locator('#pTitle').innerText(), names = () => p.locator('#glist .gn').allInnerTexts();
    // Ustawienia stoją w menu nad „Jak to działa” na każdym urządzeniu
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#rail .ri')].slice(-2).map((x) => x.dataset.nav)), ['settings', 'guide']);
    if (!(await names()).includes('PL| SPORTOWE')) { await p.click('[data-nav=settings]'); await item('Listy kanałów').click(); await item('Aktualizuj wszystkie listy').click(); await p.waitForFunction(() => document.querySelectorAll('#glist .gn').length > 5); await p.click('#pClose'); }
    await shot('menu'); await p.click('[data-nav=settings]'); await item('Zarządzaj grupami').click(); assert.equal(await title(), 'Zarządzaj grupami'); await shot('kraje');
    const list = (await p.locator('#pBody .pi.f').allInnerTexts()).map((x) => x.split('\n')[0]); assert.deepEqual(list.slice(3), ['Polska', 'Niemcy', 'Pozostałe grupy']);
    assert.match(await item('Polska').innerText(), /TV na żywo: 2\/2 · Filmy: 1\/1 · Seriale: 1\/1/);
    // wszystko ukryte, potem sama Polska
    await item('Ukryj wszystkie').click(); await p.waitForTimeout(350); assert.deepEqual(await names(), ['Ulubione', 'Wszystkie kanały']); await item('Polska').click(); assert.equal(await title(), 'Polska'); await item('Pokazuj wszystko z tej strony').click(); await p.waitForTimeout(350); await shot('polska'); assert.deepEqual(await names(), ['Ulubione', 'Wszystkie kanały', 'PL| SPORTOWE', 'PL| INFORMACYJNE']);
    await item('PL| SPORTOWE').click(); await p.waitForTimeout(350); assert.deepEqual(await names(), ['Ulubione', 'Wszystkie kanały', 'PL| INFORMACYJNE']); assert.equal(await p.locator('#glist .gi small').nth(1).innerText(), '2');
    // Wstecz wraca do tego samego kraju
    await p.keyboard.press('Escape'); assert.equal(await title(), 'Zarządzaj grupami'); assert.match(await p.locator('#pBody .sel').innerText(), /^Polska/);
    // nowe grupy z aktualizacji zostają ukryte, gdy ktoś tak ustawił
    await item('Ukrywaj nowe grupy').click(); extra = ch('FR| CINEMA', 'Canal'); await p.click('#pClose'); await p.click('[data-nav=settings]'); await item('Listy kanałów').click(); await item('Aktualizuj wszystkie listy').click(); await p.waitForTimeout(900); assert.deepEqual(await names(), ['Ulubione', 'Wszystkie kanały', 'PL| INFORMACYJNE']); await p.click('#pClose');
    // filmy i seriale: tylko polskie
    await p.click('[data-nav=movies]'); await p.waitForTimeout(300); const t = await p.locator('#vod').innerText(); assert.ok(/Film polski/.test(t) && !/Film niemiecki/.test(t), t); await shot('filmy');
    // pilot po grupach: kanały zmieniają się od razu, bez OK; w pełnym oknie nie ma przycisku uwag; motyw na początku ustawień
    if (host === 'tv') {
      await p.click('[data-nav=settings]'); assert.ok(await item('Motyw').isVisible()); await item('Zarządzaj grupami').click(); await item('Polska').click(); await item('PL| SPORTOWE').click(); await p.waitForTimeout(300); await p.click('#pClose'); await p.click('[data-nav=live]'); await p.waitForTimeout(200);
      const rows = async () => (await p.locator('#rows .cn').allInnerTexts()).join('|'), seen = new Set(); for (let i = 0; i < 8; i++) await p.keyboard.press('ArrowUp'); for (let i = 0; i < 5; i++) { await p.waitForTimeout(260); seen.add(await rows()); await p.keyboard.press('ArrowDown'); }
      assert.ok(seen.has('TVP Sport') && seen.has('TVN24|Polsat News'), [...seen].join(' / ')); assert.equal(await p.evaluate(() => document.querySelectorAll('#glist .gi.sel').length), 1);
      await p.evaluate(() => { const f = document.querySelector('#paker-fb') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'paker-fb', textContent: 'x' })); document.documentElement.classList.add('fsmode'); window.FBV = getComputedStyle(f).display; document.documentElement.classList.remove('fsmode'); }); assert.equal(await p.evaluate(() => window.FBV), 'none');
      await p.click('[data-nav=settings]'); await item('Zarządzaj grupami').click(); await item('Polska').click(); await item('PL| SPORTOWE').click(); await p.waitForTimeout(300); await p.click('#pClose');
    }
    // po ponownym uruchomieniu wybór zostaje; wszystko ukryte = jasny komunikat z przyciskiem
    await p.reload(); await p.waitForTimeout(900); assert.deepEqual(await names(), ['Ulubione', 'Wszystkie kanały', 'PL| INFORMACYJNE']); await p.click('[data-nav=settings]'); await item('Zarządzaj grupami').click(); await item('Ukryj wszystkie').click(); await p.waitForTimeout(350); await p.click('#pClose'); await p.waitForTimeout(200); await p.locator('#emptyGrp').waitFor(); await shot('puste'); await p.click('#emptyGrp'); assert.equal(await title(), 'Zarządzaj grupami');
    await c.close();
  }
  for (const [w, h] of [[390, 800], [640, 296]]) { const c = await b.newContext({ viewport: { width: w, height: h }, locale: 'pl-PL' }), p = await c.newPage(); await p.route((u) => u.hostname !== 'localhost', (r) => r.abort()); await p.goto(at); await p.waitForTimeout(500); const x = p.locator('[data-nav=settings]'); await x.scrollIntoViewIfNeeded(); assert.ok(await x.isVisible()); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${w}.png` }); await c.close(); }
  assert.deepEqual(errors, []); await b.close(); srv.close(); console.log('PASS grupy: kraje, przełączniki, nowe grupy, filmy, pilot');
})().catch((e) => { console.error(e); process.exit(1); });

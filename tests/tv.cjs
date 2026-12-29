// Program na telewizory Samsung i LG (tv/out): pilot, odtwarzacz AVPlay i jego zapas, Wstecz, wyjście, przerwa w tle. NODE_PATH=…/playwright CHROME_BIN=…
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), http = require('node:http'), { chromium } = require('playwright'), acorn = require('../tv/node_modules/acorn');
const out = path.join(__dirname, '../tv/out'), f = (t) => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', b = Math.floor(Date.now() / 1800000) * 1800000 - 1800000;
for (const n of fs.readdirSync(out + '/app').filter((x) => x.endsWith('.js'))) { const code = fs.readFileSync(out + '/app/' + n, 'utf8'); try { acorn.parse(code, { ecmaVersion: 2015 }); } catch (e) { throw new Error(n + ': składnia za nowa dla telewizorów z 2018 roku: ' + e.message); } assert.ok(!/\\p\{L/.test(code), n); }
assert.ok(!/:is\(/.test(fs.readFileSync(out + '/app/style.css', 'utf8'))); assert.ok(!fs.readFileSync(out + '/lg/index.html', 'utf8').includes('WEBAPIS')); assert.ok(fs.readFileSync(out + '/samsung/index.html', 'utf8').includes('$WEBAPIS/webapis/webapis.js'));
const live = Array.from({ length: 12 }, (_, i) => ({ num: i + 1, name: 'Kanał ' + (i + 1), stream_id: i + 1, category_id: String(i % 2), epg_channel_id: 'k' + i })), guide = '<tv>' + live.map((c, i) => `<channel id="k${i}"><display-name>K</display-name></channel><programme start="${f(b)}" stop="${f(b + 7200000)}" channel="k${i}"><title>Audycja ${i + 1}</title></programme>`).join('') + '</tv>';
(async () => {
  const srv = http.createServer((q, r) => { // jak u dostawcy: bez zgody CORS, przewodnik spakowany gzip
    const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action'), J = (x) => r.end(JSON.stringify(x));
    if (u.pathname === '/player_api.php') return !a ? J({ user_info: { auth: 1 } }) : a === 'get_live_categories' ? J([{ category_id: '0', category_name: 'Ogólne' }, { category_id: '1', category_name: 'Sport' }]) : a === 'get_live_streams' ? J(live) : a === 'get_vod_categories' ? J([{ category_id: '7', category_name: 'Komedie' }]) : a === 'get_vod_streams' ? J([{ stream_id: 501, name: 'Film', category_id: '7', container_extension: 'mp4' }]) : J([]);
    if (u.pathname === '/xmltv.php') return r.end(zlib.gzipSync(guide)); r.statusCode = 404; r.end();
  }); await new Promise((ok) => srv.listen(0, 'localhost', ok)); const at = 'http://localhost:' + srv.address().port;
  const br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--disable-web-security', '--allow-file-access-from-files'] });
  for (const kind of ['samsung', 'lg']) {
    const errors = [], ctx = await br.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL', userAgent: `Mozilla/5.0 (${kind === 'lg' ? 'Web0S; Linux/SmartTV' : 'SMART-TV; Linux; Tizen 5.0'}) AppleWebKit/537.36 Chrome/63.0 Safari/537.36` }), p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => /^https:/.test(u.protocol), (r) => r.abort());
    await p.addInitScript(([k, u]) => {
      for (const [a, c] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-freeEpgAsked', 'true'], ['paker-iptv-settings', '{"lastOnStart":false}'], ['paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'T', type: 'xt', server: u, user: 'u', pass: 'p', on: true }])]]) if (!localStorage.getItem(a)) localStorage.setItem(a, c);
      if (!window.name) window.name = 'x'; delete window.DecompressionStream; // jak w telewizorze sprzed 2022 roku
      window.__out = 0; window.__keys = []; window.__av = []; window.__src = [];
      if (k === 'samsung') {
        window.tizen = { tvinputdevice: { registerKey: (x) => window.__keys.push(x) }, application: { getCurrentApplication: () => ({ exit: () => window.__out++ }) } };
        let s = 'NONE', L = {}, t = 0, tm = 0; const c = (n) => (...a) => { window.__av.push([n, ...a.filter((x) => typeof x !== 'function')]); };
        window.webapis = { avplay: { getState: () => s, open(x) { if (s !== 'NONE') throw new Error('InvalidState'); c('open')(x); s = 'IDLE'; t = 0; }, close() { clearInterval(tm); c('close')(); s = 'NONE'; }, stop() { clearInterval(tm); s = 'IDLE'; }, setListener(x) { L = x; }, setDisplayRect: c('rect'), setDisplayMethod: c('method'), setStreamingProperty: c('prop'), setBufferingParam: c('buf'), prepareAsync(ok, no) { setTimeout(() => { if (window.__bad) no({ name: 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT' }); else { s = 'READY'; ok(); } }, 20); }, play() { c('play')(); s = 'PLAYING'; clearInterval(tm); tm = setInterval(() => { if (s === 'PLAYING') L.oncurrentplaytime(t += 200); }, 200); }, pause() { c('pause')(); s = 'PAUSED'; }, seekTo(x, ok) { c('seek')(x); t = x; setTimeout(ok, 5); }, getDuration: () => 600000, getCurrentTime: () => t, getCurrentStreamInfo: () => [{ index: 1, type: 'AUDIO' }], getTotalTrackInfo: () => [{ index: 0, type: 'VIDEO', extra_info: '{}' }, { index: 1, type: 'AUDIO', extra_info: '{"language":"pol","channels":"2"}' }, { index: 2, type: 'AUDIO', extra_info: '{"language":"eng","channels":"6"}' }], setSelectTrack: c('track') } };
      } else window.webOSSystem = { platformBack: () => window.__out++ };
      const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'); Object.defineProperty(HTMLMediaElement.prototype, 'src', { get: d.get, set(v) { window.__src.push(v); if (window.__vidBad) d.set.call(this, v); } }); HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event('playing')), 10); return Promise.resolve(); };
    }, [kind, at]);
    await p.goto('file://' + out + '/' + kind + '/index.html'); await p.waitForFunction(() => /Audycja 1/.test(document.querySelector('#rows').textContent), null, { timeout: 30000 });
    const cdp = await ctx.newCDPSession(p), key = async (c) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, windowsVirtualKeyCode: c, key: 'Unidentified' }); await p.waitForTimeout(150); }, back = kind === 'lg' ? 461 : 10009, press = async (k) => { await p.keyboard.press(k); await p.waitForTimeout(150); };
    const ev = (fn, a) => p.evaluate(fn, a), av = (n) => ev((x) => window.__av.filter((c) => c[0] === x).map((c) => c.slice(1)), n), full = () => ev(() => document.documentElement.classList.contains('fsmode'));
    assert.equal(await p.locator('#rail [data-nav=sites]').count(), 0); assert.equal(await p.locator('#rail [data-nav=rec]').count(), 0);
    { // uwagi z prawdziwego Samsunga: na pełnym ekranie nic nie zostaje z list (pasek przewijania grup), a przycisk pod pilotem jest wyraźnie zaznaczony
      const seen = await ev(() => { const h = document.documentElement, st = (q) => getComputedStyle(document.querySelector(q)); h.classList.add('fsmode'); const r = [st('#body').opacity, ...['#rail', '#glist', '#rows', '#vclist', '#vgrid'].map((q) => st(q).overflowY)]; h.classList.remove('fsmode'); return r.concat(st('#body').opacity, st('#glist').overflowY); });
      assert.deepEqual(seen, ['0', 'hidden', 'hidden', 'hidden', 'hidden', 'hidden', '1', 'auto']); assert.ok(!/:focus-visible/.test(fs.readFileSync(out + '/app/style.css', 'utf8')));
      const ring = await ev(() => { const x = document.createElement('div'); x.innerHTML = '<button class="btn">a</button><button class="btn pri">b</button>'; document.querySelector('#app').append(x); const o = [...x.children].map((e) => { const was = getComputedStyle(e).outlineStyle; e.focus(); return [was, getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth]; }); x.remove(); return o; });
      assert.deepEqual(ring, [['none', 'solid', '3px'], ['none', 'solid', '3px']]);
    }
    await press('ArrowDown'); await press('Enter'); await p.waitForTimeout(300); // OK na kanale: podgląd
    if (kind === 'samsung') {
      assert.ok((await ev(() => window.__keys)).includes('MediaPlayPause')); assert.match((await av('open'))[0][0], /\/u\/p\/2\.ts$/); assert.equal((await av('play')).length, 1);
      let r = (await av('rect')).pop(); assert.ok(r[2] > 300 && r[2] < 1000, 'podgląd ' + r); await press('Enter'); assert.ok(await full()); r = (await av('rect')).pop(); assert.deepEqual(r, [0, 0, 1920, 1080]); assert.deepEqual((await av('method')).pop(), ['PLAYER_DISPLAY_MODE_LETTER_BOX']);
      assert.deepEqual(await ev(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('#app')).backgroundColor]), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']); // obraz jest pod stroną
      await p.waitForTimeout(3600); assert.match(await ev(() => localStorage.getItem('paker-iptv-ffch')), /"L1:2":"av"/); await key(405); assert.match(await p.locator('#dlg').innerText(), /Dźwięk i napisy/); await p.locator('#dlg .mi').nth(1).click(); assert.deepEqual((await av('track')).pop(), ['AUDIO', 2]); if (await p.locator('#dlg').isVisible()) await key(back);
    } else { assert.match((await ev(() => window.__src)).pop(), /\/u\/p\/2\.ts$/); await press('Enter'); assert.ok(await full()); }
    const last = async () => (kind === 'samsung' ? (await av('open')).pop()[0] : (await ev(() => window.__src)).pop());
    await key(427); await p.waitForTimeout(450); assert.match(await last(), /\/1\.ts$/); await key(428); await p.waitForTimeout(450); assert.match(await last(), /\/2\.ts$/); // kanał + i −
    await key(53); await p.waitForTimeout(1700); assert.match(await last(), /\/5\.ts$/); // cyfra 5 z pilota
    const n = kind === 'samsung' ? (await av('open')).length : (await ev(() => window.__src)).length, hide = (v) => ev((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true); await hide(false); await p.waitForTimeout(500); assert.equal(kind === 'samsung' ? (await av('open')).length : (await ev(() => window.__src)).length, n + 1); assert.match(await last(), /\/5\.ts$/);
    if (kind === 'samsung') { // AVPlay nie zna formatu: program sam próbuje dalej, zwykłym odtwarzaczem strony
      await ev(() => { window.__bad = true; window.__src = []; }); await key(427); await p.waitForTimeout(700); assert.match((await ev(() => window.__src)).pop(), /\/\d\.ts$/); assert.equal(await ev(() => document.documentElement.classList.contains('and')), false); await ev(() => { window.__bad = false; });
      for (let i = 0; i < 3 && await full(); i++) await key(back); assert.ok(!(await full())); await ev(() => document.querySelector('[data-nav=movies]').click()); await p.waitForTimeout(300); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/tv-filmy.png' }); await p.locator('#vgrid .vc').first().click(); await p.locator('#dlg [data-a=play]').click(); await p.waitForTimeout(500); assert.match(await last(), /501\.mp4$/); await key(19); assert.equal((await av('pause')).length, 1); await key(415); await press('ArrowRight'); await p.waitForTimeout(900); assert.ok((await av('seek')).pop()[0] >= 9000);
    }
    /* Teraz w TV pilotem: zakładki, lista, Wstecz */
    await ev(() => document.querySelector('[data-nav=now]').click()); await p.waitForSelector('#nRes [data-i]'); assert.equal(await p.locator('#nRes [data-i]').count(), 12); await p.waitForTimeout(100); await press('ArrowDown'); assert.ok(await ev(() => document.activeElement.matches('#nRes [data-i="0"]'))); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/tv-teraz-${kind}.png` }); await key(back); assert.equal(await p.locator('#dlg').isVisible(), false);
    for (let i = 0; i < 7 && !(await ev(() => window.__out)); i++) await key(back); assert.equal(await ev(() => window.__out), 1); // Wstecz zamyka po kolei, a na końcu program
    assert.deepEqual(errors, []); await ctx.close();
  }
  await br.close(); srv.close(); console.log('PASS telewizory Samsung i LG');
})().catch((e) => { console.error(e); process.exit(1); });

// Samsung: obraz trafia w okienko podglądu, a szybka zmiana kanałów nie zatrzymuje pilota. AVPlay udaje Tizen 9: setDisplayMethod wraca do całego ekranu, a zamknięcie w trakcie łączenia blokuje program na 3 s. node tv/build.js wcześniej.
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('playwright'), out = path.join(__dirname, '../tv/out');
const M3U = '#EXTM3U\n' + Array.from({ length: 40 }, (_, i) => `#EXTINF:-1 group-title="Grupa ${i % 4}",Kanał ${i + 1}\nhttp://lista.test/${i + 1}.ts\n`).join('');
(async () => {
  const br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--disable-web-security', '--allow-file-access-from-files'] });
  for (const mode of ['zwykly', 'bez-pliku-watku']) {
    const c = await br.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL' }), p = await c.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await c.route((u) => /^https?:/.test(u.protocol), (r) => (/lista\.m3u/.test(r.request().url()) ? r.fulfill({ body: M3U, headers: { 'Access-Control-Allow-Origin': '*' } }) : r.abort()));
    await p.addInitScript((mode) => {
      for (const [a, v] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-freeEpgAsked', 'true'], ['paker-iptv-settings', '{"lastOnStart":false}'], ['paker-iptv-lists', JSON.stringify([{ id: 'L1', name: 'T', type: 'm3u', url: 'http://lista.test/lista.m3u', on: true }])]]) if (!localStorage.getItem(a)) localStorage.setItem(a, v);
      if (mode === 'bez-pliku-watku') { const W = window.Worker; window.__w = []; window.Worker = function (u) { window.__w.push(String(u).slice(0, 5)); if (!/^blob:/.test(u)) throw new Error('SecurityError'); return new W(u); }; }
      window.tizen = { tvinputdevice: { registerKey() {} }, application: { getCurrentApplication: () => ({ exit() {} }) } };
      let s = 'NONE', L = {}, prep = 0; const X = window.__av = { rect: null, log: [], slow: 100, blocked: 0 };
      window.webapis = { avplay: { getState: () => s, open(u) { if (s !== 'NONE') throw new Error('InvalidState'); s = 'IDLE'; X.log.push('open ' + u); }, stop() { s = 'IDLE'; X.log.push('stop'); },
        close() { if (prep) { const t = Date.now(); while (Date.now() - t < 3000); X.blocked++; prep = 0; } s = 'NONE'; X.log.push('close'); }, setListener(x) { L = x; }, setDisplayMethod() { X.rect = [0, 0, 1920, 1080]; }, setDisplayRect(...r) { X.rect = r; X.n = (X.n || 0) + 1; },
        setStreamingProperty() {}, setBufferingParam() {}, prepareAsync(ok) { const id = prep = Math.random(); setTimeout(() => { if (prep !== id) return; prep = 0; s = 'READY'; ok(); }, X.slow); }, play() { s = 'PLAYING'; X.log.push('play'); clearInterval(X.t); let k = 0; X.t = setInterval(() => { if (s === 'PLAYING') L.oncurrentplaytime(k += 500); }, 500); }, pause() { s = 'PAUSED'; },
        getDuration: () => 0, getCurrentTime: () => 0, getCurrentStreamInfo: () => [], getTotalTrackInfo: () => [], seekTo(a, b) { b(); }, setSelectTrack() {} } };
    }, mode);
    await p.goto('file://' + out + '/samsung/index.html'); await p.locator('#rows .row, #rows > *').first().waitFor({ timeout: 20000 }); await p.waitForTimeout(500); if (mode !== 'zwykly') { assert.ok((await p.evaluate(() => window.__w)).includes('blob:')); await c.close(); assert.deepEqual(errors, []); continue; }
    const press = async (k, ms = 400) => { await p.keyboard.press(k); await p.waitForTimeout(ms); };
    const fits = async (n) => { const [a, b] = await p.evaluate(() => { const r = document.querySelector('#pvHost').getBoundingClientRect(); return [[r.left, r.top, r.width, r.height].map((v) => v * 1.5), window.__av.rect]; }); assert.ok(a[2] > 100 && a.every((v, i) => Math.abs(v - b[i]) < 2), n + ': ' + a.map(Math.round) + ' a obraz ' + b); };
    const zone = () => p.evaluate(() => document.documentElement.className);
    for (let i = 0; i < 4 && !(await p.evaluate(() => window.__av.log.length)); i++) { await press('ArrowRight'); await press('Enter', 700); } await p.waitForTimeout(700); if (/fsmode/.test(await zone())) { await p.evaluate(() => window.IPTV.key('back')); await p.waitForTimeout(700); }
    await fits('podgląd'); const n = await p.evaluate(() => window.__av.n); await p.waitForTimeout(2000); assert.equal(await p.evaluate(() => window.__av.n), n, 'bez ruchu nic nie wysyła'); 
    for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowRight']) { await press(k, 900); await fits('po ' + k); } // menu się rozwija i zwęża
    // przesunięcie bez zmiany rozmiaru
    await p.evaluate(() => { document.querySelector('#main').style.transform = 'translateX(20px)'; }); await p.waitForTimeout(900); await fits('przesunięte'); await p.evaluate(() => { document.querySelector('#main').style.transform = ''; }); await p.waitForTimeout(900);
    // wolny serwer: skakanie po kanałach nie zatrzymuje programu i na końcu gra ostatni
    await p.evaluate(() => { window.__av.slow = 1500; window.__av.log = []; window.__g = 0; let l = performance.now(); setInterval(() => { const t = performance.now(); window.__g = Math.max(window.__g, t - l); l = t; }, 50); });
    for (let i = 0; i < 5; i++) await p.evaluate(() => window.IPTV.key('chup')).then(() => p.waitForTimeout(250)); await p.waitForTimeout(5500);
    const r = await p.evaluate(() => [window.__av.log, window.__av.blocked, Math.round(window.__g)]); assert.equal(r[1], 0, 'zamknięcie w trakcie łączenia'); assert.ok(r[2] < 1000, 'przerwa ' + r[2]); assert.equal(r[0][r[0].length - 1], 'play', r[0].join()); assert.ok(r[0].filter((x) => /^open/.test(x)).length <= 3, r[0].join());
    // zawieszenie trafia do „O aplikacji”
    await p.evaluate(() => { const t = Date.now(); while (Date.now() - t < 5500); }); await p.waitForTimeout(1500); assert.ok((await p.evaluate(() => JSON.parse(localStorage.getItem('paker-iptv-stall')).s)) >= 4);
    assert.deepEqual(errors, []); await c.close();
  }
  await br.close(); console.log('PASS obraz w okienku i szybka zmiana kanałów na Samsungu');
})().catch((e) => { console.error(e); process.exit(1); });

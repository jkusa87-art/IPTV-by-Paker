// Lista z telefonu na Samsungu i LG: prawdziwa strona telefonu i prawdziwy program z tv/out, a między nimi mały broker MQTT w teście. node tv/build.js wcześniej. NODE_PATH=…/playwright CHROME_BIN=…
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const out = path.join(__dirname, '../tv/out'), M3U = '#EXTM3U\n#EXTINF:-1 group-title="Test",Kanał z telefonu\nhttp://lista.test/1.ts\n';
(async () => {
  const subs = new Map(), wire = []; let down = [], drop = 0;
  const broker = (ws) => {
    const host = new URL(ws.url()).host; if (down.includes(host)) { ws.close(); return; }
    ws.onMessage((m) => {
      const b = Buffer.from(m), t = b[0] >> 4; let n = 0, i = 1, k = 1, d; do { d = b[i++]; n += (d & 127) * k; k *= 128; } while (d & 128); const p = b.subarray(i, i + n); assert.equal(p.length, n);
      if (t === 1) ws.send(Buffer.from([0x20, 2, 0, 0])); else if (t === 8) { assert.equal(b[0], 0x82); const l = p.readUInt16BE(2); subs.set(ws, host + ' ' + p.subarray(4, 4 + l)); ws.send(Buffer.from([0x90, 3, p[0], p[1], 0])); }
      else if (t === 3) { assert.equal(b[0], 0x30, 'bez zapisywania na serwerze'); const l = p.readUInt16BE(0), topic = p.subarray(2, 2 + l).toString(); wire.push([topic, Buffer.from(p.subarray(2 + l))]); if (drop-- > 0) return; for (const [s, x] of subs) if (x === host + ' ' + topic) { s.send(b.subarray(0, 3)); s.send(b.subarray(3)); } } // w dwóch kawałkach, jak w sieci
    }); ws.onClose(() => subs.delete(ws));
  };
  const br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--disable-web-security', '--allow-file-access-from-files'] }), errors = [];
  const start = async (kind, opt) => {
    const c = await br.newContext({ viewport: kind === 'telefon' ? { width: 390, height: 800 } : { width: 1280, height: 720 }, locale: 'pl-PL', ...opt }); await c.routeWebSocket(/broker\./, broker);
    await c.route((u) => /^https?:/.test(u.protocol), (r) => { const u = new URL(r.request().url()); if (u.host === 'pakersoft.com' && u.pathname === '/iptv-tv/telefon/') { assert.equal(u.hash, ''); return r.fulfill({ contentType: 'text/html', body: fs.readFileSync(out + '/telefon/index.html') }); } if (u.host === 'lista.test') return r.fulfill({ body: M3U, headers: { 'Access-Control-Allow-Origin': '*' } }); return r.abort(); });
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(kind + ': ' + e.message)); return p;
  };
  const tv = async (kind) => { const p = await start(kind); await p.addInitScript(() => { for (const [a, c] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-freeEpgAsked', 'true']]) localStorage.setItem(a, c); }); await p.goto('file://' + out + '/' + kind + '/index.html'); await p.locator('#emptyAdd').click(); await p.locator('#lPhone').click(); return p; };
  /* adres z kodu QR: odczytujemy klucz z programu, a kod rysujemy jeszcze raz i porównujemy */
  const link = (p) => p.evaluate(() => { const u = window.__qr; const q = qrcode(0, 'M'); q.addData(u); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`; return document.querySelectorAll('.qr path')[1].getAttribute('d') === d ? u : 'inny kod'; });
  const spy = (p) => p.addInitScript(() => { let q; Object.defineProperty(window, 'qrcode', { configurable: true, get: () => q, set: (f) => { q = function (...a) { const o = f(...a), add = o.addData; o.addData = (x) => { window.__qr = x; add.call(o, x); }; return o; }; Object.assign(q, f); } }); });
  for (const kind of ['samsung', 'lg']) {
    down = kind === 'lg' ? ['broker.emqx.io:8084', 'broker.emqx.io:8083'] : []; drop = kind === 'samsung' ? 3 : 0; wire.length = 0; // LG: jeden serwer nie działa; Samsung: pierwsze wiadomości giną
    const p = await start(kind); await spy(p); await p.addInitScript(() => { for (const [a, c] of [['paker-iptv-lang', '"pl"'], ['paker-lang', 'pl'], ['paker-iptv-freeEpgAsked', 'true']]) localStorage.setItem(a, c); });
    await p.goto('file://' + out + '/' + kind + '/index.html'); await p.locator('#emptyAdd').click(); await p.waitForFunction(() => document.activeElement.id === 'lPhone', null, { timeout: 3000 }); await p.locator('#lPhone').click(); await p.getByText('Gotowe, czekam').waitFor();
    const url = await link(p); assert.match(url, /^https:\/\/pakersoft\.com\/iptv-tv\/telefon\/#[\w-]{43}\.pl$/); const box = await p.locator('.dbox').boundingBox(); assert.ok(box.y >= 0 && box.y + box.height <= 720);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/tel-' + kind + '.png' });
    const t = await start('telefon', { colorScheme: kind === 'lg' ? 'dark' : 'light' }); await t.goto(url); assert.equal(await t.title(), 'IPTV by Paker'); assert.match(await t.locator('body').innerText(), /Dodaj listę/);
    await t.locator('#go').click(); assert.equal(await t.evaluate(() => document.activeElement.id), 'url'); assert.equal(wire.length, 0); await t.fill('#url', 'http://lista.test/tajne-haslo.m3u'); await t.fill('#name', 'Żółta lista');
    if (process.env.SHOTS) await t.screenshot({ path: process.env.SHOTS + '/tel-strona-' + kind + '.png' });
    await t.locator('#go').click(); await t.getByText('Wysłano. Dokończ').waitFor({ timeout: 15000 }); await p.waitForFunction(() => /Kanał z telefonu/.test(document.querySelector('#rows').textContent), null, { timeout: 15000 });
    const l = await p.evaluate(() => JSON.parse(localStorage.getItem('paker-iptv-lists'))); assert.equal(l.length, 1); assert.equal(l[0].name, 'Żółta lista'); assert.equal(l[0].url, 'http://lista.test/tajne-haslo.m3u');
    const key = url.split('#')[1].split('.')[0]; assert.ok(wire.length >= 2); for (const [topic, b] of wire) { assert.match(topic, /^paker\/iptv\/[0-9a-f]{32}\/(tv|tel)$/); for (const x of ['tajne', 'lista.test', 'm3u', key]) assert.ok(!b.includes(x) && !topic.includes(x), 'serwer widzi: ' + x); }
    await p.waitForTimeout(4500); assert.equal([...subs.values()].length, 0, 'połączenia zamknięte'); await p.context().close(); await t.context().close();
  }
  { // okno zamknięte na telewizorze: telefon mówi, że się nie udało; obcy klucz i zepsuty adres nic nie robią
    down = []; drop = 0; const p = await tv('samsung'); await p.getByText('Gotowe, czekam').waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(300); assert.equal(subs.size, 0);
    const t = await start('telefon'); await t.goto('https://pakersoft.com/iptv-tv/telefon/#' + 'A'.repeat(43) + '.en'); await t.locator('#b').click(); await t.fill('#server', 'https://x.test'); await t.fill('#user', 'u'); await t.locator('#go').click(); await t.getByText('Could not send').waitFor({ timeout: 30000 }); assert.equal(await t.inputValue('#server'), 'https://x.test');
    await t.goto('about:blank'); await t.goto('https://pakersoft.com/iptv-tv/telefon/'); assert.match(await t.locator('#m').innerText(), /Zeskanuj kod QR/); assert.ok(!(await t.locator('#go').isVisible()));
    down = ['broker.emqx.io:8084', 'broker.emqx.io:8083', 'broker.hivemq.com:8884', 'broker.hivemq.com:8000']; const q = await tv('lg'); await q.getByText('Nie udało się połączyć z serwerem').waitFor({ timeout: 25000 });
  }
  assert.deepEqual(errors, []); await br.close(); console.log('PASS lista z telefonu na Samsungu i LG');
})().catch((e) => { console.error(e); process.exit(1); });

// Lista M3U ok. 200 MB (kanały, filmy, seriale), serwer chwilowo zajęty (503) i przejście na Xtream Codes, gdy pliku M3U nie da się pobrać.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), { chromium } = require('playwright');
const root = path.resolve(process.env.BASE || path.join(__dirname, '../shared')), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const NC = 15000, NM = 500000, NS = 300000, hits = {};
function* big() {
  let s = '#EXTM3U\n'; const at = (i, g) => `#EXTINF:-1 tvg-id="" tvg-name="Pozycja ${i}" tvg-logo="http://plakat.invalid/w600_and_h900_bestv2/${i}abcdefghijklmnopqrstuvwxyz.jpg" group-title="${g}",`;
  for (let i = 0; i < NC; i++) s += at(i, 'PL ' + i % 100) + `Kanał ${i}\nhttp://s.invalid/u/p/${i}\n`;
  yield s; s = '';
  for (let i = 0; i < NM; i++) { s += at(i, 'Filmy ' + i % 50) + `Film ${i} (2020)\nhttp://s.invalid/movie/u/p/${i}.mkv\n`; if (s.length > 500000) { yield s; s = ''; } }
  for (let i = 0; i < NS; i++) { s += at(i, 'Seriale ' + i % 50) + `Serial ${i % 9000} S0${i % 5 + 1}E${i % 20 + 1}\nhttp://s.invalid/series/u/p/${i}.mkv\n`; if (s.length > 500000) { yield s; s = ''; } }
  yield s;
}
(async () => {
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action'), p0 = u.pathname; hits[p0] = (hits[p0] || 0) + 1; r.setHeader('access-control-allow-origin', '*');
    if (p0 === '/big.m3u') { let n = 0; for (const s of big()) { n += s.length; if (r.destroyed) return; if (!r.write(s)) await new Promise((ok) => { r.once('drain', ok); if (!r.listenerCount('close')) r.once('close', () => r.emit('drain')); }); } hits.mb = Math.round(n / 1048576); return r.end(); }
    if (p0 === '/busy.m3u' && hits[p0] < 3) { r.statusCode = 503; return r.end(); }
    if (p0 === '/busy.m3u') return r.end('#EXTM3U\n#EXTINF:-1,Jeden\nhttp://s.invalid/1\n');
    if (p0 === '/down.m3u' || p0 === '/get.php') { r.statusCode = 503; return r.end(); }
    if (p0 === '/player_api.php') return r.end(!a ? '{"user_info":{"auth":1}}' : a === 'get_live_streams' ? '[{"num":1,"name":"Xt","stream_id":7,"category_id":"1"}]' : a === 'get_live_categories' ? '[{"category_id":"1","category_name":"PL"}]' : '[]');
    try { const p = path.join(root, p0 === '/' ? 'index.html' : p0); r.setHeader('content-type', types[path.extname(p)] || 'application/octet-stream'); r.end(await fs.readFile(p)); } catch (e) { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const at = 'http://localhost:' + srv.address().port, br = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const add = async (url) => {
    const ctx = await br.newContext({ locale: 'pl-PL', viewport: { width: 1100, height: 700 } }), p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    await p.addInitScript(() => { localStorage.setItem('paker-iptv-lang', '"pl"'); localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-iptv-freeEpgAsked', 'true'); });
    await p.goto(at + '/'); await p.click('#emptyAdd'); await p.waitForTimeout(400); await p.fill('#lUrl', at + url); await p.check('#lAllowHttp'); const t = Date.now(); await p.click('#dlg [data-a=ok]');
    await p.waitForFunction(() => { const l = JSON.parse(localStorage.getItem('paker-iptv-lists') || '[]')[0]; return l && (l.at || l.err); }, null, { timeout: 240000 });
    const l = await p.evaluate(() => JSON.parse(localStorage.getItem('paker-iptv-lists'))[0]); await ctx.close(); return Object.assign(l, { ms: Date.now() - t });
  };
  let l = await add('/big.m3u'); console.log('duża', hits.mb, 'MB', l.ms, 'ms', l.err || [l.count, l.vod, l.series]); assert.deepEqual([l.count, l.vod, l.series], [NC, NM, 9000]);
  l = await add('/busy.m3u'); console.log('503, potem działa:', l.err || l.count); assert.equal(l.count, 1);
  l = await add('/down.m3u'); console.log('503 cały czas:', l.err); assert.match(l.err, /HTTP 503/); assert.equal(l.type, 'm3u');
  l = await add('/get.php?username=u&password=p&type=m3u_plus&output=ts'); console.log('przez Xtream:', l.type, l.err || l.count); assert.deepEqual([l.type, l.count, l.user, l.url], ['xt', 1, 'u', '']);
  assert.deepEqual(errors, []); await br.close(); srv.close(); console.log('PASS duża lista M3U');
})().catch((e) => { console.error(e); process.exit(1); });

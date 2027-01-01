/* Przekazywanie na telewizor (Hisense VIDAA i inne z przeglądarką): komputer podaje w sieci domowej ten sam program, co pakersoft.com/vidaa/iptv,
   i pobiera dla niego listy oraz kanały. Dzięki temu działają adresy http i serwery, które nie wpuszczają przeglądarek.
   Wejście tylko z sieci domowej i tylko z kodem z ekranu komputera. GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), dns = require('dns'), net = require('net');
const PORTS = [8099, 8098, 8097, 18099], TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
const plain = (a) => String(a || '').replace(/^::ffff:/i, '');
function num(ip) { return ip.split('.').reduce((n, x) => n * 256 + +x, 0); }
const inNet = (ip, base, bits) => Math.floor(num(ip) / 2 ** (32 - bits)) === Math.floor(num(base) / 2 ** (32 - bits));
/* sieć domowa: 10.x, 172.16–31.x, 192.168.x */
const home = (ip) => net.isIPv4(ip) && (inNet(ip, '10.0.0.0', 8) || inNet(ip, '172.16.0.0', 12) || inNet(ip, '192.168.0.0', 16));
/* adresy, po które program nie sięga dla telewizora: sam komputer i adresy specjalne */
function banned(ip, own) {
  ip = plain(ip); if (net.isIPv6(ip)) return !/^[23]/i.test(ip) || own.includes(ip.toLowerCase());
  return !net.isIPv4(ip) || ['0.0.0.0/8', '127.0.0.0/8', '169.254.0.0/16', '224.0.0.0/3'].some((x) => { const [b, n] = x.split('/'); return inNet(ip, b, +n); }) || own.includes(ip);
}
const VIRTUAL = /virtual|vmware|vbox|hyper-v|vethernet|docker|wsl|tailscale|zerotier|vpn|tun|tap|br-|veth/i;
function addresses() {
  const a = []; for (const [n, l] of Object.entries(os.networkInterfaces())) for (const x of l || []) if ((x.family === 'IPv4' || x.family === 4) && !x.internal && home(x.address)) a.push({ ip: x.address, v: VIRTUAL.test(n) ? 2 : x.address.startsWith('192.168.') ? 0 : 1 });
  return a.sort((x, y) => x.v - y.v).map((x) => x.ip);
}
/* lista HLS: wszystkie adresy w środku też idą przez komputer */
const via = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? '/p?u=' + encodeURIComponent(x.href) : u; } catch { return u; } };
const playlist = (t, base) => t.split('\n').map((l) => { const s = l.trim(); return !s ? l : s[0] !== '#' ? via(s, base) : l.replace(/URI="([^"]+)"/g, (m, u) => `URI="${via(u, base)}"`); }).join('\n');

module.exports = function telewizor({ root, file, ua, check, ff }) {
  /* dźwięk lub obraz, którego telewizor nie zna (AC-3, MP2, DTS, MPEG-2), zamienia komputer: osobny odtwarzacz zapasowy (ff.js) dla każdego telewizora, najwyżej trzy naraz */
  const conv = new Map(); function forTv(ip) { let c = conv.get(ip); conv.delete(ip); if (!c) { c = { ff: ff() }; if (conv.size >= 3) { const old = conv.keys().next().value; conv.get(old).ff.close(); conv.delete(old); } } conv.set(ip, c); return c; }
  const calm = () => { for (const c of conv.values()) c.ff.close(); conv.clear(); };
  let srv = null, port = 0, conf = null; const fails = new Map(), socks = new Set(); let all = { n: 0, at: 0 };
  const allowed = check || ((ip) => home(ip));
  function load() {
    if (conf) return conf; try { const c = JSON.parse(fs.readFileSync(file(), 'utf8')); if (/^\d{6}$/.test(c.code) && /^[0-9a-f]{48}$/.test(c.token)) conf = c; } catch { /* pierwszy raz */ }
    return conf || fresh();
  }
  function fresh() { conf = { code: String(crypto.randomInt(100000, 1000000)), token: crypto.randomBytes(24).toString('hex') }; try { fs.writeFileSync(file(), JSON.stringify(conf), { mode: 0o600 }); } catch { /* kod zadziała do zamknięcia programu */ } return conf; }
  const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const logged = (q) => { const m = /(?:^|;\s*)paker_tv=([0-9a-f]{48})(?:;|$)/.exec(q.headers.cookie || ''); return !!m && same(m[1], conf.token); };
  function end(r, code, t, h) { if (r.headersSent) { r.destroy(); return; } r.writeHead(code, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, h)); r.end(t || ''); }
  const note = (t) => `<!doctype html><meta charset="utf-8"><title>IPTV by Paker</title><body style="font:28px sans-serif;background:#0d1526;color:#eef3fb;text-align:center;padding-top:18vh"><p>IPTV by Paker</p><p>${t}</p></body>`;
  /* kod: 5 prób na minutę z jednego urządzenia i 30 na minutę razem */
  function enter(q, r, ip, code) {
    const now = Date.now(), f = fails.get(ip) || { n: 0, at: now }; if (now - f.at > 60000) { f.n = 0; f.at = now; } if (now - all.at > 60000) all = { n: 0, at: now };
    if (f.n >= 5 || all.n >= 30) return end(r, 429, note('…')); if (!same(code, conf.code)) { f.n++; all.n++; if (fails.size > 500) fails.clear(); fails.set(ip, f); return end(r, 403, note('✕')); }
    fails.delete(ip); end(r, 302, '', { 'Set-Cookie': `paker_tv=${conf.token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`, Location: '/app/index.html' });
  }
  function asset(q, r, p) {
    const f = path.normalize(path.join(root, p)); if (!f.startsWith(path.normalize(root + path.sep)) || !TYPES[path.extname(f)]) return end(r, 404);
    fs.readFile(f, (e, b) => { if (e) return end(r, 404); r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)], 'Content-Length': b.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' }); r.end(b); });
  }
  const mine = () => [].concat(...Object.values(os.networkInterfaces())).map((x) => plain(x.address).toLowerCase());
  const isOut = check ? () => false : (ip) => banned(ip, mine());
  const lookup = (h, o, cb) => dns.lookup(h, Object.assign({}, o, { all: true }), (e, l) => { if (e) return cb(e); l = l.filter((x) => !isOut(x.address)); if (!l.length) return cb(Object.assign(new Error('adres'), { code: 'EADRES' })); if (o && o.all) cb(null, l); else cb(null, l[0].address, l[0].family); });
  function pull(q, r, url, hop) {
    let u; try { u = new URL(url); } catch { return end(r, 400); } const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol) || url.length > 8192 || (net.isIP(host) && isOut(host))) return end(r, 403);
    const h = { 'User-Agent': ua() || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', Accept: '*/*', 'Accept-Encoding': 'identity' }; if (/^bytes=[\d,-]{1,60}$/.test(q.headers.range || '')) h.Range = q.headers.range;
    if (u.username) { h.Authorization = 'Basic ' + Buffer.from(decodeURIComponent(u.username) + ':' + decodeURIComponent(u.password)).toString('base64'); u.username = u.password = ''; }
    const c = (u.protocol === 'https:' ? https : http).request(u, { method: q.method, headers: h, lookup, agent: false }, (s) => {
      if ([301, 302, 303, 307, 308].includes(s.statusCode) && s.headers.location) { s.resume(); gone(); if (hop >= 6) return end(r, 502); let n; try { n = new URL(s.headers.location, u).href; } catch { return end(r, 502); } return pull(q, r, n, hop + 1); }
      const type = String(s.headers['content-type'] || 'application/octet-stream'), out = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'X-Paker-Url': encodeURI(u.href).slice(0, 2000) };
      for (const k of ['content-range', 'accept-ranges', 'content-encoding']) if (s.headers[k]) out[k] = s.headers[k];
      if (q.method === 'GET' && s.statusCode === 200 && !s.headers['content-encoding'] && (/mpegurl/i.test(type) || /\.m3u8$/i.test(u.pathname))) { // lista HLS jest mała; zwykłe listy M3U z kanałami idą dalej bez zmian
        const a = []; let n = 0; s.on('data', (d) => { n += d.length; if (n > 4e6) { s.destroy(); end(r, 502); } else a.push(d); }); s.on('end', () => { if (r.headersSent) return; let t = Buffer.concat(a).toString('utf8'); if (/^\uFEFF?\s*#EXTM3U/.test(t) && /#EXT-X-/.test(t)) t = playlist(t, u.href); end(r, 200, t, out); }); s.on('error', () => end(r, 502)); return;
      }
      if (s.headers['content-length']) out['Content-Length'] = s.headers['content-length']; r.writeHead(s.statusCode, out); s.on('error', () => r.destroy()); s.pipe(r);
    });
    const stop = () => c.destroy(), gone = () => r.removeListener('close', stop); r.on('close', stop);
    c.setTimeout(30000, () => c.destroy(new Error('czas'))); c.on('error', () => end(r, 502)); c.end();
  }
  /* /ff?u=…: sprawdza kanał i przygotowuje zamianę; /f/<klucz>: gotowy strumień MPEG-TS */
  async function convert(q, r, ip, p) {
    const json = (o) => end(r, 200, JSON.stringify(o), { 'Content-Type': 'application/json' }); let u; try { u = new URL(p.get('u') || ''); } catch { return end(r, 400); }
    if (!ff || !/^https?:$/.test(u.protocol) || u.href.length > 4000) return json({ error: 'none' }); const c = forTv(ip); if (!c.ff.has()) return json({ error: 'none' });
    const host = u.hostname.replace(/^\[|\]$/g, ''); if (await new Promise((ok) => (net.isIP(host) ? ok(isOut(host)) : lookup(host, {}, (e) => ok(!!e))))) return json({ error: 'network' });
    const o = await c.ff.open({ url: u.href, start: +p.get('s') || 0, hevc: p.get('h') === '1', hevc10: p.get('t') === '1' }); if (o.error) return json({ error: o.error });
    c.from = o.url; json({ url: '/f' + new URL(o.url).pathname, video: o.video, audio: o.audio, dur: o.dur });
  }
  function converted(r, ip, key) {
    const c = conv.get(ip); if (!c || !c.from || new URL(c.from).pathname !== key) return end(r, 404);
    const g = http.get(c.from, { agent: false }, (s) => { r.writeHead(s.statusCode, { 'Content-Type': 'video/mp2t', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); s.on('error', () => r.destroy()); s.pipe(r); }); g.on('error', () => end(r, 502)); r.on('close', () => g.destroy());
  }
  function serve(q, r) {
    const ip = plain(q.socket.remoteAddress), m = /^([\d.]+):(\d+)$/.exec(q.headers.host || '');
    if (!allowed(ip) || !m || +m[2] !== port || (!check && !addresses().includes(m[1]))) { r.destroy(); return; } // obca sieć albo cudza strona podszywająca się pod ten adres
    if (q.method !== 'GET' && q.method !== 'HEAD') return end(r, 405);
    let u; try { u = new URL(q.url, 'http://x'); } catch { return end(r, 400); } const c = /^\/(\d{6})\/?$/.exec(u.pathname); if (c) return enter(q, r, ip, c[1]);
    if (!logged(q)) return end(r, 403, note('🔒')); if (u.pathname === '/') return end(r, 302, '', { Location: '/app/index.html' });
    if (u.pathname === '/p') { const t = u.searchParams.get('u'); return t ? pull(q, r, t, 0) : end(r, 400); }
    if (u.pathname === '/ff') { convert(q, r, ip, u.searchParams).catch(() => end(r, 500)); return; } if (u.pathname.startsWith('/f/')) return converted(r, ip, u.pathname.slice(2));
    let p; try { p = decodeURIComponent(u.pathname); } catch { return end(r, 400); } if (p.startsWith('/app/') && !p.includes('\0')) return asset(q, r, p === '/app/' ? 'index.html' : p.slice(5)); end(r, 404);
  }
  const state = () => ({ on: !!srv, code: conf ? conf.code : '', urls: srv ? addresses().slice(0, 3).map((a) => `http://${a}:${port}/${conf.code}`) : [] });
  async function start() {
    if (srv) return state(); if (!fs.existsSync(path.join(root, 'index.html'))) return { on: false, error: 'brak' }; load();
    for (const p of PORTS) { const s = http.createServer(serve); try { await new Promise((ok, no) => { s.once('error', no); s.listen(p, '0.0.0.0', ok); }); } catch { continue; } s.on('error', () => { /* pojedyncze połączenie */ }); s.on('connection', (k) => { socks.add(k); k.on('close', () => socks.delete(k)); }); s.maxConnections = 200; srv = s; port = p; break; }
    return srv ? state() : { on: false, error: 'port' };
  }
  function stop() { calm(); if (srv) { srv.close(); for (const k of socks) k.destroy(); srv = null; } return state(); }
  return { start, stop, state, newCode() { fresh(); calm(); for (const k of socks) k.destroy(); return state(); } };
};
Object.assign(module.exports, { home, banned, playlist });

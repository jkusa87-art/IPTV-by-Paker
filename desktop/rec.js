/* Nagrywanie na komputerze: ffmpeg zapisuje kanał bez zmiany jakości (sam strumień, plik .ts), a gdy serwer urwie nadawanie, łączy się od nowa i dopisuje do tego samego pliku.
   Nagrywany kanał można oglądać z tego samego połączenia (adres 127.0.0.1 z jednorazowym kluczem), bo wielu dostawców pozwala tylko na jedno. */
const http = require('http'), path = require('path'), fs = require('fs'), crypto = require('crypto'), { spawn } = require('child_process');
const ff = require('./ff.js'), PROTO = 'http,https,tcp,tls,crypto,hls,udp,rtp,rtmp,rtsp', OK = /^(https?|rtmp|rtsp|udp|rtp):\/\/[^\s\u0000-\u001f]+$/i, WAIT = [500, 1000, 2000, 4000, 8000, 15000], LOW = 300e6, MAX = 24 * 3600000;
const str = (v, n) => String(v == null ? '' : v).slice(0, n), clean = (s) => str(s, 120).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');

/* Miejsca pełnych klatek w strumieniu: oglądanie nagrywanego kanału zaczyna się od takiej klatki. */
function marks() {
  let rest = Buffer.alloc(0), at = 0; const list = [];
  return { list, add(b, base) {
    if (!rest.length) at = base; let d = rest.length ? Buffer.concat([rest, b]) : b, i = 0;
    while (i + 188 <= d.length) { if (d[i] !== 0x47) { i++; continue; } const ad = d[i + 3] >> 4 & 3; if (ad & 2 && d[i + 4] > 0 && d[i + 5] & 0x40 && d[i + 1] & 0x40) { const p = i + 5 + d[i + 4]; if (p + 4 < i + 188 && !d[p] && !d[p + 1] && d[p + 2] === 1 && d[p + 3] >> 4 === 14) { list.push([at + i, Date.now()]); if (list.length > 60) list.shift(); } } i += 188; }
    rest = Buffer.from(d.subarray(i)); at += i;
  } };
}

module.exports = function rec(opt) {
  const live = new Map(); let items = [], srv = null, port = 0, key = '', saveT = 0, shut = false, block = 0;
  const load = () => { try { const a = JSON.parse(fs.readFileSync(opt.file(), 'utf8')); if (Array.isArray(a)) items = a.filter((x) => x && x.id); } catch { /* pierwszy raz */ } };
  const save = () => { try { fs.mkdirSync(path.dirname(opt.file()), { recursive: true }); fs.writeFileSync(opt.file(), JSON.stringify(items)); } catch { /* dysk tylko do odczytu */ } };
  const pub = (x) => { const { url, ua, st, ...o } = x; return Object.assign(o, x.state === 'done' ? { gone: !fs.existsSync(x.path) } : {}); };
  const free = () => { try { const s = fs.statfsSync(opt.dir()); return s.bavail * s.bsize; } catch { return -1; } };
  const state = () => ({ items: items.map(pub), free: free(), base: port ? `http://127.0.0.1:${port}/${key}` : '' });
  const tell = (now) => { if (now) save(); clearTimeout(saveT); saveT = setTimeout(() => opt.onChange(state()), now ? 0 : 200); };
  const kill = (c) => { if (c && c.exitCode === null) { try { c.kill('SIGKILL'); } catch { /* już skończył */ } } };

  function server() {
    if (srv) return Promise.resolve(); key = crypto.randomBytes(18).toString('hex');
    return new Promise((ok, no) => {
      srv = http.createServer((q, r) => {
        const m = new RegExp('^/' + key + '/(live|file)/([\\w-]+)$').exec(q.url || ''), x = m && items.find((i) => i.id === m[2]);
        if (!x || !['GET', 'HEAD'].includes(q.method) || !/^127\.0\.0\.1:\d+$/.test(q.headers.host || '')) { r.writeHead(404); return r.end(); }
        const h = { 'Content-Type': 'video/mp2t', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };
        if (m[1] === 'live') return tail(x, r, h);
        let size; try { size = fs.statSync(x.path).size; } catch { r.writeHead(404); return r.end(); }
        const g = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), a = g ? +g[1] : 0, b = g && g[2] ? Math.min(+g[2], size - 1) : size - 1; if (a > b) { r.writeHead(416, { 'Content-Range': 'bytes */' + size }); return r.end(); }
        r.writeHead(g ? 206 : 200, { ...h, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(g ? { 'Content-Range': `bytes ${a}-${b}/${size}` } : {}) }); if (q.method === 'HEAD') return r.end();
        const s = fs.createReadStream(x.path, { start: a, end: b }); s.on('error', () => r.destroy()); s.pipe(r); r.on('close', () => s.destroy());
      });
      srv.on('error', no); srv.listen(0, '127.0.0.1', () => { port = srv.address().port; ok(); });
    });
  }
  /* podgląd nagrywanego kanału: od ostatniej pełnej klatki sprzed kilku sekund, a potem za rosnącym plikiem */
  async function tail(x, r, h) {
    let open = true, fd = null; r.on('close', () => { open = false; }); const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), t0 = Date.now();
    while (open && live.has(x.id) && !live.get(x.id).marks.list.length && Date.now() - t0 < 25000) await nap(150);
    const j = live.get(x.id); if (!open) return; if (!j || !j.marks.list.length) { r.writeHead(502, { 'Access-Control-Allow-Origin': '*' }); return r.end(); }
    const old = j.marks.list.filter((p) => p[1] < Date.now() - 4000), pick = old.length ? old[old.length - 1] : j.marks.list[0]; let pos = Math.max(0, pick[0] - 3 * 188); r.writeHead(200, h);
    try {
      fd = await fs.promises.open(x.path, 'r'); const b = Buffer.alloc(262144);
      while (open) { const { bytesRead: n } = await fd.read(b, 0, b.length, pos); if (n) { pos += n; if (!r.write(Buffer.from(b.subarray(0, n)))) await new Promise((ok) => { r.once('drain', ok); r.once('close', ok); }); } else { if (!live.has(x.id)) break; await nap(120); } }
    } catch { /* plik zniknął */ } finally { if (fd) await fd.close().catch(() => {}); r.end(); }
  }

  function input(x, url) {
    const a = ['-hide_banner', '-nostdin', '-protocol_whitelist', PROTO], ua = str(x.ua || opt.ua(), 400).replace(/[\r\n]/g, '');
    if (/^https?:/i.test(url)) { if (ua) a.push('-user_agent', ua); a.push('-rw_timeout', '15000000'); }
    return a.concat('-fflags', '+genpts+discardcorrupt', '-probesize', '5000000', '-analyzeduration', '4000000', '-i', url, '-map', '0:v:0?', '-map', '0:a?', '-sn', '-dn', '-c', 'copy', '-max_muxing_queue_size', '2048');
  }
  async function run(j) {
    const x = j.x; if (!live.has(x.id)) return; let url = x.url;
    if (x.st) { try { url = await opt.resolve(pub(x), x.st); } catch { url = ''; } if (!live.has(x.id)) return; }
    if (!OK.test(url || '')) { x.err = x.st ? 'MAC' : 'data'; return again(j); }
    const off = j.first ? (Date.now() - j.first) / 1000 : 0, c = (j.child = spawn(opt.binary(), input(x, url).concat('-output_ts_offset', off.toFixed(3), '-f', 'mpegts', '-mpegts_flags', '+resend_headers+pat_pmt_at_frames', '-flush_packets', '1', 'pipe:1'), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })); let t = ''; j.seen = Date.now(); let got = 0;
    c.stderr.on('data', (d) => { t = (t + d).slice(-6000); }); c.on('error', () => { t += '\nstart'; });
    c.stdout.on('data', (d) => {
      if (!live.has(x.id)) return; if (!j.first) j.first = Date.now(); j.seen = Date.now(); got += d.length; if (got > 500000) j.n = 0; x.err = '';
      try { let p = 0; while (p < d.length) p += fs.writeSync(j.fd, d, p); } catch (e) { const more = x.size > 3.9e9 && Date.now() < late(x); end(j, more ? '' : 'DISK'); if (more) next(x); return; } // pamięć USB (FAT32) mieści pliki do 4 GB
      j.marks.add(d, x.size); x.size += d.length;
    });
    c.on('close', () => { if (j.child !== c || !live.has(x.id)) return; j.child = null; if (!got) x.err = ff.why(t); again(j); });
  }
  function next(x) { const t = x.title || x.chan, m = / \((\d+)\)$/.exec(t), o = { ...x, id: crypto.randomBytes(8).toString('hex'), title: t.replace(/ \(\d+\)$/, '') + ` (${(m ? +m[1] : 1) + 1})`, start: Date.now(), size: 0, err: '', state: 'wait' }; for (const k of ['path', 'file', 'began', 'ended']) delete o[k]; items.push(o); begin(o); }
  function again(j) { clearTimeout(j.t); j.t = setTimeout(() => run(j), WAIT[Math.min(j.n++, WAIT.length - 1)]); }
  async function begin(x) {
    if (live.has(x.id)) return; if (!opt.binary()) { x.state = 'bad'; x.err = 'none'; return tell(true); }
    const f = free(); if (f >= 0 && f < LOW) { x.state = 'bad'; x.err = 'DISK'; return tell(true); }
    const j = { x, n: 0, child: null, first: 0, seen: Date.now(), marks: marks(), fd: null }; live.set(x.id, j); x.state = 'rec'; x.err = '';
    try {
      const d = new Date(), z = (n) => String(n).padStart(2, '0'), b = [clean(x.title) || clean(x.chan), clean(x.title) ? clean(x.chan) : '', `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}`].filter(Boolean).join(' - ');
      if (x.path && fs.existsSync(x.path)) { x.size = fs.statSync(x.path).size; j.fd = fs.openSync(x.path, 'a'); j.first = x.began || Date.now(); } // program zamknięto w trakcie: dopisujemy
      else { const dir = opt.dir(); for (let i = 1; ; i++) { const p = path.join(dir, b + (i > 1 ? ` (${i})` : '') + '.ts'); try { j.fd = fs.openSync(p, 'wx'); x.path = p; break; } catch (e) { if (e.code !== 'EEXIST' || i > 50) throw e; } } x.size = 0; x.began = Date.now(); }
      x.file = path.basename(x.path); await server();
    } catch { live.delete(x.id); x.state = 'bad'; x.err = 'DISK'; return tell(true); }
    awake(); tell(true); run(j);
  }
  function end(j, err) {
    const x = j.x; if (!live.has(x.id)) return; live.delete(x.id); clearTimeout(j.t); kill(j.child); try { fs.closeSync(j.fd); } catch { /* już zamknięty */ }
    x.ended = Date.now(); if (err) x.err = err; if (x.size > 0) x.state = 'done'; else { x.state = 'bad'; if (!x.err) x.err = 'timeout'; try { fs.unlinkSync(x.path); } catch { /* nie powstał */ } } awake(); tell(true);
  }
  function awake() { const on = live.size > 0; if (on && !block) block = opt.awake(true) || 1; else if (!on && block) { opt.awake(false, block); block = 0; } }
  const late = (x) => x.end - Math.min(30000, (x.end - x.start) / 2); // na sam koniec programu nie ma już sensu zaczynać
  let k = 0;
  function tick() {
    if (shut) return; const now = Date.now(); k++;
    for (const x of items) if (x.state === 'wait' && now >= x.start) { if (now < late(x)) begin(x); else { x.state = 'bad'; x.err = 'late'; tell(true); } }
    for (const j of [...live.values()]) { if (now >= j.x.end) { end(j); continue; } if (j.child && now - j.seen > 25000) { j.seen = now; if (!j.x.size) j.x.err = 'timeout'; kill(j.child); } if (k % 30 === 0) { const f = free(); if (f >= 0 && f < LOW) end(j, 'DISK'); } }
    if (live.size && k % 2 === 0) tell(k % 30 === 0);
  }
  load(); for (const x of items) if (x.state === 'rec') x.state = Date.now() < late(x) ? 'wait' : x.size ? 'done' : 'bad'; const timer = setInterval(tick, 1000);

  return {
    state, busy: () => live.size, waiting: () => items.filter((x) => x.state === 'wait').length,
    async cmd(op, a) {
      const x = a && items.find((i) => i.id === a.id);
      if (op === 'add' && a && !x) {
        const now = Date.now(), start = Math.max(now, +a.start || 0), end = Math.min(+a.end || 0, start + MAX); if (!(end > now) || (!a.st && !OK.test(str(a.url, 4096)))) return Object.assign(state(), { error: 'data' });
        const o = { id: crypto.randomBytes(8).toString('hex'), ch: str(a.ch, 200), list: str(a.list, 80), chan: str(a.chan, 200), title: str(a.title, 300), logo: str(a.logo, 1000), xx: a.xx ? 1 : 0, url: a.st ? '' : str(a.url, 4096), ua: str(a.ua, 400), start, end, state: 'wait', size: 0, err: '' }; if (a.st) o.st = str(a.st, 4096);
        items.push(o); save(); if (start <= now) await begin(o); else tell(true);
      } else if (op === 'stop' && x) { const j = live.get(x.id); if (j) end(j); else if (x.state === 'wait') { items = items.filter((i) => i !== x); tell(true); } }
      else if (op === 'del' && x) { const j = live.get(x.id); if (j) end(j); if (x.path) { try { fs.unlinkSync(x.path); } catch (e) { if (e.code !== 'ENOENT') return Object.assign(state(), { error: 'DISK' }); } } items = items.filter((i) => i !== x); tell(true); }
      else if (op === 'file' && x && x.path && fs.existsSync(x.path)) { await server(); return { url: `http://127.0.0.1:${port}/${key}/file/${x.id}`, path: x.path }; }
      return state();
    },
    close() { if (shut) return; shut = true; clearInterval(timer); for (const j of [...live.values()]) { clearTimeout(j.t); live.delete(j.x.id); kill(j.child); try { fs.closeSync(j.fd); } catch { /* już zamknięty */ } } save(); if (srv) srv.close(); },
  };
};
module.exports.marks = marks; module.exports.clean = clean;

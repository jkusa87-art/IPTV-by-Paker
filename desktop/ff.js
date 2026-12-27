/* Zapasowy odtwarzacz: ffmpeg otwiera kanał, którego silnik okna nie umie pokazać (dźwięk AC-3, E-AC-3, MP2, DTS, obraz MPEG-2, HEVC bez sprzętu),
   zamienia tylko to, czego brakuje, i podaje wynik oknu przez adres 127.0.0.1 z jednorazowym kluczem. Zawsze działa najwyżej jeden kanał naraz,
   bo wielu dostawców pozwala na jedno połączenie. */
const http = require('http'), path = require('path'), fs = require('fs'), crypto = require('crypto'), { spawn } = require('child_process');
const PROTO = 'http,https,tcp,tls,crypto,hls,udp,rtp,rtmp,rtsp'; // bez „file”: lista nie może otworzyć pliku z dysku
const OK = /^(https?|rtmp|rtsp|udp|rtp):\/\/[^\s\u0000-\u001f]+$/i;

function binary() {
  const n = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const own = process.platform === 'linux' ? String(process.env.PATH || '').split(':').filter((d) => d.startsWith('/')).map((d) => path.join(d, n)) : []; // Linux: najpierw ffmpeg z systemu
  return [process.env.PAKER_FFMPEG, ...own, process.resourcesPath && path.join(process.resourcesPath, 'ff', n), path.join(__dirname, 'ff', `${process.platform}-${process.arch}`, n)].find((f) => f && fs.existsSync(f)) || '';
}
/* co jest w strumieniu: z opisu, który ffmpeg wypisuje przy otwieraniu */
function parse(t) {
  const v = /Stream #\d+:\d+[^\n]*: Video: (\w+)[^\n]*/.exec(t), a = /Stream #\d+:\d+[^\n]*: Audio: (\w+)[^\n]*/.exec(t), d = /Duration: (\d+):(\d+):(\d+)/.exec(t);
  const pix = v ? (/\b(yuvj?4\d\dp\d*(?:le|be)?|nv12|p010le)\b/.exec(v[0]) || [''])[0] : '';
  return { video: v ? v[1] : '', audio: a ? a[1] : '', ten: /10/.test(pix), chroma: /42[24]|444/.test(pix) && !/420/.test(pix), inter: v ? /top first|bottom first|top coded|bottom coded/.test(v[0]) : false, dur: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0 };
}
function why(t) {
  const m = /(?:Server returned|HTTP error) (\d{3})/.exec(t) || /Server returned (4XX|5XX)/.exec(t); if (m) return 'HTTP ' + m[1];
  if (/timed out|Operation not permitted|Connection reset|I\/O error|Input\/output error/i.test(t)) return 'timeout';
  if (/Failed to resolve|Name or service|Connection refused|No route/i.test(t)) return 'network';
  return 'data';
}
module.exports = function ff(opt) {
  const get = (opt && opt.binary) || binary, ua = (opt && opt.ua) || (() => '');
  let srv = null, port = 0, job = null, seq = 0, active = null, closedAt = 0;
  const kill = (c) => { if (c && c.exitCode === null) { try { c.kill('SIGKILL'); } catch { /* już skończył */ } } };
  // kill() only requests termination. Keep the child registered until its
  // close event, including on Windows, where termination is asynchronous.
  function track(c) {
    const entry = { child: c, done: null };
    entry.done = new Promise((resolve) => c.once('close', () => {
      if (active === entry) { active = null; closedAt = Date.now(); }
      resolve();
    }));
    active = entry;
    return c;
  }
  async function ready(valid) {
    while (valid()) {
      if (active) {
        const previous = active;
        kill(previous.child);
        await previous.done;
        continue;
      }
      const remaining = 400 - (Date.now() - closedAt);
      if (remaining > 0) { await new Promise(resolve => setTimeout(resolve, remaining)); continue; }
      return true;
    }
    return false;
  }
  function stop() { seq++; job = null; if (active) kill(active.child); }
  function input(o) {
    const web = /^https?:/i.test(o.url), a = ['-hide_banner', '-nostdin', '-protocol_whitelist', PROTO];
    if (web) { const u = String(ua() || '').replace(/[\r\n]/g, ''); if (u) a.push('-user_agent', u); a.push('-rw_timeout', '15000000'); if (!/\.m3u8?(\?|$)/i.test(o.url)) a.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '4'); }
    a.push('-fflags', '+genpts+discardcorrupt', '-probesize', '4000000', '-analyzeduration', '2500000'); if (o.start > 0) a.push('-ss', String(Math.floor(o.start))); a.push('-i', o.url); return a;
  }
  function probe(o, my) {
    return new Promise((res) => {
      const c = track(spawn(get(), input(o), { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })); let t = ''; if (my === seq) job = { child: c };
      const tm = setTimeout(() => { t += '\nOperation timed out'; kill(c); }, 25000);
      c.stderr.on('data', (d) => { if (t.length < 200000) t += d; }); c.on('error', () => { clearTimeout(tm); res({ error: 'start' }); });
      c.on('close', () => { clearTimeout(tm); const p = parse(t); res(p.video || p.audio ? p : { error: why(t) }); });
    });
  }
  function output(p, o) {
    const a = ['-map', '0:v:0?', '-map', '0:a:0?', '-sn', '-dn', '-max_muxing_queue_size', '2048'];
    const copy = (p.video === 'h264' && !p.ten && !p.chroma) || (p.video === 'hevc' && (p.ten ? o.hevc10 : o.hevc));
    if (p.video) { if (copy) a.push('-c:v', 'copy'); else a.push('-vf', (p.inter || p.video === 'mpeg2video' ? 'yadif=deint=interlaced,' : '') + "scale='min(1920,iw)':-2,format=yuv420p", '-c:v', 'libx264', '-preset', 'superfast', '-tune', 'zerolatency', '-crf', '21', '-maxrate', '9M', '-bufsize', '12M', '-g', '60'); }
    if (p.audio) a.push('-c:a', 'aac', '-ac', '2', '-ar', '48000', '-b:a', '192k', '-af', 'aresample=async=1000');
    a.push('-f', 'mpegts', '-mpegts_flags', '+resend_headers', '-flush_packets', '1', 'pipe:1'); return a;
  }
  function server() {
    if (srv) return Promise.resolve();
    return new Promise((ok, no) => {
      srv = http.createServer(async (q, r) => {
        const j = job; if (!j || !j.key || q.method !== 'GET' || q.url !== '/' + j.key || !/^127\.0\.0\.1:\d+$/.test(q.headers.host || '')) { r.writeHead(404); return r.end(); }
        // A superseded or disconnected request must never launch a new child.
        const request = (j.request = (j.request || 0) + 1);
        const valid = () => job === j && j.request === request && !r.destroyed;
        if (!await ready(valid) || !valid()) { if (!r.destroyed) { r.writeHead(409); r.end(); } return; }
        // Another request may have acquired the slot while this one awaited.
        if (active) { r.writeHead(409); return r.end(); }
        const c = (j.child = track(spawn(get(), input(j.o).concat(output(j.p, j.o)), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }))); let t = '', sent = false;
        c.stderr.on('data', (d) => { t = (t + d).slice(-6000); });
        c.stdout.once('data', () => { sent = true; r.writeHead(200, { 'Content-Type': 'video/mp2t', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); c.stdout.pipe(r); });
        c.on('error', () => { if (!sent) r.writeHead(502); r.end(); }); c.on('close', () => { if (!sent && !r.headersSent) { r.writeHead(502, { 'Access-Control-Allow-Origin': '*' }); } r.end(); });
        r.on('close', () => kill(c));
      });
      srv.on('error', no); srv.listen(0, '127.0.0.1', () => { port = srv.address().port; ok(); });
    });
  }
  async function open(o) {
    stop(); const my = seq;
    if (!o || !OK.test(String(o.url || '')) || String(o.url).length > 4096) return { error: 'data' }; if (!get()) return { error: 'none' };
    o = { url: String(o.url), start: Math.max(0, +o.start || 0), hevc: !!o.hevc, hevc10: !!o.hevc10 };
    if (!await ready(() => my === seq) || my !== seq || active) return { error: 'stop' };
    const p = await probe(o, my); if (my !== seq) return { error: 'stop' }; if (p.error) { job = null; return p; }
    await server(); if (my !== seq) return { error: 'stop' };
    await new Promise((ok) => setTimeout(ok, 400)); if (my !== seq) return { error: 'stop' }; // dostawca musi zauważyć, że poprzednie połączenie się skończyło
    const key = crypto.randomBytes(18).toString('hex'); job = { child: null, key, p, o };
    return { url: `http://127.0.0.1:${port}/${key}`, video: p.video, audio: p.audio, dur: p.dur };
  }
  return { open, stop, has: () => !!get(), close() { stop(); if (srv) srv.close(); } };
};
module.exports.parse = parse; module.exports.why = why;

// Serwer do testu na emulatorze Androida (adb reverse tcp:8099): mała lista Xtream, spakowany przewodnik, wielkie plakaty, wolny adres i film o dużej przepływności.
// „make” przygotowuje pliki (ffmpeg).
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), zlib = require('node:zlib'), { execFileSync } = require('node:child_process');
const dir = path.join(os.tmpdir(), 'paker-film'), film = path.join(dir, 'film.mp4'), poster = path.join(dir, 'plakat.jpg');
if (process.argv[2] === 'make') {
  fs.mkdirSync(dir, { recursive: true }); const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
  ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:r=24,noise=alls=60:allf=t', '-f', 'lavfi', '-i', 'sine=440', '-t', '70', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-b:v', '40M', '-minrate', '40M', '-maxrate', '40M', '-bufsize', '40M', '-x264-params', 'nal-hrd=cbr:force-cfr=1', '-c:a', 'aac', '-movflags', '+faststart', film);
  ff('-f', 'lavfi', '-i', 'testsrc=s=2000x3000', '-frames:v', '1', poster); console.log('film', Math.round(fs.statSync(film).size / 1048576), 'MB'); process.exit(0);
}
const f = (t) => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', NM = 3000;
const send = (q, r, file, type) => {
  const size = fs.statSync(file).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : size - 1;
  r.writeHead(m ? 206 : 200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(m ? { 'content-range': `bytes ${a}-${b}/${size}` } : {}) }); const s = fs.createReadStream(file, { start: a, end: b }); s.pipe(r); r.on('close', () => s.destroy());
};
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action'), json = (x) => r.end(JSON.stringify(x)), base = 'http://127.0.0.1:8099';
  console.log(q.url.slice(0, 120), q.headers.range || '');
  if (u.pathname === '/wolno') return setTimeout(() => r.end('koniec'), 12000);
  if (u.pathname === '/plakat.jpg') return send(q, r, poster, 'image/jpeg');
  if (/\.(mkv|mp4)$/.test(u.pathname)) return send(q, r, film, 'video/mp4');
  if (u.pathname === '/xmltv.php') { const n = Date.now() - 1800000; r.setHeader('content-type', 'application/octet-stream'); return r.end(zlib.gzipSync(`<tv><channel id="tvp1.pl"><display-name>TVP 1</display-name></channel><programme start="${f(n)}" stop="${f(n + 7200000)}" channel="tvp1.pl"><title>Wiadomości testowe</title></programme></tv>`)); }
  if (u.pathname === '/player_api.php') return !a ? json({ user_info: { auth: 1 }, server_info: {} }) : a === 'get_live_categories' ? json([{ category_id: '1', category_name: 'PL| Ogólne' }]) : a === 'get_live_streams' ? json([{ num: 1, name: 'PL| TVP1 FHD', stream_id: 1, category_id: '1' }]) : a === 'get_vod_categories' ? json([{ category_id: '1', category_name: 'PL| Filmy' }])
    : a === 'get_vod_streams' ? json(Array.from({ length: NM }, (_, i) => ({ name: 'Film ' + i, stream_id: i, stream_icon: base + '/plakat.jpg?' + i, category_id: '1', container_extension: 'mp4' }))) : a.startsWith('get_series') ? json([]) : json({});
  r.statusCode = 404; r.end();
}).listen(8099, () => console.log('gotowe'));

// Serwer do testu na emulatorze Androida (adb reverse tcp:8099): mała lista Xtream, spakowany przewodnik, wielkie plakaty, wolny adres i film o dużej przepływności.
// „make” przygotowuje pliki (ffmpeg).
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), zlib = require('node:zlib'), { execFileSync } = require('node:child_process');
const dir = path.join(os.tmpdir(), 'paker-film'), film = path.join(dir, 'film.mp4'), poster = path.join(dir, 'plakat.jpg');
if (process.argv[2] === 'make') {
  fs.mkdirSync(dir, { recursive: true }); const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
  ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:r=24,noise=alls=60:allf=t', '-f', 'lavfi', '-i', 'sine=440', '-t', '70', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-b:v', '40M', '-minrate', '40M', '-maxrate', '40M', '-bufsize', '40M', '-x264-params', 'nal-hrd=cbr:force-cfr=1', '-c:a', 'aac', '-movflags', '+faststart', film);
  ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:r=25', '-f', 'lavfi', '-i', 'sine=440:r=48000', '-t', '120', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '25', '-b:v', '800k', '-c:a', 'aac', '-f', 'mpegts', path.join(dir, 'zywo.ts'));
  fs.writeFileSync(path.join(dir, 'klucz.bin'), Buffer.from('0123456789abcdef')); fs.writeFileSync(path.join(dir, 'klucz.txt'), 'klucz.bin\n' + path.join(dir, 'klucz.bin') + '\n');
  ff('-i', path.join(dir, 'zywo.ts'), '-c', 'copy', '-f', 'hls', '-hls_time', '2', '-hls_list_size', '0', '-hls_key_info_file', path.join(dir, 'klucz.txt'), '-hls_segment_filename', path.join(dir, 'h%03d.ts'), path.join(dir, 'h.m3u8'));
  fs.writeFileSync(path.join(dir, 'n.srt'), '1\n00:00:00,000 --> 00:00:30,000\nNapis próbny\n'); ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:r=25:d=30', '-i', path.join(dir, 'n.srt'), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '25', '-c:s', 'srt', '-metadata:s:s:0', 'language=pol', '-disposition:s:0', 'default', path.join(dir, 'napisy.mkv'));
  ff('-f', 'lavfi', '-i', 'testsrc=s=2000x3000', '-frames:v', '1', poster); console.log('film', Math.round(fs.statSync(film).size / 1048576), 'MB'); process.exit(0);
}
const f = (t) => new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', NM = 3000;
const send = (q, r, file, type) => {
  const size = fs.statSync(file).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : size - 1;
  r.writeHead(m ? 206 : 200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(m ? { 'content-range': `bytes ${a}-${b}/${size}` } : {}) }); const s = fs.createReadStream(file, { start: a, end: b }); s.pipe(r); r.on('close', () => s.destroy());
};
/* kanał na żywo w tempie nadawania: /zywo/cisza.ts za pierwszym razem milknie po kilku sekundach (połączenie wisi), /zywo/urwany.ts się kończy, /zywo/licznik podaje, ile było połączeń */
const hits = {}, broke = {}, t0 = Date.now(); let recNow = 0, recMost = 0;
const live = (q, r, name) => {
  const n = hits[name] = (hits[name] || 0) + 1, all = fs.readFileSync(path.join(dir, 'zywo.ts')), per = Math.ceil(all.length / 120 / 188) * 188, bad = !broke[name] && name !== 'dobry'; let at = per * 3, t = 0;
  r.writeHead(200, { 'content-type': 'video/mp2t', 'access-control-allow-origin': '*' }); r.write(all.subarray(0, at));
  const h = setInterval(() => { t++; if (bad && t > 5) { broke[name] = 1; clearInterval(h); if (name === 'urwany') r.end(); return; } if (at >= all.length) { clearInterval(h); return r.end(); } r.write(all.subarray(at, at += per)); }, 1000); r.on('close', () => clearInterval(h));
};
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), a = u.searchParams.get('action'), json = (x) => r.end(JSON.stringify(x)), base = 'http://127.0.0.1:8099';
  console.log(q.url.slice(0, 120), q.headers.range || '');
  if (u.pathname === '/zywo/licznik') { r.setHeader('access-control-allow-origin', '*'); return json(hits); }
  /* HLS na żywo: lista z kilkoma ostatnimi odcinkami, szyfrowana AES-128; gorsza jakość nie istnieje, więc jej wybór byłby błędem */
  if (u.pathname === '/hls/glowna.m3u8') return r.end('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100000\nbrak.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS="avc1.42e01e,mp4a.40.2"\nzywo.m3u8\n');
  if (u.pathname === '/hls/zywo.m3u8') { const l = fs.readFileSync(path.join(dir, 'h.m3u8'), 'utf8').split('\n'), key = l.find((x) => x.startsWith('#EXT-X-KEY')), segs = []; l.forEach((x, i) => { if (x.startsWith('#EXTINF')) segs.push([x, path.basename(l[i + 1])]); }); const k = Math.floor((Date.now() - t0) / 2000) % (segs.length - 6); return r.end(`#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:${k}\n${key}\n` + segs.slice(k, k + 5).map((x) => x.join('\n')).join('\n') + '\n'); }
  if (/^\/hls\/(h\d+\.ts|klucz\.bin)$/.test(u.pathname)) return send(q, r, path.join(dir, path.basename(u.pathname)), 'video/mp2t');
  if (u.pathname === '/nagranie/licznik') return json([recNow, recMost]);
  if (u.pathname.startsWith('/nagranie/')) { recNow++; recMost = Math.max(recMost, recNow); r.on('close', () => recNow--); return live(q, r, path.basename(u.pathname, '.ts')); }
  if (u.pathname.startsWith('/zywo/')) return live(q, r, path.basename(u.pathname, '.ts'));
  if (u.pathname === '/napisy.mkv') return send(q, r, path.join(dir, 'napisy.mkv'), 'video/x-matroska');
  if (u.pathname === '/wolno') return setTimeout(() => r.end('koniec'), 12000);
  if (u.pathname === '/plakat.jpg') return send(q, r, poster, 'image/jpeg');
  /* użytkownik „tv”: 48 kanałów w 4 grupach z pełnym przewodnikiem, do testu szybkiego ekranu telewizora */
  if (u.searchParams.get('username') === 'tv') {
    if (u.pathname === '/xmltv.php') { const n = Math.floor(Date.now() / 1800000) * 1800000 - 1800000; let s = '<tv>'; for (let i = 0; i < 48; i++) { s += `<channel id="k${i}.pl"><display-name>Kanał ${i}</display-name></channel>`; if (i % 9 !== 5) for (let k = 0; k < 40; k++) s += `<programme start="${f(n + k * 2700000)}" stop="${f(n + (k + 1) * 2700000)}" channel="k${i}.pl"><title>Audycja ${i} część ${k}</title><desc>Opis audycji ${i} części ${k}, trochę dłuższy, żeby zajął więcej niż jeden wiersz na ekranie telewizora.</desc></programme>`; } return r.end(s + '</tv>'); }
    return !a ? json({ user_info: { auth: 1 }, server_info: {} }) : a === 'get_live_categories' ? json(['OGÓLNE', 'FILMOWE', 'SPORTOWE', 'DLA DZIECI'].map((n, i) => ({ category_id: String(i), category_name: 'PL| ' + n }))) : a === 'get_live_streams' ? json(Array.from({ length: 48 }, (_, i) => ({ num: i + 1, name: i === 0 ? '##### PL OGÓLNE #####' : `PL| Kanał ${i} FHD`, stream_id: i + 1, epg_channel_id: i ? `k${i}.pl` : '', stream_icon: i % 3 ? base + '/plakat.jpg?' + i : '', tv_archive: i % 2, tv_archive_duration: 3, category_id: String(i % 4) }))) : json([]);
  }
  if (u.pathname.startsWith('/live/tv/')) return send(q, r, film, 'video/mp4');
  if (/\.(mkv|mp4)$/.test(u.pathname)) return send(q, r, film, 'video/mp4');
  if (u.pathname === '/xmltv.php') { const n = Date.now() - 1800000; r.setHeader('content-type', 'application/octet-stream'); return r.end(zlib.gzipSync(`<tv><channel id="tvp1.pl"><display-name>TVP 1</display-name></channel><programme start="${f(n)}" stop="${f(n + 7200000)}" channel="tvp1.pl"><title>Wiadomości testowe</title></programme></tv>`)); }
  if (u.pathname === '/player_api.php') return !a ? json({ user_info: { auth: 1 }, server_info: {} }) : a === 'get_live_categories' ? json([{ category_id: '1', category_name: 'PL| Ogólne' }]) : a === 'get_live_streams' ? json([{ num: 1, name: 'PL| TVP1 FHD', stream_id: 1, category_id: '1' }]) : a === 'get_vod_categories' ? json([{ category_id: '1', category_name: 'PL| Filmy' }])
    : a === 'get_vod_streams' ? json(Array.from({ length: NM }, (_, i) => ({ name: 'Film ' + i, stream_id: i, stream_icon: base + '/plakat.jpg?' + i, category_id: '1', container_extension: 'mp4' }))) : a.startsWith('get_series') ? json([]) : json({});
  r.statusCode = 404; r.end();
}).listen(8099, () => console.log('gotowe'));

// Pobiera ffmpeg (GPL-3.0, zapasowy odtwarzacz) dla podanych systemów do ff/<system>-<procesor>/ i sprawdza sumy kontrolne.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const BASE = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-';
const OLD = { 'win32-ia32': BASE.replace('b6.1.1', 'b6.0') }; // 32 bity dla starszych Windows są tylko w tym wydaniu
const SHA = {
  'win32-ia32': 'af47ca5de7b9f859f48e4e96ea831bf551b100144b0b871762ab48fba1152f56',
  'win32-x64': '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77', 'linux-x64': 'bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa',
  'darwin-x64': '929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106', 'darwin-arm64': '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa',
};
(async () => {
  for (const k of process.argv.slice(2)) {
    const d = path.join(__dirname, 'ff', k), f = path.join(d, k.startsWith('win32') ? 'ffmpeg.exe' : 'ffmpeg'); if (fs.existsSync(f)) continue;
    let b = null; for (let n = 0; n < 4 && !b; n++) { try { const r = await fetch((OLD[k] || BASE) + k + '.gz'); if (!r.ok) throw new Error('HTTP ' + r.status); b = Buffer.from(await r.arrayBuffer()); } catch (e) { console.log(k, e.message); await new Promise((ok) => setTimeout(ok, 5000)); } }
    if (!b || crypto.createHash('sha256').update(b).digest('hex') !== SHA[k]) throw new Error('ffmpeg ' + k + ': zła suma kontrolna albo brak pliku');
    fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, zlib.gunzipSync(b), { mode: 0o755 }); console.log('ffmpeg', k, fs.statSync(f).size);
  }
})().catch((e) => { console.error(e); process.exit(1); });

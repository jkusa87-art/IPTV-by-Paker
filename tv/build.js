/* Pakiety na telewizory z tych samych plików shared/: node tv/build.js
   Wynik: tv/out/samsung (projekt Tizen), tv/out/IPTV-Samsung-unsigned.wgt, tv/out/lg, tv/out/IPTV-LG.ipk
   Telewizory mają stare przeglądarki (Samsung 2018 = Chromium 56, LG 2018 = Chromium 53), więc kod i styl są przepisywane na starszą składnię. */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'out'), shared = path.join(root, 'shared');
const mod = path.join(__dirname, 'node_modules'), esbuild = require(path.join(mod, 'esbuild')), regexpu = require(path.join(mod, 'regexpu-core'));
const version = JSON.parse(fs.readFileSync(path.join(root, 'desktop/package.json'), 'utf8')).version;
const read = (f) => fs.readFileSync(f, 'utf8'), ver = (s) => s.replace(/__VERSION__/g, version);
/* \p{L} w wyrażeniach zna dopiero Chromium 64: każde takie wyrażenie zamieniamy na listę liter */
const acorn = require(path.join(mod, 'acorn'));
function letters(code) {
  let out = '', at = 0;
  for (const t of acorn.tokenizer(code, { ecmaVersion: 'latest' })) if (t.type.label === 'regexp' && /\\p\{/i.test(t.value.pattern)) {
    out += code.slice(at, t.start) + `/${regexpu(t.value.pattern, t.value.flags, { unicodePropertyEscapes: 'transform' })}/${t.value.flags}`; at = t.end;
  }
  return out + code.slice(at);
}
const js = (code) => { const c = esbuild.transformSync(letters(code), { loader: 'js', target: 'es2015', charset: 'utf8' }).code; if (/\\p\{[A-Z]/.test(c)) throw new Error('\\p{…} nie działa na starych telewizorach'); return c; };

/* Styl: esbuild nie rozpisuje :is() i min(), a stara przeglądarka wyrzuca wtedy całą regułę */
function split(s) { const a = []; let d = 0, w = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { a.push(w); w = ''; } else w += c; } return a.concat(w).map((x) => x.trim()); }
function flat(sel) {
  const i = sel.indexOf(':is('); if (i < 0) return [sel];
  let d = 0, e = i + 3; for (; e < sel.length; e++) { if (sel[e] === '(') d++; if (sel[e] === ')' && !--d) break; }
  return [].concat(...split(sel.slice(i + 4, e)).map((x) => flat(sel.slice(0, i) + x + sel.slice(e + 1))));
}
/* min(), max() i clamp() bez wyboru: pierwsza wartość, a w clamp() środkowa */
function plain(v) {
  for (let m; (m = /\b(min|max|clamp)\(/.exec(v));) { let d = 0, e = m.index + m[1].length; for (; e < v.length; e++) { if (v[e] === '(') d++; if (v[e] === ')' && !--d) break; } v = v.slice(0, m.index) + split(v.slice(m.index + m[0].length, e)).filter((x) => m[1] !== 'min' || x !== '100%')[m[1] === 'clamp' ? 1 : 0] + v.slice(e + 1); }
  return v;
}
function css(text) {
  text = text.replace(/\/\*[^]*?\*\//g, '').replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, body) => {
    if (/^\s*(@|from|to|\d+%)/.test(sel)) return all;
    const list = [].concat(...split(sel.trim()).map(flat)), old = list.filter((s) => !/:has\(|:focus-visible/.test(s)); let fresh = list.filter((s) => !old.includes(s));
    body = body.split(';').map((x) => { const m = /^\s*([\w-]+)\s*:([^]*)$/.exec(x); if (!m || !/\b(min|max|clamp)\(/.test(m[2])) return x; const v = plain(m[2]); return m[1].startsWith('--') || /calc\(/.test(m[2]) ? `${m[1]}:${v}` : `${m[1]}:${v};${x}`; }).join(';');
    body = body.replace(/display:\s*grid;\s*place-items:\s*center/, 'display: flex; align-items: center; justify-content: center').replace(/hsl\(((?:[^,%])+?) ([\d.]+%) ([\d.]+%)\)/g, 'hsl($1, $2, $3)');
    const g = body.match(/(?:^|;)\s*gap:\s*(\d+px)/), flex = /display:\s*(inline-)?flex/.test(body), grid = /display:\s*grid/.test(body);
    let r = '';
    if (old.length) r += `${old.join(', ')} {${body}}\n`;
    /* :focus-visible zna dopiero Chromium 86 (Samsung od 2022 roku), a na telewizorze jest tylko pilot, więc wystarcza :focus */
    fresh = fresh.map((s) => s.replace(/:focus-visible/g, ':focus'));
    for (const s of fresh) r += `${s} {${body}}\n`; // osobno, bo nieznany selektor unieważnia całą listę
    if (g && !grid && old.length) { const col = /flex-direction:\s*column/.test(body); r += old.map((s) => `${/^html\b/.test(s) ? s.replace(/^html/, 'html.nogap') : 'html.nogap ' + s} > * + *`).join(', ') + ` { ${col ? 'margin-top' : 'margin-left'}: ${g[1]}; }\n`; }
    return r;
  });
  return esbuild.transformSync(text, { loader: 'css', target: ['chrome53'], charset: 'utf8' }).code;
}

fs.rmSync(out, { recursive: true, force: true });
const app = path.join(out, 'app'); fs.mkdirSync(path.join(app, 'lib'), { recursive: true });
for (const f of ['app.js', 'core.js', 'i18n.js', 'jobs.js', 'subs.js', 'paker-theme.js']) fs.writeFileSync(path.join(app, f), js(read(path.join(shared, f))));
/* bez paska z innymi programami i bez pytania o nową wersję (robi to sklep telewizora); zostaje pilot i klawiatura ekranowa */
const ads = read(path.join(shared, 'paker-ads.js')), a = ads.indexOf('/* Klawiatura telewizora'), b = ads.indexOf('/* Paker – pytanie o nową wersję');
if (a < 0 || b < a) throw new Error('paker-ads.js: brak pilota');
fs.writeFileSync(path.join(app, 'pilot.js'), js(ads.slice(a, b)));
fs.writeFileSync(path.join(app, 'start.js'), ver(read(path.join(__dirname, 'src/start.js'))));
fs.writeFileSync(path.join(app, 'stare.js'), [read(path.join(mod, 'core-js-bundle/minified.js')), read(path.join(mod, 'abortcontroller-polyfill/dist/abortcontroller-polyfill-only.js')), read(path.join(mod, 'fflate/umd/index.js')), read(path.join(__dirname, 'src/unzip.js'))].join('\n;\n').replace(/\/\/# sourceMappingURL.*$/gm, ''));
/* nazwy krajów po ludzku: Intl.DisplayNames jest dopiero od Chromium 81 */
const langs = Object.keys(JSON.parse(JSON.stringify(require(path.join(shared, 'i18n.js')).NAMES))), codes = [];
for (let i = 65; i < 91; i++) for (let j = 65; j < 91; j++) { const c = String.fromCharCode(i, j); if (new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(c)) codes.push(c); }
fs.writeFileSync(path.join(app, 'kraje.js'), `(function(){if(window.Intl&&Intl.DisplayNames)return;var C=${JSON.stringify(codes.join(' '))}.split(' '),N=${JSON.stringify(Object.fromEntries(langs.map((l) => { const d = new Intl.DisplayNames([l], { type: 'region' }); return [l, codes.map((c) => d.of(c)).join('|')]; })))};
Intl.DisplayNames=function(l){var a=(N[l[0]]||N.en).split('|');this.of=function(c){var i=C.indexOf(c);return i<0?c:a[i];};};})();\n`);
fs.writeFileSync(path.join(app, 'telefon.js'), read(path.join(mod, 'tweetnacl/nacl-fast.min.js')) + '\n;' + read(path.join(__dirname, 'src/telefon.js')));
fs.copyFileSync(path.join(__dirname, 'src/dom.js'), path.join(app, 'dom.js'));
/* wątek w jednym pliku i ten sam kod jako tekst, gdy telewizor nie otworzy go z pliku (app.js: wkMake) */
const wt = read(path.join(shared, 'worker.js')), IMP = "importScripts('core.js', 'jobs.js');"; if (!wt.includes(IMP)) throw new Error('worker.js: importScripts');
const watek = ['stare.js', 'core.js', 'jobs.js'].map((f) => read(path.join(app, f))).concat(js(wt.replace(IMP, ''))).join('\n;\n');
fs.writeFileSync(path.join(app, 'worker.js'), watek); fs.writeFileSync(path.join(app, 'watek.js'), 'window.PakerWatek=' + JSON.stringify(watek).replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16)) + ';');
fs.writeFileSync(path.join(app, 'style.css'), css(read(path.join(shared, 'style.css'))) + '\n' + read(path.join(__dirname, 'src/tv.css')));
for (const f of ['hls.min.js', 'mpegts.js', 'qrcode.js']) fs.copyFileSync(path.join(shared, 'lib', f), path.join(app, 'lib', f));
for (const f of ['icon.png', 'icon-anim.webp']) fs.copyFileSync(path.join(shared, f), path.join(app, f));
fs.copyFileSync(path.join(root, 'LICENSE.txt'), path.join(app, 'LICENSE.txt')); fs.copyFileSync(path.join(root, 'THIRD-PARTY-NOTICES.txt'), path.join(app, 'THIRD-PARTY-NOTICES.txt'));
let html = read(path.join(shared, 'index.html'));
const swap = (x, y) => { if (!html.includes(x)) throw new Error('index.html: ' + x); html = html.replace(x, y); };
swap('width=device-width,initial-scale=1,viewport-fit=cover', 'width=1280, user-scalable=no'); // telewizor sam powiększa do 1920 × 1080
swap('<link rel="manifest" href="manifest.webmanifest">', '');
swap('<script src="paker-theme.js"></script>', '<script src="$WEBAPIS/webapis/webapis.js"></script><script src="stare.js"></script><script src="dom.js"></script><script src="kraje.js"></script><script src="start.js"></script><script src="telefon.js"></script><script src="watek.js"></script><script src="paker-theme.js"></script>');
swap('<script src="paker-ads.js" data-app="iptv" data-compact data-wersja="nie" defer></script>', '<script src="pilot.js"></script>');
fs.writeFileSync(path.join(app, 'index.html'), html);

/* Hisense i inne telewizory z systemem VIDAA otwierają program ze strony: tv/out/vidaa → pakersoft.com/vidaa/iptv/ */
const vi = path.join(out, 'vidaa'), fix = (f, x, y) => { const p = path.join(vi, f), t = read(p); if (t.split(x).length !== 2) throw new Error(`vidaa ${f}: ${x}`); fs.writeFileSync(p, t.replace(x, () => y)); };
fs.cpSync(app, vi, { recursive: true }); fs.copyFileSync(path.join(__dirname, 'src/vidaa.js'), path.join(vi, 'vidaa.js'));
fix('index.html', '<script src="$WEBAPIS/webapis/webapis.js"></script>', ''); fix('index.html', '<script src="start.js">', '<script src="vidaa.js"></script><script src="start.js">');
/* adresy http i tak są tu zablokowane, więc przeglądarka od razu próbuje tego samego adresu przez https: lista, kanały i okładki */
/* wątek w tle nie przejmuje tej zasady ze strony, więc zamienia adresy sam */
const wv = "(function(){var f=self.fetch;self.fetch=function(u,o){return f.call(self,typeof u==='string'?u.replace(/^http:/i,'https:'):u,o);};})();\n" + watek;
fs.writeFileSync(path.join(vi, 'worker.js'), wv); fs.writeFileSync(path.join(vi, 'watek.js'), 'window.PakerWatek=' + JSON.stringify(wv).replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16)) + ';');
fix('index.html', '<title>', '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"><title>');
/* strona https nie otworzy listy http ani serwera bez zgody CORS: mówimy o tym na początku i przy błędzie połączenia */
const WEB = "T('Wersja przeglądarkowa: działają pliki M3U oraz listy i strumienie HTTPS, które serwer udostępnia przeglądarce (CORS). Pozostałe listy odtworzysz w programie na komputer lub Androida.')", raw = read(path.join(shared, 'app.js'));
let code = raw; for (const [x, y] of [["if (!android && !desktop && !TV) btn += ", "if (TV) btn += "], ["return k === 'NETWORK' ? T('Błąd połączenia lub danych.') :", `return k === 'NETWORK' ? T('Błąd połączenia lub danych.') + ' ' + ${WEB} :`]]) { if (code.split(x).length !== 2) throw new Error('app.js: ' + x); code = code.replace(x, () => y); }
fs.writeFileSync(path.join(vi, 'app.js'), js(code));
/* nowa zawartość = nowy adres pliku, bo telewizory długo trzymają stare */
fs.writeFileSync(path.join(vi, 'index.html'), read(path.join(vi, 'index.html')).replace(/((?:src|href)=")([\w./-]+\.(?:js|css))"/g, (m, a, f) => `${a}${f}?v=${require('crypto').createHash('sha1').update(fs.readFileSync(path.join(vi, f))).digest('hex').slice(0, 8)}"`).replace('<title>', '<meta name="robots" content="noindex"><title>'));

/* ten sam program podawany w domu z komputera (desktop/telewizor.js): bez https, a listy i strumienie pobiera komputer spod /p?u= */
const pc = path.join(root, 'desktop/telewizor'); fs.rmSync(pc, { recursive: true, force: true }); fs.cpSync(app, pc, { recursive: true }); fs.copyFileSync(path.join(__dirname, 'src/vidaa.js'), path.join(pc, 'vidaa.js'));
const MOST = read(path.join(__dirname, 'src/komputer.js')); fs.writeFileSync(path.join(pc, 'komputer.js'), MOST);
{ const x = "{ type: 'mpegts', isLive: live, url }", t = read(path.join(shared, 'app.js')); if (t.split(x).length !== 2) throw new Error('app.js: ' + x); fs.writeFileSync(path.join(pc, 'app.js'), js(t.replace(x, "{ type: 'mpegts', isLive: live, url: window.PakerKomputer(url) }"))); } // mpegts.js pobiera w swoim wątku, do którego zamiana adresów nie sięga
fs.writeFileSync(path.join(pc, 'worker.js'), MOST + '\n;' + watek); fs.writeFileSync(path.join(pc, 'watek.js'), ''); // wątek zawsze z pliku, bo z adresu blob: nie dałoby się pytać komputera
fs.writeFileSync(path.join(pc, 'index.html'), read(path.join(pc, 'index.html')).replace('<script src="$WEBAPIS/webapis/webapis.js"></script>', '<script src="komputer.js"></script>').replace('<script src="start.js">', '<script src="vidaa.js"></script><script src="start.js">'));
if (process.argv.includes('--komputer')) { console.log('OK komputer', version); process.exit(0); }

const sam = path.join(out, 'samsung'), lg = path.join(out, 'lg');
for (const d of [sam, lg]) fs.cpSync(app, d, { recursive: true });
fs.writeFileSync(path.join(lg, 'index.html'), html.replace('<script src="$WEBAPIS/webapis/webapis.js"></script>', '')); // to jest tylko w telewizorach Samsung
fs.writeFileSync(path.join(sam, 'config.xml'), ver(read(path.join(__dirname, 'config.xml'))));
fs.writeFileSync(path.join(lg, 'appinfo.json'), ver(read(path.join(__dirname, 'appinfo.json'))));
for (const n of ['icon80.png', 'icon130.png']) fs.copyFileSync(path.join(__dirname, 'img', n), path.join(lg, n));
execFileSync('zip', ['-qr9X', path.join(out, 'IPTV-Samsung-unsigned.wgt'), '.'], { cwd: sam });
execFileSync(process.execPath, [path.join(mod, '@webos-tools/cli/bin/ares-package.js'), lg, '-o', out, '--no-minify'], { stdio: 'inherit' });
fs.renameSync(path.join(out, `com.pakersoft.iptv_${version}_all.ipk`), path.join(out, 'IPTV-LG.ipk'));
require('./strona.js');
console.log('OK', version, fs.readdirSync(out).join(' '));

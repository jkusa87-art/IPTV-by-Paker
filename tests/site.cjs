// Okno serwisu w prawdziwej przeglądarce: własny profil, pełne okno, zgoda na cookie. EXE=ścieżka [PELNE=1]
const http = require('node:http'), os = require('node:os'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), openApp = require('../desktop/site.js');
const seen = []; let max = '';
const page = (n) => `<!doctype html><meta charset=utf-8><title>Serwis ${n}</title><body><h1>${n}</h1><div id=z role=dialog style="position:fixed;bottom:0;background:#fff">Za Twoją zgodą, my i nasi partnerzy (1043) używamy plików cookie. <button onclick="fetch('/wiecej${n}')">Dowiedz się więcej</button><button onclick="fetch('/tak${n}');z.remove()">Zaakceptuj i zamknij</button></div>`;
const s = http.createServer((q, r) => { seen.push(q.url); r.setHeader('content-type', 'text/html'); r.end(/^\/[AB]$/.test(q.url) ? page(q.url[1]) : ''); });
const until = async (f, n) => { for (let i = 0; i < 80; i++) { if (f()) return; await new Promise((ok) => setTimeout(ok, 500)); } throw new Error('nie doczekałem: ' + n + ' ' + JSON.stringify([seen, max])); };
s.listen(0, '127.0.0.1', async () => { try {
  const u = 'http://127.0.0.1:' + s.address().port, prof = fs.mkdtempSync(path.join(os.tmpdir(), 'serwis-')), go = (n) => openApp(process.env.EXE, u + '/' + n, prof, 'accept', () => { throw new Error('nie uruchomiono'); }, (t) => { max = t; });
  go('A'); await until(() => seen.includes('/takA'), 'zgoda A'); go('B'); await until(() => seen.includes('/takB'), 'zgoda w drugim oknie'); assert.ok(!seen.some((x) => /wiecej/.test(x))); assert.equal(seen.filter((x) => x === '/A').length, 1);
  if (process.env.PELNE) await until(() => /maximized/.test(max), 'pełne okno'); console.log('Serwisy TV: OK', max); openApp.stop(); setTimeout(() => process.exit(0), 500);
} catch (e) { console.error(e); openApp.stop(); process.exit(1); } });

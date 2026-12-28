// Kopiuje wspólne pliki (../shared) do app/, żeby trafiły do paczki.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'shared'), dst = path.join(__dirname, 'app');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('Zsynchronizowano pliki wspólne.');

/* Desktop-only policy; shared Android/web assets remain unchanged. */
const crypto = require('node:crypto'), index = path.join(dst, 'index.html');
let html = fs.readFileSync(index, 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (inline.length !== 2) throw new Error('Review changed inline boot scripts before packaging');
const hashes = inline.map(m => "'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
const csp = ["default-src 'none'", "script-src 'self' " + hashes.join(' '), "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https: http:", "font-src 'self' data:", "connect-src https: http:", "media-src 'self' blob: https: http:", "worker-src 'self' blob:", "frame-src https://pakersoft.com", "object-src 'none'", "base-uri 'none'", "form-action 'none'"].join('; ');
html = html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + csp + '">');
fs.writeFileSync(index, html);

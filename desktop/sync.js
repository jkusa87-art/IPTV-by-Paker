// Kopiuje wspólne pliki (../shared) do app/, żeby trafiły do paczki.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'shared'), dst = path.join(__dirname, 'app');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
/* program dla telewizora z przeglądarką (telewizor.js) */
const tv = path.join(__dirname, '..', 'tv'), run = (c) => require('child_process').execSync(c, { cwd: tv, stdio: 'inherit' });
if (!fs.existsSync(path.join(tv, 'node_modules', 'esbuild'))) run('npm ci --ignore-scripts --no-audit --no-fund');
run('node build.js --komputer');
console.log('Zsynchronizowano pliki wspólne.');

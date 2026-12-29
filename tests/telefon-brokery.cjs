// Prawdziwe serwery EMQX i HiveMQ: telefon wysyła, telewizor odbiera i potwierdza. Same próbne dane.
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path'); globalThis.nacl = require('../tv/node_modules/tweetnacl');
const code = fs.readFileSync(path.join(__dirname, '../tv/src/telefon.js'), 'utf8'), only = process.argv[2]; vm.runInThisContext(only ? code.replace(/\[\['wss[^;]*;/, (m) => { const l = eval(m.replace(/;$/, '')).filter((x) => x[0].includes(only)); return JSON.stringify(l) + ';'; }) : code);
const at = Date.now(); let ups = 0, sent = false, seen = '';
const t = PakerTelefon.tv((s) => { seen = s; }, () => { ups++; if (sent) return; sent = true; PakerTelefon.phone(t.key, { type: 'm3u', url: 'http://proba.test/ąę.m3u' }, (ok) => { console.log(only || 'oba', ok && /ąę/.test(seen) ? 'OK' : 'BŁĄD', Date.now() - at, 'ms, połączeń', ups); process.exit(ok ? 0 : 1); }); });
setTimeout(() => { console.log(only || 'oba', 'brak połączenia'); process.exit(1); }, 40000);

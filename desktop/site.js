/* Serwis TV w przeglądarce Edge lub Chrome bez pasków: własny profil programu (logowanie zostaje na następny raz), od razu pełne okno
   i – jeśli użytkownik tak wybrał – automatyczna odpowiedź na okna zgód na pliki cookie. Sterowanie idzie prywatnym łączem między
   programami (--remote-debugging-pipe), bez otwierania żadnego portu. Gdy przeglądarka na to nie pozwala, strona otwiera się zwyczajnie. */
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const script = (mode) => (mode === 'accept' || mode === 'reject' ? fs.readFileSync(path.join(__dirname, 'app', 'consent.js'), 'utf8').replace('__MODE__', mode) : '');
let main = null; // { child, mode }
module.exports = function openApp(exe, url, profile, mode, fallback, note) {
  note = note || (() => {});
  const plain = () => { try { const c = spawn(exe, ['--start-maximized', '--app=' + url], { detached: true, stdio: 'ignore', shell: false }); c.on('error', fallback); c.unref(); } catch { fallback(); } };
  const args = ['--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--start-maximized'];
  if (main) { main.mode = mode; try { const c = spawn(exe, args.concat('--app=' + url), { stdio: 'ignore', shell: false }); c.on('error', plain); } catch { plain(); } return; } // przeglądarka już działa i sama otworzy drugie okno
  let c, id = 0, buf = '', good = false; const t0 = Date.now(), me = (main = { child: null, mode });
  try { c = spawn(exe, args.concat('--remote-debugging-pipe', '--app=' + url), { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], shell: false }); } catch { main = null; return plain(); }
  me.child = c; const wait = new Map();
  const send = (method, params, sessionId) => new Promise((ok) => { const n = ++id; wait.set(n, ok); try { c.stdio[3].write(JSON.stringify({ id: n, method, params: params || {}, ...(sessionId ? { sessionId } : {}) }) + '\0'); } catch { ok({}); } });
  c.stdio[3].on('error', () => {}); c.stdio[4].on('error', () => {});
  const gone = () => { if (main !== me) return; main = null; if (!good && Date.now() - t0 < 20000) plain(); };
  c.on('error', gone); c.on('exit', gone);
  c.stdio[4].on('data', (d) => { buf += d; let k; while ((k = buf.indexOf('\0')) >= 0) { const m = buf.slice(0, k); buf = buf.slice(k + 1); try { on(JSON.parse(m)); } catch { /* inna wiadomość */ } } });
  async function on(m) {
    if (m.id) { const f = wait.get(m.id); wait.delete(m.id); if (f) f(m.result || {}); return; }
    if (m.method !== 'Target.attachedToTarget' || !/^(page|iframe)$/.test(m.params.targetInfo.type)) return;
    good = true; const s = m.params.sessionId, js = script(me.mode);
    if (js) { await send('Page.enable', {}, s); await send('Page.addScriptToEvaluateOnNewDocument', { source: js, runImmediately: true }, s); }
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, s);
    if (m.params.targetInfo.type !== 'page') return;
    const w = await send('Browser.getWindowForTarget', { targetId: m.params.targetInfo.targetId });
    if (w.windowId) { if (w.bounds && w.bounds.windowState !== 'maximized') await send('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'maximized' } }); const b = await send('Browser.getWindowForTarget', { targetId: m.params.targetInfo.targetId }); note('okno ' + JSON.stringify(b.bounds)); }
  }
  send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
};
module.exports.stop = () => { if (main && main.child) { try { main.child.kill(); } catch { /* już zamknięta */ } main = null; } };

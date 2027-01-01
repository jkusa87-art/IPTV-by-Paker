/* IPTV by Paker — komputer (Electron).
   Okno pokazuje wspólny interfejs (app/). Proces główny: nagłówki CORS dla list, przewodnika i strumieni
   (serwery IPTV ich nie wysyłają), własny User-Agent, pełny ekran, zapis kopii danych i autostart. */
const { app, BrowserWindow, ipcMain, Menu, Tray, powerSaveBlocker, shell, session, dialog } = require('electron');
const path = require('path');
const saveDir = require('./paker-folder')('IPTV', 'IPTV'); // Pulpit/Paker/<nazwa>, do zmiany w ustawieniach
const fs = require('fs');
const openApp = require('./site.js');
const I18N = () => require(path.join(__dirname, 'app', 'i18n.js'));

let win = null, ua = '', lang = '';
const ff = require('./ff.js')({ ua: () => ua }); // zapasowy odtwarzacz dla formatów, których okno nie zna
/* przekazywanie na telewizor z przeglądarką (Hisense VIDAA) */
const tv = require('./telewizor.js')({ root: path.join(__dirname, 'telewizor'), file: () => path.join(app.getPath('userData'), 'telewizor.json'), ua: () => ua, ff: () => require('./ff.js')({ ua: () => ua }) }); let tvAwake = 0;
/* nagrywanie: działa także przy schowanym oknie */
let rec = null, tray = null, quitting = false, askN = 0; const asks = new Map();
const T = (s) => { try { const I = I18N(); return I.translator(lang || I.pick('', [app.getLocale()]))(s); } catch { return s; } };
function startRec() {
  rec = require('./rec.js')({ dir: () => saveDir(), file: () => path.join(app.getPath('userData'), 'nagrania.json'), ua: () => ua, binary: ff.binary,
    awake: (on, id) => (on ? powerSaveBlocker.start('prevent-app-suspension') : powerSaveBlocker.stop(id)),
    resolve: (x, st) => new Promise((ok, no) => { if (!win) return no(new Error('okno')); const n = ++askN, t = setTimeout(() => { asks.delete(n); no(new Error('czas')); }, 40000); asks.set(n, (u) => { clearTimeout(t); ok(u); }); win.webContents.send('recAsk', { n, st }); }),
    onChange: (s) => { if (win) win.webContents.send('recState', Object.assign(s, { dir: saveDir.current() })); if (tray && !rec.busy() && !rec.waiting() && win && !win.isVisible()) { quitting = true; app.quit(); } } }); // schowane okno: po ostatnim nagraniu program zamyka się sam
}
function showWin() { if (!win) return; if (tray) { tray.destroy(); tray = null; } win.show(); if (win.isMinimized()) win.restore(); win.focus(); }
/* true: można zamykać */
function mayClose() {
  if (quitting || !rec || (!rec.busy() && !rec.waiting())) return true;
  const n = dialog.showMessageBoxSync(win, { type: 'question', message: rec.busy() ? T('Trwa nagrywanie. Zamknięcie programu je przerwie.') : T('Masz zaplanowane nagrania. Zadziałają tylko przy włączonym programie.'), buttons: [T('Schowaj okno i nagrywaj'), T('Zamknij program'), T('Anuluj')], defaultId: 0, cancelId: 2, noLink: true });
  if (n === 1) { quitting = true; return true; }
  if (n === 0) { win.webContents.send('recHide'); win.hide(); try { tray = new Tray(require('electron').nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 22, height: 22 })); tray.setToolTip(appTitle()); tray.on('click', showWin); tray.setContextMenu(Menu.buildFromTemplate([{ label: T('Pokaż okno'), click: showWin }, { label: T('Zamknij program'), click: () => { quitting = true; app.quit(); } }])); } catch { /* pulpit bez zasobnika: okno wraca po ponownym uruchomieniu programu */ } }
  return false;
}
const OK_URL = /^(https?:|mailto:)/i;
function appTitle() {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.APP_NAMES[I.pick('', [app.getLocale()])]; }
  catch { return 'IPTV by Paker'; }
}
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 780, minWidth: 720, minHeight: 480, backgroundColor: '#0b101b',
    title: appTitle(), icon: path.join(__dirname, 'icon.png'), show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (OK_URL.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (OK_URL.test(url)) shell.openExternal(url); } });
  win.webContents.on('context-menu', (e, p) => editMenu(p));
  win.on('close', (e) => { if (!mayClose()) e.preventDefault(); });
  win.on('closed', () => { ff.stop(); win = null; });
}

/* Serwisy TV nadają obraz zabezpieczony (Widevine), którego okno programu nie odtworzy. Otwieramy je we własnym oknie bez pasków
   przeglądarki Edge lub Chrome – obraz działa, a logowanie jest zapamiętane. Gdy ich nie ma, używamy domyślnej przeglądarki. */
function siteUrl(v) {
  if (typeof v !== 'string' || v.length > 2048 || /[\s\u0000-\u001f\\"]/.test(v)) return null;
  try { const u = new URL(v); return u.protocol === 'https:' && u.hostname && !u.username && !u.password ? u.href : null; } catch { return null; }
}
function appBrowser() {
  const e = process.env, found = (l) => l.find((f) => { try { return fs.existsSync(f); } catch { return false; } });
  if (process.platform === 'win32') {
    const dirs = [e['PROGRAMFILES(X86)'], e.PROGRAMFILES, e.LOCALAPPDATA].filter(Boolean);
    return found(dirs.map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))) || found(dirs.map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')));
  }
  if (process.platform === 'darwin') return found(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']);
  return found(['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/microsoft-edge', '/usr/bin/brave-browser']);
}
/* Electron sam nie pokazuje menu pod prawym przyciskiem, więc bez tego adresu listy nie dało się wkleić myszą. */
function editMenu(p) {
  if (!win || (!p.isEditable && !String(p.selectionText || '').trim())) return;
  let T = (s) => s; try { const I = I18N(); T = I.translator(lang || I.pick('', [app.getLocale()])); } catch { /* teksty polskie */ }
  const f = p.editFlags || {}, wc = win.webContents, items = [];
  if (p.isEditable) items.push({ label: T('Wytnij'), enabled: !!f.canCut, click: () => wc.cut() });
  items.push({ label: T('Kopiuj'), enabled: !!f.canCopy, click: () => wc.copy() });
  if (p.isEditable) items.push({ label: T('Wklej'), enabled: !!f.canPaste, click: () => wc.paste() }, { type: 'separator' }, { label: T('Zaznacz wszystko'), enabled: !!f.canSelectAll, click: () => wc.selectAll() });
  Menu.buildFromTemplate(items).popup({ window: win });
}
let siteMode = 'ask';
function openSite(value) {
  const url = siteUrl(value); if (!url) return false;
  const exe = appBrowser(), fallback = () => shell.openExternal(url).catch(() => {});
  if (!exe) { fallback(); return true; }
  openApp(exe, url, path.join(app.getPath('userData'), 'serwisy'), siteMode, fallback);
  return true;
}

// Na Macu skróty Cmd+C / Cmd+V działają tylko wtedy, gdy program ma menu „Edycja”.
Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { showWin(); });
  app.on('activate', showWin);
  ipcMain.on('sync', (e, k) => { e.returnValue = k === 'version' ? app.getVersion() : k === 'platform' ? process.platform : k === 'loginItem' ? app.getLoginItemSettings().openAtLogin : null; });
  ipcMain.on('setLang', (e, l) => { lang = String(l || ''); if (win) { try { const I = require(path.join(__dirname, 'app', 'i18n.js')); win.setTitle(I.APP_NAMES[l] || I.APP_NAMES.en); } catch { /* ignoruj */ } } });
  ipcMain.on('setUA', (e, s) => { ua = String(s || '').slice(0, 400); });
  ipcMain.on('fullscreen', (e, on) => { if (win) win.setFullScreen(!!on); });
  ipcMain.on('autostart', (e, on) => { try { app.setLoginItemSettings({ openAtLogin: !!on }); } catch { /* brak uprawnień */ } });
  ipcMain.handle('ffOpen', (e, o) => (win && e.sender === win.webContents ? ff.open(o) : { error: 'stop' }));
  ipcMain.on('ffStop', () => ff.stop());
  ipcMain.handle('tv', async (e, op) => {
    if (!win || e.sender !== win.webContents) return {}; const r = op === 'on' ? await tv.start() : op === 'off' ? tv.stop() : op === 'code' ? tv.newCode() : tv.state();
    if (r.on && !tvAwake) tvAwake = powerSaveBlocker.start('prevent-app-suspension') + 1; if (!r.on && tvAwake) { powerSaveBlocker.stop(tvAwake - 1); tvAwake = 0; } return r; // komputer nie zasypia w trakcie oglądania
  });
  app.on('before-quit', (e) => { if (process.platform === 'darwin' && win && win.isVisible() && !mayClose()) e.preventDefault(); else quitting = true; });
  app.on('will-quit', () => { ff.close(); tv.stop(); if (rec) rec.close(); });
  ipcMain.handle('rec', async (e, op, a) => { if (!win || e.sender !== win.webContents || !rec) return {}; const r = await rec.cmd(op, a); if (r.items) r.dir = saveDir.current(); return r; });
  ipcMain.on('recUrl', (e, n, u) => { const f = asks.get(n); asks.delete(n); if (f) f(String(u).slice(0, 4096)); });
  ipcMain.on('openSite', (e, u, mode) => { if (win && e.sender === win.webContents) { siteMode = ['accept', 'reject'].includes(mode) ? mode : 'ask'; openSite(u); } });
  ipcMain.on('openUrl', (e, u) => { if (OK_URL.test(String(u))) shell.openExternal(String(u)); });
  ipcMain.handle('saveText', async (e, name, text) => {
    const safe = String(name).replace(/[^\w.\- ]+/g, '_');
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(saveDir(), safe), filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, String(text), 'utf8');
    return true;
  });

  app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'fullscreen'));
    // Serwery IPTV nie wysyłają nagłówków CORS – dodajemy je, żeby listy, przewodnik i strumienie dało się wczytać.
    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      const h = d.requestHeaders;
      if (!/^https:\/\/jkusa87-art\.github\.io\//.test(d.url)) { delete h.Origin; delete h.Referer; }
      if (ua) h['User-Agent'] = ua;
      const pk = Object.keys(h).find((k) => k.toLowerCase() === 'x-paker-portal'); // portal Stalker: nagłówki, których strona sama nie może ustawić
      if (pk) { try { const x = JSON.parse(Buffer.from(h[pk], 'base64').toString('latin1')); for (const k of ['User-Agent', 'X-User-Agent', 'Cookie', 'Authorization', 'Referer']) if (typeof x[k] === 'string' && x[k] && !/[\r\n]/.test(x[k])) h[k] = x[k]; } catch { /* zły nagłówek */ } delete h[pk]; }
      cb({ requestHeaders: h });
    });
    ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      const h = {};
      for (const k of Object.keys(d.responseHeaders || {})) if (!/^access-control-/i.test(k)) h[k] = d.responseHeaders[k];
      h['Access-Control-Allow-Origin'] = ['*'];
      h['Access-Control-Allow-Headers'] = ['*'];
      h['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS'];
      h['Access-Control-Expose-Headers'] = ['*'];
      const pre = d.method === 'OPTIONS';
      cb({ responseHeaders: h, statusLine: pre ? 'HTTP/1.1 200 OK' : d.statusLine });
    });
    startRec(); createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}

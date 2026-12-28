/* IPTV by Paker — komputer (Electron).
   Okno pokazuje wspólny interfejs (app/). Proces główny: nagłówki CORS dla list, przewodnika i strumieni
   (serwery IPTV ich nie wysyłają), własny User-Agent, pełny ekran, zapis kopii danych i autostart. */
const { app, BrowserWindow, ipcMain, Menu, shell, session, dialog, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('node:url');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const saveDir = require('./paker-folder')('IPTV', 'IPTV', null, trustedSender); // Pulpit/Paker/<nazwa>, do zmiany w ustawieniach
const fs = require('fs');
const openApp = require('./site.js');

let win = null, ua = '';
const ff = require('./ff.js')({ ua: () => ua }); // zapasowy odtwarzacz dla formatów, których okno nie zna
const APP_URL = 'app://iptv/index.html';
function appDocument(url) {
  try { const u = new URL(url); u.hash = ''; u.search = ''; return u.href === APP_URL; } catch { return false; }
}
function trustedSender(e) {
  try { return !!win && !win.isDestroyed() && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && e.senderFrame.origin === 'app://iptv' && appDocument(e.senderFrame.url); } catch { return false; }
}
function trustedRequest(d) {
  try {
    return !!win && !win.isDestroyed() && d.webContentsId === win.webContents.id &&
      appDocument(win.webContents.mainFrame.url) &&
      (d.frame ? d.frame === win.webContents.mainFrame && appDocument(d.frame.url) : d.initiatorOrigin === 'app://iptv') &&
      ['GET', 'HEAD'].includes(d.method) && ['xhr', 'media'].includes(d.resourceType);
  } catch { return false; }
}
function external(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\u0000-\u0020\u007f]/.test(value)) return null;
  try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) && u.hostname && !u.username && !u.password || u.protocol === 'mailto:' ? u.href : null; } catch { return null; }
}
function openExternal(value) { const url=external(value); if (url) shell.openExternal(url).catch(() => {}); }
function appTitle() {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.APP_NAMES[I.pick('', [app.getLocale()])]; }
  catch { return 'IPTV by Paker'; }
}
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 780, minWidth: 720, minHeight: 480, backgroundColor: '#0d1526',
    title: appTitle(), icon: path.join(__dirname, 'icon.png'), show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(APP_URL);
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!appDocument(url)) { e.preventDefault(); openExternal(url); } });
  win.webContents.on('will-redirect', (e, url, inPlace, isMainFrame) => { if (isMainFrame && !appDocument(url)) e.preventDefault(); });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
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
let siteMode = 'ask';
function openSite(value) {
  const url = siteUrl(value); if (!url) return false;
  const exe = appBrowser(), fallback = () => shell.openExternal(url).catch(() => {});
  if (!exe) { fallback(); return true; }
  openApp(exe, url, path.join(app.getPath('userData'), 'serwisy'), siteMode, fallback);
  return true;
}

Menu.setApplicationMenu(null);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  ipcMain.on('sync', (e, k) => { e.returnValue = !trustedSender(e) ? null : k === 'version' ? app.getVersion() : k === 'platform' ? process.platform : k === 'storePackage' ? !!process.windowsStore : k === 'loginItem' ? app.getLoginItemSettings().openAtLogin : null; });
  ipcMain.on('setLang', (e, l) => { if (trustedSender(e)) { try { const I = require(path.join(__dirname, 'app', 'i18n.js')); win.setTitle(I.APP_NAMES[l] || I.APP_NAMES.en); } catch { /* ignoruj */ } } });
  ipcMain.on('setUA', (e, s) => { if (trustedSender(e) && typeof s === 'string') ua = s.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 400); });
  ipcMain.on('fullscreen', (e, on) => { if (trustedSender(e) && typeof on === 'boolean') win.setFullScreen(on); });
  ipcMain.on('autostart', (e, on) => { if (!trustedSender(e) || typeof on !== 'boolean') return; try { app.setLoginItemSettings({ openAtLogin: on }); } catch { /* brak uprawnień */ } });
  ipcMain.handle('ffOpen', (e, o) => (trustedSender(e) ? ff.open(o) : { error: 'stop' }));
  ipcMain.on('ffStop', (e) => { if (trustedSender(e)) ff.stop(); });
  app.on('will-quit', () => ff.close());
  ipcMain.on('openSite', (e, u, mode) => { if (trustedSender(e)) { siteMode = ['accept', 'reject'].includes(mode) ? mode : 'ask'; openSite(u); } });
  ipcMain.on('openUrl', (e, u) => { if (trustedSender(e)) openExternal(u); });
  ipcMain.handle('saveText', async (e, name, text) => {
    if (!trustedSender(e) || typeof name !== 'string' || typeof text !== 'string' || name.length > 200 || Buffer.byteLength(text, 'utf8') > 256 * 1024 * 1024) return false;
    const safe = path.basename(name.replace(/[^\w.\- ]+/g, '_')).replace(/^\.+/, '_') || 'IPTV.json';
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(saveDir(), safe), filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, String(text), 'utf8');
    return true;
  });

  app.whenReady().then(() => {
    const ses = session.defaultSession;
    const root = path.join(__dirname, 'app');
    protocol.handle('app', (req) => {
      let f;
      try {
        const u=new URL(req.url);
        if(u.protocol!=='app:' || u.hostname!=='iptv' || u.username || u.password || u.port) return new Response('',{status:403});
        const rel=decodeURIComponent(u.pathname).replace(/^[/]+/,'');
        f=path.resolve(root,rel);const boundary=path.relative(root,f);
        if(!boundary || boundary==='..' || boundary.startsWith('..'+path.sep) || path.isAbsolute(boundary)) return new Response('',{status:403});
      } catch { return new Response('',{status:400}); }
      return net.fetch(pathToFileURL(f).href);
    });
    ses.setPermissionRequestHandler((wc, permission, cb) => cb(wc === win?.webContents && permission === 'fullscreen'));
    ses.setPermissionCheckHandler((wc, permission) => wc === win?.webContents && permission === 'fullscreen');
    // Compatibility only for requests from the installed IPTV top-level interface.
    // Respect explicit server CORS policy; never remove Origin/Referer or fabricate HTTP status.
    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      const h = d.requestHeaders;
      if (trustedRequest(d) && ua) h['User-Agent'] = ua;
      cb({ requestHeaders: h });
    });
    ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      const h = { ...(d.responseHeaders || {}) };
      if (trustedRequest(d) && !Object.keys(h).some(k => /^access-control-allow-origin$/i.test(k))) {
        h['Access-Control-Allow-Origin'] = ['app://iptv'];
        h['Access-Control-Expose-Headers'] = ['Content-Length, Content-Range, Accept-Ranges'];
      }
      cb({ responseHeaders: h });
    });
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}

const { contextBridge, ipcRenderer } = require('electron');
const sync = (k) => ipcRenderer.sendSync('sync', k);
contextBridge.exposeInMainWorld('paker', {
  version: () => sync('version'),
  platform: () => sync('platform'),
  setLang: (l) => ipcRenderer.send('setLang', String(l)),
  setUA: (s) => ipcRenderer.send('setUA', String(s || '')),
  setFullScreen: (on) => ipcRenderer.send('fullscreen', !!on),
  setAutostart: (on) => ipcRenderer.send('autostart', !!on),
  openUrl: (u) => ipcRenderer.send('openUrl', String(u)),
  openSite: (u, mode) => ipcRenderer.send('openSite', String(u), String(mode || '')),
  ffOpen: (o) => ipcRenderer.invoke('ffOpen', { url: String(o && o.url), start: +(o && o.start) || 0, hevc: !!(o && o.hevc), hevc10: !!(o && o.hevc10) }),
  ffStop: () => ipcRenderer.send('ffStop'),
  tv: (op) => ipcRenderer.invoke('tv', String(op)),
  rec: (op, a) => ipcRenderer.invoke('rec', String(op), JSON.parse(JSON.stringify(a || {}))),
  onRec: (f) => ipcRenderer.on('recState', (e, s) => f(s)),
  onRecAsk: (f) => ipcRenderer.on('recAsk', (e, q) => f(q)),
  onHide: (f) => ipcRenderer.on('recHide', () => f()),
  recUrl: (n, u) => ipcRenderer.send('recUrl', +n, String(u || '')),
  saveText: (name, text) => ipcRenderer.invoke('saveText', String(name), String(text)),
});
contextBridge.exposeInMainWorld('pakerFolder', (a) => ipcRenderer.invoke('paker-folder', a));

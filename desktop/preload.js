const { contextBridge, ipcRenderer } = require('electron');
const sync = (k) => ipcRenderer.sendSync('sync', k);
contextBridge.exposeInMainWorld('paker', {
  version: () => sync('version'),
  platform: () => sync('platform'),
  storePackage: () => sync('storePackage') === true,
  setLang: (l) => ipcRenderer.send('setLang', String(l)),
  setUA: (s) => ipcRenderer.send('setUA', String(s || '')),
  setFullScreen: (on) => ipcRenderer.send('fullscreen', !!on),
  setAutostart: (on) => ipcRenderer.send('autostart', !!on),
  openUrl: (u) => ipcRenderer.send('openUrl', String(u)),
  openSite: (u, mode) => ipcRenderer.send('openSite', String(u), String(mode || '')),
  ffOpen: (o) => ipcRenderer.invoke('ffOpen', { url: String(o && o.url), start: +(o && o.start) || 0, hevc: !!(o && o.hevc), hevc10: !!(o && o.hevc10) }),
  ffStop: () => ipcRenderer.send('ffStop'),
  saveText: (name, text) => ipcRenderer.invoke('saveText', String(name), String(text)),
});
contextBridge.exposeInMainWorld('pakerFolder', (a) => ipcRenderer.invoke('paker-folder', a));

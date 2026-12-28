'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{_electron}=require('playwright-core');
const D=path.join(__dirname,'../desktop'),T=fs.mkdtempSync(path.join(os.tmpdir(),'iptv-sec-'));
let app,server;
(async()=>{
 const requests=new Map();
 server=http.createServer((q,r)=>{requests.set(q.url,q.headers);if(q.url==='/control')r.setHeader('Access-Control-Allow-Origin','*');if(q.url==='/explicit')r.setHeader('Access-Control-Allow-Origin','https://example.invalid');r.end('local fixture');});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const base='http://127.0.0.1:'+server.address().port;
 app=await _electron.launch({executablePath:require(path.join(D,'node_modules/electron')),args:['--user-data-dir='+path.join(T,'profile'),D],env:{...process.env}});
 const p=await app.firstWindow();await p.waitForFunction(()=>window.paker&&window.IPTV&&document.querySelector('#app')?.children.length);
 assert.equal(await p.evaluate(()=>window.paker.platform()),process.platform);
 assert.equal(await p.evaluate(()=>window.paker.storePackage()),false);
 assert.ok(await p.evaluate(()=>window.paker.version()));
 assert.ok(await p.evaluate(()=>window.pakerFolder('state')));
 assert.match(await p.evaluate(()=>document.querySelector('meta[http-equiv="Content-Security-Policy"]').content),/object-src 'none'/);
 assert.equal(await p.evaluate(async u=>await (await fetch(u,{credentials:'omit'})).text(),base+'/ok'),'local fixture');
 // Compare with Chromium's actual file-origin request in a separate, unmodified session.
 const local=path.join(T,'control.html');fs.writeFileSync(local,'<!doctype html><title>Local control</title>');
 const ctlPromise=app.waitForEvent('window');await app.evaluate(({BrowserWindow},file)=>{globalThis.__control=new BrowserWindow({show:false,webPreferences:{partition:'iptv-cors-control-'+Date.now(),contextIsolation:true,nodeIntegration:false,sandbox:true}});globalThis.__control.loadFile(file);},local);
 const ctl=await ctlPromise;await ctl.waitForFunction(()=>location.protocol==='file:');
 assert.equal(await ctl.evaluate(async u=>await (await fetch(u,{credentials:'omit',mode:'cors'})).text(),base+'/control'),'local fixture');
 assert.ok(requests.has('/ok')&&requests.has('/control'));
 assert.equal(requests.get('/ok').origin,requests.get('/control').origin,'Origin equals unmodified Chromium file-origin request');
 console.log('Origin header actual/control:',requests.get('/ok').origin,requests.get('/control').origin);
 await app.evaluate(()=>globalThis.__control.destroy());
 assert.equal(await p.evaluate(async u=>{try{await fetch(u,{credentials:'omit'});return false}catch{return true}},base+'/explicit'),true,'explicit CORS policy preserved');
 // Isolated fixture window has the same preload but no trusted app URL or WebContents identity.
 const pagePromise=app.waitForEvent('window');
 await app.evaluate(({BrowserWindow},preload)=>{globalThis.__reviewWindow=new BrowserWindow({show:false,webPreferences:{preload,contextIsolation:true,nodeIntegration:false,sandbox:true}});globalThis.__reviewWindow.loadURL('data:text/html,<html><body>Untrusted fixture</body></html>');},path.join(D,'preload.js'));
 const rogue=await pagePromise;await rogue.waitForFunction(()=>!!window.paker);
 assert.equal(await rogue.evaluate(()=>window.paker.version()),null);
 assert.equal(await rogue.evaluate(()=>window.pakerFolder('state')),null);
 assert.deepEqual(await rogue.evaluate(()=>window.paker.ffOpen({url:'http://127.0.0.1:1/fake'})),{error:'stop'});
 assert.equal(await rogue.evaluate(()=>window.paker.saveText('x.json','{}')),false);
 assert.equal(await rogue.evaluate(async u=>{try{await fetch(u,{credentials:'omit'});return false}catch{return true}},base+'/ok'),true,'untrusted window must not get rewritten CORS');
 await app.evaluate(()=>globalThis.__reviewWindow.destroy());
 console.log('PASS trusted window startup, exact IPC sender, blocked extra window, preserved server CORS/Origin, Store flag');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(app)await app.close();if(server)server.close();fs.rmSync(T,{recursive:true,force:true});});

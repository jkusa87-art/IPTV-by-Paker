/* Real Chromium, isolated data: no provider credentials, external streams or tracking. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
// Na telewizorze zaznaczone pole czeka na naszą klawiaturę z literami i jest tylko do odczytu; próba wpisuje tekst z pominięciem klawiatury.
const put=async(p,at,text)=>{const f=p.locator(at);await f.evaluate(e=>{e.focus();e.readOnly=false;});await f.fill(text);};
const root = path.resolve(__dirname, '../shared'), lang = ['pl','en','de','fr','es','it','pt','nl','cs','sk','uk','ru','tr','zh'];
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.json':'application/json','.webmanifest':'application/manifest+json'};
const fixture = {banners:[{id:'pdf-reader',title:'PDF Reader',text:'PDF',url:'https://pakersoft.com/?app=pdf-reader'},{id:'iptv',title:'IPTV',text:'Must not advertise itself'}]};
const playlist = '#EXTM3U\n#EXTINF:-1 tvg-id="a" group-title="News",Fixture Alpha\nhttps://media.invalid/a.m3u8\n#EXTINF:-1 tvg-id="b" group-title="Sports",Fixture Beta\nhttps://media.invalid/b.m3u8\n#EXTINF:-1 group-title="Cinema",Fixture Movie (2024)\nhttps://media.invalid/movie/demo.mp4\n';
(async () => {
  const server = http.createServer(async (req,res) => {
    try {const rel = decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname).replace(/^\//,'') || 'index.html'; const f = path.resolve(root,rel); if (!f.startsWith(root+path.sep)) throw Error('path'); const data=await fs.readFile(f); res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(data);}
    catch {res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_BIN || undefined});
    const origin='http://127.0.0.1:'+server.address().port;
    for (const host of ['web','desktop','android-tv']) {
      const ctx = await browser.newContext({viewport:{width:720,height:360}});
      await ctx.route('**/*',route => {
        const url=new URL(route.request().url());
        if (url.origin===origin) return route.continue();
        if (url.pathname==='/banners.json') return route.fulfill({json:fixture});
        if (url.hostname==='provider.invalid' && url.pathname==='/player_api.php') {
          const replies={get_live_categories:[{category_id:'1',category_name:'Fixture Xtream'}],get_live_streams:[{stream_id:101,name:'Fixture Xtream Channel',category_id:'1',epg_channel_id:'xt'}],get_vod_categories:[],get_vod_streams:[],get_series_categories:[],get_series:[]};
          const action=url.searchParams.get('action');
          if(url.searchParams.get('username')!=='fixture-user'||url.searchParams.get('password')!=='fixture-pass')return route.abort();
          return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:action?replies[action]||[]:{user_info:{auth:1}}});
        }
        return route.abort();
      });
      await ctx.addInitScript(({host,fixture})=>{
        if (!localStorage.getItem('test-seeded')) {
          localStorage.setItem('test-seeded','true');
          localStorage.setItem('paker-iptv-lang',JSON.stringify('pl'));
          localStorage.setItem('paker-iptv-welcomed','true');localStorage.setItem('paker-iptv-freeEpgAsked','true');
          localStorage.setItem('paker-iptv-settings',JSON.stringify({lastOnStart:false,listsOnStart:false,epgOnStart:false,epgOnLists:false}));
          localStorage.setItem('paker-iptv-epgMeta',JSON.stringify({at:Date.now(),status:'ok'}));
          localStorage.setItem('paker-banners',JSON.stringify(fixture));
        }
        window.opened=[];
        if(host==='desktop')window.paker={version:()=> '2.1.2',setUA:()=>{},openUrl:u=>window.opened.push(u),openSite:(u,m)=>(window.OPENED=window.OPENED||[]).push(u+' '+m)};
        if(host==='android-tv')window.PakerAndroid={version:()=> '2.1.2',isTv:()=>true,openUrl:u=>window.opened.push(u),openSiteWith:(u,n,m)=>(window.OPENED=window.OPENED||[]).push(u+' '+m),setRect:()=>{},exit:()=>{}};
      },{host,fixture});
      const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(String(e)));
      await p.goto(origin);
      await p.locator('#emptyAdd').waitFor();
      async function geometry(w,h,empty) {
        await p.setViewportSize({width:w,height:h});
        await p.locator('#paker-ad').waitFor();
        await p.waitForFunction(()=>document.querySelector('#body').getBoundingClientRect().bottom<=document.querySelector('#paker-ad').getBoundingClientRect().top+1);
        const metrics=await p.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),bar=r('#paker-bar'),header=r('header.top');return {app:r('#app').bottom,body:r('#body').bottom,ad:r('#paker-ad').top,adBottom:r('#paker-ad').bottom,rail:r('#rail').width,content:r('#main').width,bar:{left:bar.left,right:bar.right,top:bar.top,bottom:bar.bottom,headerBottom:header.bottom},labels:[...document.querySelectorAll('#rail button')].map(b=>({label:b.innerText.trim(),aria:b.getAttribute('aria-label'),visible:getComputedStyle(b.querySelector('span')).display!=='none'}))};});
        assert(metrics.body<=metrics.ad+1 && metrics.app<=metrics.ad+1 && metrics.adBottom<=h+1,JSON.stringify(metrics));
        assert(metrics.content>100&&metrics.rail>0);
        assert(metrics.bar.left>=0 && metrics.bar.right<=w+1 && metrics.bar.top>=0 && metrics.bar.bottom<=metrics.bar.headerBottom+1,JSON.stringify(metrics.bar));
        {const slim=await p.evaluate(()=>document.documentElement.classList.contains('slim')&&innerWidth>innerHeight);assert.equal(slim&&host!=='android-tv',false);assert(metrics.labels.every(x=>x.aria&&(slim?!x.visible:x.visible&&x.label)));} // telewizor: poza menu same ikony, opis zostaje dla czytnika ekranu
        assert(await p.locator('#paker-bar button').evaluateAll(all=>{const buttons=all.filter(b=>b.offsetWidth);return buttons.some(b=>b.id==='paker-settings')!==document.documentElement.classList.contains('tv')&&buttons.every(b=>['paker-settings','paker-fav'].includes(b.id))&&buttons.every(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});}), 'SDK controls must be reachable inside the header');
        if(empty){const b=p.locator('#emptyAdd');await b.scrollIntoViewIfNeeded();assert(await b.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}));}
        else {
          // Virtual EPG rows may be replaced during resize; query the current
          // DOM on animation frames and require its final computed width and hit target.
          const channelGeometry=(details=false)=>{const el=document.querySelector('.row .ch'),box=document.querySelector('#rows');if(!el)return details?{ok:false,reason:'no channel'}:false;const r=el.getBoundingClientRect(),rows=box.getBoundingClientRect(),ad=document.querySelector('#paker-ad').getBoundingClientRect(),top=document.querySelector('#top').getBoundingClientRect();const low=Math.max(r.top,rows.top),high=Math.min(r.bottom,rows.bottom,ad.top),hit=document.elementFromPoint(r.left+r.width/2,(low+high)/2);const ok=top.bottom<=ad.top+1&&high-low>=24&&Math.abs(r.width-box.clientWidth*.34)<=1&&el.contains(hit);return details?{ok,visible:high-low,width:r.width,expected:box.clientWidth*.34,hit:String(hit?.className),top:top.bottom,ad:ad.top}:ok;};
          try {await p.waitForFunction(channelGeometry,false,{timeout:3000});}
          catch(e){throw Error('Channel geometry at '+host+' '+w+'x'+h+': '+JSON.stringify(await p.evaluate(channelGeometry,true)),{cause:e});}
          const result=await p.evaluate(channelGeometry,true);
          assert(result.ok,JSON.stringify(result));
        }
        console.log(host,w,h,empty?'empty':'data',metrics.ad);
      }
      for(const [w,h] of [[640,296],[720,360],[390,800],[1280,720],[720,360]])await geometry(w,h,true);
      // Serwisy TV: lista, własny serwis (tylko https) i przekazanie adresu do okna programu.
      await p.locator('[data-nav=sites]').click(); await p.locator('#tvSites').waitFor();
      assert.equal(await p.locator('.tvgo').count(),11);
      await p.locator('#tvSites [data-s=add]').click(); await put(p,'#pIn','Moja TV'); await p.locator('[data-a=ok]').click();
      await p.locator('#pIn').waitFor(); await put(p,'#pIn','http://zly.invalid'); await p.locator('[data-a=ok]').click();
      await p.locator('#tvSites').waitFor(); assert.equal(await p.locator('.tvgo').count(),11);
      await p.locator('#tvSites [data-s=add]').click(); await put(p,'#pIn','Moja TV'); await p.locator('[data-a=ok]').click();
      await p.locator('#pIn').waitFor(); await put(p,'#pIn','https://tv.invalid/'); await p.locator('[data-a=ok]').click();
      await p.locator('.tvrm').waitFor(); assert.equal(await p.locator('.tvgo').count(),12);
      await p.locator('.tvrm').click(); await p.waitForFunction(()=>document.querySelectorAll('.tvgo').length===11);
      if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+host+'.png'});
      // strona serwisów na pilocie: z menu w prawo na kafelki, w lewo z krawędzi z powrotem, a po otwarciu serwisu strona zostaje
      await p.locator('[data-nav=sites]').click(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); assert(await p.evaluate(()=>document.activeElement.classList.contains('tvgo')));
      if(host!=='browser'&&host!=='web'){await p.locator('.tvgo').first().click(); await p.locator('[data-a=accept]').click(); await p.waitForTimeout(100); assert(await p.locator('#tvSites').isVisible()); assert.equal(await p.evaluate(()=>window.OPENED&&window.OPENED.join('|').includes('accept')),true); assert.equal(await p.locator('#dlg').isVisible(),false);}
      await p.keyboard.press('Escape');
      // Actual keyboard/D-pad sequence into the empty state.
      await p.locator('[data-nav=live]').click(); await p.locator('[data-nav=live]').focus();
      await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter');
      await p.locator('#lType').waitFor();
      await p.locator('[data-t=file]').click();
      await put(p,'#lName','Fixture list');
      await p.locator('#lFile').setInputFiles({name:'fixture.m3u',mimeType:'text/plain',buffer:Buffer.from(playlist)});
      await p.locator('#dlg [data-a=ok]').click();
      await p.waitForFunction(()=>JSON.parse(localStorage.getItem('paker-iptv-lists'))?.[0]?.count===2);
      await p.locator('.row .cn').first().waitFor();
      // Persist through reload, and attach controlled EPG data to the real DB.
      await p.evaluate(async()=>{
        const db=await new Promise((ok,no)=>{const r=indexedDB.open('paker-iptv',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
        try {await new Promise((ok,no)=>{const t=db.transaction('kv','readwrite');const now=Date.now();t.objectStore('kv').put({p:{a:[[now-600000,now+3600000,'Fixture programme','Synthetic EPG']]},n:{}},'epg');t.oncomplete=ok;t.onerror=()=>no(t.error);});} finally {db.close();}
      });
      await p.reload();await p.locator('.row .cn').first().waitFor();
      await p.locator('#glist .gi').filter({hasText:'News'}).click();
      await p.locator('.pg:not(.none)').filter({hasText:'Fixture programme'}).waitFor();
      for(const [w,h] of [[640,296],[390,800],[1280,720],[720,360]])await geometry(w,h,false);
      await p.locator('[data-nav=search]').click();
      await put(p,'#sIn','Fixture Beta');
      await p.locator('#sRes').getByText('Fixture Beta').waitFor();
      await p.keyboard.press('Escape');
      await p.locator('[data-nav=movies]').click();
      await p.locator('#vgrid .vc').getByText('Fixture Movie (2024)').waitFor();
      await p.locator('[data-nav=fav]').click();
      assert.equal(await p.locator('[data-nav=fav]').getAttribute('aria-current'),'page');
      await p.locator('[data-nav=live]').click();
      assert.equal(await p.locator('[data-nav=live]').getAttribute('aria-current'),'page');
      await p.locator('.row .cn').first().waitFor();
      if(await p.locator('[data-nav=settings]').count())await p.locator('[data-nav=settings]').click();else if(await p.locator('#paker-settings').count()){await p.locator('#paker-settings').click();await p.locator('#paker-set .ps-t').nth(1).click();}else await p.evaluate(()=>window.PakerProgramSettings.mount(null,()=>{}));await p.locator('#panel').waitFor();assert.equal(await p.locator('#paker-set').count(),0);
      if(host==='web') {
        await p.locator('#panel').getByText('Listy kanałów',{exact:true}).click();
        await p.locator('#panel').getByText('Dodaj listę',{exact:true}).click();
        await p.locator('[data-t=xt]').click();
        await put(p,'#lName','Xtream fixture');
        await put(p,'#lSrv','https://provider.invalid');
        await put(p,'#lUser','fixture-user'); await put(p,'#lPass','fixture-pass'); assert.equal(await p.locator('#lPass').getAttribute('type'),'text');
        await p.locator('#dlg [data-a=ok]').click();
        await p.waitForFunction(()=>{const l=JSON.parse(localStorage.getItem('paker-iptv-lists'));return l.length===2&&l[0].count===2&&l[1].count===1;});
        await p.reload(); await p.locator('#glist .gi').filter({hasText:'Fixture Xtream'}).click();
        await p.locator('.row .cn').filter({hasText:'Fixture Xtream Channel'}).waitFor();
      } else {
        await p.keyboard.press('Escape'); await p.locator('#panel').waitFor({state:'hidden'});
      }
      for(const code of lang) {
        await p.evaluate(code=>localStorage.setItem('paker-iptv-lang',JSON.stringify(code)),code);await p.reload();
        await p.waitForFunction(code=>document.documentElement.lang===code,code);
        await p.locator('#rail .ri').first().waitFor();
        assert(await p.locator('#rail .ri span').evaluateAll((nodes,tv)=>nodes.every(x=>x.textContent.trim()&&(tv&&document.documentElement.classList.contains('slim')||getComputedStyle(x).display!=='none')),host==='android-tv'));
      }
      for(const theme of ['light','dark']){
        await p.evaluate(t=>window.PakerTheme.set(t),theme);
        await p.waitForFunction(()=>{const probe=document.createElement('span');probe.style.backgroundColor='var(--bg)';document.body.appendChild(probe);const want=getComputedStyle(probe).backgroundColor;probe.remove();return getComputedStyle(document.querySelector('#paker-ad')).backgroundColor===want;});
      }
      assert.equal(new URL(await p.locator('#paker-ad').getAttribute('href')).searchParams.get('app'),'pdf-reader');
      if(host!=='web'){await p.locator('#paker-ad').click();assert.equal(new URL(await p.evaluate(()=>window.opened[0])).searchParams.get('app'),'pdf-reader');}
      assert.deepEqual(errors,[]);await ctx.close();
    }
    console.log('PASS IPTV: real Chromium navigation, responsive geometry, local M3U/EPG, Xtream fixture, VOD, 14 languages, themes, and native-bridge link fixtures.');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});

import subprocess,sys,time,json,urllib.request,websocket
PKG='io.github.jkusa87art.iptv'; KIND=sys.argv[1]
def sh(*a): r=subprocess.run(['adb']+list(a),capture_output=True,timeout=120); r.stderr and print(r.stderr.decode()[-300:]); return r.stdout
def shot(n): open(f'z/{n}.png','wb').write(sh('exec-out','screencap','-p'))
def keys(*k): sh('shell','input','keyevent',*[str(x) for x in k])
def js(code,host):
    try:
        pid=sh('shell','pidof',PKG).decode().split()[0]; sh('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid)
        for t in json.load(urllib.request.urlopen('http://127.0.0.1:9222/json',timeout=10)):
            if t['type']=='page' and host in t['url']:
                w=websocket.create_connection(t['webSocketDebuggerUrl'],timeout=20,suppress_origin=True); w.send(json.dumps({'id':1,'method':'Runtime.evaluate','params':{'expression':code,'returnByValue':True,'awaitPromise':True}}))
                while True:
                    m=json.loads(w.recv())
                    if m.get('id')==1: w.close(); return m['result']['result'].get('value',m['result'])
        return 'brak strony '+host
    except Exception as e: return 'błąd '+repr(e)
LISTEN="window.__c=[];['click','wheel'].forEach(n=>addEventListener(n,e=>__c.push([n,Math.round(e.clientX),Math.round(e.clientY),e.target.tagName]),true));innerWidth+'x'+innerHeight+' dpr '+devicePixelRatio"
def ball(n,host):
    shot(n+'-1'); print(n,'okno',js(LISTEN,host)); keys(*[21]*6,*[19]*4); time.sleep(1); shot(n+'-2'); keys(23); time.sleep(3)
    print(n,'klik',js('JSON.stringify(__c)+location.href',host)); shot(n+'-3'); print(n,'nasłuch',js(LISTEN,host)); keys(*[20]*45); time.sleep(3); print(n,'przewijanie',js('JSON.stringify([scrollY,(window.__c||[]).length,(window.__c||[]).slice(-1)])',host)); shot(n+'-4')
sh('root'); time.sleep(4); print(subprocess.run(['adb','install','-r','-g','p.apk'],capture_output=True,text=True).stdout)
def site(act,wait=28,**x):
    sh('shell','am','force-stop',PKG); a=['shell','am','start','-n',f'{PKG}/.{act}']
    for k,v in x.items(): a+=['--es',k,f"'{v}'"]
    print(sh(*a).decode()); time.sleep(wait)
site('SiteActivity',url='https://pilot.wp.pl/',name='Pilot WP',cookies='reject'); ball('wp','wp.pl')
c=sh('logcat','-d','-b','crash').decode(errors='replace'); print('AWARIE',c[-3000:] if PKG in c else 'brak')

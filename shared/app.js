/* IPTV by Paker — interfejs (komputer: Electron, Android/Android TV: WebView + ExoPlayer)
   GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function () {
  'use strict';
  const C = window.PakerIPTV, I = window.PakerI18n, J = window.PakerJobs, DB = J.DB;
  const A = window.PakerAndroid || null, D = window.paker || null;
  const android = !!A, desktop = !!D;
  const TV = window.PakerTvApp || null; // program na telewizor Samsung albo LG (tv/)
  const isTv = !!TV || android && !!(A.isTv && A.isTv());
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('paker-iptv-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('paker-iptv-' + k, JSON.stringify(v)); } catch (e) { /* brak miejsca */ } },
  };
  const VERSION = (D && D.version && D.version()) || (A && A.version && A.version()) || (TV && TV.version) || '1.0.0';
  if (android) document.documentElement.classList.add('and');
  if (isTv) document.documentElement.classList.add('tv');
  if (android && A.fitWidth && A.fitWidth() > 0) { const m = document.querySelector('meta[name=viewport]'); if (m) m.content = 'width=' + A.fitWidth(); } // telewizor z nietypową gęstością ekranu: ten sam układ co wszędzie
  /* klawiatura zmniejsza ekran: edytowane pole zostaje na widoku */
  window.addEventListener('resize', () => setTimeout(() => { const a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.scrollIntoView({ block: 'center' }); }, 60));

  /* ====================== język ====================== */
  const LANG = I.pick(store.get('lang', '') || (function () { try { return localStorage.getItem('paker-lang') || ''; } catch (e) { return ''; } })(), navigator.languages && navigator.languages.length ? navigator.languages : navigator.language);
  const T = I.translator(LANG);
  const NAME = I.APP_NAMES[LANG] || I.APP_NAMES.en;
  document.documentElement.lang = LANG;
  document.title = NAME;
  if (A && A.setLang) A.setLang(LANG);
  if (D && D.setLang) D.setLang(LANG);
  const fmtT = new Intl.DateTimeFormat(LANG, { hour: '2-digit', minute: '2-digit' });
  const fmtD = new Intl.DateTimeFormat(LANG, { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtDT = new Intl.DateTimeFormat(LANG, { dateStyle: 'medium', timeStyle: 'short' });
  const hmC = new Map(), hm = (t) => { const k = Math.floor(t / 60000); let v = hmC.get(k); if (!v) { if (hmC.size > 3000) hmC.clear(); v = fmtT.format(new Date(t)); hmC.set(k, v); } return v; };

  /* ====================== ustawienia ====================== */
  const S = Object.assign({
    lastOnStart: true, confirmExit: false, autostart: false, ua: '', udpProxy: '',
    listsOnStart: true, listSort: 'custom',
    epgPast: 2, epgDesc: true, epgEvery: 24, epgOnStart: true, epgOnLists: true, epgOff: [], epgExtra: [], epgFree: false, autoNext: true, numList: false, cookies: '',
    accent: 'orange', font: 'm', alpha: 15, showNum: true, showLogo: true, showPreview: true, showAll: true, showCount: true, catsOnly: false,
    buffer: 'm', decoder: 'hw', afr: true, passthrough: true, tunnel: false, external: false, aspect: 'fit', retry: true, subs: false,
    rcChan: true, rcInvert: false, rcSeek: true, rcList: true,
    fastTv: true, adult: 'off', pinOn: false, pin: '', pinKeep: 'always', pinSettings: false, pinLists: true, pinEpg: false,
  }, store.get('settings', {}));
  // wspólne kolory Paker: dawny domyślny niebieski raz zmienia się na pomarańczowy, później liczy się wybór użytkownika
  if (!store.get('kolory2027', 0)) { store.set('kolory2027', 1); if (S.accent === 'blue') { S.accent = 'orange'; store.set('settings', S); } }
  const save = () => { store.set('settings', S); if (NAT) natList(); };
  /* Telewizor: grupy, kanały i przewodnik rysuje program (TvScreen.kt), a nie strona – to dużo szybsze na słabym sprzęcie. */
  let natLT = 0, natET = 0, natER = 0, natST = 0, natSel = false, natLast = '', natPl = '', natMsg = '';
  const NAT = android && isTv && S.fastTv !== false && !!A.natData; if (NAT) document.documentElement.classList.add('nat');
  let lists = store.get('lists', []);
  const unsafeHttp = (u) => !!u && C.httpUrl(u)?.protocol === 'http:';
  const insecureList = (l) => unsafeHttp(l.type === 'xt' ? C.normUrl(l.server) : l.type === 'st' ? l.server : l.url) || unsafeHttp(l.epgUser);
  const httpWarning = T('HTTP nie szyfruje danych logowania. Użyj HTTPS, jeśli dostawca go obsługuje.');
  const errorText = (e) => {
    if (e && e.safeMessage) return e.safeMessage;
    const own = { MAC: T('Portal nie przyjął tego adresu MAC. Sprawdź adres portalu i MAC u dostawcy.'), WEB: T('Listy Stalker działają w programie na Windows, Linux, Mac i Android, a nie w przeglądarce.'), AUTH: T('Serwer odrzucił nazwę użytkownika lub hasło.'), BAD: T('Serwer zwrócił nieprawidłowe dane.'), NOFILE: T('Brak zapisanego pliku listy.'), EMPTY: T('Lista jest pusta albo ma nieznany format.'), URL: T('Podaj adres zaczynający się od http:// lub https://.') }[e && e.code]; if (own) return own;
    const k = C.networkError(e);
    return k === 'NETWORK' ? T('Błąd połączenia lub danych.') : k === 'LIMIT' ? T('Przekroczono limit rozmiaru danych.') : /^HTTP (429|5\d\d)$/.test(k) ? T('Serwer dostawcy chwilowo nie odpowiada ({k}). Spróbuj ponownie za kilka minut.', { k }) : k;
  };
  const errorCode = (c) => (c ? errorText({ code: c, message: c }) : ''); // kod z pracy w tle -> tekst
  // Zachowaj schemat istniejących list bez schematu (wcześniej był to HTTP).
  for (const l of lists) {
    if (l.type === 'xt' && l.server && !/^[a-z][\w+.-]*:\/\//i.test(l.server)) l.server = 'http://' + l.server;
    if (l.err && !store.get('privacy-v2', false)) l.err = '';
  }
  store.set('lists', lists);
  const favs = new Set(store.get('favs', []));
  const locked = new Set(store.get('locked', []));
  const hidden = new Set(store.get('hidden', [])), vhidden = new Set(store.get('vhidden', [])); // ukryte grupy: kanały; filmy i seriale
  try { localStorage.removeItem('paker-iptv-recent'); } catch (e) { /* bez pamięci */ } // dawna lista „Ostatnio oglądane”
  const saveLists = () => store.set('lists', lists);
  /* Zablokowana grupa jest dostępna tylko po PIN-ie: jej kanałów nie ma w „Wszystkich kanałach”, ulubionych, wyszukiwaniu, ostatnich ani pod numerem. */
  let okGroup = ''; // zablokowana grupa otwarta przed chwilą PIN-em
  const guarded = (id) => S.pinOn && !!S.pin && locked.has(id);
  /* Treści dla dorosłych: domyślnie ukryte; „pin” = widoczne dopiero po podaniu PIN-u, do zamknięcia programu. */
  let adultOpen = false; const adultOn = () => S.adult === 'on' || (S.adult === 'pin' && adultOpen), adultWm = new WeakMap();
  const isAdult = (c, film) => { let v = adultWm.get(c); if (v == null) adultWm.set(c, v = C.adultItem(c, film)); return v; };
  const openCh = (c) => (adultOn() || !isAdult(c)) && !guarded(c.list + '|' + (c.group || ''));

  /* ====================== praca w tle ====================== */
  const uaFor = (ch) => (ch && ch.ua) || S.ua || '';
  const jopt = () => ({ android, desktop, ua: S.ua || '' });
  const getJson = (url) => J.getJson(url, jopt());
  /* Pobieranie i rozpakowywanie list oraz przewodnika w osobnym wątku. Gdy okno go nie obsługuje, robi to wątek główny. */
  let wk = null, wkBad = false, wkBlob = false, wkId = 0, wkIdle = 0; const wkJobs = new Map();
  /* Telewizor, który nie otwiera wątku z pliku, dostaje ten sam kod jako tekst (tv/build.js: watek.js). */
  const wkMake = () => (wkBlob ? new Worker(URL.createObjectURL(new Blob([window.PakerWatek], { type: 'text/javascript' }))) : new Worker('worker.js'));
  function wkFail() { if (wk) wk.terminate(); wk = null; const a = [...wkJobs.values()]; wkJobs.clear(); if (!wkBlob && window.PakerWatek) { wkBlob = true; for (const j of a) job(j.op, j.arg).then(j.res, j.rej); return; } wkBad = true; for (const j of a) J.run(j.op, j.arg).then(j.res, j.rej); }
  function job(op, arg) {
    clearTimeout(wkIdle);
    if (!wkBad && !wk) { try { try { wk = wkMake(); } catch (e) { if (wkBlob || !window.PakerWatek) throw e; wkBlob = true; wk = wkMake(); } wk.onerror = (e) => { e.preventDefault(); wkFail(); }; wk.onmessage = (e) => { const d = e.data, j = wkJobs.get(d.id); if (!j) return; if (d.bad) { wkFail(); return; } wkJobs.delete(d.id); if (d.err) j.rej(Object.assign(new Error(d.err.message), { code: d.err.code })); else j.res(d.res); if (!wkJobs.size) wkIdle = setTimeout(() => { if (wk && !wkJobs.size) { wk.terminate(); wk = null; } }, 4000); }; } catch (e) { wkBad = true; } } // po pracy wątek oddaje pamięć
    if (wkBad) return J.run(op, arg);
    return new Promise((res, rej) => { const id = ++wkId; wkJobs.set(id, { op, arg, res, rej }); wk.postMessage({ id, op, arg }); });
  }
  function playUrl(url) {
    const m = /^(udp|rtp):\/\/@?([\d.]+:\d+)/i.exec(url);
    if (m && S.udpProxy) return 'http://' + S.udpProxy.replace(/^https?:\/\//, '').replace(/\/$/, '') + '/' + m[1].toLowerCase() + '/' + m[2];
    return url;
  }

  /* ====================== dane kanałów ====================== */
  const chans = new Map(); // id -> kanał
  const listCh = new Map(); // listId -> [kanały]
  const listGroups = new Map(); // listId -> [nazwy grup]
  let epg = new Map(); // klucz przewodnika -> [[start, stop, tytuł, opis]]
  let epgIcons = {}; // logo z przewodnika
  let epgNames = new Map(); // znormalizowana nazwa -> klucz
  let epgMeta = store.get('epgMeta', { at: 0, status: '', count: 0 });
  if (!store.get('privacy-v2', false)) {
    if (epgMeta.status !== 'ok') { epgMeta.status = ''; store.set('epgMeta', epgMeta); }
    store.set('privacy-v2', true);
  }
  const listById = (id) => lists.find((l) => l.id === id);
  const enabledLists = () => sortedLists().filter((l) => l.on !== false);
  function sortedLists() { return S.listSort === 'name' ? lists.slice().sort((a, b) => a.name.localeCompare(b.name, LANG)) : lists; }

  async function loadStored() {
    for (const l of lists) { try { const d = await DB.get('ch:' + l.id); if (d) setListData(l, d); } catch (e) { /* uszkodzony wpis */ } }
  }
  /* oddech dla obrazu i pilota między częściami danych */
  const breathe = () => new Promise((ok) => setTimeout(ok, 0));
  let epgLoad = 0;
  async function loadEpg(all) { // części po ok. 2500 pozycji
    const my = ++epgLoad, m = new Map(); let n = {}, ics = {};
    if (all) { for (const [k, a] of all.p) m.set(k, a); n = all.n; ics = all.ic || {}; }
    else {
      const e = await DB.get('epg'); if (!e) return;
      if (e.v !== 2) { for (const k in e.p) m.set(k, e.p[k]); n = e.n || {}; }
      else { n = e.n; ics = e.ic || {}; for (let i = 0; i < e.parts; i++) { const part = await DB.get('epg:' + e.gen + ':' + i); if (my !== epgLoad) return; for (const [k, a] of part || []) m.set(k, a); await breathe(); } }
    }
    if (my !== epgLoad) return; epg = m; epgNames = new Map(Object.entries(n)); epgIcons = ics; keyCache.clear(); shiftCache.clear(); if (NAT) { natList(); natEpg(); } renderRows(); showInfo(); if (fs) osdUpdate();
  }
  /* Filmy i seriale wczytujemy dopiero po wejściu w nie; do ustawień i liczników wystarczy spis grup. */
  const vodMeta = new Map(), vodMov = new Map(), vodSer = new Map(); // listId -> spis; pozycje
  const vodState = { movies: '', series: '' }; let vodVer = 0, vodFree = 0;
  const vodDrop = () => { vodMov.clear(); vodSer.clear(); vodState.movies = vodState.series = ''; vodVer++; vItems = []; vCats = []; vShown = ''; };
  async function loadVodMeta() {
    for (const l of lists) {
      try { let m = null; if (l.vod2) m = await DB.get('vod:' + l.id); else if (l.vod || l.series) { m = await job('migrate', { id: l.id }); if (m) { l.vod2 = true; saveLists(); } } if (m && m.v === 2) vodMeta.set(l.id, m); } catch (e) { /* brak */ }
    }
    vodVer++; if (isVodView()) renderEmpty(); else if (!$('#panel').hidden) renderPanel();
  }
  async function needVod(kind) {
    const into = kind === 'movies' ? vodMov : vodSer; if (vodState[kind] && (vodState[kind] !== 'ok' || enabledLists().every((l) => into.has(l.id) || !vodMeta.has(l.id)))) return; const tag = vodState[kind] = {}; let first = true;
    for (const l of enabledLists()) {
      const m = vodMeta.get(l.id); if (!m || into.has(l.id)) continue; const a = [], names = new Map(); into.set(l.id, a);
      for (let i = 0; i < (kind === 'movies' ? m.mp : m.sp); i++) {
        let part = null; try { part = await DB.get('vod:' + l.id + ':' + m.gen + ':' + (kind === 'movies' ? 'm' : 's') + i); } catch (e) { /* brak */ } if (vodState[kind] !== tag) return;
        for (const x of part || []) { const g = x.group || ''; if (!names.has(g)) names.set(g, g); x.group = names.get(g); x.list = l.id; a.push(x); } // jedna kopia nazwy grupy
        if (first && a.length) { first = false; vodVer++; if (view === kind) vodRender(true); } await breathe();
      }
    }
    vodState[kind] = 'ok'; vodVer++; if (view === kind) vodRender(true);
    /* pierwszy ekran plakatów na następny raz: pokazuje się, zanim wczyta się cała lista */
    const top = vodAll(kind).slice(0, 60); if (top.length) store.set('vtop-' + kind, top.map((x) => (x.plot ? Object.assign({}, x, { plot: '' }) : x)));
  }
  function setListData(l, d) {
    const old = listCh.get(l.id) || [];
    for (const c of old) chans.delete(c.id);
    listCh.set(l.id, d.channels);
    listGroups.set(l.id, d.groups);
    for (const c of d.channels) chans.set(c.id, c);
  }
  async function fetchList(l) {
    const before = allGroups(l), d = await job('list', { l: Object.assign({}, l), o: jopt() }); if (d.xt) Object.assign(l, d.xt, { url: '' }); // serwer nie wydał pliku M3U, więc lista działa przez Xtream Codes
    l.exp = d.exp; l.conns = d.conns; l.vodErr = errorCode(d.vodErr); l.serErr = errorCode(d.serErr); if (l.type === 'xt') l.vodv = 2; if (d.api) l.api = d.api;
    l.count = d.count; l.vod = d.movies; l.series = d.series; l.at = Date.now(); l.err = ''; l.epgAuto = d.epg; l.vod2 = true;
    vodMeta.set(l.id, d.meta); vodDrop(); const c = await DB.get('ch:' + l.id); if (c) setListData(l, c);
    await noteGroups(l, before);
    saveLists();
    return l;
  }
  async function updateLists(which, quiet) {
    const todo = which || enabledLists();
    let ok = 0;
    for (const l of todo) {
      if (!quiet) toast(T('Aktualizuję listę „{n}”…', { n: l.name }), 0);
      try { await fetchList(l); ok++; } catch (e) { l.err = errorText(e); saveLists(); toast(T('Lista „{n}”: {e}', { n: l.name, e: l.err }), 6000); }
    }
    if (!quiet || ok) { toast(ok ? T('Listy zaktualizowane.') : '', ok ? 2500 : 1); }
    rebuild();
    if (ok && S.epgOnLists) updateEpg(true);
    return ok;
  }

  /* ---------- przewodnik ---------- */
  function epgSources() {
    const src = [];
    for (const l of enabledLists()) for (const u of (l.epgUser ? [l.epgUser] : (l.epgAuto || []))) if (u && src.indexOf(u) < 0) src.push(u);
    for (const u of S.epgExtra) if (src.indexOf(u) < 0) src.push(u);
    return src;
  }
  let epgBusy = false; const EPGV = TV ? 6 : 5; // nowszy numer = przewodnik z poprzedniej wersji pobieramy jeszcze raz (teraz ma też rodzaj programu)
  async function updateEpg(quiet) {
    if (epgBusy) return;
    const src = epgSources().filter((u) => S.epgOff.indexOf(u) < 0);
    const portals = enabledLists().filter((l) => l.type === 'st' && listCh.has(l.id));
    if (!chans.size && enabledLists().some((l) => l.err)) return; // najpierw musi wczytać się lista; jej błąd widać na ekranie
    if (!src.length && !portals.length && !S.epgFree) { if (!quiet) toast(T('Brak źródeł przewodnika TV.'), 3000); askFreeEpg(); return; }
    epgBusy = true; epgStale = false; renderPanel();
    if (!quiet) toast(T('Pobieram przewodnik TV…'), 0);
    /* tylko kanały, które widać (i ulubione): przewodnik całego świata nie mieści się w pamięci telewizora */
    const want = wanted(), day = 86400000, now = Date.now(), few = android || !!TV, past = few && !want.some((c) => c.cu) ? day / 4 : S.epgPast * day; // telewizor ma mało pamięci
    let q; try { q = await job('epg', { src, portals, free: S.epgFree, chans: want.map((c) => [c.name, c.tvgName || '', c.tvg || '', c.group || '']), o: jopt(), from: now - past, to: now + (TV ? 2 : android ? 3 : 5) * day, desc: S.epgDesc ? (few ? 300 : 600) : 0, home: HOME, max: TV ? 120000 : android ? 200000 : 500000 }); } catch (e) { q = { got: 0, chans: 0, errs: [errorText(e)] }; }
    const errs = q.errs.map((x) => x.replace(/: (NETWORK|LIMIT|HTTP \d+|URL|MAC|BAD|WEB)$/, (m, k) => ': ' + errorCode(k))), got = q.got; if (q.all) errs.push(T('Za mało miejsca na przewodnik.'));
    if (q.saved || q.all) { try { await loadEpg(q.all); } catch (e) { errs.push(errorText(e)); } }
    epgMeta = { at: Date.now(), count: got, status: errs.length ? errs.join('\n') : 'ok', chans: q.chans || epgMeta.chans || 0, v: EPGV };
    store.set('epgMeta', epgMeta);
    epgBusy = false;
    toast(errs.length && !got ? T('Nie udało się pobrać przewodnika TV.') : (quiet ? '' : T('Przewodnik TV zaktualizowany.')), errs.length && !got ? 4000 : (quiet ? 1 : 2500));
    renderRows(); showInfo(); renderPanel(); askFreeEpg();
  }
  let epgStale = false; // włączono grupy, których przewodnika jeszcze nie pobrano
  const HOME = C.homeCc([LANG, ...(navigator.languages || [])]);
  const wanted = () => { const out = []; for (const l of enabledLists()) for (const c of listCh.get(l.id) || []) if ((shownCh(c) || favs.has(c.id)) && !isHead(c)) out.push(c); return out; }; // „##### SPORT #####” to nagłówek, nie kanał
  /* Kanał bez programu z listy Xtream: krótki program prosto od dostawcy, tylko dla kanałów widocznych na ekranie. */
  const short = new Map(), shortAt = new Map(); let shortT = 0, shortBusy = false;
  function askShort() { clearTimeout(shortT); if (!shortBusy) shortT = setTimeout(runShort, 900); }
  async function runShort() {
    if (shortBusy || epgBusy || document.hidden) return; const now = Date.now(), box = $('#rows'), a = NAT ? Math.max(0, selRow - 6) : Math.floor(box.scrollTop / ROW()), b = NAT ? selRow + 8 : a + Math.ceil(box.clientHeight / ROW());
    const todo = (fs ? (P.cur && !P.cur.vod ? [P.cur.ch] : []) : view === 'live' ? groupChans.slice(a, b) : []).filter((c) => { const l = listById(c.list); return l && (l.type === 'xt' || l.type === 'st') && c.sid && !isHead(c) && !(now - shortAt.get(c.id) < 3600000) && !C.epgScore(progs(c), now); }); if (!todo.length) return;
    shortBusy = true; let any = false;
    for (const c of todo) { shortAt.set(c.id, now); try { const p = c.pt ? await J.stShort(listById(c.list), jopt(), c.sid) : C.xtShort(await getJson(C.xtApi(listById(c.list), 'get_short_epg', '&stream_id=' + encodeURIComponent(c.sid) + '&limit=12'))); if (p.length) { short.set(c.id, p); any = true; } } catch (e) { break; } } // serwer nie odpowiada: spróbujemy przy następnym ruchu
    shortBusy = false; if (short.size > 2000) short.clear(); if (any) { shiftCache.clear(); if (NAT) natEpg(); renderRows(); showInfo(); if (fs) osdUpdate(); } if (!fs) askShort();
  }
  function noEpg() { // ile widocznych kanałów bez programu mogłoby go dostać z darmowych przewodników
    const now = Date.now(), m = new Set(); for (const c of wanted()) { if (C.epgScore(progs(c), now) >= 1) continue; const cc = C.epgCc(c, HOME), nm = C.epgName(c.name); if (nm && C.freeEpg(cc).length) m.add(cc + '|' + nm); } return m.size;
  }
  let askedFree = false, askLater = false;
  async function askFreeEpg() {
    if (S.epgFree || askedFree || store.get('freeEpgAsked', false)) return; askLater = fs || !$('#dlg').hidden || !$('#panel').hidden; if (askLater) return; // nie przerywamy oglądania
    const c = noEpg(); if (c < 5) return;
    askedFree = true; store.set('freeEpgAsked', true);
    if (await confirmDlg(T('Dla części kanałów ({n}) brakuje programu TV. Uzupełnić go z darmowych przewodników epg.ovh, iptv-epg.org i epgshare01.online? Program pobierze stamtąd gotowe pliki dla kraju i sam dopasuje kanały. Nie wysyła Twojej listy ani nazw kanałów.', { n: c }), T('Uzupełnij'))) { S.epgFree = true; save(); updateEpg(false); }
  }
  const freeTog = () => tog('epgFree', T('Uzupełniaj brakujący przewodnik'), T('Z darmowych epg.ovh, iptv-epg.org i epgshare01.online, dla krajów z widocznych grup'), () => { keyCache.clear(); renderRows(); if (S.epgFree) updateEpg(false); });
  const withoutEpg = () => { const now = Date.now(); return wanted().filter((c) => shownCh(c) && C.epgScore(progs(c), now) < 1); };
  const keyCache = new Map(), shiftCache = new Map(); setInterval(() => keyCache.clear(), 1200000); // z upływem czasu pełniejszy może być inny przewodnik
  function epgKey(ch) {
    let k = keyCache.get(ch.id); if (k == null) { k = C.epgFind(ch, (x) => epg.get(x), (x) => epgNames.get(x), S.epgFree, HOME, Date.now()); keyCache.set(ch.id, k); }
    return k;
  }
  function progs(ch) {
    const k = epgKey(ch), a = k ? epg.get(k) : null, x = short.get(ch.id); if (x && C.epgScore(a, Date.now()) < C.epgScore(x, Date.now())) return x; if (!a || !ch.shift) return a || [];
    let v = shiftCache.get(ch.id); if (!v || v.a !== a) { const s = ch.shift * 3600000; v = { a, p: a.map((q) => { const y = q.slice(); y[0] += s; y[1] += s; return y; }) }; shiftCache.set(ch.id, v); } return v.p;
  }
  function progAt(ch, t) { const a = progs(ch); let lo = 0, hi = a.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m][1] <= t) lo = m + 1; else if (a[m][0] > t) hi = m - 1; else return { p: a[m], i: m, a }; } return { p: null, i: lo, a }; }

  /* ====================== grupy: które są pokazywane, z podziałem na kraje ====================== */
  const KINDS = [['live', T('TV na żywo'), hidden, 'hidden'], ['movies', T('Filmy'), vhidden, 'vhidden'], ['series', T('Seriale'), vhidden, 'vhidden']];
  const gkey = (kind, l, g) => (kind === 'live' ? '' : kind + '|') + l.id + '|' + g;
  const groupsOf = (kind, l) => { const m = vodMeta.get(l.id); return (m && m.groups[kind]) || []; }; // [[grupa, ile]] filmów albo seriali
  const isOff = (kind, l, g) => (kind === 'live' ? hidden : vhidden).has(gkey(kind, l, g));
  const shownCh = (c) => !hidden.has(c.list + '|' + (c.group || ''));
  function allGroups(l, raw) { // [{kind, g, n}] w kolejności z listy
    const out = [];
    for (const [kind] of KINDS) { const m = new Map(kind === 'live' ? [] : groupsOf(kind, l)); if (kind === 'live') { for (const g of listGroups.get(l.id) || []) m.set(g, 0); for (const x of listCh.get(l.id) || []) { const g = x.group || ''; m.set(g, (m.get(g) || 0) + 1); } } for (const [g, n] of m) if (n && (raw || adultOn() || !C.adultGroup(g))) out.push({ kind, g, n }); }
    return out;
  }
  let showT = 0;
  function setShown(l, gs, on) {
    for (const x of gs) { const s = x.kind === 'live' ? hidden : vhidden, k = gkey(x.kind, l, x.g); if (on) { if (x.kind === 'live' && s.has(k)) epgStale = true; s.delete(k); } else s.add(k); } vodVer++;
    store.set('hidden', [...hidden]); store.set('vhidden', [...vhidden]); clearTimeout(showT); showT = setTimeout(() => { rebuild(); if (isVodView() && !$('#vod').hidden) vodRender(true); }, 200);
  }
  /* „Ukrywaj nowe grupy”: porównujemy z grupami, które ta lista już kiedyś miała */
  async function noteGroups(l, before) {
    const now = allGroups(l, true), keys = (a) => a.map((x) => gkey(x.kind, l, x.g)); let seen = null; try { seen = await DB.get('grp:' + l.id); } catch (e) { /* brak */ }
    const s = new Set(seen || keys(before)), kinds = new Set([...s].map((k) => (/^(movies|series)\|/.exec(k) || [0, 'live'])[1]));
    if (l.hideNew) { const fresh = now.filter((x) => kinds.has(x.kind) && !s.has(gkey(x.kind, l, x.g))); if (fresh.length) setShown(l, fresh, false); }
    for (const k of keys(now)) s.add(k); try { await DB.put('grp:' + l.id, [...s]); } catch (e) { /* brak miejsca */ }
  }
  const countriesOf = (l) => {
    const m = new Map(); for (const x of allGroups(l)) { const c = C.groupCountry(x.g); if (!m.has(c)) m.set(c, []); m.get(c).push(x); }
    const home = [LANG, ...(navigator.languages || [])].map((x) => ({ pl: 'PL', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', nl: 'NL', cs: 'CZ', sk: 'SK', uk: 'UA', ru: 'RU', tr: 'TR', zh: 'CN' }[x] || (/^[a-z]{2}-([A-Z]{2})$/.exec(x) || [])[1])).filter(Boolean)[0];
    return [...m].map(([c, gs]) => ({ c, gs, name: c ? C.countryName(c, LANG) : T('Pozostałe grupy') })).sort((a, b) => (a.c === '') - (b.c === '') || (b.c === home) - (a.c === home) || a.name.localeCompare(b.name, LANG));
  };
  const shownInfo = (l, gs) => KINDS.map(([k, t]) => { const a = gs.filter((x) => x.kind === k); return a.length ? t + ': ' + a.filter((x) => !isOff(k, l, x.g)).length + '/' + a.length : ''; }).filter(Boolean).join(' · ');

  /* ====================== grupy ====================== */
  /* własne kategorie: kanały z różnych list; zapamiętujemy też nazwę, bo po zmianie adresu u dostawcy kanał ma nowy identyfikator */
  let cats = (store.get('cats', []) || []).filter((k) => k && k.id && Array.isArray(k.ch)); // {id, name, ch: [[id, lista, nazwa]]}
  const saveCats = () => { store.set('cats', cats); rebuild(); };
  function catChans(k) {
    const out = [], seen = new Set(), names = new Map();
    for (const [id, list, name] of k.ch) {
      let c = chans.get(id);
      if (!c && listCh.has(list)) { if (!names.has(list)) names.set(list, new Map(listCh.get(list).map((x) => [x.name, x]))); c = names.get(list).get(name); }
      if (c && !seen.has(c.id) && openCh(c) && (listById(c.list) || {}).on !== false) { seen.add(c.id); out.push(c); }
    }
    return out;
  }
  const inCat = (k, c) => k.ch.some((x) => x[0] === c.id || (x[1] === c.list && x[2] === c.name && !chans.has(x[0])));
  function setCat(k, list, on) {
    const ids = new Set(list.map((c) => c.id)), nm = new Set(list.map((c) => c.list + '|' + c.name));
    k.ch = k.ch.filter((x) => !ids.has(x[0]) && (chans.has(x[0]) || !nm.has(x[1] + '|' + x[2])));
    if (on) k.ch = k.ch.concat(list.map((c) => [c.id, c.list, c.name])).slice(0, 5000);
    saveCats();
  }
  async function newCat() { const n = await promptDlg(T('Nowa kategoria'), '', { ph: T('Nazwa kategorii') }); if (!n || !n.trim()) return null; const k = { id: '@k' + Date.now().toString(36), name: n.trim().slice(0, 60), ch: [] }; cats.push(k); saveCats(); return k; }
  async function renameCat(k) { const n = await promptDlg(T('Zmień nazwę'), k.name); if (n && n.trim()) { k.name = n.trim().slice(0, 60); saveCats(); } }
  async function dropCat(k) { if (!(await confirmDlg(T('Usunąć kategorię „{n}”?', { n: k.name }), T('Usuń')))) return false; cats = cats.filter((x) => x !== k); saveCats(); return true; }
  function moveCat(k, d) { const i = cats.indexOf(k), j = i + d; if (j < 0 || j >= cats.length) return; cats.splice(i, 1); cats.splice(j, 0, k); saveCats(); }

  let groups = []; // {id, name, list, chans:[...], head?}
  let curGroup = store.get('group', '');
  let groupChans = [];
  function rebuild() {
    vodVer++; twins = null; groups = [];
    const en = enabledLists();
    const all = [];
    for (const l of en) for (const c of listCh.get(l.id) || []) if (openCh(c)) all.push(c);
    const fav = all.filter((c) => favs.has(c.id)); const seen = all.filter(shownCh);
    groups.push({ id: '@fav', name: T('Ulubione'), chans: fav, special: true });
    if (S.showAll) groups.push({ id: '@all', name: T('Wszystkie kanały'), chans: seen, special: true });
    for (const k of cats) groups.push({ id: k.id, name: k.name, chans: catChans(k), special: true, cat: k });
    const only = S.catsOnly && groups.some((g) => g.cat && g.chans.length);
    for (const l of only ? [] : en) {
      const cs = listCh.get(l.id) || [];
      if (!cs.length) continue;
      if (en.length > 1) groups.push({ id: 'h:' + l.id, name: l.name, head: true });
      const by = new Map();
      for (const g of listGroups.get(l.id) || []) by.set(g, []);
      const all18 = adultOn();
      for (const c of cs) { if (!all18 && isAdult(c)) continue; const g = c.group || ''; if (!by.has(g)) by.set(g, []); by.get(g).push(c); }
      for (const [g, arr] of by) {
        const id = l.id + '|' + g;
        if (!arr.length || hidden.has(id)) continue;
        groups.push({ id, name: g || T('Bez grupy'), list: l.id, chans: arr });
      }
    }
    if (!groups.find((g) => g.id === curGroup && !g.head && (!guarded(g.id) || g.id === okGroup))) curGroup = (groups.find((g) => !g.head && g.chans.length && !g.special && !guarded(g.id)) || (only && groups.find((g) => g.cat && g.chans.length)) || groups.find((g) => g.id === '@all') || groups[0] || {}).id || '';
    renderGroups();
    selectGroup(curGroup, true);
    renderEmpty();
    if (chans.size && !$('#epg').hidden && zone === 'rail' && view === 'live' && $('#panel').hidden) { zone = 'rows'; paintFocus(); }
  }

  /* ====================== interfejs ====================== */
  const ic = (p, w) => `<svg viewBox="0 0 24 24" width="${w || 22}" height="${w || 22}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    search: ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
    tv: ic('<rect x="2" y="5" width="20" height="13" rx="2"/><path d="M8 21h8"/>'),
    now: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
    film: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4l2 5M14 4l2 5"/>'),
    series: ic('<rect x="6" y="3" width="15" height="13" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12M11 7l5 2.5L11 12z"/>'),
    rec: ic('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M13 10h5M13 14h5"/>'),
    mark: ic('<path d="M6 3h12v18l-6-4-6 4z"/>'),
    gear: ic('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    hist: ic('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>', 18),
    star: ic('<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>', 16),
    lock: ic('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 16),
    left: ic('<path d="M15 18l-6-6 6-6"/>', 18), right: ic('<path d="M9 18l6-6-6-6"/>', 18),
    check: ic('<path d="M20 6L9 17l-5-5"/>', 20), plus: ic('<path d="M12 5v14M5 12h14"/>', 20),
    play: ic('<path d="M7 4l13 8-13 8z" fill="currentColor"/>', 22), pause: ic('<path d="M7 4v16M17 4v16" stroke-width="3"/>', 22),
    rw: ic('<path d="M11 6 4 12l7 6zM20 6l-7 6 7 6z" fill="currentColor"/>', 22), ff: ic('<path d="M13 6l7 6-7 6zM4 6l7 6-7 6z" fill="currentColor"/>', 22),
    cc: ic('<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M10 10.5a2.5 2.5 0 1 0 0 3M17 10.5a2.5 2.5 0 1 0 0 3"/>', 22),
    help: ic('<circle cx="12" cy="12" r="9"/><path d="M9.2 9.2a2.9 2.9 0 1 1 4 2.7c-.8.4-1.2.9-1.2 1.9M12 17.2v.1"/>'),
    ext: ic('<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>'),
    x: ic('<path d="M18 6 6 18M6 6l12 12"/>', 20), full: ic('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>', 20),
    big: ic('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M11 12h7M15 9l3 3-3 3"/>', 20), small: ic('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M7 12h15M13 4v8"/>', 20),
    prev: ic('<path d="M19 5v14L9 12zM5 5v14" fill="currentColor"/>', 20), next: ic('<path d="M5 5v14l10-7zM19 5v14" fill="currentColor"/>', 20),
  };
  const NAV = [
    ['search', T('Szukaj'), IC.search], ['live', T('TV na żywo'), IC.tv], ['now', T('Teraz w TV'), IC.now], ['movies', T('Filmy'), IC.film], ['series', T('Seriale'), IC.series],
    ['rec', T('Nagrania'), IC.rec], ['fav', T('Ulubione'), IC.mark], ['sites', T('Serwisy TV'), IC.ext],
  ].filter((x) => !TV || !/^(rec|sites)$/.test(x[0])); // telewizor Samsung i LG nie pozwala nagrywać ani otwierać cudzych stron w programie
  const MOUSE = !android && !TV; if (MOUSE) document.documentElement.classList.add('mouse'); // komputer i przeglądarka: przyciski na obrazie
  $('#app').innerHTML = `
  <header class="top">
    <img class="logo" id="hlogo" src="icon.png" alt="">
    <h1>${esc(NAME)}</h1>
    <div class="sp"></div>
    <span id="clock" class="clock"></span>
    <select id="lang" class="langsel" hidden data-notr aria-label="${T('Język')}">${Object.keys(I.NAMES).map((c) => `<option value="${c}"${c === LANG ? ' selected' : ''}>${I.NAMES[c]}</option>`).join('')}</select>
  </header>
  <div id="body">
    <nav id="rail" aria-label="${esc(NAME)}">
      ${NAV.map(([k, t, i]) => `<button type="button" class="ri" data-nav="${k}" aria-label="${esc(t)}">${i}<span>${esc(t)}</span></button>`).join('')}
      <div class="sp"></div>
      <button type="button" class="ri" data-nav="settings" aria-label="${esc(T('Ustawienia'))}">${IC.gear}<span>${T('Ustawienia')}</span></button>
      <button type="button" class="ri" data-nav="guide" id="howTo" aria-label="${esc(T('Jak to działa'))}">${IC.help}<span>${T('Jak to działa')}</span></button>
    </nav>
    <section id="gcol">
      <ul id="glist"></ul>
    </section>
    <section id="main">
      <div id="top">
        <div id="pv"><div id="pvHost"></div><div id="pvMsg" hidden></div></div>
        <div id="info"></div>
      </div>
      <div id="epg">
        <div id="tl"><span id="tlDay"></span><button class="ibtn sm" id="tlPrev" title="${T('Wcześniej')}">${IC.left}</button><button class="ibtn sm" id="tlNow" title="${T('Teraz')}">●</button><button class="ibtn sm" id="tlNext" title="${T('Później')}">${IC.right}</button><div id="ticks"></div></div>
        <div id="rows"><div id="rowsIn"></div></div>
      </div>
      <div id="empty" hidden></div>
      <div id="sites" hidden></div>
      <div id="vod" hidden>
        <ul id="vclist"></ul>
        <div id="vmain"><div id="vbar"><b id="vtitle"></b><span class="sp"></span><button class="btn" id="vsort"></button><button class="btn" id="vq" aria-label="${esc(T('Szukaj'))}">${IC.search}<span>${T('Szukaj')}</span></button></div><div id="vgrid"></div></div>
      </div>
    </section>
  </div>
  <div id="player"><video id="vid" playsinline></video>${MOUSE ? `<div id="pvc"><button type="button" tabindex="-1" data-p="pause"></button><button type="button" tabindex="-1" data-p="prev" title="${esc(T('Poprzedni kanał'))}" aria-label="${esc(T('Poprzedni kanał'))}">${IC.prev}</button><button type="button" tabindex="-1" data-p="next" title="${esc(T('Następny kanał'))}" aria-label="${esc(T('Następny kanał'))}">${IC.next}</button><span class="sp"></span><button type="button" tabindex="-1" data-p="big"></button><button type="button" tabindex="-1" data-p="full" title="${esc(T('Pełny ekran'))}" aria-label="${esc(T('Pełny ekran'))}">${IC.full}</button></div>` : ''}</div>
  <div id="subs" hidden></div><div id="osd" hidden></div><div id="next" hidden></div>
  <div id="fsList" hidden></div>
  <aside id="panel" hidden><div class="ph"><button type="button" class="btn" id="pBack" title="${esc(T('Wróć'))}" aria-label="${esc(T('Wróć'))}" hidden>${IC.left}</button><h2 id="pTitle"></h2><button type="button" class="btn" id="pClose" aria-label="${esc(T('Zamknij'))}">${IC.x}</button></div><div id="pBody"></div></aside>
  <div id="dlg" hidden></div>
  <div id="toast" hidden></div>
  <div id="splash" hidden></div>`;

  /* ---------- wygląd ---------- */
  const ACC = { blue: '#3b9eff', orange: '#f97316', green: '#34c98b', purple: '#9b7bff', red: '#f0586b', teal: '#22c3c9' };
  const NAPIS = { blue: ['#7dbcff', '#1556a5'], orange: ['#fdba74', '#9a3412'], green: ['#6ee0b1', '#0b6b48'], purple: ['#bfa9ff', '#5b34c9'], red: ['#ff97a5', '#a81f35'], teal: ['#6fe0e4', '#0b6468'] }; // czytelne napisy: ciemny i jasny wygląd
  function applyLook() {
    const r = document.documentElement.style;
    const k = ACC[S.accent] ? S.accent : 'orange', n = parseInt(ACC[k].slice(1), 16);
    r.setProperty('--acc', ACC[k]); r.setProperty('--acctd', NAPIS[k][0]); r.setProperty('--acctl', NAPIS[k][1]); r.setProperty('--sel', `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},.2)`);
    r.setProperty('--fs', { s: '.9', m: '1', l: '1.15', xl: '1.3' }[S.font] || '1');
    r.setProperty('--ov', String(1 - Math.min(80, Math.max(0, S.alpha)) / 100));
    document.documentElement.classList.toggle('nopv', !S.showPreview); if (NAT) natList();
  }
  applyLook();

  /* ---------- zegar ---------- */
  function tick() {
    const now = new Date();
    $('#clock').textContent = fmtD.format(now) + ', ' + fmtT.format(now);
  }
  tick(); (function minute() { setTimeout(() => { tick(); minute(); }, 60050 - Date.now() % 60000); })(); setInterval(() => { tick(); if (!fs) { renderTicks(); renderRows(); showInfo(); } else osdUpdate(); }, 30000);

  /* ---------- powiadomienia ---------- */
  let toastT = 0;
  function toast(msg, ms) {
    const t = $('#toast');
    clearTimeout(toastT);
    if (!msg) { if (ms === 1) t.hidden = true; return; }
    t.textContent = msg; t.hidden = false;
    if (ms !== 0) toastT = setTimeout(() => { t.hidden = true; }, ms || 2500);
  }

  /* ====================== kolumna grup ====================== */
  /* Widżet na ekranie głównym telefonu: ostatni kanał i ulubione, bez kanałów dla dorosłych i zablokowanych PIN-em */
  let wgT = 0, wgWas = '';
  function widgetData() {
    if (!A || !A.widget || isTv) return; clearTimeout(wgT); wgT = setTimeout(() => {
      if (booting) return widgetData(); const ok = (c) => c && openCh(c) && !isHead(c) && !isAdult(c), of = (c) => ({ id: c.id, n: c.name, l: S.showLogo ? logosOf(c).slice(0, 3) : [] }), last = chans.get(store.get('last', '')), fg = groups.find((g) => g.id === '@fav');
      const j = JSON.stringify({ last: ok(last) ? of(last) : null, favs: (fg ? fg.chans : []).filter(ok).slice(0, 10).map(of) }); if (j !== wgWas) { wgWas = j; A.widget(j); }
    }, 900);
  }
  function renderGroups() {
    widgetData();
    if (NAT) { natList(); return; }
    const ul = $('#glist');
    ul.innerHTML = groups.map((g, i) => g.head
      ? `<li class="gh">${esc(g.name)}</li>`
      : `<li class="gi${g.id === curGroup ? ' cur' : ''}" role="button" aria-current="${g.id === curGroup}" data-i="${i}">${locked.has(g.id) ? IC.lock : ''}<span class="gn">${esc(g.name)}</span>${S.showCount ? `<small>${g.chans.length}</small>` : ''}</li>`).join('');
  }
  $('#glist').onclick = (e) => { const li = e.target.closest('.gi'); if (li) { focusZone('groups', +li.dataset.i); openGroup(groups[+li.dataset.i]); } };
  $('#glist').oncontextmenu = (e) => { const li = e.target.closest('.gi'); if (li) { e.preventDefault(); groupMenu(groups[+li.dataset.i]); } };
  async function openGroup(g, after) {
    setBig(false);
    if (!g || g.head) return;
    if (locked.has(g.id) && !(await askPin())) return;
    okGroup = g.id;
    selectGroup(g.id);
    renderEmpty();
    if (after) after();
  }
  function selectGroup(id, keep) {
    const g = groups.find((x) => x.id === id);
    curGroup = g ? g.id : '';
    if (okGroup !== curGroup) okGroup = '';
    if (view === 'live' && curGroup) {
      activeNav = curGroup === '@fav' ? 'fav' : 'live';
      $$('#rail .ri').forEach(b => { const cur = b.dataset.nav === activeNav; b.classList.toggle('cur', cur); if (cur) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
    }
    store.set('group', curGroup);
    groupChans = g ? g.chans : [];
    if (!keep) { selRow = 0; if (zone === 'cells') zone = 'rows'; resetTime(); renderTicks(); }
    selRow = Math.min(selRow, Math.max(0, groupChans.length - 1));
    $$('#glist .gi').forEach((li) => {const current = groups[+li.dataset.i].id === curGroup; li.classList.toggle('cur', current); li.setAttribute('aria-current',String(current));});
    $('#rows').scrollTop = 0;
    renderRows(); scrollToRow(); showInfo();
  }
  function groupMenu(g) {
    if (!g || g.head) return;
    const items = [];
    if (!g.special) {
      items.push([locked.has(g.id) ? T('Odblokuj grupę') : T('Zablokuj grupę (PIN)'), async () => {
        if (!S.pin) { toast(T('Najpierw ustaw PIN w Kontroli rodzicielskiej.'), 3500); return; }
        if (!(await askPin())) return;
        if (locked.has(g.id)) locked.delete(g.id); else { locked.add(g.id); S.pinOn = true; save(); }
        okGroup = ''; store.set('locked', [...locked]); rebuild();
      }]);
      items.push([T('Ukryj grupę'), () => { hidden.add(g.id); store.set('hidden', [...hidden]); rebuild(); toast(T('Grupę przywrócisz w Ustawienia → Zarządzaj grupami.'), 4000); }]);
    }
    if (g.cat) items.push([T('Dodaj lub usuń kanały'), async () => { await openSettings(); if ($('#panel').hidden) return; for (const [id, x] of [['cats'], ['cat', g.cat.id], ['catgroups', g.cat.id]]) openPage(id, x); }], [T('Zmień nazwę'), () => renameCat(g.cat)], [T('Przesuń w górę'), () => moveCat(g.cat, -1)], [T('Przesuń w dół'), () => moveCat(g.cat, 1)], [T('Usuń kategorię'), () => dropCat(g.cat)]);
    if (!items.length) return;
    menu(g.name, items);
  }

  /* ====================== przewodnik (siatka) ====================== */
  const ROW = () => Math.round((isTv ? 40 : 56) * ({ s: .9, m: 1, l: 1.15, xl: 1.3 }[S.font] || 1));
  let selRow = 0, zone = 'rows', zoneIdx = 0, cellT = 0;
  let tStart = 0; const SPAN = 2 * 3600000;
  function resetTime() { const n = Date.now(); tStart = Math.floor(n / 1800000) * 1800000; }
  resetTime();
  const x0 = () => ($('#rows').clientWidth || 800) * 0.34;
  const pxPerMs = () => (($('#rows').clientWidth || 800) - x0()) / SPAN;
  function renderTicks() {
    if (NAT) return;
    $('#tlDay').textContent = fmtD.format(new Date(tStart)) + ', ' + hm(Date.now());
    const w = pxPerMs(); let h = '';
    for (let t = tStart; t < tStart + SPAN; t += 1800000) h += `<span style="left:${x0() + (t - tStart) * w}px">${hm(t)}</span>`;
    const nx = (Date.now() - tStart) * w;
    if (nx >= 0 && nx <= SPAN * w) h += `<i class="nowl" style="left:${x0() + nx}px"></i>`;
    $('#ticks').innerHTML = h;
  }
  /* Logo z listy. Na Androidzie pobiera je program (/proxy): zmniejsza do rozmiaru na ekranie i zapamiętuje, bo pełne plakaty zapełniały pamięć telewizora. Gdy logo nie działa, zostają litery. */
  const badLogo = { m: new Map(), has(u) { const x = this.m.get(u); return !!x && (x.n > 2 || Date.now() - x.at < 180000); }, add(u) { const x = this.m.get(u); if (this.m.size > 5000) this.m.clear(); this.m.set(u, { n: x ? x.n + 1 : 1, at: Date.now() }); } }, viaProxy = (u, w) => '/proxy?img=1&w=' + (w || 120) + '&u=' + encodeURIComponent(u) + '&ua=' + encodeURIComponent(S.ua || ''), logoSrc = (u, w) => (android && /^https?:/i.test(u) ? viaProxy(u, w) : u);
  document.addEventListener('error', (e) => {
    const im = e.target; if (!im || im.tagName !== 'IMG' || !im.dataset.logo) return; const u = im.dataset.logo;
    if (android && /^https:/i.test(u) && im.src.includes('/proxy?')) { im.src = u; return; } // serwer odmówił programowi: wczytuje samo okno, jak zwykła przeglądarka
    badLogo.add(u); const c = im.dataset.c && chans.get(im.dataset.c), other = c && logoOf(c); if (other) { im.dataset.logo = other; im.src = logoSrc(other); return; }
    if (im.dataset.ini == null) { im.remove(); return; }
    const b = document.createElement('b'); b.className = im.className + ' nl'; b.textContent = im.dataset.ini; im.replaceWith(b);
  }, true);
  /* Logo kanału: z listy, a gdy go nie ma albo nie działa – z tego samego kanału w innej grupie („TVP 1 HD”, „TVP 1 FHD”) lub z przewodnika. */
  let twins = null;
  function logoOf(c) {
    if (c.logo && !badLogo.has(c.logo)) return c.logo; return logosOf(c).find((u) => !badLogo.has(u)) || '';
  }
  function logosOf(c) {
    if (!c.list || !chans.has(c.id)) return c.logo ? [c.logo] : [];
    if (!twins) { twins = new Map(); for (const x of wanted()) if (x.logo) { const k = C.epgCc(x, HOME) + '|' + C.epgName(x.name), a = twins.get(k) || []; if (a.length < 6 && !a.includes(x.logo)) a.push(x.logo); twins.set(k, a); } }
    const k = C.epgCc(c, HOME) + '|' + C.epgName(c.name); const own = c.logo ? [c.logo] : []; if (isHead(c)) return own; return [...new Set(own.concat(twins.get(k) || [], epgIcons[epgKey(c)] || [], epgIcons['@' + k] || []))].filter((u) => C.httpUrl(u)).slice(0, 5);
  }
  function logoTag(c, cls) {
    const ini = (c.name || '?').replace(/^\s*[^|]{0,14}\|\s*/, '').replace(/^\W*([A-Z]{2,3}\W+)?/i, '').slice(0, 2);
    const logo = S.showLogo ? logoOf(c) : ''; if (!logo) return `<b class="${cls} nl">${esc(ini)}</b>`;
    return `<img class="${cls}" loading="lazy" referrerpolicy="no-referrer" src="${esc(logoSrc(logo))}" data-logo="${esc(logo)}" data-c="${esc(c.id)}" data-ini="${esc(ini)}" alt="">`;
  }
  /* Rysujemy tylko wiersze, w których coś się zmieniło – na telewizorze przebudowa całej siatki przy każdym naciśnięciu pilota trwa zbyt długo. */
  const rowEls = new Map(); let nowEl = null;
  function setHtml(el, h) { if (el._h !== h) { el._h = h; el.innerHTML = h; return true; } return false; }
  function renderRows() {
    if (NAT) { natState(); askShort(); return; }
    const box = $('#rows'), inn = $('#rowsIn');
    if (!box || $('#epg').hidden) return;
    const rh = ROW();
    const top = box.scrollTop, W = box.clientWidth || 800, X0 = W * 0.34, w = (W - X0) / SPAN, now = Date.now(), tEnd = tStart + SPAN, full = groupChans.length * rh + 'px';
    const a = Math.max(0, Math.floor(top / rh) - 3), b = Math.min(groupChans.length, Math.ceil((top + box.clientHeight) / rh) + 3);
    if (inn.style.height !== full) inn.style.height = full;
    for (const [i, el] of rowEls) if (i < a || i >= b) { el.remove(); rowEls.delete(i); }
    let picked = null;
    for (let i = a; i < b; i++) {
      const c = groupChans[i];
      const sel = i === selRow && (zone === 'rows' || zone === 'cells');
      const playing = P.cur && P.cur.ch.id === c.id;
      const cls = `row${sel ? zone === 'rows' ? ' sel' : ' act' : ''}${playing ? ' playing' : ''}`, pos = `top:${i * rh}px;height:${rh}px`;
      let h = `<div class="ch" style="width:${X0}px">${S.showNum ? `<span class="num">${chNum(c, i)}</span>` : ''}${logoTag(c, 'cl')}<span class="cn">${esc(c.name)}</span>${favs.has(c.id) ? `<span class="fv">${IC.star}</span>` : ''}${c.cu ? `<span class="arch" title="${T('Archiwum')}">${IC.hist}</span>` : ''}</div>`;
      const ps = progs(c);
      if (!ps.length) h += `<div class="pg none" style="left:${X0}px;width:${SPAN * w - 2}px">${T('Brak informacji')}</div>`;
      else {
        let any = false;
        const st = progAt(c, tStart).i;
        for (let k = Math.max(0, st - 1); k < ps.length; k++) {
          const p = ps[k];
          if (p[0] >= tEnd) break;
          if (p[1] <= tStart) continue;
          any = true;
          const l = Math.max(p[0], tStart), r = Math.min(p[1], tEnd);
          const csel = sel && zone === 'cells' && cellT >= p[0] && cellT < p[1];
          const pw = Math.max(2, (r - l) * w - 2);
          h += `<div class="pg${p[1] <= now ? ' past' : p[0] <= now ? ' now' : ''}${csel ? ' sel' : ''}${pw < 46 ? pw < 24 ? ' nn nt' : ' nn' : ''}" data-k="${k}" style="left:${X0 + (l - tStart) * w}px;width:${pw}px"><span data-t="${hm(p[0])}">${esc(p[2])}</span></div>`;
        }
        if (!any) h += `<div class="pg none" style="left:${X0}px;width:${SPAN * w - 2}px">${T('Brak informacji')}</div>`;
      }
      let el = rowEls.get(i); if (!el) { el = document.createElement('div'); el.dataset.i = i; rowEls.set(i, el); inn.appendChild(el); }
      if (el.className !== cls) el.className = cls; if (el._pos !== pos) { el._pos = pos; el.style.cssText = pos; } setHtml(el, h); if (sel && zone === 'cells') picked = el;
    }
    const nx = (now - tStart) * w, on = nx >= 0 && nx <= SPAN * w; if (!nowEl) { nowEl = document.createElement('i'); nowEl.className = 'nowl'; inn.appendChild(nowEl); }
    nowEl.hidden = !on; if (on) { nowEl.style.left = X0 + nx + 'px'; nowEl.style.height = full; }
    const cs = picked && picked.querySelector('.pg.sel'); if (cs) fitPg(cs); askShort();
  }
  $('#rows').addEventListener('scroll', () => renderRows(), { passive: true });
  window.addEventListener('resize', () => { renderTicks(); renderRows(); P.place(); });
  if (window.ResizeObserver) {
    // The EPG's own content width can change after the viewport event (e.g.
    // scrollbars or the compact header/banner). Recalculate using its final box.
    const reflow = new ResizeObserver(() => { renderTicks(); renderRows(); P.place(); });
    reflow.observe($('#body'));
    reflow.observe($('#rows'));
  }
  /* Program, którego nazwa się nie mieści, rozwija się po najechaniu albo wybraniu pilotem – od swojej godziny, a przy prawej krawędzi tyle w lewo, ile trzeba. */
  function fitPg(el) { const t = el.firstElementChild, box = $('#rows'); if (!t) return; t.style.transform = ''; const over = t.getBoundingClientRect().right - (box.getBoundingClientRect().left + box.clientWidth - 2); if (over > 0) t.style.transform = `translateX(${-Math.ceil(over)}px)`; }
  $('#rows').addEventListener('mouseover', (e) => { const p = e.target.closest('.pg[data-k]'); if (p) fitPg(p); });
  $('#rows').addEventListener('mouseout', (e) => { const p = e.target.closest('.pg[data-k]:not(.sel)'); if (p && p.firstElementChild) p.firstElementChild.style.transform = ''; });
  function scrollToRow() {
    if (NAT) { natState(true); return; }
    const box = $('#rows'), rh = ROW();
    if (selRow * rh < box.scrollTop) box.scrollTop = selRow * rh;
    else if ((selRow + 1) * rh > box.scrollTop + box.clientHeight) box.scrollTop = (selRow + 1) * rh - box.clientHeight;
    renderRows();
  }
  $('#rows').onclick = (e) => {
    const row = e.target.closest('.row'); if (!row) return;
    const i = +row.dataset.i; const c = groupChans[i];
    const pg = e.target.closest('.pg[data-k]');
    zone = pg ? 'cells' : 'rows'; selRow = i;
    if (pg) { const p = progs(c)[+pg.dataset.k]; cellT = Math.max(p[0], tStart); renderRows(); showInfo(); cellAction(c, p); return; }
    if (P.cur && P.cur.ch.id === c.id && !P.cur.arch) goFull(); else play(c);
    renderRows(); showInfo();
  };
  $('#rows').ondblclick = (e) => { if (e.target.closest('.row')) goFull(); };
  $('#rows').oncontextmenu = (e) => { const row = e.target.closest('.row'); if (row) { e.preventDefault(); selRow = +row.dataset.i; chanMenu(groupChans[selRow]); } };
  $('#tlPrev').onclick = () => shiftTime(-3600000);
  $('#tlNext').onclick = () => shiftTime(3600000);
  $('#tlNow').onclick = () => { resetTime(); renderTicks(); renderRows(); };
  function shiftTime(d) { tStart += d; renderTicks(); renderRows(); }
  $('#rows').addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { e.preventDefault(); shiftTime(((e.deltaX || e.deltaY) > 0 ? 1 : -1) * 1800000); } }, { passive: false });

  function cellAction(c, p) {
    const now = Date.now();
    if (p[0] <= now && p[1] > now) { if (P.cur && P.cur.ch.id === c.id && !P.cur.arch) goFull(); else play(c); return; }
    if (p[1] <= now) {
      const url = archiveUrl(c, p);
      if (url) { play(c, { url, arch: p }); goFull(); return; }
      toast(T('Ten kanał nie ma archiwum dla tego programu.'), 3000); return;
    }
    progDialog(c, p);
  }
  function archiveUrl(c, p) {
    if (!c.cu || p[0] < Date.now() - (c.cud || 1) * 86400000 - 3600000) return '';
    return C.catchupUrl(c, p[0], p[1], listById(c.list));
  }
  function progDialog(c, p) {
    const rec = recOK && p[1] > Date.now(), was = recs.items.find((x) => x.state === 'wait' && x.ch === c.id && x.title === p[2] && Math.abs(x.end - p[1] - 300000) < 60000);
    dialog(`<h2>${esc(p[2])}</h2><p class="muted">${esc(c.name)} · ${fmtD.format(new Date(p[0]))}, ${hm(p[0])} – ${hm(p[1])}</p>${p[3] ? `<p>${esc(p[3])}</p>` : ''}
      <div class="dbtns"><button class="btn" data-a="close">${T('Zamknij')}</button>${rec ? `<button class="btn pri" data-a="rec">${was ? T('Anuluj nagranie') : '● ' + T('Nagraj')}</button>` : ''}</div>`,
      { close: () => closeDialog(), rec: () => { closeDialog(); if (was) recCmd('stop', { id: was.id }); else recAdd(c, { title: p[2], start: p[0] - 60000, end: p[1] + 300000 }); } });
  }

  /* ---------- panel informacji (nad przewodnikiem) ---------- */
  function showInfo() {
    if (NAT) return;
    const box = $('#info'); if (!box) return;
    const c = groupChans[selRow];
    if (!c) { setHtml(box, ''); return; }
    let p = null;
    if (zone === 'cells') p = progAt(c, cellT).p; else p = progAt(c, Date.now()).p;
    const now = Date.now();
    let h = `<div class="ich">${logoTag(c, 'il')}<span>${S.showNum ? (chNum(c, selRow) ? chNum(c, selRow) + ' · ' : '') : ''}${esc(c.name)}</span></div>`;
    if (p) {
      const pr = Math.min(1, Math.max(0, (now - p[0]) / (p[1] - p[0])));
      h += `<h2>${esc(p[2])}</h2><div class="itime">${fmtD.format(new Date(p[0]))}, ${hm(p[0])} – ${hm(p[1])} ${p[0] <= now && p[1] > now ? `<span class="bar"><i style="width:${pr * 100}%"></i></span>` : ''}</div>${p[3] ? `<p class="idesc">${esc(p[3])}</p>` : ''}`;
      const nx = progAt(c, p[1]).p;
      if (nx && zone !== 'cells') h += `<div class="inext">${T('Następnie')}: ${hm(nx[0])} ${esc(nx[2])}</div>`;
    } else h += `<h2 class="muted">${T('Brak informacji o programie')}</h2>` + (S.epgFree || isHead(c) ? '' : `<p class="idesc">${T('Ustawienia')} → ${T('Przewodnik TV')} → ${T('Uzupełniaj brakujący przewodnik')}</p>`);
    setHtml(box, h);
  }

  /* ---------- pusty stan ---------- */
  let view = 'live', activeNav = 'live', booting = true;
  function renderEmpty() {
    const e = $('#empty');
    let msg = '', btn = '';
    const showVod = isVodView() && vodCount() > 0, showS = view === 'sites';
    $('#sites').hidden = !showS; if (showS) { $('#top').hidden = $('#epg').hidden = $('#vod').hidden = $('#empty').hidden = $('#gcol').hidden = true; renderSites(); P.place(); return; }
    if (view === 'rec') { $('#top').hidden = $('#epg').hidden = $('#vod').hidden = $('#gcol').hidden = true; e.hidden = false; recRender(true); if (!['rail', 'panel', 'empty'].includes(zone)) { zone = 'rail'; zoneIdx = activeRailIndex(); } P.place(); return; }
    e.classList.remove('isrec');
    if (isVodView() && !showVod && enabledLists().some((l) => groupsOf(view, l).length)) {
      msg = `<h2>${T('Wszystkie grupy są ukryte')}</h2><p>${T('Wybierz kraje i grupy, które mają być widoczne.')}</p>`;
      btn = `<button class="btn pri big" id="emptyGrp">${T('Zarządzaj grupami')}</button>`;
    } else if (isVodView() && !showVod) {
      msg = `<h2>${view === 'movies' ? T('Filmy') : T('Seriale')}</h2><p>${lists.length ? T('Twoje listy nie zawierają pozycji tego rodzaju. Zaktualizuj listy w Ustawienia → Listy kanałów.') : T('Dodaj listę od swojego dostawcy, aby zobaczyć filmy i seriale.')}</p>`;
      btn = lists.length ? `<button class="btn pri big" id="emptyUpd">${T('Aktualizuj wszystkie listy')}</button>` : `<button class="btn pri big" id="emptyAdd">${IC.plus} ${T('Dodaj listę')}</button>`;
    } else if (!lists.length) {
      msg = `<h2>${T('Witaj w {n}', { n: esc(NAME) })}</h2><p>${T('Dodaj listę kanałów od swojego dostawcy telewizji internetowej: adres M3U, plik M3U albo dane Xtream Codes.')}</p>`;
      btn = `<button class="btn pri big" id="emptyAdd">${IC.plus} ${T('Dodaj listę')}</button>`;
      if (!android && !desktop && !TV) btn += `<p class="muted small" style="max-width:34rem">${T('Wersja przeglądarkowa: działają pliki M3U oraz listy i strumienie HTTPS, które serwer udostępnia przeglądarce (CORS). Pozostałe listy odtworzysz w programie na komputer lub Androida.')}</p>`;
    } else if (booting) {
      msg = '<i class="spin big"></i>'; // lista jeszcze się wczytuje: nie straszymy brakiem kanałów
    } else if (!chans.size) {
      msg = `<h2>${T('Brak kanałów')}</h2><p>${T('Włącz albo zaktualizuj listę w Ustawienia → Listy kanałów.')}</p>` + enabledLists().filter((l) => l.err).slice(0, 3).map((l) => `<p class="lerr"><b>${esc(l.name)}</b>: ${esc(l.err)}</p>`).join('');
      btn = `<button class="btn pri big" id="emptyUpd">${T('Aktualizuj wszystkie listy')}</button>`;
    } else if (view === 'live' && activeNav !== 'fav' && !groups.some((g) => !g.head && g.id !== '@fav' && g.chans.length)) {
      msg = `<h2>${T('Wszystkie grupy są ukryte')}</h2><p>${T('Wybierz kraje i grupy, które mają być widoczne.')}</p>`;
      btn = `<button class="btn pri big" id="emptyGrp">${T('Zarządzaj grupami')}</button>`;
    } else if (activeNav === 'fav' && !groupChans.length) {
      msg = `<h2>${T('Moja lista jest pusta')}</h2><p>${T('Przytrzymaj OK (albo kliknij prawym przyciskiem) na kanale i wybierz „Dodaj do ulubionych”.')}</p>`;
    }
    const empty = !!msg;
    e.hidden = !empty; $('#top').hidden = empty || showVod; $('#epg').hidden = empty || showVod;
    $('#vod').hidden = !showVod;
    $('#gcol').hidden = isVodView() || view === 'rec' || !chans.size || (empty && activeNav === 'fav'); // pusta kolumna przesuwała napis w prawo
    if (showVod) { vodRender(); }
    else if (empty) {
      e.innerHTML = `<div class="empty-content"><img class="anim" src="icon-anim.webp" alt="">${msg}<div class="empty-actions">${btn}</div></div>`;
      const a = $('#emptyAdd'); if (a) a.onclick = async () => { if (!S.pinOn || !S.pinLists || await askPin()) addListDialog(); };
      const u = $('#emptyUpd'); if (u) u.onclick = () => updateLists();
      const m = $('#emptyGrp'); if (m) m.onclick = async () => { await openSettings(); if (!$('#panel').hidden) openGroups(); };
    } else { renderTicks(); renderRows(); }
    if (!empty && zone === 'empty') zone = showVod ? 'vcats' : 'rows';
    if (empty && !['rail','panel','empty'].includes(zone)) { zone = 'rail'; zoneIdx = Math.max(0, $$('#rail .ri').findIndex(b => b.dataset.nav === activeNav)); }
    P.place();
  }

  /* ====================== odtwarzacz ====================== */
  let fs = false, big = store.get('bigpv', false) === true; // big: obraz zajmuje też miejsce programu TV, a listy zostają obok
  const bigOn = () => MOUSE && big && !!P.cur && view === 'live' && !$('#top').hidden && !!S.showPreview;
  function setBig(on) { if (big === on) return; big = on; store.set('bigpv', on); P.place(); pvcDraw(); if (!on) { renderRows(); scrollToRow(); showInfo(); } }
  /* co wiemy o kanałach na tym komputerze: 1 = potrzebuje zapasowego odtwarzacza, 2 = nadaje bez dźwięku */
  const ffch = store.get('ffch', {}) || {};
  function remFF(k, v) { if (!k || ffch[k] === v) return; ffch[k] = v; const ks = Object.keys(ffch); if (ks.length > 3000) for (const x of ks.slice(0, 500)) delete ffch[x]; store.set('ffch', ffch); }
  const P = {
    cur: null, hls: null, ts: null, retries: 0, rev: 0, rt: 0,
    play(ch, opt) {
      opt = opt || {};
      const tee = opt.url || opt.vod ? '' : recTee(ch), url = tee || playUrl(opt.url || ch.url); // nagrywany kanał oglądamy z nagrania: jedno połączenie wystarcza
      this.cur = { ch, url, arch: opt.arch || null, vod: !!opt.vod, key: opt.key || '', meta: opt.meta || null, start: opt.start || 0, want: opt.start || 0 };
      this.retries = 0; this.ast = null; this.atr = null; this.rev = 0; clearTimeout(this.rt); this.rt = 0;
      msg('');
      this.cur.tee = !!tee; this.cur.useFF = !!opt.ff;
      if (opt.vod) subLoad(this.cur);
      if (this.cur.pt = !!ch.pt && !opt.url && !tee) { this.again(this.cur, opt); return; }
      if (desktop && this.mag) { this.mag = false; D.setUA(S.ua); }
      if (android && S.external) { A.openExternal(url); return; }
      if (android) { A.play(url, uaFor(ch), JSON.stringify(Object.assign(nativeOpts(), { start: Math.round((opt.start || 0) * 1000), fresh: !!tee }))); this.place(); return; }
      this.load(url);
      this.place();
    },
    /* Portal Stalker daje adres na jedno połączenie, więc przed każdym włączeniem i wznowieniem prosimy o nowy. */
    async again(cur) {
      if (cur.tee) { this.play(cur.ch); return; } // nagranie się skończyło albo zaczęło od nowa
      const l = listById(cur.ch.list); if (!this.retries && !cur.ran) msg(T('Łączę…')); let u = '';
      try { if (!l) throw new Error('NOLIST'); u = await J.stPlay(l, jopt(), cur.ch.url.slice(8)); } catch (e) { if (this.cur !== cur) return; if (cur.ran || (S.retry && this.retries < 3)) { this.retries = Math.min(3, this.retries + 1); clearTimeout(this.rt); this.rt = setTimeout(() => { this.rt = 0; if (this.cur === cur) this.again(cur); }, cur.ran ? 8000 : 2000); if (cur.ran) return; } msg(errorText(e)); return; }
      if (this.cur !== cur) return; cur.url = playUrl(u); msg('');
      if (android && S.external) { A.openExternal(cur.url); return; }
      if (android) { A.play(cur.url, uaFor(cur.ch), JSON.stringify(Object.assign(nativeOpts(), { start: 0, fresh: true }))); this.place(); return; }
      if (desktop) { this.mag = true; D.setUA(uaFor(cur.ch)); } cur.ffTried = false; this.load(cur.url); this.place();
    },
    /* program włączył ostatni kanał sam, zanim otworzyła się strona: przejmujemy go bez przerywania */
    adopt(ch) { const url = playUrl(ch.url); this.cur = { ch, url, arch: null, vod: false, key: '', meta: null, start: 0 }; this.retries = 0; this.ast = null; this.atr = null; msg(''); if (A.replay) A.replay(); this.place(); },
    load(url) {
      const v = $('#vid');
      const was = this.linked; this.destroy(); this.watch(false); this.linked = false;
      /* dostawcy często pozwalają na jedno połączenie: poprzednie musi się zamknąć, zanim zaczniemy następne */
      if ((desktop || this.pc) && was) { const cur = this.cur; setTimeout(() => { if (this.cur === cur) this.load(url); }, 400); return; }
      this.linked = true; if (TV) { this.tvLoad(url); return; }
      const fk = this.ffKey(); if (D && D.ffOpen && (ffch[fk] === 1 || (this.cur && this.cur.useFF))) { this.viaFF(''); return; }
      const isHls = /\.m3u8?(\?|$)/i.test(url) || /\/hls\//i.test(url);
      const isProg = /\.(mp4|mkv|webm|mov|mp3|aac)(\?|$)/i.test(url);
      const buf = { s: 8, m: 20, l: 45 }[S.buffer] || 20;
      if (this.cur && this.cur.start) {
        const st = this.cur.start; this.cur.start = 0;
        const f = () => { v.removeEventListener('loadedmetadata', f); try { v.currentTime = st; } catch (e) { /* nie da się przewinąć */ } };
        v.addEventListener('loadedmetadata', f);
      }
      try {
        if (isHls && window.Hls && window.Hls.isSupported()) {
          this.hls = new window.Hls({ maxBufferLength: buf, liveSyncDurationCount: S.buffer === 's' ? 2 : 3, enableWorker: true });
          this.hls.on(window.Hls.Events.ERROR, (e, d) => { if (d.fatal) this.fail(d.details || d.type, d.response && d.response.code); });
          this.hls.subtitleDisplay = !!S.subs; if (!S.subs) { const h = this.hls, off = () => { if (this.hls === h && !this.subsOn) h.subtitleTrack = -1; }; this.subsOn = false; h.on(window.Hls.Events.SUBTITLE_TRACKS_UPDATED, off); h.on(window.Hls.Events.SUBTITLE_TRACK_SWITCH, off); }
          this.hls.loadSource(url); this.hls.attachMedia(v);
        } else if (!isHls && !isProg && window.mpegts && window.mpegts.isSupported()) {
          this.ts = window.mpegts.createPlayer({ type: 'mpegts', isLive: !(this.cur.arch || this.cur.vod), url }, { enableWorker: true, lazyLoad: false, liveBufferLatencyChasing: S.buffer === 's', stashInitialSize: buf * 16 * 1024, autoCleanupSourceBuffer: true });
          this.ts.on(window.mpegts.Events.ERROR, (t, d, i) => this.fail(d || t, t === 'NetworkError' && i && i.code >= 300 ? i.code : 0));
          this.ts.attachMediaElement(v); this.ts.load();
        } else v.src = url;
        const pr = v.play(); if (pr && pr.catch) pr.catch(() => { /* autoodtwarzanie */ }); this.watch(false);
      } catch (e) { this.fail(errorText(e)); }
    },
    /* Telewizor Samsung albo LG: najpierw odtwarzacz samego telewizora (zna najwięcej formatów), a gdy kanał w nim nie rusza – następny sposób. Działający sposób pamiętamy. */
    tvWays(url) {
      const hls = /\.m3u8?(\?|$)/i.test(url) || /\/hls\//i.test(url), prog = /\.(mp4|mkv|webm|mov|avi|mp3|aac)(\?|$)/i.test(url), w = TV.av ? ['av', 'vid'] : ['vid'];
      if (hls ? window.Hls && window.Hls.isSupported() : !prog && window.mpegts && window.mpegts.isSupported()) { if (!hls && TV.name === 'vidaa' && !$('#vid').canPlayType('video/mp2t')) w.unshift('mse'); else w.push('mse'); } // przeglądarka VIDAA czekałaby 12 s na strumień, którego sama nie zna
      if (this.pc && window.mpegts && window.mpegts.isSupported()) w.push('pc'); return w;
    },
    /* Program podawany z komputera (desktop/telewizor.js): gdy telewizor nie zna dźwięku lub obrazu, zamienia je komputer. */
    get pc() { return (window.PakerKomputer && window.PakerKomputer.ffOpen) || null; },
    async tvPc(url, st) {
      const cur = this.cur, can = (c) => !!(window.MediaSource && window.MediaSource.isTypeSupported('video/mp4; codecs="' + c + '"')); let q;
      try { q = await this.pc({ url, start: Math.floor(st || 0), hevc: can('hvc1.1.6.L123.B0'), hevc10: can('hvc1.2.4.L123.B0') }); } catch (e) { q = { error: 'start' }; }
      if (this.cur !== cur || cur.how !== 'pc' || q.error === 'stop') return; if (q.error) { this.fail(q.error, (/^HTTP (\d+)$/.exec(q.error) || [])[1]); return; }
      cur.ff = { base: Math.floor(st || 0), dur: q.dur || 0 }; cur.info = q; this.attachTs(q.url, !(cur.vod || cur.arch)); this.watch(true); this.place();
    },
    tvLoad(url) {
      const cur = this.cur, v = $('#vid'), w = this.tvWays(url), st = cur.start; cur.start = 0;
      if (cur.way == null) { cur.way = Math.max(0, w.indexOf(ffch[this.ffKey()])); cur.tried = 1; }
      const how = cur.how = w[cur.way % w.length], hls = /\.m3u8?(\?|$)/i.test(url) || /\/hls\//i.test(url), live = !(cur.arch || cur.vod); this.ast = null; this.atr = null;
      document.documentElement.classList.toggle('and', how === 'av'); // obraz odtwarzacza Samsunga leży pod stroną, więc jej tło musi być przezroczyste
      try {
        if (how === 'av') { TV.av.open(url, { ua: uaFor(cur.ch), start: st, live, buffer: S.buffer, aspect: S.aspect }); this.watch(false); return; }
        if (how === 'pc') { this.tvPc(url, st); return; }
        if (st) { const f = () => { v.removeEventListener('loadedmetadata', f); try { v.currentTime = st; } catch (e) { /* nie da się przewinąć */ } }; v.addEventListener('loadedmetadata', f); }
        if (how === 'mse' && hls) {
          this.hls = new window.Hls({ maxBufferLength: { s: 8, m: 20, l: 45 }[S.buffer] || 20, enableWorker: false }); this.hls.subtitleDisplay = false;
          this.hls.on(window.Hls.Events.ERROR, (e, d) => { if (d.fatal) this.fail(d.details || d.type, d.response && d.response.code); }); this.hls.loadSource(url); this.hls.attachMedia(v);
        } else if (how === 'mse') { this.attachTs(url, live); } else v.src = url;
        const p = v.play(); if (p && p.catch) p.catch(() => { /* autoodtwarzanie */ }); this.watch(false);
      } catch (e) { this.fail(String((e && e.name) || 'start')); }
    },
    tvNext() { const cur = this.cur; if (!TV || !cur || cur.ran || cur.tried >= this.tvWays(cur.url).length) return false; cur.tried++; cur.way++; clearInterval(this.wt); if (cur.want) cur.start = cur.want; msg(T('Sprawdzam inny sposób odtwarzania…')); setTimeout(() => { if (this.cur === cur) { this.load(cur.url); this.place(); } }, 300); return true; },
    get av() { return !!(TV && TV.av && this.cur && this.cur.how === 'av'); },
    /* Zapasowy odtwarzacz na komputerze (desktop/ff.js): dla formatów, których silnik okna nie zna. */
    ffKey() { return this.cur ? (this.cur.ch && this.cur.ch.id) || 'u:' + C.hash(this.cur.url) : ''; },
    async viaFF(why) {
      const cur = this.cur; if (!cur || !D || !D.ffOpen || cur.ffTried) return false;
      cur.ffTried = true; this.linked = true; const v = $('#vid'), at = cur.vod || cur.arch ? Math.floor(cur.start || v.currentTime || 0) : 0; cur.start = 0; this.destroy(); clearInterval(this.wt); msg(T('Sprawdzam inny sposób odtwarzania…'));
      const can = (c) => !!(window.MediaSource && window.MediaSource.isTypeSupported('video/mp4; codecs="' + c + '"'));
      let q; try { q = await D.ffOpen({ url: cur.url, start: at, hevc: can('hvc1.1.6.L123.B0'), hevc10: can('hvc1.2.4.L123.B0') }); } catch (e) { q = { error: 'start' }; }
      if (this.cur !== cur || (q && q.error === 'stop')) return true;
      if (!q || q.error) { const e = (q && q.error) || ''; this.sorry(e === 'none' || e === 'start' ? why : e); return true; }
      cur.ff = { base: at, dur: q.dur || 0 }; cur.info = q; this.attachTs(q.url, !(cur.vod || cur.arch)); this.watch(true); this.place(); return true;
    },
    attachTs(url, live) {
      const v = $('#vid'); this.ts = window.mpegts.createPlayer({ type: 'mpegts', isLive: live, url }, { enableWorker: true, lazyLoad: false, stashInitialSize: 256 * 1024, autoCleanupSourceBuffer: true });
      this.ts.on(window.mpegts.Events.ERROR, (t, d, i) => this.fail(d || t, t === 'NetworkError' && i && i.code >= 300 ? i.code : 0)); this.ts.attachMediaElement(v); this.ts.load(); const p = v.play(); if (p && p.catch) p.catch(() => { /* autoodtwarzanie */ });
    },
    /* Czy naprawdę widać obraz i słychać dźwięk? Serwer potrafi milczeć bez błędu, a silnik okna pomija nieznany dźwięk bez słowa. */
    watch(ff) {
      clearInterval(this.wt); if (android) return; const cur = this.cur, v = $('#vid'); let wait = 0, ran = 0, last = -1;
      this.wt = setInterval(() => {
        if (this.cur !== cur || !cur) { clearInterval(this.wt); return; } const av = this.av, ps = av ? this.pos() : null; if ((av ? ps.paused && this.ast : v.paused) && ran) { wait = 0; return; }
        const at = av ? ps.t : v.currentTime; if (at !== last && (av ? at > 0 : v.readyState > 2)) { last = at; ran++; wait = 0; if (ran === 3) { cur.ran = true; if (TV) remFF(this.ffKey(), cur.how); } if (ran === 20) this.rev = 0; } else wait++;
        if (ran && wait >= 8 && this.revive()) return; // kanał stanął w trakcie oglądania
        if (!ran && wait >= (ff ? 25 : 12)) { clearInterval(this.wt); if (this.tvNext()) return; if (ff || !D || !D.ffOpen || cur.ffTried) this.sorry('timeout'); else this.viaFF('timeout'); return; }
        if (ran === 5) {
          const noV = v.webkitVideoDecodedByteCount === 0, noA = v.webkitAudioDecodedByteCount === 0, k = this.ffKey();
          if (TV) { const n = this.pc ? this.tvWays(cur.url).indexOf('pc') : -1; if (n > 0 && noA && !noV && cur.how !== 'pc') { const at = cur.vod || cur.arch ? v.currentTime : 0; clearInterval(this.wt); cur.way = n; cur.tried = n + 1; cur.start = at; msg(T('Sprawdzam inny sposób odtwarzania…')); this.load(cur.url); this.place(); } } // obraz jest, a dźwięku telewizor nie zna
          else if (ff) { if (cur.info && (cur.info.audio || cur.info.video)) { const okV = !cur.info.video || cur.info.video === 'h264', okA = /^(aac|mp3)$/.test(cur.info.audio); if (!cur.info.audio && okV) remFF(k, 2); else if (!okV || !okA) remFF(k, 1); } }
          else if ((noV || noA) && D && D.ffOpen && ffch[k] !== 2 && !/\.(mp3|aac|ogg|flac)(\?|$)/i.test(cur.url)) { clearInterval(this.wt); this.viaFF(noA ? 'audio' : 'video'); }
        }
      }, 1000);
    },
    /* Kanał, który już grał, a stanął (serwer urwał nadawanie albo zamilkł): łączymy się od nowa, coraz rzadziej, aż wróci. Na Androidzie robi to LiveGuard.kt. */
    revive() {
      const cur = this.cur; if (cur && cur.held) { cur.lost = true; clearInterval(this.wt); return true; } // zatrzymany przez widza: połączymy się, gdy naciśnie „graj”
      if (android || !cur || !cur.ran || cur.vod || cur.arch || !S.retry) return false; if (this.rt) return true;
      clearInterval(this.wt); if (this.rev > 0) msg(T('Wznawiam kanał…'));
      this.rt = setTimeout(() => { this.rt = 0; if (this.cur === cur) { if (cur.pt || cur.tee) { this.again(cur); return; } cur.ffTried = false; this.load(cur.url); } }, [300, 1000, 2000, 4000, 8000, 15000, 30000][Math.min(this.rev++, 6)]); return true;
    },
    sorry(e) {
      clearInterval(this.wt); if (!this.cur || this.revive()) return; this.destroy(); e = String(e || '');
      const h = /^HTTP (\w{3})$/.exec(e);
      msg(h ? (/^(401|403|429|45\d|50[39])$/.test(h[1]) ? T('Dostawca odrzucił połączenie ({e}). Mógł zostać przekroczony limit urządzeń oglądających naraz.', { e }) : T('Dostawca nie udostępnia teraz tego kanału ({e}).', { e })) : /^(timeout|network|data)$/.test(e) ? T('Dostawca nie wysyła teraz obrazu tego kanału.') : T('Nie można odtworzyć kanału.') + (/^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(e) ? ' (' + e + ')' : ''));
    },
    fail(why, code) {
      if (!this.cur || this.revive()) return; if (TV && this.cur.how !== 'av' && !this.linked) return;
      if (!/^4\d\d$/.test(code || '') && this.tvNext()) return;
      if (!android && !code && !this.cur.ffTried && D && D.ffOpen && /codec|format|mse|demux|parsing|append/i.test(String(why || 'mse'))) { this.viaFF(why); return; }
      if (code) why = 'HTTP ' + code;
      if (S.retry && this.retries < 3) { this.retries++; msg(T('Ponawiam połączenie… ({n}/3)', { n: this.retries })); const u = this.cur.url; setTimeout(() => { if (this.cur && this.cur.url === u) { if (this.cur.pt || this.cur.tee) this.again(this.cur); else if (android) A.play(u, uaFor(this.cur.ch), JSON.stringify(Object.assign(nativeOpts(), this.cur.vod ? { start: Math.round(this.pos().t * 1000) } : {}))); else { this.cur.ffTried = false; this.load(u); } } }, 2000); return; }
      if (!android && !code && !this.cur.ffTried && D && D.ffOpen) { this.viaFF(why); return; }
      if (android) { const detail = typeof why === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(why) ? why : ''; msg(T('Nie można odtworzyć kanału.') + (detail ? ' (' + detail + ')' : '')); } else this.sorry(why);
    },
    destroy() {
      const v = $('#vid'); if (this.cur) this.cur.ff = null; if (D && D.ffStop) D.ffStop(); if (TV) { this.linked = false; if (TV.av) TV.av.close(); if (!this.cur) document.documentElement.classList.remove('and'); }
      if (this.hls) { try { this.hls.destroy(); } catch (e) { /* ignoruj */ } this.hls = null; }
      if (this.ts) { try { this.ts.destroy(); } catch (e) { /* ignoruj */ } this.ts = null; }
      v.removeAttribute('src'); try { v.load(); } catch (e) { /* ignoruj */ }
    },
    stop() { clearInterval(this.wt); clearTimeout(this.rt); this.rt = 0; this.cur = null; msg(''); if (android) A.stop(); else this.destroy(); this.place(); },
    seek(s) { if (android) A.seekBy(s * 1000); else if (this.av) TV.av.seek(Math.max(0, this.pos().t + s)); else { if (this.cur && this.cur.ff && (this.cur.vod || this.cur.arch)) { this.seekTo(this.pos().t + s); return; } const v = $('#vid'); try { v.currentTime = Math.max(0, v.currentTime + s); } catch (e) { /* strumień na żywo */ } } },
    pause() { if (android) A.togglePause(); else if (this.av) TV.av.pause(); else {
      /* Kanał na żywo: krótka pauza gra dalej od tego samego miejsca, a po dłuższej łączymy się od nowa, czyli od razu z tym, co leci teraz. */
      const v = $('#vid'), cur = this.cur, go = () => { const p = v.play(); if (p && p.catch) p.catch(() => { /* bez zgody przeglądarki */ }); }; if (!cur) return;
      if (cur.vod || cur.arch) { if (v.paused) go(); else v.pause(); return; }
      if (cur.held) { const anew = cur.lost || Date.now() - cur.held > 10000; cur.held = 0; cur.lost = false; if (!anew) { go(); return; } msg(T('Wznawiam kanał…')); if (cur.pt || cur.tee) this.again(cur); else { cur.ffTried = false; this.load(cur.url); } return; }
      if (v.paused) go(); else { cur.held = Date.now(); v.pause(); }
    } },
    /* pozycja i długość w sekundach (na Androidzie z odtwarzacza systemowego, co sekundę) */
    pos() {
      if (android || this.av) return this.ast || { t: 0, d: NaN, paused: false };
      const v = $('#vid'), f = this.cur && this.cur.ff; return { t: (f ? f.base : 0) + (v.currentTime || 0), d: f ? f.dur || NaN : v.duration, paused: v.paused };
    },
    seekTo(sec) { sec = Math.max(0, sec); if (android) A.seekTo(Math.round(sec * 1000)); else if (this.av) TV.av.seek(sec); else if (this.cur && this.cur.ff) { this.cur.start = sec; if (TV) { this.load(this.cur.url); this.place(); return; } this.cur.ffTried = false; this.viaFF(''); } else { try { $('#vid').currentTime = sec; } catch (e) { /* strumień na żywo */ } } },
    /* ścieżki dźwięku i napisy: [{type:'audio'|'text', lang, label, ch, sel, ...}] */
    tracks() {
      if (android || this.av) return (this.atr || []).slice();
      const out = [], v = $('#vid');
      if (this.hls) {
        (this.hls.audioTracks || []).forEach((t, i) => out.push({ type: 'audio', lang: t.lang || '', label: t.name || '', ch: parseInt(t.channels, 10) || 0, sel: i === this.hls.audioTrack, i }));
        (this.hls.subtitleTracks || []).forEach((t, i) => out.push({ type: 'text', lang: t.lang || '', label: t.name || '', sel: i === this.hls.subtitleTrack, i }));
        return out;
      }
      const at = v.audioTracks; if (at) for (let i = 0; i < at.length; i++) out.push({ type: 'audio', lang: at[i].language || '', label: at[i].label || '', sel: at[i].enabled, i });
      const tt = v.textTracks; if (tt) for (let i = 0; i < tt.length; i++) if (/subtitles|captions/.test(tt[i].kind)) out.push({ type: 'text', lang: tt[i].language || '', label: tt[i].label || '', sel: tt[i].mode === 'showing', i });
      return out;
    },
    pickTrack(t) { // t = null: napisy wyłączone
      if (android) { if (!t) A.selectTrack('text', 0, -1); else A.selectTrack(t.type, t.g, t.i); return; } if (this.av) { if (t) { TV.av.track(t.i); for (const x of this.atr || []) x.sel = x.i === t.i; } return; }
      const v = $('#vid');
      if (this.hls) { if (!t) this.hls.subtitleTrack = -1; else if (t.type === 'audio') this.hls.audioTrack = t.i; else { this.subsOn = true; this.hls.subtitleDisplay = true; this.hls.subtitleTrack = t.i; } return; }
      if (!t || t.type === 'text') { const tt = v.textTracks; if (tt) for (let i = 0; i < tt.length; i++) tt[i].mode = t && i === t.i ? 'showing' : 'disabled'; return; }
      const at = v.audioTracks; if (at) for (let i = 0; i < at.length; i++) at[i].enabled = i === t.i;
    },
    place() {
      if (NAT) natPlace();
      // ustawia obraz w okienku podglądu albo na cały ekran
      const showPv = !fs && view === 'live' && !$('#top').hidden && S.showPreview && !$('#panel').classList.contains('wide');
      const el = $('#pvHost'); if (MOUSE) document.documentElement.classList.toggle('bigpv', bigOn());
      let r = null;
      if (fs) r = { x: 0, y: 0, w: innerWidth, h: innerHeight };
      else if (showPv && this.cur && NAT) r = { x: 0, y: 0, w: innerWidth, h: innerHeight }; // panele leżą na obrazie, więc nie zmienia on rozmiaru
      else if (showPv && this.cur) { const b = el.getBoundingClientRect(); r = { x: b.left, y: b.top, w: b.width, h: b.height }; }
      this.at = r ? [r.x, r.y, r.w, r.h].map(Math.round).join() : '';
      if (android) {
        if (A.setBox) { if (r) A.setBox(r.x / innerWidth, r.y / innerHeight, r.w / innerWidth, r.h / innerHeight); else A.setBox(0, 0, 0, 0); return; }
        const d = window.devicePixelRatio || 1;
        if (r) A.setRect(Math.round(r.x * d), Math.round(r.y * d), Math.round(r.w * d), Math.round(r.h * d)); else A.setRect(0, 0, 0, 0);
        return;
      }
      const pl = $('#player'); if (this.av) { pl.style.display = 'none'; if (r) TV.av.rect(r, S.aspect); return; }
      if (!r) { pl.style.display = 'none'; $('#vid').muted = true; return; }
      $('#vid').muted = false;
      Object.assign(pl.style, { display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
      pl.classList.toggle('fs', fs);
      $('#vid').style.objectFit = { fit: 'contain', fill: 'fill', zoom: 'cover' }[S.aspect] || 'contain';
    },
  };
  function nativeOpts() { return { buffer: S.buffer, decoder: S.decoder, afr: S.afr, passthrough: S.passthrough, tunnel: S.tunnel, aspect: S.aspect, retry: S.retry !== false, subs: !!S.subs, lang: LANG, live: !(P.cur && (P.cur.arch || P.cur.vod)) }; }
  function msg(t) { if (NAT) { natMsg = t || ''; natState(); } $('#pvMsg').textContent = t; $('#pvMsg').hidden = !t; const o = $('#osdMsg'); if (o) o.textContent = t; }
  if ('ResizeObserver' in window) new ResizeObserver(() => P.place()).observe($('#pvHost'));
  /* Okienko podglądu przesuwa się też bez zmiany rozmiaru (zwężenie menu), a wtedy obraz musi pójść za nim. */
  if (!NAT && (android || (TV && TV.av))) setInterval(() => { if (fs || !P.at || document.hidden) return; const b = $('#pvHost').getBoundingClientRect(); if (b.width && [b.left, b.top, b.width, b.height].map(Math.round).join() !== P.at) P.place(); }, 500);
  /* Telewizor, który stanął na kilka sekund, zapisuje, kiedy i przy czym: pokazane w „O aplikacji” pozwala znaleźć przyczynę. */
  if (TV) { let was = Date.now(); document.addEventListener('visibilitychange', () => { was = Date.now() + 5000; }); setInterval(() => { const now = Date.now(), gap = now - was - 1000; was = Math.max(was, now); if (gap < 3000 || document.hidden) return; const s = TV.slow; store.set('stall', { at: now, s: Math.round(gap / 1000), why: [s && now - s.at < gap + 3000 ? s.n + ' ' + (s.ms / 1000).toFixed(1) + ' s' : '', epgBusy ? 'EPG' : '', wkBad ? 'bez wątku' : wkBlob ? 'wątek 2' : '', fs ? 'film' : zone, chans.size + '/' + (epgMeta.count || 0)].filter(Boolean).join(', ') }); }, 1000); }
  if (TV) window.IPTV_SLEEP = (off) => { // telewizor zabiera obraz programom w tle: po powrocie kanał włącza się od nowa, a film od miejsca przerwania
    const cur = P.cur; if (!cur) return; if (off) { cur.back = cur.vod || cur.arch ? P.pos().t : 0; clearInterval(P.wt); clearTimeout(P.rt); P.rt = 0; P.destroy(); } else { cur.start = cur.back || 0; cur.ran = false; cur.tried = 1; if (cur.pt || cur.tee) P.again(cur); else P.load(cur.url); P.place(); }
  };
  $('#vid').addEventListener('playing', () => { P.retries = 0; msg(''); });
  $('#vid').addEventListener('error', () => { if (!P.av) P.fail(''); });
  $('#vid').addEventListener('ended', () => { if (P.cur && P.cur.vod) vodEnd(); else P.revive(); });
  $('#pv').onclick = () => { if (P.cur) goFull(); };
  /* Przyciski na obrazie dla myszy: pojawiają się po najechaniu, a przy zatrzymanym obrazie zostają. Kliknięcie obrazu zatrzymuje i puszcza, podwójne otwiera cały ekran. */
  let pvcT = 0, clickT = 0, touch = false;
  function pvcDraw() {
    if (!MOUSE) return; const v = $('#vid'), b = $('#pvc [data-p=pause]'), g = $('#pvc [data-p=big]'), set = (e, i, t) => { if (e.title === t) return; e.innerHTML = i; e.title = t; e.setAttribute('aria-label', t); };
    set(b, v.paused ? IC.play : IC.pause, v.paused ? T('Odtwórz') : T('Pauza')); set(g, big ? IC.small : IC.big, big ? T('Pokaż program TV') : T('Duży obraz z listą obok'));
    $('#player').classList.toggle('stopped', !!(P.cur && P.cur.held));
  }
  function pvcShow() { const pl = $('#player'); pl.classList.add('hov'); clearTimeout(pvcT); pvcT = setTimeout(() => pl.classList.remove('hov'), 3000); }
  if (MOUSE) {
    pvcDraw(); const pl = $('#player'); for (const n of ['play', 'pause', 'playing']) $('#vid').addEventListener(n, () => { pvcDraw(); if (fs && !$('#osd').hidden) osdUpdate(); });
    pl.addEventListener('pointerdown', (e) => { touch = e.pointerType === 'touch'; });
    pl.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') pvcShow(); }); pl.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { clearTimeout(pvcT); pl.classList.remove('hov'); } });
    $('#pvc').onclick = (e) => {
      e.stopPropagation(); const b = e.target.closest('[data-p]'); pvcShow(); if (!b || !P.cur) return; const o = b.dataset.p;
      if (o === 'pause') P.pause(); else if (o === 'big') setBig(!big); else if (o === 'full') goFull(); else zap(S.rcInvert ? (o === 'prev' ? 1 : -1) : o === 'prev' ? -1 : 1); pvcDraw();
    };
    $('#pvc').ondblclick = (e) => e.stopPropagation();
    pl.addEventListener('click', () => { if (fs || !P.cur) return; if (touch) { if (pl.classList.contains('hov')) pl.classList.remove('hov'); else pvcShow(); return; } clearTimeout(clickT); clickT = setTimeout(() => { if (!fs) P.pause(); }, 230); });
    pl.addEventListener('dblclick', (e) => { clearTimeout(clickT); if (!fs && P.cur) { e.stopImmediatePropagation(); goFull(); } });
    document.addEventListener('pointermove', (e) => { if (!fs || e.pointerType === 'touch' || !(e.movementX || e.movementY)) return; if ($('#osd').hidden) osdShow(); else { clearTimeout(osdT); osdT = setTimeout(osdOff, 4500); } });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && fs) exitFull(); }); // Esc w przeglądarce
  }
  // zdarzenia odtwarzacza z Androida
  window.IPTV = window.IPTV || {};
  window.IPTV.onPlayer = (state, info) => {
    if (state === 'playing') { P.retries = 0; msg(''); }
    else if (state === 'buffering') { /* nic */ }
    else if (state === 'reviving') msg(T('Wznawiam kanał…'));
    else if (state === 'expired') { if (P.cur && (P.cur.pt || P.cur.tee)) { P.cur.ran = true; P.again(P.cur); } }
    else if (state === 'error') P.fail(info);
    else if (state === 'ended' && P.cur) { if (P.cur.vod) vodEnd(); else if (TV) P.revive(); }
  };
  window.IPTV.onPos = (t, d, playing) => { P.ast = { t: t / 1000, d: d > 0 ? d / 1000 : NaN, paused: !playing, at: performance.now() }; };
  window.IPTV.onTracks = (j) => { try { P.atr = JSON.parse(j); } catch (e) { P.atr = []; } };

  function play(ch, opt) {
    if (!ch || recGuard(ch, opt)) return;
    P.play(ch, opt);
    store.set('last', ch.id); store.set('lastCh', ch); if (A && A.remember) A.remember(S.lastOnStart && (S.adult === 'on' || !isAdult(ch)) && !S.external && openCh(ch) && !ch.pt && !(opt && opt.url) ? JSON.stringify({ id: ch.id, url: playUrl(ch.url), ua: uaFor(ch), opts: nativeOpts() }) : '');
    renderRows(); osdUpdate(); widgetData();
  }
  /* kanał dotknięty na widżecie */
  function openChannel(id) { const c = chans.get(id); if (!c || !openCh(c)) return false; if (!$('#dlg').hidden) closeDialog(); setView('live'); const i = groupChans.indexOf(c); if (i >= 0) selRow = i; play(c); if (P.cur) goFull(); return true; }
  let wantCh = ''; window.IPTV.channel = (id) => { if (booting) wantCh = id; else openChannel(id); };

  /* ---------- pełny ekran ---------- */
  let osdT = 0, osdSel = ''; // osdSel: przycisk paska zaznaczony pilotem (rw, pause, ff, tracks)
  const pad2 = (x) => String(x).padStart(2, '0');
  const fmtDur = (x) => { x = Math.max(0, Math.floor(x || 0)); const h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), s2 = x % 60; return (h ? h + ':' + pad2(m) : m) + ':' + pad2(s2); };

  /* ---------- dźwięk i napisy ---------- */
  let langNames = null; try { langNames = new Intl.DisplayNames([LANG], { type: 'language' }); } catch (e) { /* stara przeglądarka */ }
  function trackName(t, n) {
    const c = (t.lang || '').trim().replace('_', '-'); let l = '';
    if (c && !/^(und|unk|unknown|mis|zxx)$/i.test(c)) { try { l = langNames ? langNames.of(c) : c; } catch (e) { l = c; } }
    if (l) l = l.charAt(0).toLocaleUpperCase(LANG) + l.slice(1);
    const lab = (t.label || '').trim(), parts = [l];
    if (lab && lab.toLowerCase() !== l.toLowerCase() && lab.toLowerCase() !== c.toLowerCase()) parts.push(lab);
    if (t.ch) parts.push({ 1: 'Mono', 2: 'Stereo', 6: '5.1', 8: '7.1' }[t.ch] || t.ch + ' ch');
    return parts.filter(Boolean).join(' · ') || T('Ścieżka {n}', { n });
  }
  /* ---------- własne napisy (subs.js) ----------
     Rysuje je sam program nad filmem, więc działają tak samo w każdym odtwarzaczu, także przy zapasowym na komputerze. */
  const SB = window.PakerSubs; let subT = 0, subNow = '';
  const subErr = (e) => ({ BAD: T('To nie są napisy albo plik jest uszkodzony.'), ZIP: T('Nie da się otworzyć tego pliku .zip. Rozpakuj go i wybierz sam plik z napisami.'), KEY: T('OpenSubtitles nie przyjął klucza. Sprawdź go w ustawieniach.'), QUOTA: T('Dzienny limit pobrań z OpenSubtitles jest wyczerpany. Spróbuj jutro.'), NET: T('Nie udało się połączyć z OpenSubtitles.') }[e && e.code] || errorText(e));
  function subDraw() {
    const box = $('#subs'), cur = P.cur, s = cur && cur.sub; if (!s) { clearInterval(subT); subT = 0; box.hidden = true; subNow = ''; return; }
    const p = P.pos(), t = p.t + ((android || P.av) && !p.paused && p.at ? Math.min(2, (performance.now() - p.at) / 1000) : 0) - s.shift, x = fs && p.t >= 0 ? SB.at(s.cues, t) : '';
    box.style.bottom = $('#osd').hidden ? '' : ($('#osd').offsetHeight + 6) + 'px'; box.dataset.s = S.subSize || 'm'; if (x === subNow && box.hidden === !x) return; subNow = x; box.hidden = !x;
    box.innerHTML = x ? '<span>' + esc(x).replace(/\u0001/g, '<i>').replace(/\u0002/g, '</i>').replace(/\n/g, '<br>') + '</span>' : '';
  }
  const subRun = () => { if (!subT) subT = setInterval(subDraw, 120); subNow = null; subDraw(); };
  async function subSave(cur) { // ostatnie 30 filmów pamięta swoje napisy
    if (!cur || !cur.key) return; let ix = store.get('subIdx', []) || []; ix = ix.filter((k) => k !== cur.key);
    try { if (cur.sub) { ix.push(cur.key); await DB.put('sub:' + cur.key, cur.sub); } else await DB.del('sub:' + cur.key); while (ix.length > 30) await DB.del('sub:' + ix.shift()); } catch (e) { /* brak miejsca */ } store.set('subIdx', ix);
  }
  function subSet(s) { const cur = P.cur; if (!cur || (!s && !cur.sub)) return; cur.sub = s; if (s) { P.pickTrack(null); subRun(); } else subDraw(); subSave(cur); }
  async function subLoad(cur) { if (!cur.key || !(store.get('subIdx', []) || []).includes(cur.key)) return; try { const s = await DB.get('sub:' + cur.key); if (s && s.cues && P.cur === cur && !cur.sub) { cur.sub = s; P.pickTrack(null); subRun(); } } catch (e) { /* brak */ } }
  async function subUse(cur, bytes, name) { try { const s = await SB.read(bytes, name, LANG); if (P.cur !== cur) return; s.shift = 0; subSet(s); toast(T('Napisy włączone: {n}', { n: s.name }), 3500); } catch (e) { toast(subErr(e), 6000); } }
  function subPick() { const cur = P.cur, i = document.createElement('input'); i.type = 'file'; if (!android) i.accept = '.srt,.sub,.txt,.ass,.ssa,.vtt,.zip'; i.onchange = async () => { const f = i.files[0]; if (f) subUse(cur, f.size > 6e6 ? [] : await f.arrayBuffer(), f.name); }; i.click(); }
  function subPage() {
    const j = (x) => JSON.stringify(x).replace(/</g, '\\u003c');
    return `<!doctype html><html lang="${LANG}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(NAME)}</title><style>body{margin:auto;font:17px/1.45 system-ui,sans-serif;background:#0b101b;color:#f3f6fb;padding:20px;max-width:520px}h1{font-size:1.25rem}label{display:block;margin:14px 0;color:#b3bfd3;font-size:.9rem}input{display:block;box-sizing:border-box;width:100%;margin-top:5px;padding:13px;font-size:16px;border-radius:10px;border:1px solid #263147;background:#1f283a;color:#fff}.go{width:100%;margin-top:10px;padding:13px;border-radius:10px;border:0;background:#f97316;color:#101828;font:inherit;font-weight:600}#m{margin-top:16px;font-weight:600}</style></head><body><h1>${esc(T('Dodaj napisy'))}</h1><p>${esc((P.cur && P.cur.ch.name) || '')}</p>
<label>${esc(T('Plik z napisami (.srt, .sub, .txt, .ass, .vtt lub .zip)'))}<input type="file" id="f"></label>${subOpt().key ? '' : `<label>${esc(T('Klucz OpenSubtitles'))}<input id="k" autocomplete="off" autocapitalize="off" spellcheck="false"></label>`}<button type="button" class="go" id="go">${esc(T('Wyślij do telewizora'))}</button><div id="m" role="status"></div>
<script>var g=function(i){return document.getElementById(i)};g('go').onclick=function(){var f=g('f').files[0],k=g('k')?g('k').value.trim():'',go=function(d){fetch(location.pathname,{method:'POST',body:JSON.stringify({type:'sub',key:k,name:f?f.name:'',data:d})}).then(function(r){if(!r.ok)throw 0;g('m').textContent=${j(T('Wysłano. Dokończ na telewizorze.'))}}).catch(function(){g('m').textContent=${j(T('Nie udało się wysłać. Sprawdź, czy kod na telewizorze jest nadal widoczny.'))};g('go').disabled=false})};if(!f){if(!k){g('f').click();return}g('go').disabled=true;go('');return}if(f.size>2500000){g('m').textContent=${j(T('To nie są napisy albo plik jest uszkodzony.'))};return}g('go').disabled=true;var r=new FileReader();r.onload=function(){go(String(r.result).split(',').pop())};r.readAsDataURL(f)}</script></body></html>`;
  }
  async function subPhone() {
    const cur = P.cur; let url = ''; try { if (!window.qrcode) await lib('lib/qrcode.js'); url = A.phoneStart(subPage()); } catch (e) { /* bez kodu */ }
    if (!url) { toast(T('Telewizor nie jest połączony z siecią domową.'), 5000); return; }
    window.pakerPhone = (json) => { let o, b; try { o = JSON.parse(json); if (o.type !== 'sub') return; b = Uint8Array.from(atob(String(o.data)), (c) => c.charCodeAt(0)); } catch (e) { return; } closeDialog(); if (o.key) { S.osKey = String(o.key).trim().slice(0, 200); save(); } if (b.length) subUse(cur, b, String(o.name || '')); else if (o.key) subSearch(); };
    dialog(`<h2>${T('Z telefonu (kod QR)')}</h2><div class="phone">${qrSvg(url)}<div><p>${T('Zeskanuj kod aparatem telefonu i wybierz plik z napisami. Trafi prosto do telewizora przez Twoją sieć domową.')}</p><p class="muted">${T('Telefon musi być w tej samej sieci Wi-Fi co telewizor.')}</p><p class="paddr">${esc(url)}</p></div></div><div class="dbtns"><button class="btn" data-a="no" autofocus>${T('Anuluj')}</button></div>`, { no: () => closeDialog() }, () => { window.pakerPhone = null; A.phoneStop(); });
  }
  const subOpt = () => ({ key: (S.osKey || '').trim() || SB.BUILT, android, ver: (A && A.version && A.version()) || (D && D.version && D.version()) || '1' });
  async function subSearch(title) {
    const cur = P.cur; if (!cur) return;
    if (!subOpt().key) { const k = await promptDlg(T('Klucz OpenSubtitles'), '', { note: T('Do szukania napisów potrzebny jest darmowy klucz z opensubtitles.com. Załóż tam konto, utwórz klucz w części „API consumers” i wpisz go tutaj.') }); if (!k || !k.trim()) return; S.osKey = k.trim(); save(); if (P.cur !== cur) return; }
    const m = cur.meta || {}, c = SB.clean(title || m.title || cur.ch.name), q = { q: c.q, year: title ? c.year : c.year || m.y || 0, tmdb: title ? 0 : m.tmdb || 0, s: m.s || 0, e: m.e || 0, langs: [...new Set([LANG, 'en'])] };
    const other = async () => { const n = await promptDlg(T('Tytuł filmu lub serialu'), c.q); if (n && n.trim()) subSearch(n.trim()); }; let off = false;
    dialog(`<h2>${esc(c.q)}</h2><p>${T('Szukam napisów…')}</p><div class="dbtns"><button class="btn" data-a="no">${T('Anuluj')}</button></div>`, { no: () => closeDialog() }, () => { off = true; }); let r;
    try { r = await SB.search(q, subOpt()); } catch (e) { if (off) return; closeDialog(); toast(subErr(e), 6000); return; } if (off || P.cur !== cur) return;
    const acts = { other: () => { closeDialog(); other(); }, close: () => closeDialog() }, ln = (() => { try { const d = new Intl.DisplayNames([LANG], { type: 'language' }); return (x) => { try { return d.of(x); } catch (e) { return x; } }; } catch (e) { return (x) => x; } })();
    r.forEach((x, i) => { acts['r' + i] = async () => { closeDialog(); toast(T('Szukam napisów…'), 0); try { const f = await SB.download(x.id, subOpt()); toast('', 1); await subUse(cur, f.data, f.name || x.rel); } catch (e) { toast(subErr(e), 6000); } }; });
    dialog(`<h2>${esc(c.q)}${q.s ? ` · S${pad2(q.s)}E${pad2(q.e)}` : c.year ? ' (' + c.year + ')' : ''}</h2>${r.length ? `<div class="mlist subr">${r.map((x, i) => `<button class="mi" data-a="r${i}"><span><b>${esc(ln(x.lang))}</b> · ${esc(x.rel)}${x.hi ? ' · CC' : ''}<small class="muted">${esc(x.title)}${x.year ? ' (' + x.year + ')' : ''}${x.ai ? ' · ' + T('Przetłumaczone maszynowo') : ''}</small></span></button>`).join('')}</div>` : `<p>${T('Nie znaleziono napisów. Spróbuj z oryginalnym tytułem.')}</p>`}<div class="dbtns"><button class="btn${r.length ? '' : ' pri'}" data-a="other">${T('Zmień tytuł')}</button><button class="btn" data-a="close">${T('Zamknij')}</button></div>`, acts);
  }
  function tracksDialog() {
    if (!P.cur) return;
    const ts = P.tracks(), au = ts.filter((t) => t.type === 'audio'), tx = ts.filter((t) => t.type === 'text');
    const own = !!P.cur.vod && !(android && S.external); if (au.length < 2 && !tx.length && !own) { dialog(`<h2>${T('Dźwięk i napisy')}</h2><p>${T('Brak innych ścieżek dźwięku i napisów.')}</p><div class="dbtns"><button class="btn pri" data-a="close">${T('Zamknij')}</button></div>`, { close: () => closeDialog() }); return; }
    const acts = { close: () => closeDialog() };
    const btn = (id, on, label) => `<button class="mi${on ? ' cur' : ''}" data-a="${id}"><span class="mk">${on ? IC.check : ''}</span><span>${esc(label)}</span></button>`;
    let h = `<h2>${T('Dźwięk i napisy')}</h2>`;
    if (au.length) {
      h += `<h3 class="trh">${T('Dźwięk')}</h3><div class="mlist">` + au.map((t, i) => { acts['a' + i] = () => { P.pickTrack(t); closeDialog(); toast(trackName(t, i + 1)); }; return btn('a' + i, t.sel, trackName(t, i + 1)); }).join('') + '</div>';
    }
    const ext = P.cur.sub;
    if (tx.length || ext) {
      const off = !ext && !tx.some((t) => t.sel);
      acts.toff = () => { P.pickTrack(null); subSet(null); closeDialog(); toast(T('Napisy wyłączone')); };
      h += `<h3 class="trh">${T('Napisy')}</h3><div class="mlist">` + btn('toff', off, T('Wyłączone'))
        + (ext ? btn('text', true, ext.name) : '') + tx.map((t, i) => { acts['t' + i] = () => { subSet(null); P.pickTrack(t); closeDialog(); toast(trackName(t, i + 1)); }; return btn('t' + i, t.sel && !ext, trackName(t, i + 1)); }).join('') + '</div>'; acts.text = () => closeDialog();
    }
    if (ext) {
      const sz = [['s', T('Mały')], ['m', T('Średni')], ['l', T('Duży')]], k = Math.max(0, sz.findIndex((x) => x[0] === (S.subSize || 'm'))), again = (a) => { tracksDialog(); setTimeout(() => { const b = $(`#dlg [data-a=${a}]`); if (b) b.focus(); }, 60); }, by = (d, a) => () => { ext.shift = Math.round((ext.shift + d) * 10) / 10; subSave(P.cur); again(a); };
      acts.ear = by(-0.5, 'ear'); acts.lat = by(0.5, 'lat'); acts.siz = () => { S.subSize = sz[(k + 1) % 3][0]; save(); again('siz'); }; const sh = ext.shift ? ` (${ext.shift > 0 ? '+' : '−'}${new Intl.NumberFormat(LANG).format(Math.abs(ext.shift))} s)` : '';
      h += `<div class="mlist">${btn('ear', false, T('Napisy wcześniej o 0,5 s') + (ext.shift < 0 ? sh : ''))}${btn('lat', false, T('Napisy później o 0,5 s') + (ext.shift > 0 ? sh : ''))}${btn('siz', false, T('Rozmiar napisów') + ': ' + sz[k][1])}</div>`;
    }
    if (own) {
      acts.sfile = () => { closeDialog(); subPick(); }; acts.sphone = () => { closeDialog(); subPhone(); }; acts.snet = () => { closeDialog(); subSearch(); };
      h += `<h3 class="trh">${T('Dodaj napisy')}</h3><div class="mlist">${btn('snet', false, T('Szukaj w OpenSubtitles'))}${android && isTv && A.phoneStart ? btn('sphone', false, T('Z telefonu (kod QR)')) : ''}${TV ? '' : btn('sfile', false, T('Z pliku'))}</div>`;
    }
    h += `<div class="dbtns"><button class="btn" data-a="close">${T('Zamknij')}</button></div>`;
    dialog(h, acts);
    const cur = $('#dlg .mi.cur') || $('#dlg .mi'); if (cur) setTimeout(() => cur.focus(), 40);
  }

  /* ---------- Kontynuuj oglądanie: zapamiętane miejsce w filmach i odcinkach ---------- */
  let vpos = store.get('vpos', {}) || {};
  const vref = (x) => (x.list || '') + '|' + (x.sid || x.url || x.name);
  function vposSave() {
    if (!P.cur || !P.cur.vod || !P.cur.key) return;
    const s = P.pos(), k = P.cur.key;
    if (!(s.d > 0) || !(s.t >= 0)) return;
    if (s.t >= s.d * 0.95) { if (!vpos[k]) return; delete vpos[k]; } // obejrzane do końca
    else if (s.t >= 30) vpos[k] = Object.assign({}, P.cur.meta || {}, { t: Math.floor(s.t), d: Math.floor(s.d), at: Date.now() });
    else return;
    const ks = Object.keys(vpos);
    if (ks.length > 80) ks.sort((a, b) => vpos[a].at - vpos[b].at).slice(0, ks.length - 80).forEach((x) => delete vpos[x]);
    store.set('vpos', vpos); vodVer++;
  }
  setInterval(() => { if (P.cur && P.cur.vod && !P.pos().paused) vposSave(); }, 5000);
  setInterval(() => { if (fs && P.cur && (P.cur.vod || P.cur.arch) && !$('#osd').hidden) osdUpdate(); }, 1000);
  function goFull(inWindow) { // inWindow === true: obraz wypełnia okno programu, a samo okno zostaje zwykłe
    if (!P.cur) { const c = groupChans[selRow]; if (!c) return; play(c); if (!P.cur) return; }
    fs = true; document.documentElement.classList.add('fsmode');
    if (inWindow === true) { /* rozmiar okna wybiera użytkownik */ } else if (D && D.setFullScreen) D.setFullScreen(true); else if (MOUSE && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => { /* bez kliknięcia przeglądarka nie pozwala: obraz wypełnia okno */ });
    if (A && A.fullScreen) A.fullScreen(true);
    P.place(); osdShow();
  }
  /* Kanał włączony razem z programem: na telewizorze i Androidzie od razu cały ekran, na komputerze zwykłe okno z obrazem w podglądzie. */
  function startView() { if (!MOUSE) goFull(); else if (!S.showPreview) goFull(true); }
  /* lista otwiera się na grupie kanału, który gra */
  const homeOf = (c) => { const x = groups.find((y) => !y.head && !y.special && y.chans.includes(c)) || groups.find((y) => y.id === '@all'); if (x && x.id !== curGroup) selectGroup(x.id); };
  function exitFull() {
    clearTimeout(scrT); scr = null; osdSel = ''; nxHide();
    fs = false; if (askLater) setTimeout(askFreeEpg, 900); document.documentElement.classList.remove('fsmode');
    $('#osd').hidden = true; $('#fsList').hidden = true;
    if (D && D.setFullScreen) D.setFullScreen(false); else if (MOUSE && document.fullscreenElement) document.exitFullscreen().catch(() => { /* już zamknięty */ });
    if (A && A.fullScreen) A.fullScreen(false);
    if (P.cur && P.cur.vod) { vposSave(); P.stop(); if (isVodView()) vodRender(true); return; }
    if (P.cur) { if (NAT && !groupChans.includes(P.cur.ch)) homeOf(P.cur.ch); const i = groupChans.indexOf(P.cur.ch); if (i >= 0) { selRow = i; zone = 'rows'; } } if (NAT) natState(true);
    setTimeout(() => { P.place(); scrollToRow(); showInfo(); }, 50);
  }
  /* ---------- następny odcinek ----------
     Pół minuty przed końcem odcinka pojawia się okienko; bez reakcji następny włącza się sam, gdy ten się skończy. */
  let nxSel = 1;
  const nxOn = () => !$('#next').hidden;
  function nxHide(no) { if (no && P.cur) P.cur.noNext = true; $('#next').hidden = true; }
  function nxGo() { const f = P.cur && P.cur.next; if (!f) return; nxHide(); const k = P.cur.key; if (k && vpos[k]) { delete vpos[k]; store.set('vpos', vpos); vodVer++; } f.go(); }
  function nxTick() {
    const cur = P.cur, box = $('#next'); if (!fs || !cur || !cur.vod || !cur.next || cur.noNext || S.autoNext === false || scr || !$('#dlg').hidden) { box.hidden = true; return; }
    const p = P.pos(), left = Math.ceil(p.d - p.t); if (!(p.d > 120) || !(left <= 30)) { box.hidden = true; return; }
    if (box.hidden) { nxSel = 1; box.innerHTML = `<small></small><b>${esc(cur.next.sub)}</b><div class="dbtns"><button type="button" class="btn" tabindex="-1" data-n="0">${T('Zamknij')}</button><button type="button" class="btn pri" tabindex="-1" data-n="1">${T('Włącz teraz')}</button></div>`; box.hidden = false; }
    $('small', box).textContent = T('Następny odcinek za {n} s', { n: Math.max(0, left) }); $$('.btn', box).forEach((b, i) => b.classList.toggle('sel', i === nxSel));
  }
  function nxKey(k) {
    if (k === 'left' || k === 'right') { nxSel = k === 'left' ? 0 : 1; nxTick(); return true; }
    if (k === 'ok') { if (nxSel) nxGo(); else nxHide(true); return true; }
    if (k === 'back') { nxHide(true); return true; } return false;
  }
  $('#next').onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; e.stopPropagation(); if (b.dataset.n === '1') nxGo(); else nxHide(true); };
  setInterval(nxTick, 1000);
  /* koniec filmu; odcinek urwany w połowie (zerwane połączenie) nie włącza następnego */
  function vodEnd() { const cur = P.cur, p = P.pos(); if (fs && cur.next && !cur.noNext && S.autoNext !== false && p.t > 60 && (!(p.d > 0) || p.t >= p.d - 60)) nxGo(); else exitFull(); }
  function osdShow(ms) { if (!fs) return; osdUpdate(); $('#osd').hidden = false; clearTimeout(osdT); osdT = setTimeout(osdOff, ms || 4500); }
  function osdOff() { $('#osd').hidden = true; osdSel = ''; }
  function osdUpdate() {
    if (!fs || !P.cur) return;
    if (P.cur.vod) {
      const ps = P.pos(), d = ps.d, t = scr ? scr.t : ps.t, f = fmtDur;
      const known = isFinite(d) && d > 0;
      $('#osd').innerHTML = `<div class="ob">${logoTag(P.cur.ch, 'ol')}<div class="oc"><div class="on"><b></b>${esc(P.cur.ch.name)}<span class="sp"></span><span class="oclk">${hm(Date.now())}</span></div>
        ${P.cur.ch.vodSub ? `<div class="ot">${esc(P.cur.ch.vodSub)}</div>` : ''}
        ${known ? `<div class="otime seekrow${scr ? ' scr' : ''}"><b>${f(t)}</b><span class="bar seek" id="oseek"><i style="width:${Math.min(100, t / d * 100)}%"></i></span>${f(d)}</div>` : ''}
        </div></div><div class="ofoot">${osdCtl(true, ps.paused)}<div class="omsg" id="osdMsg">${esc($('#pvMsg').textContent)}</div></div>`;
      return;
    }
    const c = P.cur.ch, now = Date.now();
    const p = P.cur.arch || progAt(c, now).p;
    const nx = p ? progAt(c, p[1]).p : null;
    const idx = groupChans.indexOf(c);
    const pr = p ? Math.min(1, Math.max(0, (now - p[0]) / (p[1] - p[0]))) : 0;
    $('#osd').innerHTML = `<div class="ob">${logoTag(c, 'ol')}<div class="oc"><div class="on"><b>${S.showNum ? chNum(c, idx) + '</b> ' : '</b>'}${esc(c.name)}${P.cur.arch ? ` <span class="chip">${T('Archiwum')}</span>` : ''}<span class="sp"></span><span class="oclk">${hm(now)}</span></div>
      ${p ? `<div class="ot">${esc(p[2])}</div><div class="otime">${hm(p[0])} – ${hm(p[1])}${P.cur.arch ? '' : `<span class="bar"><i style="width:${pr * 100}%"></i></span>`}</div>` : `<div class="ot muted">${T('Brak informacji o programie')}</div>`}
      ${nx && !P.cur.arch ? `<div class="onext">${T('Następnie')}: ${hm(nx[0])} ${esc(nx[2])}</div>` : ''}</div></div><div class="ofoot">${osdCtl(!!P.cur.arch, P.pos().paused)}<div class="omsg" id="osdMsg">${esc($('#pvMsg').textContent)}</div></div>`;
  }
  function osdCtl(seekable, paused) {
    const tv = isTv ? `<span class="ohint">${seekable ? T('Przytrzymaj OK: dźwięk i napisy') : osdSel ? '' : '◀ ▶'}</span>` : '';
    return `<div class="octl">${seekable ? `<button class="obtn${osdSel === 'rw' ? ' sel' : ''}" data-o="rw" title="−10 s">${IC.rw}</button><button class="obtn${osdSel === 'pause' ? ' sel' : ''}" data-o="pause" title="${T('Pauza')}">${paused ? IC.play : IC.pause}</button><button class="obtn${osdSel === 'ff' ? ' sel' : ''}" data-o="ff" title="+10 s">${IC.ff}</button>` : MOUSE ? `<button class="obtn" data-o="pause" title="${paused ? T('Odtwórz') : T('Pauza')}">${paused ? IC.play : IC.pause}</button>` : ''}<span class="sp"></span>${tv}${!seekable && recOK && P.cur && !P.cur.vod ? `<button class="obtn wide recb${osdSel === 'rec' ? ' sel' : ''}" data-o="rec"><i></i><span>${recOf(P.cur.ch) ? T('Zatrzymaj nagrywanie') : T('Nagraj')}</span></button>` : ''}<button class="obtn wide${osdSel === 'tracks' ? ' sel' : ''}" data-o="tracks">${IC.cc}<span>${T('Dźwięk i napisy')}</span></button>${isTv ? '' : `<button class="obtn" data-o="exit" title="${T('Zamknij')}">${IC.x}</button>`}</div>`;
  }
  /* Przewijanie pilotem: najpierw wybieramy miejsce na pasku (przytrzymanie przyspiesza), a film skacze dopiero po chwili bez naciskania albo po OK. */
  let scr = null, scrT = 0;
  function scrub(dir) {
    const now = Date.now(), ps = P.pos(), len = ps.d > 0 ? ps.d : 0;
    if (!scr) scr = { t: ps.t, n: 0, at: 0, dir: 0 };
    scr.n = scr.dir === dir && now - scr.at < 420 ? scr.n + 1 : 0; scr.at = now; scr.dir = dir;
    const st = scr.n < 4 ? 10 : scr.n < 10 ? 30 : scr.n < 20 ? 60 : 120;
    scr.t = Math.max(0, len ? Math.min(len - 5, scr.t + dir * st) : scr.t + dir * st); osdSel = ''; osdShow(8000);
    clearTimeout(scrT); scrT = setTimeout(scrubGo, 650);
  }
  function scrubGo() { clearTimeout(scrT); if (!scr) return; const t = scr.t; scr = null; if (!P.cur) return; P.seekTo(t); if (android) P.ast = Object.assign({}, P.pos(), { t }); osdShow(4500); }
  /* strzałka w dół wchodzi na przyciski, w górę wraca na pasek, OK naciska */
  function osdKey(k) {
    const l = ['rw', 'pause', 'ff', 'tracks'], i = l.indexOf(osdSel); if (k === 'down') { osdSel = i < 0 || $('#osd').hidden ? 'pause' : osdSel; osdShow(8000); return true; }
    if (i < 0 || $('#osd').hidden) return false;
    if (k === 'up') osdSel = ''; else if (k === 'left' || k === 'right') osdSel = l[Math.max(0, Math.min(3, i + (k === 'right' ? 1 : -1)))]; else if (k === 'ok') { if (osdSel === 'tracks') { tracksDialog(); return true; } if (osdSel === 'pause') P.pause(); else { P.seek(osdSel === 'rw' ? -10 : 10); } setTimeout(osdUpdate, android ? 1100 : 150); } else return false;
    osdShow(8000); return true;
  }
  $('#osd').onclick = (e) => {
    const b = e.target.closest('[data-o]');
    if (b) {
      e.stopPropagation();
      const o = b.dataset.o;
      if (o === 'tracks') { tracksDialog(); return; }
      if (o === 'rec') { recDialog(P.cur.ch); return; }
      if (o === 'exit') { exitFull(); return; }
      if (o === 'rw') P.seek(-10); else if (o === 'ff') P.seek(10); else if (o === 'pause') P.pause();
      osdShow(8000); setTimeout(osdUpdate, android ? 1100 : 150); return;
    }
    const bar = e.target.closest('#oseek');
    if (bar) {
      e.stopPropagation();
      const s = P.pos(); if (!(s.d > 0)) return;
      const r = bar.getBoundingClientRect(), x = (e.touches ? e.touches[0].clientX : e.clientX);
      P.seekTo(Math.max(0, Math.min(1, (x - r.left) / r.width)) * s.d);
      if (android) P.ast = Object.assign({}, s, { t: Math.max(0, Math.min(1, (x - r.left) / r.width)) * s.d });
      osdShow(8000); return;
    }
    $('#osd').hidden = true;
  };
  $('#player').addEventListener('click', () => { if (fs) { if ($('#osd').hidden) osdShow(); else $('#osd').hidden = true; } });
  $('#player').addEventListener('dblclick', () => { if (fs) exitFull(); });
  function zap(d) {
    if (!P.cur || !groupChans.length) return;
    if (S.rcInvert) d = -d;
    let i = groupChans.indexOf(P.cur.ch);
    i = (i < 0 ? 0 : i + d + groupChans.length) % groupChans.length;
    play(groupChans[i]); selRow = i; osdShow();
  }
  /* lista kanałów na pełnym ekranie */
  let fsSel = 0;
  function fsListShow() {
    const L = $('#fsList'); fsSel = Math.max(0, groupChans.indexOf(P.cur && P.cur.ch));
    L.hidden = false; $('#osd').hidden = true; fsListRender();
  }
  function fsListRender() {
    const L = $('#fsList'); const n = groupChans.length, vis = 11;
    const a = Math.max(0, Math.min(fsSel - 5, n - vis)), b = Math.min(n, a + vis), now = Date.now();
    const g = groups.find((x) => x.id === curGroup);
    L.innerHTML = `<h3>${esc(g ? g.name : '')}</h3>` + groupChans.slice(a, b).map((c, k) => { const p = progAt(c, now).p; return `<div class="fl${a + k === fsSel ? ' sel' : ''}${P.cur && P.cur.ch === c ? ' playing' : ''}" data-i="${a + k}">${S.showNum ? `<span class="num">${chNum(c, a + k)}</span>` : ''}${logoTag(c, 'cl')}<div><b>${esc(c.name)}</b><small>${p ? esc(p[2]) : ''}</small></div></div>`; }).join('');
  }
  $('#fsList').onclick = (e) => { const r = e.target.closest('.fl'); if (r) { fsSel = +r.dataset.i; play(groupChans[fsSel]); selRow = fsSel; fsListRender(); } };

  /* ====================== nagrania ======================
     Nagrywa program, a nie strona: na komputerze desktop/rec.js, na Androidzie RecService.kt. Tutaj tylko polecenia i lista. */
  const recOK = !!((D && D.rec) || (A && A.rec)); let recs = { items: [], free: -1, base: '', dir: '' };
  const recOf = (c) => c && recs.items.find((x) => x.state === 'rec' && x.ch === c.id);
  function recTee(c) { const x = recOf(c); return !x || x.notee ? '' : android ? 'paker-rec://live/' + x.id : recs.base ? recs.base + '/live/' + x.id : ''; }
  async function recCmd(op, a) { let r = null; try { r = D && D.rec ? await D.rec(op, a || {}) : JSON.parse(A.rec(op, JSON.stringify(a || {}))); } catch (e) { r = null; } if (r && r.items) recSet(r); return r || {}; }
  const recOne = (l) => !!l && (l.type === 'st' || +l.conns === 1); // dostawca pozwala na jedno połączenie
  const recWhy = (e) => (e === 'DISK' ? T('Za mało miejsca na dysku.') : e === 'late' ? T('Program był wtedy wyłączony.') : e === 'none' || e === 'kind' ? T('Tego kanału nie da się nagrać.') : e === 'MAC' ? T('Portal nie przyjął tego adresu MAC. Sprawdź adres portalu i MAC u dostawcy.') : T('Dostawca nie wysłał obrazu.') + (/^HTTP \w{3}$/.test(e) ? ' (' + e + ')' : ''));
  function recSet(n) {
    const old = new Map(recs.items.map((x) => [x.id, x])); recs = n; $('#rail [data-nav=rec]')?.classList.toggle('ison', n.items.some((x) => x.state === 'rec'));
    for (const x of n.items) {
      const o = old.get(x.id); if (!o || o.state === x.state) { if (o || x.state !== 'rec' || Date.now() - x.start > 15000) continue; }
      if (x.state === 'rec') {
        toast(T('Nagrywam: {n}', { n: x.title || x.chan }), 3500); const c = P.cur && !P.cur.vod && !P.cur.arch ? P.cur.ch : null, me = chans.get(x.ch);
        if (c && me && !P.cur.tee && (c.id === x.ch || (c.list === x.list && recOne(listById(x.list))))) P.play(me); // jedno połączenie: patrzymy na to, co się nagrywa
      } else if (x.state === 'done') toast(T('Nagranie gotowe: {n}', { n: x.title || x.chan }), 4000);
      else if (x.state === 'bad') toast(T('Nie nagrano') + ': ' + (x.title || x.chan) + '. ' + recWhy(x.err), 6000);
    }
    if (view === 'rec') recRender();
  }
  window.IPTV = window.IPTV || {}; window.IPTV.onRec = (j) => { try { recSet(typeof j === 'string' ? JSON.parse(j) : j); } catch (e) { /* zła odpowiedź */ } };
  /* inny kanał z tej samej listy przerwałby nagranie, gdy dostawca pozwala na jedno połączenie */
  function recGuard(ch, opt) {
    if (opt && opt.sure) return false; const x = recs.items.find((r) => r.state === 'rec' && r.list === ch.list && r.ch !== ch.id); if (!x || !recOne(listById(ch.list))) return false;
    confirmDlg(T('Trwa nagrywanie „{n}”, a Twój dostawca pozwala na jedno połączenie naraz. Włączenie innego kanału może przerwać nagranie.', { n: x.title || x.chan }), T('Oglądaj mimo to')).then((ok) => { if (ok) play(ch, Object.assign({}, opt, { sure: true })); }); return true;
  }
  async function recAdd(c, o) {
    const l = listById(c.list), now = Date.now(), soon = !(o.start > now + 1500), a = { ch: c.id, list: c.list, chan: c.name, title: o.title || '', logo: c.logo || '', xx: isAdult(c) ? 1 : 0, url: c.pt ? '' : playUrl(c.url), ua: uaFor(c) || S.ua || '', start: o.start || now, end: o.end };
    if (c.pt) a.st = JSON.stringify(android ? { api: l && l.api, head: l ? C.stHeaders(l, '') : {}, sn: (l && l.sn) || '', dev: (l && l.dev) || '', cmd: c.url.slice(8) } : { list: c.list, cmd: c.url.slice(8) });
    if (soon && P.cur && !P.cur.vod && P.cur.ch.id === c.id && !P.cur.arch) { P.stop(); msg(T('Łączę…')); await new Promise((ok) => setTimeout(ok, 700)); await recCmd('add', a); if (!P.cur) P.play(c); if (fs) osdShow(); return; } // najpierw oddajemy połączenie nagrywaniu, potem patrzymy na nagranie
    const r = await recCmd('add', a); if (r.error || !r.items) { toast(T('Tego kanału nie da się nagrać.'), 5000); return; }
    if (!soon) toast(T('Zaplanowano nagranie: {n}', { n: o.title || c.name }) + '. ' + (android ? T('Urządzenie musi być wtedy włączone.') : T('Program musi być wtedy włączony, a komputer nie może spać.')), 7000);
  }
  const recNote = () => T('Nagrywaj tylko na własny użytek. Nie publikuj nagrań bez zgody.');
  function recDialog(c) {
    const x = recOf(c); if (x) { recCmd('stop', { id: x.id }); return; }
    const now = Date.now(), p = progAt(c, now).p, t = p ? p[2] : '', add = (end) => () => recAdd(c, { title: t, end });
    menu(T('Nagraj') + ': ' + c.name, [...(p ? [[T('Do końca programu: {t} ({h})', { t: p[2], h: hm(p[1]) }), add(p[1] + 300000)]] : []), ...[[30, '30 min'], [60, '1 h'], [120, '2 h'], [180, '3 h']].map(([m, n]) => [n, add(now + m * 60000)]), [T('Aż zatrzymam (najwyżej 8 godzin)'), add(now + 8 * 3600000)]], recNote());
  }
  const recMB = (b) => (b >= 1e9 ? new Intl.NumberFormat(LANG, { maximumFractionDigits: 1 }).format(b / 1e9) + ' GB' : new Intl.NumberFormat(LANG).format(Math.round(b / 1e6)) + ' MB');
  function recRender(first) {
    const box = $('#empty'); box.classList.add('isrec'); if (!recOK) { box.classList.remove('isrec'); box.innerHTML = `<div class="empty-content"><h2>${T('Nagrania')}</h2><p>${T('Nagrywanie działa w programie na Windows, Linux, Mac i Android, a nie w przeglądarce.')}</p></div>`; return; }
    const rank = { rec: 0, wait: 1, done: 2, bad: 2 }, l = recs.items.filter((x) => !x.xx || adultOn()).sort((a, b) => rank[a.state] - rank[b.state] || (a.state === 'wait' ? a.start - b.start : b.start - a.start));
    const row = (x) => {
      const len = x.state === 'done' ? (x.ended || x.end) - (x.began || x.start) : Date.now() - (x.began || x.start), when = `${fmtD.format(new Date(x.start))}, ${hm(x.start)}${x.state === 'done' ? '' : ' – ' + hm(x.end)}`;
      const st = x.state === 'rec' ? `<em class="on"><i></i>${T('Nagrywanie')}</em><small>${fmtDur(len / 1000)} · ${recMB(x.size)}</small>${x.err ? `<small class="bad">${esc(recWhy(x.err))}</small>` : ''}` : x.state === 'wait' ? `<em>${T('Zaplanowane')}</em>` : x.state === 'bad' ? `<em class="bad">${T('Nie nagrano')}</em><small>${esc(recWhy(x.err))}</small>` : x.gone ? `<small class="bad">${T('Nie ma pliku nagrania.')}</small>` : `<small>${fmtDur(len / 1000)} · ${recMB(x.size)}</small>${x.err === 'DISK' ? `<small class="bad">${T('Nagranie przerwane')}: ${T('Za mało miejsca na dysku.')}</small>` : ''}`;
      return `<button class="rcrow" data-id="${esc(x.id)}">${logoTag({ name: x.chan, logo: x.logo }, 'cl')}<span class="rct"><b>${esc(x.title || x.chan)}</b><small>${x.title ? esc(x.chan) + ' · ' : ''}${esc(when)}</small></span><span class="rcs">${st}</span></button>`;
    };
    const info = [recs.dir ? esc(recs.dir) : '', recs.free >= 0 ? T('Wolne miejsce: {n}', { n: recMB(recs.free) }) : ''].filter(Boolean).join(' · '), dirB = desktop ? `<button class="btn" data-id="@dir">${T('Otwórz folder')}</button>` : '';
    const h = l.length ? `<div class="recs"><div class="rchd"><h2>${T('Nagrania')}</h2><span class="muted">${info}</span>${dirB}</div><p class="muted small">${recNote()}</p>${l.map(row).join('')}</div>`
      : `<div class="recs empty-content"><img class="anim" src="icon-anim.webp" alt=""><h2>${T('Nie masz jeszcze nagrań')}</h2><p>${isTv ? T('Aby nagrać kanał, przytrzymaj na nim OK i wybierz „Nagraj”. Przyszły program nagrasz, wybierając go w przewodniku.') : android ? T('Przytrzymaj kanał palcem i wybierz „Nagraj”. Przyszły program nagrasz, wybierając go w przewodniku.') : T('Aby nagrać kanał, przytrzymaj OK albo kliknij go prawym przyciskiem i wybierz „Nagraj”. Przyszły program nagrasz, wybierając go w przewodniku.')}</p>${info ? `<p class="small">${info}</p>` : ''}<p class="muted small">${recNote()}</p><div class="empty-actions">${dirB}</div></div>`;
    if (!first && box._rec === h && box.querySelector('.recs')) return; const a = document.activeElement, id = a && a.closest('#empty') ? a.dataset.id : '', top = box.scrollTop; box._rec = h; box.innerHTML = h; box.scrollTop = top;
    if (id) { const b = $$('#empty button').find((q) => q.dataset.id === id) || $('#empty button'); if (b) b.focus({ preventScroll: true }); else if (zone === 'empty') toRail(); }
  }
  $('#empty').addEventListener('click', (e) => {
    const b = e.target.closest('.recs [data-id]'); if (!b) return; if (b.dataset.id === '@dir') { window.pakerFolder('open'); return; }
    const x = recs.items.find((r) => r.id === b.dataset.id); if (!x) return; const c = chans.get(x.ch), name = x.title || x.chan, pos = vpos['rec:' + x.id], items = [];
    if (x.state === 'done' && !x.gone) { if (pos && pos.t >= 30) items.push([T('Kontynuuj od {t}', { t: fmtDur(pos.t) }), () => recPlay(x, pos.t)]); items.push([pos && pos.t >= 30 ? T('Odtwórz od początku') : T('Odtwórz'), () => recPlay(x, 0)]); }
    if (x.state === 'rec') { if (c) items.push([T('Oglądaj ten kanał'), () => { play(c); goFull(); }]); items.push([T('Zatrzymaj nagrywanie'), () => recCmd('stop', { id: x.id })]); }
    else if (x.state === 'wait') items.push([T('Anuluj nagranie'), () => recCmd('stop', { id: x.id })]);
    else items.push([T('Usuń nagranie'), async () => { if (x.state === 'done' && !x.gone && !await confirmDlg(T('Usunąć nagranie „{n}” razem z plikiem? Tego nie da się cofnąć.', { n: name }), T('Usuń nagranie'))) return; const r = await recCmd('del', { id: x.id }); if (r.error) toast(T('Nie udało się usunąć pliku.'), 5000); delete vpos['rec:' + x.id]; store.set('vpos', vpos); }]);
    menu(name, items);
  });
  async function recPlay(x, start) {
    const f = await recCmd('file', { id: x.id }); if (!f.url) { toast(T('Nie ma pliku nagrania.'), 4000); recCmd('state'); return; }
    P.play({ id: 'rec:' + x.id, name: x.title || x.chan, url: f.url, logo: x.logo || '', vodSub: `${x.title ? x.chan + ' · ' : ''}${fmtD.format(new Date(x.start))}, ${hm(x.start)}` }, { vod: true, ff: desktop, start, key: 'rec:' + x.id, url: f.url }); goFull();
  }
  if (D && D.onRec) { D.onRec(window.IPTV.onRec); D.onRecAsk(async (q) => { let u = ''; try { const s = JSON.parse(q.st), l = listById(s.list); if (l) u = await J.stPlay(l, jopt(), s.cmd); } catch (e) { /* portal odmówił */ } D.recUrl(q.n, u); }); D.onHide(() => { if (fs) exitFull(); P.stop(); }); }

  /* ====================== menu kanału ====================== */
  function chanMenu(c) {
    if (!c) return;
    const items = [[favs.has(c.id) ? T('Usuń z ulubionych') : T('Dodaj do ulubionych'), () => {
      if (favs.has(c.id)) favs.delete(c.id); else favs.add(c.id);
      store.set('favs', [...favs]);
      const fg = groups.find((g) => g.id === '@fav');
      if (fg) fg.chans = [...chans.values()].filter((x) => favs.has(x.id) && openCh(x) && (listById(x.list) || {}).on !== false);
      renderGroups(); renderRows(); renderEmpty();
    }]];
    if (recOK && !isHead(c)) items.unshift([recOf(c) ? T('Zatrzymaj nagrywanie') : '● ' + T('Nagraj'), () => recDialog(c)]);
    const here = cats.find((k) => k.id === curGroup);
    if (here) items.push([T('Usuń z tej kategorii'), () => setCat(here, [c], false)]);
    items.push([T('Dodaj do własnej kategorii'), () => menu(T('Dodaj do własnej kategorii'), cats.filter((k) => !inCat(k, c)).map((k) => [k.name, () => { setCat(k, [c], true); toast(k.name + ' ✓'); }]).concat([['+ ' + T('Nowa kategoria'), async () => { const k = await newCat(); if (k) { setCat(k, [c], true); toast(k.name + ' ✓'); } }]]))]);
    items.push([T('Odtwórz na pełnym ekranie'), () => { play(c); goFull(); }]);
    if (android) items.push([T('Otwórz w zewnętrznym odtwarzaczu'), async () => { try { A.openExternal(playUrl(c.pt ? await J.stPlay(listById(c.list), jopt(), c.url.slice(8)) : c.url)); } catch (e) { toast(errorText(e), 5000); } }]);
    menu(c.name, items);
  }

  /* ====================== okna dialogowe ====================== */
  let dlgActs = null, dlgClose = null;
  function dialog(html, acts, onClose) {
    const d = $('#dlg');
    d.innerHTML = `<div class="dbox">${html}</div>`; d.classList.remove('srch', 'nowd'); d.classList.toggle('dtop', isTv && !!d.querySelector('.dbox>input,.sbar') ); // pole u góry: klawiatura ekranowa go nie zasłania
    d.hidden = false; dlgActs = acts || {}; dlgClose = onClose || null;
    const f = d.querySelector('[autofocus]') || d.querySelector('input,select,textarea') || d.querySelector('button.pri') || d.querySelector('button'); // główny przycisk (np. „Odtwórz”) jest od razu zaznaczony
    if (f) setTimeout(() => f.focus(), 30);
    return d;
  }
  function closeDialog() { const d = $('#dlg'); if (d.hidden) return; d.hidden = true; d.innerHTML = ''; const f = dlgClose; dlgClose = null; dlgActs = null; voiceOff(); if (f) f(); }
  $('#dlg').addEventListener('click', (e) => {
    if (e.target.id === 'dlg') { closeDialog(); return; }
    const b = e.target.closest('[data-a]'); if (b && dlgActs && dlgActs[b.dataset.a]) dlgActs[b.dataset.a](b);
  });
  function menu(title, items, note) {
    dialog(`<h2>${esc(title)}</h2>${note ? `<p class="muted small">${esc(note)}</p>` : ''}<div class="mlist">${items.map((it, i) => `<button class="mi" data-a="m${i}">${esc(it[0])}</button>`).join('')}</div>`,
      Object.fromEntries(items.map((it, i) => ['m' + i, () => { closeDialog(); it[1](); }])));
  }
  function confirmDlg(text, yes) {
    return new Promise((res) => dialog(`<p>${esc(text)}</p><div class="dbtns"><button class="btn" data-a="no" autofocus>${T('Anuluj')}</button><button class="btn pri" data-a="yes">${esc(yes || T('OK'))}</button></div>`,
      { yes: () => { res(true); closeDialog(); }, no: () => closeDialog() }, () => res(false)));
  }
  function promptDlg(title, value, opt) {
    opt = opt || {};
    return new Promise((res) => {
      let done = false;
      dialog(`<h2>${esc(title)}</h2>${opt.note ? `<p class="muted">${esc(opt.note)}</p>` : ''}${opt.voice ? '<div class="sbar">' : ''}<input id="pIn" ${opt.type ? `type="${opt.type}"` : ''} ${opt.num ? 'inputmode="numeric" maxlength="8"' : ''} placeholder="${esc(opt.ph || '')}" value="${esc(value || '')}" autocomplete="off" autofocus>${opt.voice ? micBtn() + '</div>' : ''}
        <div class="dbtns"><button class="btn" data-a="no">${T('Anuluj')}</button><button class="btn pri" data-a="ok">${T('OK')}</button></div>`,
      { ok: () => { done = true; const v = $('#pIn').value; closeDialog(); res(v); }, no: () => closeDialog() }, () => { if (!done) res(null); });
      if (opt.voice) micBind($('#pIn'), () => dlgActs && dlgActs.ok());
      $('#pIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); dlgActs.ok(); } });
    });
  }

  /* ---------- szukanie głosem ----------
     Na Androidzie mowę zamienia na tekst usługa systemu (Speech.kt), w przeglądarce sama przeglądarka. */
  const WebSpeech = !desktop && !android && !TV && (window.SpeechRecognition || window.webkitSpeechRecognition), canTalk = android ? typeof A.voice === 'function' : !!WebSpeech;
  const TAG = { pl: 'pl-PL', en: 'en-US', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', nl: 'nl-NL', cs: 'cs-CZ', sk: 'sk-SK', uk: 'uk-UA', ru: 'ru-RU', tr: 'tr-TR', zh: 'zh-CN' };
  const MIC = ic('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>');
  const micBtn = () => (canTalk ? `<button type="button" class="btn mic" title="${T('Szukaj głosem')}" aria-label="${T('Szukaj głosem')}">${MIC}</button>` : '');
  let vNow = null, vT = 0;
  function voiceOff() { if (!vNow) return; const v = vNow; vNow = null; clearTimeout(vT); try { if (android) A.voice('stop', ''); else v.rec.abort(); } catch (e) { /* już zamknięte */ } v.btn.classList.remove('on'); v.input.placeholder = v.ph; }
  function micBind(input, done) { const b = input.parentElement.querySelector('.mic'); if (b) b.onclick = () => { if (vNow) voiceOff(); else voiceOn(input, b, done); }; }
  function voiceOn(input, btn, done) {
    const v = vNow = { input, btn, ph: input.placeholder }; btn.classList.add('on'); input.value = ''; input.placeholder = T('Słucham…');
    const fail = (k) => { if (vNow !== v) return; voiceOff(); toast(T(k === 'permission' ? 'Zezwól na mikrofon w ustawieniach aplikacji.' : k === 'none' ? 'To urządzenie nie ma rozpoznawania mowy.' : k === 'network' ? 'Rozpoznawanie mowy wymaga internetu.' : 'Nie udało się rozpoznać mowy. Spróbuj ponownie.'), 4000); };
    const say = (o) => { if (vNow !== v) return; if (o.err) { fail(o.err); return; } const t = String(o.final || o.partial || '').replace(/[.?!]+$/, '').trim(); if (!t) return; input.value = t; if (o.final) { voiceOff(); input.dispatchEvent(new Event('input', { bubbles: true })); if (done) done(); } };
    vT = setTimeout(() => fail('nothing'), 20000);
    if (android) { window.pakerSpeech = say; A.voice('start', TAG[LANG] || 'en-US'); return; }
    const r = v.rec = new WebSpeech(); r.lang = TAG[LANG] || 'en-US'; r.interimResults = true;
    r.onresult = (e) => { const x = e.results[e.results.length - 1]; say(x.isFinal ? { final: x[0].transcript } : { partial: x[0].transcript }); };
    r.onerror = (e) => fail(e.error === 'not-allowed' ? 'permission' : e.error === 'network' ? 'network' : 'nothing'); r.onend = () => fail('nothing'); try { r.start(); } catch (e) { fail('nothing'); }
  }
  window.addEventListener('paker-klawiatura', (e) => document.documentElement.classList.toggle('klon', !!e.detail)); // klawiatura ekranowa otwarta: wyniki obok niej

  /* ---------- PIN ---------- */
  let pinOk = false;
  const pinHash = (p) => C.hash('paker-iptv|' + p);
  async function askPin(force) {
    if (!S.pinOn && !force) return true;
    if (!S.pin) return true;
    if (pinOk && S.pinKeep === 'session' && !force) return true;
    const v = await promptDlg(T('Podaj PIN'), '', { type: 'password', num: true });
    if (v == null) return false;
    if (pinHash(v) === S.pin) { pinOk = true; return true; }
    toast(T('Nieprawidłowy PIN.'), 2500); return false;
  }
  async function setPin() {
    if (S.pin && !(await askPin(true))) return false;
    const a = await promptDlg(T('Nowy PIN (4–8 cyfr)'), '', { type: 'password', num: true });
    if (a == null) return false;
    if (!/^\d{4,8}$/.test(a)) { toast(T('PIN musi mieć od 4 do 8 cyfr.'), 3000); return false; }
    const b = await promptDlg(T('Powtórz PIN'), '', { type: 'password', num: true });
    if (b !== a) { if (b != null) toast(T('PIN-y się różnią.'), 3000); return false; }
    S.pin = pinHash(a); save(); toast(T('PIN zapisany.')); return true;
  }

  /* ---------- dodawanie listy ---------- */
  /* ---------- lista z telefonu (telewizor) ----------
     Telewizor sam podaje telefonowi stronę w sieci domowej (PhoneSetup.kt), a jej adres pokazuje jako kod QR. */
  const canPhone = (android && isTv && !!A.phoneStart) || !!(TV && window.PakerTelefon);
  const lib = (src) => new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = no; document.head.append(e); });
  function qrSvg(text) { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let p = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) p += `M${x + 4} ${y + 4}h1v1h-1z`; return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${p}"/></svg>`; }
  function phonePage() {
    const f = (id, t, ph, x) => `<label>${esc(t)}<input id="${id}" placeholder="${esc(ph || '')}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ${x || ''}></label>`;
    return `<!doctype html><html lang="${LANG}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(NAME)}</title><style>
body{margin:0;font:17px/1.45 system-ui,sans-serif;background:#0b101b;color:#f3f6fb;padding:20px;max-width:520px;margin:auto}h1{font-size:1.25rem}label{display:block;margin:14px 0;color:#b3bfd3;font-size:.9rem}input{display:block;box-sizing:border-box;width:100%;margin-top:5px;padding:13px;font-size:16px;border-radius:10px;border:1px solid #263147;background:#1f283a;color:#fff}
.s{display:flex;gap:8px}.s button{flex:1}button{padding:13px;border-radius:10px;border:1px solid #263147;background:#1f283a;color:#fff;font:inherit}button.on,.go{background:#f97316;color:#101828;border-color:#f97316;font-weight:600}.go{width:100%;margin-top:10px}[hidden]{display:none}#m{margin-top:16px;font-weight:600}p{color:#b3bfd3;font-size:.85rem}</style></head><body>
<h1>${esc(T('Dodaj listę'))}</h1><div class="s"><button type="button" id="a" class="on">${esc(T('Adres M3U'))}</button><button type="button" id="b">Xtream Codes</button><button type="button" id="c">Stalker</button></div>
<div id="m3u">${f('url', T('Adres listy (URL)'), 'http://…/playlist.m3u', 'inputmode="url"')}</div><div id="xt" hidden>${f('server', T('Adres serwera'), 'http://serwer:8080', 'inputmode="url"')}${f('user', T('Nazwa użytkownika'))}${f('pass', T('Hasło'))}</div><div id="st" hidden>${f('port', T('Adres portalu'), 'http://serwer:8080/c/', 'inputmode="url"')}${f('mac', T('Adres MAC'), '00:1A:79:12:34:56')}</div>
${f('name', T('Nazwa'), T('np. Moja telewizja'))}<button type="button" class="go" id="go">${esc(T('Wyślij do telewizora'))}</button><div id="m" role="status"></div><p>${esc(httpWarning)}</p>
<script>var t='m3u',g=function(i){return document.getElementById(i)};function s(k){t=k;[['m3u','a'],['xt','b'],['st','c']].forEach(function(x){g(x[0]).hidden=k!=x[0];g(x[1]).className=k==x[0]?'on':'';g(x[1]).onclick=function(){s(x[0])}})}s('m3u');
g('go').onclick=function(){var o={type:t};['url','server','user','pass','port','mac','name'].forEach(function(k){o[k]=g(k).value.trim()});if(t=='m3u'?!o.url:t=='st'?!o.port||!o.mac:!o.server||!o.user){g(t=='m3u'?'url':t=='st'?(o.port?'mac':'port'):'server').focus();return}g('go').disabled=true;fetch(location.pathname,{method:'POST',body:JSON.stringify(o)}).then(function(r){if(!r.ok)throw 0;g('m').textContent=${JSON.stringify(T('Wysłano. Dokończ na telewizorze.')).replace(/</g, '\\u003c')}}).catch(function(){g('m').textContent=${JSON.stringify(T('Nie udało się wysłać. Sprawdź, czy kod na telewizorze jest nadal widoczny.')).replace(/</g, '\\u003c')};g('go').disabled=false})}</script></body></html>`;
  }
  async function phoneDialog() {
    const got = (json) => {
      let o; try { o = JSON.parse(json); } catch (e) { return; } if (!o || !(TV ? ['m3u', 'xt'] : ['m3u', 'xt', 'st']).includes(o.type)) return;
      const x = { type: o.type }; for (const k of ['url', 'server', 'user', 'pass', 'port', 'mac', 'name']) x[k] = String(o[k] || '').slice(0, 4000);
      closeDialog(); addListDialog(null, x);
    };
    if (TV) { // Samsung i LG: program nie może przyjmować połączeń z sieci, więc dane idą zaszyfrowane przez publiczne serwery (tv/src/telefon.js)
      try { if (!window.qrcode) await lib('lib/qrcode.js'); } catch (e) { return; }
      const say = (t) => { const e = $('#phoneSt'); if (e) e.textContent = t; }; let up = false; const late = setTimeout(() => { if (!up) say(T('Nie udało się połączyć z serwerem. Sprawdź internet w telewizorze albo wpisz listę pilotem.')); }, 20000);
      const link = window.PakerTelefon.tv(got, () => { up = true; say(T('Gotowe, czekam na dane z telefonu.')); });
      dialog(`<h2>${T('Dodaj telefonem (kod QR)')}</h2><div class="phone">${qrSvg('https://pakersoft.com/iptv-tv/telefon/#' + link.key + '.' + LANG)}<div><p>${T('Zeskanuj kod aparatem telefonu i wklej adres listy na telefonie. Dane idą zaszyfrowane przez internet, a klucz jest tylko w tym kodzie.')}</p><p class="muted">${T('Telefon i telewizor muszą mieć internet. Nie muszą być w tej samej sieci Wi-Fi.')}</p><p id="phoneSt" role="status">${T('Łączę z serwerem…')}</p></div></div><div class="dbtns"><button class="btn" data-a="no" autofocus>${T('Anuluj')}</button></div>`,
        { no: () => closeDialog() }, () => { clearTimeout(late); link.stop(); });
      return;
    }
    let url = ''; try { if (!window.qrcode) await lib('lib/qrcode.js'); url = A.phoneStart(phonePage()); } catch (e) { /* bez kodu */ }
    if (!url) { toast(T('Telewizor nie jest połączony z siecią domową.'), 5000); return; }
    window.pakerPhone = got;
    dialog(`<h2>${T('Dodaj telefonem (kod QR)')}</h2><div class="phone">${qrSvg(url)}<div><p>${T('Zeskanuj kod aparatem telefonu i wklej adres listy na telefonie. Dane trafią prosto do telewizora przez Twoją sieć domową.')}</p><p class="muted">${T('Telefon musi być w tej samej sieci Wi-Fi co telewizor.')}</p><p class="paddr">${esc(url)}</p></div></div><div class="dbtns"><button class="btn" data-a="no" autofocus>${T('Anuluj')}</button></div>`,
      { no: () => closeDialog() }, () => { window.pakerPhone = null; A.phoneStop(); });
  }
  function addListDialog(edit, given) {
    const l = edit || { type: 'm3u', name: '', url: '', server: '', user: '', pass: '', fmt: 'ts', epgUser: '' };
    let type = l.type;
    const d = dialog(`<h2 class="lform">${edit ? T('Edytuj listę') : T('Dodaj listę')}</h2>
      ${canPhone && !edit && !given ? `<button type="button" class="btn pri" id="lPhone" autofocus>${T('Dodaj telefonem (kod QR)')}</button>` : ''}
      <div class="seg" id="lType">${[['m3u', T('Adres M3U')], ...(TV ? [] : [['file', T('Plik M3U')]]), ['xt', 'Xtream Codes'], ...(android || desktop || (edit && edit.type === 'st') ? [['st', 'Stalker (MAC)']] : [])].map(([k, t]) => `<button type="button" data-t="${k}">${t}</button>`).join('')}</div>
      <label class="fl half">${T('Nazwa')}<input id="lName" value="${esc(l.name)}" placeholder="${T('np. Moja telewizja')}"></label>
      <div data-for="m3u"><label class="fl">${T('Adres listy (URL)')}<input id="lUrl" value="${esc(l.url)}" placeholder="https://…/playlist.m3u" inputmode="url"></label></div>
      <div data-for="file"><label class="fl">${T('Plik .m3u / .m3u8')}<input id="lFile" type="file" accept=".m3u,.m3u8,.txt,audio/x-mpegurl,application/x-mpegurl,application/vnd.apple.mpegurl,text/plain"></label>${edit && l.type === 'file' ? `<small class="muted">${T('Zostaw puste, aby zachować obecny plik.')}</small>` : ''}</div>
      <div data-for="xt"><label class="fl">${T('Adres serwera')}<input id="lSrv" value="${esc(l.server)}" placeholder="https://serwer:8080" inputmode="url"></label>
        <label class="fl">${T('Nazwa użytkownika')}<input id="lUser" value="${esc(l.user)}" autocomplete="off"></label>
        <label class="fl">${T('Hasło')}<input id="lPass" type="text" value="${esc(l.pass)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label class="fl">${T('Format strumienia')}<select id="lFmt"><option value="ts">MPEG-TS (.ts)</option><option value="hls">HLS (.m3u8)</option></select></label></div>
      <div data-for="st"><label class="fl">${T('Adres portalu')}<input id="lPort" value="${esc(l.type === 'st' ? l.server : '')}" placeholder="http://serwer:8080/c/" inputmode="url"></label>
        <label class="fl">${T('Adres MAC')}<input id="lMac" value="${esc(l.mac || '')}" placeholder="00:1A:79:12:34:56" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        <label class="fl">${T('Numer seryjny (opcjonalnie)')}<input id="lSn" value="${esc(l.sn || '')}" autocomplete="off" spellcheck="false"></label>
        <label class="fl">${T('Device ID (opcjonalnie)')}<input id="lDev" value="${esc(l.dev || '')}" autocomplete="off" spellcheck="false"></label></div>
      <label class="fl half">${T('Adres przewodnika TV (XMLTV) – opcjonalnie')}<input id="lEpg" value="${esc(l.epgUser || '')}" placeholder="${T('pusty = z listy')}" inputmode="url"></label>
      <label class="fl" id="lHttpRow"><span><input id="lAllowHttp" type="checkbox" style="width:auto"> ${esc(httpWarning)} ${esc(T('Zezwalam na HTTP.'))}</span></label>
      <p class="muted small">${esc(T('Dane list i kopie zapasowe mogą zawierać hasła. Nie udostępniaj ich.'))}</p>
      <p class="muted small">${T('Program nie zawiera żadnych kanałów. Dodajesz listę od swojego dostawcy.')}</p>
      <div class="dbtns"><button class="btn" data-a="no">${T('Anuluj')}</button><button class="btn pri" data-a="ok">${edit ? T('Zapisz') : T('Dodaj')}</button></div>`,
    { no: () => closeDialog(), ok: () => submit() });
    $('.lform').closest('.dbox').classList.add('lbox');
    $('#lFmt', d).value = l.fmt || 'ts';
    function setType(t) { type = t; $$('#lType button', d).forEach((b) => b.classList.toggle('on', b.dataset.t === t)); $$('[data-for]', d).forEach((x) => { x.hidden = x.dataset.for !== t; }); }
    $('#lType', d).onclick = (e) => { const b = e.target.closest('button'); if (b) setType(b.dataset.t); };
    setType(type);
    if ($('#lPhone', d)) $('#lPhone', d).onclick = () => { closeDialog(); phoneDialog(); };
    if (given) { for (const [k, at] of [['name', '#lName'], ['url', '#lUrl'], ['server', '#lSrv'], ['user', '#lUser'], ['pass', '#lPass'], ['mac', '#lMac'], ['port', '#lPort']]) $(at, d).value = given[k] || ''; setType(given.type); $('#lAllowHttp', d).checked = true; submit(); } // ostrzeżenie o HTTP było na telefonie
    async function submit() {
      const n = { id: l.id || ('l' + Date.now().toString(36)), on: l.on !== false, type, name: $('#lName', d).value.trim(), url: $('#lUrl', d).value.trim(), server: $('#lSrv', d).value.trim(), user: $('#lUser', d).value.trim(), pass: $('#lPass', d).value, fmt: $('#lFmt', d).value, epgUser: $('#lEpg', d).value.trim() };
      let fileText = null;
      if (type === 'st') { n.server = C.fixUrl($('#lPort', d).value); $('#lPort', d).value = n.server; n.mac = C.normMac($('#lMac', d).value); n.sn = $('#lSn', d).value.trim(); n.dev = $('#lDev', d).value.trim(); n.api = ''; if (!C.httpUrl(n.server) || !n.mac) { toast(T('Podaj adres portalu i adres MAC, np. 00:1A:79:12:34:56.'), 4000); return; } }
      /* adres wklejony z odstępami albo bez http:// */
      for (const [k, at, t] of [['url', '#lUrl', 'm3u'], ['server', '#lSrv', 'xt']]) if (type === t) { n[k] = C.fixUrl(n[k]); $(at, d).value = n[k]; }
      if (type === 'm3u' && !C.httpUrl(n.url)) { toast(T('Podaj adres zaczynający się od http:// lub https://.'), 3500); return; }
      if (type === 'xt' && (!n.server || !n.user)) { toast(T('Podaj adres serwera, nazwę użytkownika i hasło.'), 3500); return; }
      if (type === 'xt') {
        n.server = C.normUrl(n.server);
        const u = C.httpUrl(n.server);
        if (!u || u.username || u.password || u.search || u.hash) { toast(T('Podaj adres zaczynający się od http:// lub https://.'), 3500); return; }
      }
      if (n.epgUser && !C.httpUrl(n.epgUser)) { toast(T('Podaj adres zaczynający się od http:// lub https://.'), 3500); return; }
      if (insecureList(n) && !$('#lAllowHttp', d).checked) { // ostrzeżenie widać na ekranie, a drugie naciśnięcie przycisku jest zgodą
        const row = $('#lHttpRow', d), b = $('[data-a=ok]', d); $('#lAllowHttp', d).checked = true; row.classList.add('warn'); b.textContent = T('Dodaj mimo to'); toast(T('Ten adres zaczyna się od http://. Naciśnij „Dodaj mimo to”, aby go użyć.'), 6000); b.focus(); row.scrollIntoView({ block: 'center' }); return;
      }
      if (type === 'file') {
        const f = $('#lFile', d).files[0];
        if (f && f.size > C.MAX_FILE) { toast(errorText({code:'LIMIT'}), 5000); return; }
        if (f) fileText = await f.text(); else if (!(edit && l.type === 'file')) { toast(T('Wybierz plik listy.'), 3000); return; }
      }
      if (!n.name) n.name = type === 'xt' || type === 'st' ? C.safeSource(n.server) : type === 'file' ? ($('#lFile', d).files[0] || {}).name || T('Lista') : C.safeSource(n.url);
      closeDialog();
      if (fileText != null) await DB.put('file:' + n.id, fileText);
      const old = listById(n.id);
      if (old) Object.assign(old, n); else lists.push(n);
      saveLists();
      toast(T('Wczytuję listę „{n}”…', { n: n.name }), 0);
      try {
        await fetchList(listById(n.id));
        const L = listById(n.id);
        toast(T('Dodano: kanałów {c}', { c: L.count }) + (L.vod ? ', ' + T('filmów {v}', { v: L.vod }) : ''), 3500);
      } catch (e) { const L = listById(n.id); L.err = errorText(e); saveLists(); toast(T('Nie udało się wczytać listy: {e}', { e: L.err }), 6000); }
      rebuild(); renderPanel();
      if (S.epgOnLists) updateEpg(true);
    }
  }

  /* ====================== ustawienia (panel z prawej) ====================== */
  let pStack = [];
  const onoff = (b) => b ? T('Włączone') : T('Wyłączone');
  function page(id, arg) {
    const P2 = PAGES[id]; return P2 ? P2(arg) : null;
  }
  const opt = (key, label, options, sub, after) => ({ type: 'choice', key, label, options, sub, after });
  const tog = (key, label, sub, after) => ({ type: 'toggle', key, label, sub, after });
  const act = (label, fn, sub, cls) => ({ type: 'action', label, fn, sub, cls });
  const head = (label) => ({ type: 'head', label });
  function adultSet(v) {
    S.adult = v; adultOpen = v === 'pin' && adultOpen; save(); vodVer++; if (!adultOn() && P.cur && isAdult(P.cur.vod ? P.cur.meta || P.cur.ch : P.cur.ch, P.cur.vod)) P.stop(); rebuild(); if (NAT) natEpg(); if (isVodView() && !$('#vod').hidden) vodRender(true);
  }
  /* tylko w „Kontroli rodzicielskiej”, do której bez PIN-u się nie wchodzi, więc drugi raz o niego nie pytamy */
  const adultItems = () => [
    head(T('Treści dla dorosłych')),
    ...[['off', T('Ukryte')], ['pin', T('Widoczne po podaniu PIN-u, do zamknięcia programu')], ['on', T('Widoczne')]].map(([v, label]) => ({ type: 'radio', label, on: S.adult === v, fn: async () => {
      if (v !== 'off') { if (v === 'pin' && !S.pin && !(await setPin())) return; adultOpen = v === 'pin'; }
      adultSet(v); renderPanel();
    } })),
    S.adult === 'pin' && !adultOpen ? act(T('Pokaż teraz'), () => { adultOpen = true; adultSet('pin'); renderPanel(); }) : null,
    { type: 'info', label: T('Dotyczy kanałów, filmów i seriali 18+. Program rozpoznaje je po nazwie grupy i kanału, więc pojedyncze mogą zostać pominięte: ich grupę ukryjesz w „Zarządzaj grupami”.') },
  ];
  /* Telewizor: jedne ustawienia, te z menu po lewej. Motyw, język i folder zapisu z okna pod zębatką u góry są tutaj, a zębatka jest ukryta. */
  const FOLD = window.PakerFolderAndroid || null;
  if (isTv && FOLD) for (const [o, n] of [[document, 'visibilitychange'], [window, 'focus']]) o.addEventListener(n, () => { const p = pStack[pStack.length - 1]; if (!document.hidden && p && p[0] === 'general') renderPanel(); }); // powrót z wyboru folderu
  let tvSt = { on: false, urls: [] }; if (D && D.tv && S.tvShare) D.tv('on').then((r) => { tvSt = r; }, () => { /* przekazywanie nie ruszyło */ });
  const PAGES = {
    root: () => ({ title: T('Ustawienia'), items: [
      act(T('Ogólne'), () => openPage('general')),
      { type: 'theme' },
      isTv ? { type: 'lang' } : null,
      act(T('Listy kanałów'), async () => { if (S.pinOn && S.pinLists && !(await askPin())) return; openPage('lists'); }),
      lists.length ? act(T('Zarządzaj grupami'), openGroups, T('Kraje, kanały, filmy i seriale, które mają być widoczne')) : null,
      lists.length ? act(T('Własne kategorie'), () => openPage('cats'), T('Kanały z różnych list w jednym miejscu, np. Sport albo Dla dzieci')) : null,
      act(T('Przewodnik TV'), async () => { if (S.pinOn && S.pinEpg && !(await askPin())) return; openPage('epg'); }),
      act(T('Wygląd'), () => openPage('look')),
      act(T('Odtwarzanie'), () => openPage('play')),
      act(T('Pilot'), () => openPage('remote')),
      act(T('Kontrola rodzicielska'), async () => { if (S.pin && !(await askPin(true))) return; openPage('parent'); }, T('Treści dla dorosłych') + ': ' + (adultOn() ? T('Widoczne') : T('Ukryte')).toLowerCase()),
      D && D.tv ? act(T('Oglądaj na telewizorze Hisense'), async () => { tvSt = await D.tv('state'); openPage('tvshare'); }, T('Telewizor z przeglądarką (VIDAA) odbiera kanały z tego komputera')) : null,
      act(T('O aplikacji'), () => openPage('about')),
    ] }),
    tvshare: () => ({ title: T('Oglądaj na telewizorze Hisense'), items: [
      tog('tvShare', T('Przekazuj kanały na telewizor'), T('Działa też z listami http i Xtream Codes, których przeglądarka telewizora sama nie otworzy.'), async () => { tvSt = await D.tv(S.tvShare ? 'on' : 'off'); if (S.tvShare && !tvSt.on) { S.tvShare = false; save(); toast(T('Nie udało się uruchomić przekazywania. Zamknij inne programy i spróbuj ponownie.'), 5000); } renderPanel(); }),
      ...(tvSt.on ? [
        { type: 'info', label: tvSt.urls.length ? T('Na telewizorze otwórz przeglądarkę i wpisz ten adres:') : T('Ten komputer nie jest połączony z siecią domową.') },
        ...tvSt.urls.map((u) => ({ type: 'info', label: u, cls: 'tvurl' })),
        { type: 'info', label: T('Ostatnie sześć cyfr to kod dostępu. Nie podawaj go obcym.') },
        { type: 'info', label: T('Telewizor musi być w tej samej sieci domowej, a program na komputerze włączony. Gdy Windows zapyta o dostęp do sieci, zezwól dla sieci prywatnych.') },
        act(T('Zmień kod'), async () => { tvSt = await D.tv('code'); renderPanel(); }, T('Telewizory trzeba będzie połączyć jeszcze raz')),
      ] : []),
    ] }),
    general: () => ({ title: T('Ogólne'), items: [
      android || desktop ? tog('autostart', T('Uruchom aplikację po starcie systemu'), android ? T('Może nie działać na wszystkich urządzeniach') : '', () => { if (A && A.setAutostart) A.setAutostart(S.autostart); if (D && D.setAutostart) D.setAutostart(S.autostart); }) : null,
      tog('lastOnStart', T('Włącz ostatnio oglądany kanał po uruchomieniu aplikacji'), '', () => { if (!S.lastOnStart && A && A.remember) A.remember(''); }),
      A && A.widgetAdd && !isTv ? act(T('Dodaj widżet na ekran główny'), () => { if (!A.widgetAdd()) toast(T('Przytrzymaj palec na ekranie głównym telefonu i wybierz Widżety.'), 6000); }, T('Ostatni kanał i ulubione pod ręką')) : null,
      android || TV ? tog('confirmExit', T('Potwierdź wyjście ponownym naciśnięciem Wstecz')) : null,
      canCook() ? opt('cookies', T('Okna o plikach cookie'), COOK) : null,
      { type: 'text', key: 'ua', label: 'User-Agent', ph: T('Nie ustawiono') },
      { type: 'text', key: 'udpProxy', label: T('UDP proxy (adres:port)'), ph: T('Nie ustawiono') },
      isTv && FOLD ? act(T('Folder zapisu'), () => FOLD.pick(), String(FOLD.dir())) : null,
      isTv && FOLD && !FOLD.standard() ? act(T('Przywróć domyślny folder zapisu'), () => { FOLD.reset(); renderPanel(); }) : null,
      TV ? null : act(T('Zapisz dane'), exportData, T('Listy, ulubione i ustawienia do pliku')),
      TV ? null : act(T('Wczytaj dane'), importData, T('Z pliku zapisanego wcześniej')),
    ] }),
    lists: () => ({ title: T('Listy kanałów'), items: [
      ...sortedLists().map((l) => ({ type: 'list', l })),
      act(T('Dodaj listę'), () => addListDialog(), '', 'accent'),
      act(T('Aktualizuj wszystkie listy'), () => updateLists()),
      tog('listsOnStart', T('Aktualizuj listy po uruchomieniu aplikacji'), T('Gdy minęła ponad doba od ostatniej aktualizacji')),
      opt('listSort', T('Sortowanie list'), [['custom', T('Własna kolejność')], ['name', T('Według nazwy')]], null, () => rebuild()),
    ] }),
    list: (l) => ({ title: l.name, items: [
      { type: 'toggleObj', obj: l, key: 'on', label: T('Włączona'), after: () => { saveLists(); rebuild(); } },
      { type: 'info', label: listInfo(l) },
      l.exp ? { type: 'info', label: T('Ważna do: {d}', { d: fmtDT.format(new Date(l.exp)) }) } : null,
      l.err ? { type: 'info', label: T('Ostatni błąd: {e}', { e: l.err }), cls: 'bad' } : null,
      act(T('Zarządzaj grupami'), () => openPage('groups', l.id), allGroups(l).length ? shownInfo(l, allGroups(l)) : ''),
      act(T('Aktualizuj'), async () => { await updateLists([l]); renderPanel(); }),
      act(T('Edytuj'), () => addListDialog(l)),
      S.listSort === 'custom' ? act(T('Przesuń w górę'), () => moveList(l, -1)) : null,
      S.listSort === 'custom' ? act(T('Przesuń w dół'), () => moveList(l, 1)) : null,
      act(T('Usuń listę'), async () => {
        if (!(await confirmDlg(T('Usunąć listę „{n}”?', { n: l.name }), T('Usuń')))) return;
        lists = lists.filter((x) => x !== l); saveLists();
        for (const c of listCh.get(l.id) || []) chans.delete(c.id);
        listCh.delete(l.id); listGroups.delete(l.id);
        DB.del('ch:' + l.id); DB.del('file:' + l.id); DB.del('vod:' + l.id); DB.delAll('vod:' + l.id + ':'); vodMeta.delete(l.id); DB.del('grp:' + l.id); for (const s of [hidden, vhidden]) for (const k of [...s]) if (k.split('|').indexOf(l.id) >= 0) s.delete(k); store.set('hidden', [...hidden]); store.set('vhidden', [...vhidden]); vodDrop();
        pStack.pop(); rebuild(); renderPanel();
      }, '', 'bad'),
    ] }),
    cats: () => ({ title: T('Własne kategorie'), items: [
      { type: 'info', label: T('Kanały z różnych list w jednym miejscu, np. Sport albo Dla dzieci') },
      ...cats.map((k) => act(k.name, () => openPage('cat', k.id), T('Kanałów: {n}', { n: catChans(k).length }))),
      act(T('Nowa kategoria'), async () => { const k = await newCat(); if (k) { openPage('cat', k.id); openPage('catgroups', k.id); } else renderPanel(); }, '', 'accent'),
      cats.length ? tog('catsOnly', T('Pokazuj tylko własne kategorie'), '', () => rebuild()) : null,
    ] }),
    cat: (id) => { const k = cats.find((x) => x.id === id); if (!k) return null; const ch = catChans(k); return { title: k.name, items: [
      act(T('Dodaj lub usuń kanały'), () => openPage('catgroups', id), '', 'accent'),
      act(T('Zmień nazwę'), async () => { await renameCat(k); renderPanel(); }),
      cats.length > 1 ? act(T('Przesuń w górę'), () => { moveCat(k, -1); renderPanel(); }) : null, cats.length > 1 ? act(T('Przesuń w dół'), () => { moveCat(k, 1); renderPanel(); }) : null,
      act(T('Usuń kategorię'), async () => { if (await dropCat(k)) pStack.pop(); renderPanel(); }, '', 'bad'),
      ch.length ? head(T('Kanałów: {n}', { n: ch.length })) : null,
      ...ch.slice(0, 500).map((c) => ({ type: 'sw', label: c.name, sub: (listById(c.list) || {}).name, on: true, fn: () => setCat(k, [c], false) })),
    ] }; },
    catgroups: (id) => { const k = cats.find((x) => x.id === id); if (!k) return null; const items = [];
      for (const l of enabledLists()) { const by = new Map(); for (const c of listCh.get(l.id) || []) if (openCh(c) && shownCh(c)) by.set(c.group || '', (by.get(c.group || '') || 0) + 1); if (!by.size) continue; items.push(head(l.name)); for (const [g, n] of by) items.push(act(g || T('Bez grupy'), () => openPage('catpick', [id, l.id, g]), String(n))); }
      return { title: k.name, items: items.length ? items : [{ type: 'info', label: T('Najpierw zaktualizuj tę listę.') }] }; },
    catpick: ([id, lid, g]) => { const k = cats.find((x) => x.id === id); if (!k) return null; const ch = (listCh.get(lid) || []).filter((c) => (c.group || '') === g && openCh(c) && !isHead(c)), have = new Set(catChans(k).map((c) => c.id)), all = ch.length > 0 && ch.every((c) => have.has(c.id));
      return { title: g || T('Bez grupy'), items: [{ type: 'sw', label: T('Cała grupa'), sub: k.name, on: all, fn: () => setCat(k, ch, !all) }, ...ch.slice(0, 800).map((c) => ({ type: 'sw', label: c.name, on: have.has(c.id), fn: () => setCat(k, [c], !have.has(c.id)) }))] }; },
    noepg: () => { const l = withoutEpg(); return { title: T('Kanały bez programu'), items: [
      l.length && !S.epgFree ? freeTog() : l.length ? { type: 'info', label: T('Tych kanałów nie ma w przewodniku dostawcy ani w darmowych') } : { type: 'info', label: T('Wszystkie widoczne kanały mają program') },
      ...l.slice(0, 300).map((c) => ({ type: 'info', label: c.name, sub: c.group, fn: () => {} }))] }; },
    epg: () => {
      const src = epgSources();
      return { title: T('Przewodnik TV'), items: [
        head(T('Źródła przewodnika TV')),
        ...src.map((u) => ({ type: 'src', u })),
        act(T('Dodaj źródło'), async () => { const u = await promptDlg(T('Adres przewodnika TV (XMLTV)'), '', { ph: 'http://…/epg.xml.gz' }); if (u && C.httpUrl(u.trim())) { if (unsafeHttp(u.trim()) && !(await confirmDlg(httpWarning, T('OK')))) return; S.epgExtra.push(u.trim()); save(); renderPanel(); } }, '', 'accent'),
        opt('epgPast', T('Liczba przechowywanych minionych dni'), [0, 1, 2, 3, 5, 7].map((n) => [n, String(n)])),
        tog('epgDesc', T('Przechowuj opisy programów')),
        freeTog(),
        epg.size ? act(T('Kanały bez programu'), () => openPage('noepg'), String(withoutEpg().length)) : null,
        head(T('Opcje aktualizacji')),
        opt('epgEvery', T('Odstęp czasu między aktualizacjami, godziny'), [6, 12, 24, 48, 72].map((n) => [n, String(n)])),
        tog('epgOnStart', T('Aktualizuj po uruchomieniu aplikacji'), T('Gdy minęło ponad 12 godzin od ostatniej aktualizacji')),
        tog('epgOnLists', T('Aktualizuj po zmianach w listach')),
        act(epgBusy ? T('Aktualizuję…') : T('Aktualizuj przewodnik TV'), () => updateEpg(false), '', epgBusy ? 'busy' : ''),
        act(T('Wyczyść przewodnik TV'), async () => { epgLoad++; epg = new Map(); epgNames = new Map(); keyCache.clear(); short.clear(); shortAt.clear(); await DB.del('epg'); await DB.delAll('epg:'); epgMeta = { at: 0, status: '', count: 0 }; store.set('epgMeta', epgMeta); renderRows(); showInfo(); renderPanel(); toast(T('Przewodnik TV wyczyszczony.')); }),
        { type: 'info', label: T('Status ostatniej aktualizacji'), sub: epgMeta.at ? fmtDT.format(new Date(epgMeta.at)) + ' · ' + (epgMeta.status === 'ok' ? T('Programów: {n}, kanałów: {c}', { n: epgMeta.count, c: epgMeta.chans || 0 }) : epgMeta.status) : T('Jeszcze nie aktualizowano') },
      ] };
    },
    look: () => ({ title: T('Wygląd'), items: [
      { type: 'lang' },
      { type: 'theme' },
      android && A.setDevice ? act(T('Urządzenie') + ': ' + ({ tv: T('Telewizor'), phone: T('Telefon lub tablet') }[A.device()] || T('Automatycznie') + ' (' + (isTv ? T('Telewizor') : T('Telefon lub tablet')) + ')'), () => menu(T('Urządzenie'), [[T('Automatycznie'), () => A.setDevice('')], [T('Telewizor'), () => A.setDevice('tv')], [T('Telefon lub tablet'), () => A.setDevice('phone')]])) : null,
      opt('accent', T('Kolor akcentu'), [['orange', T('Pomarańczowy')], ['blue', T('Niebieski')], ['green', T('Zielony')], ['teal', T('Turkusowy')], ['purple', T('Fioletowy')], ['red', T('Czerwony')]], null, applyLook),
      opt('font', T('Rozmiar czcionki'), [['s', T('Mała')], ['m', T('Średnia')], ['l', T('Duża')], ['xl', T('Bardzo duża')]], null, () => { applyLook(); renderRows(); }),
      opt('alpha', T('Przezroczystość interfejsu, %'), [0, 10, 15, 25, 40, 60].map((n) => [n, String(n)]), null, applyLook),
      head(T('Przewodnik TV')),
      android && isTv && A.natData ? tog('fastTv', T('Szybki ekran kanałów'), T('Listę i przewodnik rysuje program, a nie strona. Wyłącz, gdy coś źle wygląda.'), () => location.reload()) : null,
      tog('showPreview', T('Pokaż podgląd wideo'), '', () => { applyLook(); P.place(); }),
      tog('showNum', T('Pokaż numery kanałów'), '', renderRows),
      S.showNum ? tog('numList', T('Numery z listy dostawcy'), T('Wyłączone: w każdej grupie od 1'), renderRows) : null,
      tog('showLogo', T('Pokaż logo kanałów'), '', renderRows),
      head(T('Grupy')),
      tog('showAll', T('Pokaż grupę „Wszystkie kanały”'), '', rebuild),
      tog('showCount', T('Pokaż liczbę kanałów w grupach'), '', renderGroups),
      lists.length ? act(T('Zarządzaj grupami'), openGroups) : null,
    ] }),
    pickList: () => ({ title: T('Zarządzaj grupami'), items: sortedLists().map((l) => act(l.name, () => openPage('groups', l.id), shownInfo(l, allGroups(l)))) }),
    groups: (l) => {
      const all = allGroups(l), cs = countriesOf(l);
      return { title: T('Zarządzaj grupami'), items: all.length ? [
        act(T('Pokaż wszystkie'), () => { setShown(l, all, true); renderPanel(); }),
        act(T('Ukryj wszystkie'), () => { setShown(l, all, false); renderPanel(); }, T('Potem włącz tylko to, co oglądasz')),
        { type: 'sw', label: T('Ukrywaj nowe grupy przy aktualizacji'), on: !!l.hideNew, fn: async () => { l.hideNew = !l.hideNew; saveLists(); if (l.hideNew) await noteGroups(l, all); } },
        head(T('Wybierz kraj')),
        ...cs.map((x) => act(x.name, () => openPage('country', [l.id, x.c]), shownInfo(l, x.gs))),
      ] : [{ type: 'info', label: T('Najpierw zaktualizuj tę listę.') }] };
    },
    country: (l, c) => {
      const x = countriesOf(l).find((y) => y.c === c); if (!x) return null;
      const sw = (label, gs, sub) => { const on = gs.some((g) => !isOff(g.kind, l, g.g)); return { type: 'sw', label, sub, on, fn: () => setShown(l, gs, !on) }; };
      const items = [sw(T('Pokazuj wszystko z tej strony'), x.gs, shownInfo(l, x.gs))];
      for (const [k, t] of KINDS) { const gs = x.gs.filter((g) => g.kind === k); if (!gs.length) continue; items.push(head(t)); if (gs.length > 1) items.push(sw(t, gs, T('Wszystkie grupy: {n}', { n: gs.length }))); for (const g of gs) items.push(sw(g.g || T('Bez grupy'), [g], String(g.n))); }
      return { title: x.name, items };
    },
    play: () => ({ title: T('Odtwarzanie'), items: [
      tog('autoNext', T('Włączaj następny odcinek'), T('Pół minuty przed końcem odcinka pokaże się okienko z odliczaniem')),
      opt('buffer', T('Rozmiar bufora'), [['s', T('Mały')], ['m', T('Średni')], ['l', T('Duży')]]),
      opt('aspect', T('Proporcje obrazu'), [['fit', T('Dopasuj')], ['fill', T('Rozciągnij')], ['zoom', T('Powiększ')]], null, () => { P.place(); if (android && A.setOpts) A.setOpts(JSON.stringify(nativeOpts())); }),
      android ? opt('decoder', T('Dekoder wideo'), [['hw', T('Sprzętowy')], ['sw', T('Programowy')]]) : null,
      android ? tog('afr', T('Funkcja Auto frame rate (AFR)'), T('Dopasowanie odświeżania ekranu do filmu')) : null,
      android ? tog('passthrough', T('Przekazywanie dźwięku'), T('Dolby / DTS do amplitunera')) : null,
      android ? tog('tunnel', T('Odtwarzanie tunelowane')) : null,
      android ? tog('external', T('Użyj zewnętrznego odtwarzacza')) : null,
      tog('subs', T('Napisy domyślnie włączone')),
      { type: 'text', key: 'osKey', label: T('Klucz OpenSubtitles'), ph: T('Nie ustawiono') },
      tog('retry', T('Ponawiaj połączenie po błędzie')),
      desktop ? { type: 'info', label: T('Na komputerze dźwięk AC3/E-AC3 (Dolby) może być niedostępny – to ograniczenie silnika przeglądarki.') } : null,
    ] }),
    remote: () => ({ title: T('Pilot'), items: [
      head(T('Odtwarzacz')),
      tog('rcChan', T('Góra/Dół zmienia kanał')),
      tog('rcInvert', T('Odwróć kierunek przełączania kanałów')),
      tog('rcList', T('OK pokazuje listę kanałów')),
      head(T('Opcje przewijania w odtwarzaczu')),
      tog('rcSeek', T('Użyj Lewo/Prawo do przewijania podczas oglądania materiału catch-up')),
      { type: 'info', label: T('Kanał+/Kanał− i cyfry na pilocie działają zawsze. Przytrzymaj OK na kanale lub grupie, aby otworzyć menu.') },
    ] }),
    parent: () => ({ title: T('Kontrola rodzicielska'), items: [
      ...adultItems(),
      { type: 'toggle', key: 'pinOn', label: onoff(S.pinOn), before: async () => S.pin || setPin(), after: () => rebuild() },
      act(S.pin ? T('Zmień PIN') : T('Ustaw PIN'), async () => { await setPin(); renderPanel(); }),
      opt('pinKeep', T('Nie wymagaj PINu po odblokowaniu'), [['always', T('Zawsze wymagaj')], ['session', T('Do zamknięcia aplikacji')]]),
      head(T('Wymagaj PINu dla')),
      tog('pinSettings', T('Ustawienia')),
      tog('pinLists', T('Ustawienia → Listy kanałów')),
      tog('pinEpg', T('Ustawienia → Przewodnik TV')),
      { type: 'info', label: T('Zablokowane grupy: {n}', { n: locked.size }), sub: T('Grupę zablokujesz z jej menu (przytrzymaj OK lub kliknij prawym przyciskiem).') },
    ] }),
    about: () => ({ title: T('O aplikacji'), items: [
      { type: 'info', label: NAME, sub: T('Wersja') + ' ' + VERSION },
      { type: 'info', label: T('Autor'), sub: 'pakersoft.com' },
      { type: 'info', label: T('Licencja'), sub: 'GNU GPL v3' },
      android && A.deviceName ? { type: 'info', label: T('Nazwa urządzenia'), sub: A.deviceName() } : null,
      lastExit(), lastStall(),
      act(T('Strona programu'), () => openUrl('https://jkusa87-art.github.io/'), 'jkusa87-art.github.io'),
      act(T('Kod źródłowy'), () => openUrl('https://github.com/jkusa87-art/IPTV-by-Paker'), 'github.com/jkusa87-art/IPTV-by-Paker'),
      { type: 'info', label: T('Bez konta, bez reklam śledzących i bez statystyk. Program nie zawiera żadnych kanałów – odtwarza listy, które dodasz.') },
    ] }),
  };
  /* Android zapisuje powód nagłego zamknięcia; pokazany w „O aplikacji” pozwala znaleźć przyczynę. */
  function lastExit() { let x = null; try { x = A && A.lastExit ? JSON.parse(A.lastExit()) : null; } catch (e) { /* brak */ } return x && x.at ? { type: 'info', label: T('Ostatnie nagłe zamknięcie'), sub: fmtDT.format(new Date(x.at)) + ' · ' + x.why } : null; }
  function lastStall() { const x = TV ? store.get('stall', null) : null; return x && x.at ? { type: 'info', label: T('Ostatnie zawieszenie'), sub: fmtDT.format(new Date(x.at)) + ' · ' + x.s + ' s · ' + x.why } : null; }
  function listInfo(l) {
    const p = [l.type === 'st' ? 'Stalker' : l.type === 'xt' ? 'Xtream Codes' : l.type === 'file' ? T('Plik M3U') : 'M3U'];
    if (insecureList(l)) p.push('HTTP ⚠');
    if (l.count != null) p.push(T('Kanałów: {n}', { n: l.count }));
    if (l.vod) p.push(T('filmy: {n}', { n: l.vod })); if (l.vodErr) p.push(T('Nie pobrano wszystkich filmów ({e})', { e: l.vodErr }));
    if (l.series) p.push(T('seriale: {n}', { n: l.series })); if (l.serErr) p.push(T('Nie pobrano wszystkich seriali ({e})', { e: l.serErr }));
    if (l.at) p.push(fmtDT.format(new Date(l.at)));
    return p.join(' · ');
  }
  /* karta listy: rodzaj, ważność, liczby i daty na jeden rzut oka */
  function listCard(l) {
    const left = l.exp ? Math.ceil((l.exp - Date.now()) / 86400000) : null, tag = (t, c) => `<em class="${c || ''}">${esc(t)}</em>`, nf = new Intl.NumberFormat(LANG), dt = (t) => fmtDT.format(new Date(t));
    const tags = [tag(l.type === 'xt' ? 'Xtream' : l.type === 'st' ? 'Stalker' : 'M3U')]; if (insecureList(l)) tags.push(tag('HTTP')); if (left != null) tags.push(left <= 0 ? tag(T('Wygasła'), 'bad') : tag(T('Zostało dni: {n}', { n: left }), left <= 7 ? 'bad' : 'ok'));
    const n = []; if (l.count != null) n.push(T('Kanałów: {n}', { n: nf.format(l.count) })); if (l.vod) n.push(T('filmy: {n}', { n: nf.format(l.vod) })); if (l.series) n.push(T('seriale: {n}', { n: nf.format(l.series) })); if (+l.conns) n.push(T('Połączenia: {n}', { n: l.conns }));
    const d = []; if (l.at) d.push(T('Zaktualizowano: {d}', { d: dt(l.at) })); if (l.at && S.listsOnStart && l.on !== false) d.push(T('Następna przy uruchomieniu po: {d}', { d: dt(l.at + 86400000) }));
    const er = [l.err && T('Błąd: {e}', { e: l.err }), l.vodErr && T('Nie pobrano wszystkich filmów ({e})', { e: l.vodErr }), l.serErr && T('Nie pobrano wszystkich seriali ({e})', { e: l.serErr })].filter(Boolean);
    return `<span class="lcard"><b>${esc(l.name)}</b><span class="tags">${tags.join('')}</span>${n.length ? `<small class="nums">${esc(n.join(' · '))}</small>` : ''}${d.length ? `<small>${esc(d.join('\n'))}</small>` : ''}${er.map((x) => `<small class="er">${esc(x)}</small>`).join('')}</span>`;
  }
  function moveList(l, d) { const i = lists.indexOf(l), j = i + d; if (j < 0 || j >= lists.length) return; lists.splice(i, 1); lists.splice(j, 0, l); saveLists(); rebuild(); renderPanel(); }
  function openUrl(u) { if (A && A.openUrl) A.openUrl(u); else if (D && D.openUrl) D.openUrl(u); else if (TV) toast(u.split('?')[0], 8000); /* adres do wpisania w telefonie */ else window.open(u, '_blank', 'noopener'); }
  let pSel = 0;
  async function openSettings() {
    if (S.pinOn && S.pinSettings && !(await askPin())) return;
    pStack = [['root']]; pSel = 0; $('#panel').hidden = false; zone = 'panel'; renderPanel();
  }
  /* Telefon, komputer, przeglądarka: ustawienia programu otwiera też druga zakładka okna pod zębatką. Na telewizorze zębatka jest ukryta. */
  window.PakerProgramSettings = { mount(root, close) { setTimeout(() => { close(); openSettings(); }, 0); } };
  function openPage(id, arg) { if (pStack.length) pStack[pStack.length - 1][2] = pSel; pStack.push([id, arg]); pSel = 0; $('#pBody').scrollTop = 0; renderPanel(); }
  async function openGroups() { if (S.pinOn && S.pinLists && !(await askPin())) return; if (lists.length === 1) openPage('groups', lists[0].id); else openPage('pickList'); }
  function closePanel() { $('#panel').hidden = true; if (epgStale) { epgStale = false; if (S.epgOnLists) updateEpg(true); } if (askLater) setTimeout(askFreeEpg, 900); pStack = []; toRail(); }
  let pItems = [];
  function renderPanel() {
    if ($('#panel').hidden || !pStack.length) return;
    const [id, arg] = pStack[pStack.length - 1];
    let pg = null;
    if (id === 'list') { const l = listById(arg); if (!l) { pStack.pop(); return renderPanel(); } pg = PAGES.list(l); }
    else if (id === 'groups') { const l = listById(arg); pg = l && PAGES.groups(l); } else if (id === 'country') { const l = listById(arg[0]); pg = l && PAGES.country(l, arg[1]); }
    else if (id === 'choice') pg = arg();
    else pg = page(id, arg);
    if (!pg) { pStack.pop(); return renderPanel(); }
    $('#pTitle').textContent = pg.title; $('#pBack').hidden = pStack.length < 2;
    pItems = pg.items.filter(Boolean);
    const sel = (i) => (i === pSel ? ' sel' : '');
    let h = '';
    pItems.forEach((it, i) => {
      const f = it.type !== 'head' && !(it.type === 'info' && !it.fn);
      if (!f && pSel === i) pSel++;
      if (it.type === 'head') h += `<div class="pi head">${esc(it.label)}</div>`;
      else if (it.type === 'info') h += `<div class="pi info${it.cls ? ' ' + it.cls : ''}" data-i="${i}"><span>${esc(it.label)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>`;
      else if (it.type === 'toggle' || it.type === 'toggleObj') { const v = it.type === 'toggle' ? S[it.key] : it.obj[it.key] !== false; h += `<div class="pi f${sel(i)}" data-i="${i}"><span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span><i class="sw${v ? ' on' : ''}"></i></div>`; }
      else if (it.type === 'sw') h += `<div class="pi f${sel(i)}" data-i="${i}" role="switch" aria-checked="${it.on}"><span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span><i class="sw${it.on ? ' on' : ''}"></i></div>`;
      else if (it.type === 'choice') { const o = it.options.find((x) => String(x[0]) === String(S[it.key])); h += `<div class="pi f${sel(i)}" data-i="${i}"><span>${esc(it.label)}<small>${esc(o ? o[1] : S[it.key])}</small></span></div>`; }
      else if (it.type === 'radio') h += `<div class="pi f${sel(i)}" data-i="${i}"><span>${esc(it.label)}</span>${it.on ? IC.check : ''}</div>`;
      else if (it.type === 'text') h += `<div class="pi f${sel(i)}" data-i="${i}"><span>${esc(it.label)}<small>${esc(S[it.key] || it.ph || '')}</small></span></div>`;
      else if (it.type === 'list') { const l = it.l; h += `<div class="pi f lst${sel(i)}" data-i="${i}"><i class="ck${l.on !== false ? ' on' : ''}">${l.on !== false ? IC.check : ''}</i>${listCard(l)}</div>`; }
      else if (it.type === 'src') { const off = S.epgOff.indexOf(it.u) >= 0; h += `<div class="pi f lst${sel(i)}" data-i="${i}"><i class="ck${off ? '' : ' on'}">${off ? '' : IC.check}</i><span class="url">${esc(C.safeSource(it.u))} · ${i+1}${S.epgExtra.indexOf(it.u) >= 0 ? `<small>${T('Dodane ręcznie – przytrzymaj OK, aby usunąć')}</small>` : ''}</span></div>`; }
      else if (it.type === 'lang') h += `<div class="pi f${sel(i)}" data-i="${i}"><span>${T('Język')}<small>${esc(I.NAMES[LANG])}</small></span></div>`;
      else if (it.type === 'theme') { const tp = window.PakerTheme ? window.PakerTheme.get() : 'system'; h += `<div class="pi f${sel(i)}" data-i="${i}"><span>${T('Motyw')}<small>${esc({ system: T('Jak w systemie'), light: T('Jasny'), dark: T('Ciemny') }[tp])}</small></span></div>`; }
      else h += `<div class="pi f${it.cls ? ' ' + it.cls : ''}${sel(i)}" data-i="${i}"><span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.cls === 'busy' ? '<i class="spin"></i>' : ''}</div>`;
    });
    $('#pBody').innerHTML = h;
    const s = $('#pBody .sel'); if (s) s.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  async function panelActivate(i, long) {
    const it = pItems[i]; if (!it) return;
    pSel = i;
    if (it.type === 'toggle') {
      if (it.before && !S[it.key]) { const ok = await it.before(); if (!ok) return renderPanel(); }
      S[it.key] = !S[it.key]; save(); if (it.after) it.after(); renderPanel();
    } else if (it.type === 'toggleObj') { it.obj[it.key] = it.obj[it.key] === false; if (it.after) it.after(); renderPanel(); }
    else if (it.type === 'sw') { await it.fn(); renderPanel(); }
    else if (it.type === 'choice') {
      openPage('choice', () => ({ title: it.label, items: it.options.map((o) => ({ type: 'radio', label: o[1], on: String(o[0]) === String(S[it.key]), fn: () => { S[it.key] = o[0]; save(); pStack.pop(); if (it.after) it.after(); renderPanel(); } })) }));
      pSel = Math.max(0, it.options.findIndex((o) => String(o[0]) === String(S[it.key]))); renderPanel();
    } else if (it.type === 'radio') it.fn();
    else if (it.type === 'text') { const v = await promptDlg(it.label, S[it.key], { ph: it.ph }); if (v != null) { S[it.key] = v.trim(); save(); if (D && D.setUA && it.key === 'ua') D.setUA(S.ua); renderPanel(); } }
    else if (it.type === 'list') { if (long) { it.l.on = it.l.on === false; saveLists(); rebuild(); renderPanel(); } else openPage('list', it.l.id); }
    else if (it.type === 'src') {
      if (long && S.epgExtra.indexOf(it.u) >= 0) { if (await confirmDlg(T('Usunąć to źródło?'), T('Usuń'))) { S.epgExtra = S.epgExtra.filter((x) => x !== it.u); save(); renderPanel(); } return; }
      const k = S.epgOff.indexOf(it.u); if (k >= 0) S.epgOff.splice(k, 1); else S.epgOff.push(it.u); save(); renderPanel();
    } else if (it.type === 'lang') {
      let sys = false; try { const m = localStorage.getItem('paker-lang-mode'); sys = isTv && (m === 'system' || (!m && !store.get('lang', ''))); } catch (e) { /* bez pamięci */ }
      const own = (c, m) => { try { localStorage.setItem('paker-lang-mode', m); } catch (e) { /* bez pamięci */ } setLang(c); };
      const o = (isTv ? [{ type: 'radio', label: T('Jak w systemie'), on: sys, fn: () => own(I.pick('', navigator.languages && navigator.languages.length ? navigator.languages : navigator.language), 'system') }] : [])
        .concat(Object.keys(I.NAMES).map((c) => ({ type: 'radio', label: I.NAMES[c], on: !sys && c === LANG, fn: () => own(c, 'manual') })));
      openPage('choice', () => ({ title: T('Język'), items: o }));
      pSel = Math.max(0, o.findIndex((x) => x.on)); renderPanel();
    } else if (it.type === 'theme') {
      const cur = window.PakerTheme ? window.PakerTheme.get() : 'system';
      const o = [['system', T('Jak w systemie')], ['light', T('Jasny')], ['dark', T('Ciemny')]];
      openPage('choice', () => ({ title: T('Motyw'), items: o.map(([k, t]) => ({ type: 'radio', label: t, on: k === (window.PakerTheme ? window.PakerTheme.get() : cur), fn: () => { if (window.PakerTheme) window.PakerTheme.set(k); pStack.pop(); renderPanel(); } })) }));
      pSel = o.findIndex((x) => x[0] === cur); renderPanel();
    } else if (it.fn) it.fn();
  }
  $('#pBody').addEventListener('click', (e) => { const r = e.target.closest('.pi.f'); if (r) panelActivate(+r.dataset.i); });
  $('#pBody').addEventListener('contextmenu', (e) => { const r = e.target.closest('.pi.f'); if (r) { e.preventDefault(); panelActivate(+r.dataset.i, true); } });
  $('#pClose').onclick = () => closePanel(); $('#pBack').onclick = () => panelBack();
  function panelBack() { pStack.pop(); pSel = pStack.length ? pStack[pStack.length - 1][2] || 0 : 0; if (!pStack.length) closePanel(); else renderPanel(); }
  function setLang(c) { store.set('lang', c); try { localStorage.setItem('paker-lang', c); } catch (e) { /* ignoruj */ } location.reload(); }
  $('#lang').onchange = (e) => setLang(e.target.value);

  /* ---------- kopia danych ---------- */
  async function exportData() {
    if (!(await confirmDlg(T('Kopia może zawierać hasła i tajne adresy list. Zapisz ją w bezpiecznym miejscu.'), T('Zapisz')))) return;
    const files = {};
    for (const l of lists) if (l.type === 'file') { try { files[l.id] = await DB.get('file:' + l.id); } catch (e) { /* brak */ } }
    const data = JSON.stringify({ app: 'iptv-by-paker', v: 1, settings: S, lists, files, favs: [...favs], cats, locked: [...locked], hidden: [...hidden], vhidden: [...vhidden], theme: window.PakerTheme ? window.PakerTheme.get() : 'system' }, null, 1);
    const name = 'IPTV-by-Paker-' + new Date().toISOString().slice(0, 10) + '.json';
    if (A && A.saveText) { A.saveText(name, data); return; }
    if (D && D.saveText) { if (await D.saveText(name, data)) toast(T('Zapisano.')); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = name; a.click();
  }
  function importData() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.app !== 'iptv-by-paker') throw new Error(T('To nie jest plik z kopią danych IPTV by Paker.'));
        if (!(await confirmDlg(T('Wczytać dane z pliku? Obecne listy i ustawienia zostaną zastąpione.'), T('Wczytaj')))) return;
        store.set('settings', Object.assign({}, S, d.settings || {}));
        store.set('lists', d.lists || []); store.set('favs', d.favs || []); store.set('cats', d.cats || []); store.set('locked', d.locked || []); store.set('hidden', d.hidden || []); store.set('vhidden', d.vhidden || []);
        for (const k in d.files || {}) await DB.put('file:' + k, d.files[k]);
        if (d.theme && window.PakerTheme) window.PakerTheme.set(d.theme);
        store.set('needUpdate', true);
        location.reload();
      } catch (e) { toast(T('Nie udało się wczytać pliku: {e}', { e: e.message || e }), 5000); }
    };
    inp.click();
  }

  /* ====================== szukaj ====================== */
  function searchDialog(talk) {
    const d = dialog(`<div class="sbar"><input id="sIn" placeholder="${T('Szukaj')}: ${T('TV na żywo')}, ${T('Filmy')}, ${T('Seriale')}" autocomplete="off" autofocus>${micBtn()}</div><div id="sFil" class="sfil" hidden></div><div id="sRes" class="mlist sres"></div>`, {}); d.classList.add('srch'); micBind($('#sIn', d));
    needVod('movies').then(() => needVod('series')).then(() => { if (!d.hidden && $('#sIn', d) && $('#sIn', d).value && !$('#sRes', d).contains(document.activeElement)) run(); }).catch(() => { /* bez filmów */ });
    let tm = 0, res = [], only = ''; // only: wybrana zakładka wyników
    const KIND = [['', T('Wszystko')], ['movies', T('Filmy')], ['series', T('Seriale')], ['live', T('TV na żywo')], ['prog', T('Programy')]];
    const run = () => {
      if (!$('#sIn', d)) return; // okno zamknięte tuż po wpisaniu tekstu
      const q = C.fold($('#sIn', d).value.trim());
      if (q.length < 2) { $('#sRes', d).innerHTML = ''; $('#sFil', d).hidden = true; res = []; return; }
      /* każda lista osobno, a w niej: filmy, seriale i TV na żywo; najpierw nazwy zaczynające się od szukanego tekstu */
      res = []; const now = Date.now(), en = enabledLists(), out = [], has = (n) => { const f = C.fold(n); return f.indexOf(q) < 0 ? -1 : f.replace(/^[^|]*\|\s*|^[a-z]{2} - /, '').startsWith(q) ? 0 : 1; };
      const mov = vodAll('movies'), ser = vodAll('series'), sum = { '': 0, movies: 0, series: 0, live: 0, prog: 0 }, secs = [];
      const sect = (name, a, max, row) => { if (!a.length) return ''; a.sort((x, y) => x.o - y.o || x.at - y.at); const h = a.slice(0, max).map((x) => { res.push([x.c, x.p || null, x.kind]); return row(x, res.length - 1); }).join(''); return `<h4 class="sh">${esc(name)} <small>${a.length}</small></h4>` + h; };
      const film = (x, i) => `<button class="mi sr" data-a="r${i}"><span class="srp">${vodPoster(x.c)}</span><span><b>${esc(x.c.name)}</b><small>${esc([x.c.y, x.c.group].filter(Boolean).join(' · '))}</small></span></button>`;
      const tvRow = (x, i) => `<button class="mi sr" data-a="r${i}">${logoTag(x.c, 'cl')}<span><b>${esc(x.p ? x.p[2] : x.c.name)}</b>${x.p ? `<small>${esc(x.c.name)} · ${x.p[0] <= now && x.p[1] > now ? '▶ ' : ''}${fmtD.format(new Date(x.p[0]))}, ${hm(x.p[0])}</small>` : ''}</span></button>`;
      for (const l of en) {
        const pick = (all, kind) => { const a = []; for (const x of all) if (x.list === l.id) { const o = has(x.name); if (o >= 0) a.push({ c: x, o, at: -(x.y || 0), kind }); } return a; };
        const live = [], prog = [];
        for (const c of listCh.get(l.id) || []) {
          if (!openCh(c) || !shownCh(c)) continue; const o = has(c.name); if (o >= 0) live.push({ c, o, at: 0 });
          /* minione programy tylko tam, gdzie da się je odtworzyć z archiwum */
          if (prog.length < 100) for (const p of progs(c)) { if (p[1] <= now && (!c.cu || p[1] < now - 86400000)) continue; if (has(p[2]) >= 0) { prog.push({ c, p, o: p[1] > now ? 2 : 3, at: p[0] }); break; } }
        }
        const by = { movies: pick(mov, 'movies'), series: pick(ser, 'series'), live, prog };
        for (const k in by) { sum[k] += by[k].length; sum[''] += by[k].length; } secs.push([l, by]);
      }
      if (only && !sum[only]) only = '';
      for (const [l, by] of secs) {
        const h = KIND.slice(1).map(([k, t]) => (only && only !== k ? '' : sect(t, by[k], only ? 300 : k === 'movies' ? 60 : 40, k === 'movies' || k === 'series' ? film : tvRow))).join('');
        if (h) out.push((en.length > 1 ? `<h3 class="shl">${esc(l.name)}</h3>` : '') + h);
      }
      $('#sFil', d).hidden = !sum['']; $('#sFil', d).innerHTML = KIND.filter(([k]) => !k || sum[k]).map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${k === only}" class="${k === only ? 'on' : ''}">${esc(t)} <b>${sum[k]}</b></button>`).join('');
      $('#sRes', d).innerHTML = out.join('') || (vodState.movies === 'ok' && vodState.series === 'ok' ? `<p class="muted">${T('Nic nie znaleziono.')}</p>` : '<div class="vempty"><i class="spin" style="display:inline-block"></i></div>');
    };
    $('#sIn', d).addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 250); });
    $('#sFil', d).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; only = b.dataset.k; run(); $('#sRes', d).scrollTop = 0; const n = $(`#sFil [data-k="${only}"]`, d); if (n) n.focus(); };
    if (talk === true && $('.mic', d)) $('.mic', d).click();
    $('#sRes', d).addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const [c, p, kind] = res[+b.dataset.a.slice(1)]; closeDialog();
      if (kind) { setView(kind); vodOpen(c); return; }
      setView('live');
      const g = groups.find((x) => !x.head && !x.special && x.chans.indexOf(c) >= 0) || groups.find((x) => x.id === '@all');
      if (g) selectGroup(g.id); selRow = Math.max(0, groupChans.indexOf(c)); zone = 'rows';
      if (p) { tStart = Math.floor(p[0] / 1800000) * 1800000; renderTicks(); cellT = p[0]; zone = 'cells'; scrollToRow(); showInfo(); cellAction(c, p); }
      else { play(c); scrollToRow(); showInfo(); }
    });
  }

  /* ====================== teraz w TV ======================
     Co leci w tej chwili, z podziałem na rodzaje. Rodzaj podaje przewodnik, a gdy milczy – grupa i nazwa kanału. */
  let nowOnly = '';
  function nowDialog() {
    let off = false; const d = dialog(`<h2>${T('Teraz w TV')}</h2><div id="nFil" class="sfil" hidden></div><div id="nRes" class="mlist sres"><div class="vempty"><i class="spin" style="display:inline-block"></i></div></div><div class="dbtns"><button class="btn" data-a="close">${T('Zamknij')}</button></div>`, { close: () => closeDialog() }, () => { off = true; clearInterval(tm); }); d.classList.add('srch', 'nowd');
    const KIND = [['', T('Wszystko')], ['fav', T('Ulubione')], ['m', T('Filmy')], ['e', T('Seriale')], ['s', T('Sport')], ['n', T('Wiadomości')], ['k', T('Dla dzieci')]]; let all = [], res = [];
    const draw = (first) => {
      const now = Date.now(), live = all.filter((x) => x.p[1] > now), sum = { '': live.length }; for (const x of live) { if (x.k) sum[x.k] = (sum[x.k] || 0) + 1; if (x.f) sum.fav = (sum.fav || 0) + 1; }
      if (nowOnly && !sum[nowOnly]) nowOnly = ''; res = live.filter((x) => !nowOnly || (nowOnly === 'fav' ? x.f : x.k === nowOnly)).slice(0, isTv ? 200 : 400);
      const was = document.activeElement && $('#nRes', d).contains(document.activeElement) ? document.activeElement.dataset.c : '';
      $('#nFil', d).hidden = !live.length; $('#nFil', d).innerHTML = KIND.filter(([k]) => !k || sum[k]).map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${k === nowOnly}" class="${k === nowOnly ? 'on' : ''}">${esc(t)} <b>${sum[k]}</b></button>`).join('');
      $('#nRes', d).innerHTML = res.map((x, i) => `<button class="mi sr" data-i="${i}" data-c="${esc(x.c.id)}">${logoTag(x.c, 'cl')}<span><b>${esc(x.p[2])}</b><small>${esc(x.c.name)} · ${hm(x.p[0])} – ${hm(x.p[1])}</small><i class="nbar"><i style="width:${Math.min(100, (now - x.p[0]) / (x.p[1] - x.p[0]) * 100).toFixed(0)}%"></i></i></span></button>`).join('')
        || `<p class="muted">${T('Przewodnik TV nie ma teraz programu dla Twoich kanałów.')}</p>`;
      if (first) setTimeout(() => { const b = !off && $('#nFil .on', d); if (b) b.focus(); }, 40); /* po dialog(), które zaznacza pierwszy przycisk */
      else if (was) { const b = $$('#nRes .mi', d).find((y) => y.dataset.c === was); if (b) b.focus({ preventScroll: true }); }
    };
    (async () => {
      const now = Date.now(), seen = new Map(), out = [], a = wanted().filter(openCh), list = a.filter((c) => favs.has(c.id)).concat(a.filter((c) => !favs.has(c.id))); let n = 0;
      for (const c of list) {
        if (++n % 200 === 0) { await breathe(); if (off) return; }
        const p = progAt(c, now).p; if (!p) continue; const key = epgKey(c) || c.id, k = p[4] || C.chanKind(c), had = seen.get(key); if (had) { if (!had.k) had.k = k; continue; } // ten sam kanał w kilku jakościach pokazujemy raz, a rodzaj zdradza czasem dopiero druga grupa
        const x = { c, p, f: favs.has(c.id), k }; seen.set(key, x); out.push(x);
      }
      if (off) return; all = out; draw(true);
    })();
    const tm = setInterval(() => { if (all.length) draw(); }, 60000);
    $('#nFil', d).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; nowOnly = b.dataset.k; draw(); $('#nRes', d).scrollTop = 0; const x = $('#nFil .on', d); if (x) x.focus(); };
    $('#nRes', d).onclick = (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return; const c = res[+b.dataset.i].c; closeDialog(); setView('live');
      const g = groups.find((x) => !x.head && !x.special && x.chans.indexOf(c) >= 0) || groups.find((x) => x.id === '@all') || groups.find((x) => !x.head && x.chans.indexOf(c) >= 0);
      if (g) selectGroup(g.id); selRow = Math.max(0, groupChans.indexOf(c)); zone = 'rows'; play(c); if (P.cur && !(android && S.external)) goFull(); scrollToRow(); showInfo();
    };
  }

  /* ====================== szybki ekran telewizora ======================
     Strona zostaje właścicielem danych i czynności (odtwarzanie, PIN, menu, ulubione), a program rysuje i chodzi po liście sam.
     natData(rodzaj, json): list – grupy, kanały i wygląd; ep0, ep, ep1 – przewodnik w częściach; state – co wybrane i co gra; place – miejsca na ekranie. */
  const NZONES = ['groups', 'rows', 'cells'];
  const natLook = () => {
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    return { bg: v('--bg'), bg2: v('--bg2'), panel2: v('--panel2'), line: v('--line'), txt: v('--txt'), mut: v('--mut'), acc: v('--acc'), ov: 1 - Math.min(80, Math.max(0, S.alpha)) / 100, cell: v('--cell'), past: v('--past'), fs: { s: .9, m: 1, l: 1.15, xl: 1.3 }[S.font] || 1,
      num: S.showNum, numList: S.numList, logo: S.showLogo, count: S.showCount, lang: LANG, t: { live: T('TV na żywo'), none: T('Brak informacji'), noinfo: T('Brak informacji o programie'), next: T('Następnie'),
        hint: S.epgFree ? '' : T('Ustawienia') + ' → ' + T('Przewodnik TV') + ' → ' + T('Uzupełniaj brakujący przewodnik') } };
  };
  function natList() { clearTimeout(natLT); natLT = setTimeout(() => {
    if (booting) return; const ix = new Map(), ch = []; const of = (c) => { let i = ix.get(c.id); if (i == null) { i = ch.length; ix.set(c.id, i); ch.push([c.id, c.name, S.showLogo ? logosOf(c) : [], (favs.has(c.id) ? 1 : 0) | (c.cu ? 2 : 0) | (isHead(c) ? 4 : 0), c.chno || 0]); } return i; };
    const b2 = /^#(..)(..)(..)$/.exec(getComputedStyle(document.documentElement).getPropertyValue('--bg2').trim()); if (b2) document.documentElement.style.setProperty('--bg2o', `rgba(${b2.slice(1).map((x) => parseInt(x, 16)).join()},${1 - Math.min(80, Math.max(0, S.alpha)) / 100})`);
    const gr = groups.map((g) => { const lock = !g.head && guarded(g.id) && g.id !== okGroup; return [g.id, g.name, g.head ? 1 : lock ? 2 : locked.has(g.id) ? 3 : 0, g.head ? 0 : g.chans.length, g.head || lock ? [] : g.chans.map(of)]; });
    A.natData('list', JSON.stringify({ look: natLook(), gr, ch })); natState(true);
  }, 60); }
  /* przewodnik: tytuły i godziny; opisy strona podaje na życzenie. Kanały z tym samym programem wysyłamy razem. */
  function natEpg() { clearTimeout(natET); natET = setTimeout(async () => {
    const my = ++natER, by = new Map(), base = Math.floor(Date.now() / 86400000) * 1440 - 10080; let n = 0; A.natData('ep0', '{"base":' + base + '}');
    for (const c of wanted()) { const a = progs(c); if (a.length) { if (!by.has(a)) by.set(a, []); by.get(a).push(c.id); } if (++n % 120 === 0) { await breathe(); if (my !== natER) return; } }
    let part = [], k = 0; const send = async () => { A.natData('ep', JSON.stringify(part)); part = []; k = 0; await breathe(); };
    for (const [a, ids] of by) { const f = []; for (const p of a) f.push(Math.floor(p[0] / 60000) - base, Math.floor(p[1] / 60000) - base, p[2]); part.push([ids, f]); k += a.length; if (k > 1500) { await send(); if (my !== natER) return; } }
    if (part.length) await send(); if (my === natER) A.natData('ep1', '{}');
  }, 150); }
  function natState(sel) { if (sel) natSel = true; clearTimeout(natST); natST = setTimeout(natSync, 0); }
  function natSync() {
    if (!NAT || booting) return; clearTimeout(natST); natPlace();
    const c = groupChans[selRow], o = { group: curGroup, play: P.cur && !P.cur.vod ? P.cur.ch.id : '', msg: natMsg };
    if (natSel || !natFocus()) { o.sel = c ? c.id : ''; o.zone = zone === 'rows' || zone === 'cells' ? 'rows' : zone === 'groups' ? 'groups' : ''; if (zone === 'cells') o.time = cellT; if (natSel) natLast = ''; natSel = false; }
    const j = JSON.stringify(o); if (j !== natLast) { natLast = j; A.natData('state', j); }
  }
  const natShown = () => view === 'live' && !fs && !booting && !$('#epg').hidden && !$('#gcol').hidden;
  const natFocus = () => natShown() && NZONES.includes(zone) && $('#panel').hidden && $('#dlg').hidden && $('#splash').hidden;
  function natPlace() {
    if (booting) return; // do tego czasu program pokazuje zapisaną listę
    const d = window.devicePixelRatio || 1, q = (x) => { const b = $(x).getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((v) => Math.round(v * d)); }, on = natShown(), rail = on && !NZONES.includes(zone), h = document.documentElement.classList;
    slim(); h.toggle('natlive', on);
    const m = q('#rail'), j = JSON.stringify(on ? { on, rail, focus: natFocus(), d, w: innerWidth, a: [m[0] + m[2], m[1], Math.round(innerWidth * d) - m[0] - m[2], m[3]] } : { on }); if (j !== natPl) { natPl = j; A.natData('place', j); }
  }
  if (NAT) {
    const w = new MutationObserver(() => natSync()); for (const x of ['#dlg', '#panel', '#splash', '#epg', '#gcol', '#top', '#empty', '#vod']) w.observe($(x), { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(() => natList()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('resize', () => natSync());
  }
  /* czynności z szybkiego ekranu; zwraca opis programu, gdy o niego pyta */
  window.IPTV.nat = (o) => {
    if (booting) return ''; const c = o.c ? chans.get(o.c) : null, g = o.g ? groups.find((x) => x.id === o.g && !x.head) : null;
    if (o.do === 'desc') { const p = c && progAt(c, o.s + 60000).p; return p ? p[3] || '' : ''; }
    if (o.do === 'rail') { natLast = ''; toRail(); return ''; }
    if (o.do === 'more') return '';
    if (o.do === 'lock') { zone = 'groups'; zoneIdx = groups.indexOf(g); openGroup(g, () => { zone = groupChans.length ? 'rows' : 'groups'; selRow = 0; natList(); }); return ''; }
    if (o.do === 'gmenu') { zone = 'groups'; zoneIdx = groups.indexOf(g); groupMenu(g); return ''; }
    if (g && g.id !== curGroup) selectGroup(g.id); natSel = false; if (g && zone !== 'groups' && o.do === 'group') { zone = 'groups'; zoneIdx = groups.indexOf(g); }
    if (o.do === 'group') return ''; const i = c ? (groupChans[o.i] === c ? o.i : groupChans.indexOf(c)) : -1; if (i < 0) return ''; selRow = i; zone = 'rows';
    if (o.do === 'row') askShort(); else if (o.do === 'menu') chanMenu(c); else if (o.do === 'rec') key('rec');
    else if (o.do === 'ok') { if (P.cur && P.cur.ch.id === c.id && !P.cur.arch) goFull(); else play(c); }
    else if (o.do === 'cell') { const p = progAt(c, o.s + 60000).p; zone = 'cells'; cellT = o.s; if (p) cellAction(c, p); else play(c); }
    return '';
  };

  /* ====================== filmy i seriale ====================== */
  const PAGE = isTv ? 48 : 120; // ile plakatów naraz
  const VS = { movies: { cat: '@all', sort: 'def', q: '', idx: 0, lim: PAGE, ci: 0 }, series: { cat: '@all', sort: 'def', q: '', idx: 0, lim: PAGE, ci: 0 } };
  const SORTS = ['def', 'name', 'year', 'rate', 'new'];
  const sortName = (k) => ({ def: T('Domyślnie'), name: T('Nazwa A–Z'), year: T('Rok (najnowsze)'), rate: T('Ocena'), new: T('Ostatnio dodane') }[k]);
  const vodAll = (kind) => { const out = [], all18 = adultOn(); for (const l of enabledLists()) for (const x of (kind === 'movies' ? vodMov : vodSer).get(l.id) || []) if ((all18 || !isAdult(x, true)) && (!vhidden.size || !vhidden.has(kind + '|' + l.id + '|' + (x.group || '')))) out.push(x); return out; };
  const vodCount = () => { let n = 0; for (const l of enabledLists()) for (const [g, k] of groupsOf(view, l)) if (!isOff(view, l, g) && (adultOn() || !C.adultGroup(g))) n += k; return n; };
  const isVodView = () => view === 'movies' || view === 'series';
  const vodLocked = new Set(store.get('vlocked', []));
  let vCats = [], vItems = [], vCont = new Map(), vShown = '', vDone = '', vCatEls = [], vSel = null;
  const vodKeyNow = () => { const st = VS[view]; return [view, st.cat, st.q, st.sort, vodVer].join('|'); };
  function vodCompute() {
    if (vDone && vDone === vodKeyNow()) return; // przeliczamy tylko po zmianie danych, a nie przy każdym ruchu pilota
    const st = VS[view], early = vodState[view] !== 'ok', was = (vCats[st.ci] || {}).id; let all = vodAll(view), total = all.length;
    const cm = new Map();
    if (early) { // lista dopiero się wczytuje: kategorie i liczby bierzemy ze spisu, a plakaty z poprzedniego razu
      total = 0; for (const l of enabledLists()) for (const [g0, n] of groupsOf(view, l)) if (!isOff(view, l, g0) && (adultOn() || !C.adultGroup(g0))) { const g = g0 || T('Bez kategorii'); cm.set(g, (cm.get(g) || 0) + n); total += n; }
      if (!all.length) { const on = new Set(enabledLists().map((l) => l.id)); all = (store.get('vtop-' + view, []) || []).filter((x) => x && on.has(x.list) && !vhidden.has(view + '|' + x.list + '|' + (x.group || '')) && (adultOn() || !isAdult(x, true))); }
    } else for (const x of all) { const g = x.group || T('Bez kategorii'); cm.set(g, (cm.get(g) || 0) + 1); }
    vCont = new Map();
    for (const k in vpos) { const e = vpos[k]; if (e && e.kind === view && e.ref) { const p = vCont.get(e.ref); if (!p || e.at > p.at) vCont.set(e.ref, e); } }
    const cont = all.filter((x) => vCont.has(vref(x)) && !vodLocked.has(x.group || T('Bez kategorii'))).sort((x, y) => vCont.get(vref(y)).at - vCont.get(vref(x)).at);
    vCats = [{ id: '@all', name: T('Wszystkie'), n: total }].concat(cont.length ? [{ id: '@cont', name: T('Kontynuuj oglądanie'), n: cont.length }] : []).concat([...cm.entries()].sort((a, b) => a[0].localeCompare(b[0], LANG)).map(([g, n]) => ({ id: g, name: g, n })));
    if (!vCats.some((c) => c.id === st.cat)) st.cat = '@all';
    if (was) { const i = vCats.findIndex((c) => c.id === was); if (i >= 0) st.ci = i; } // dopisana kategoria nie przesuwa zaznaczenia
    const q = C.fold(st.q);
    let a = (st.cat === '@cont' ? cont : all).filter((x) => (st.cat === '@all' || st.cat === '@cont' || (x.group || T('Bez kategorii')) === st.cat) && (!q || C.fold(x.name).indexOf(q) >= 0));
    if (st.cat === '@all') a = a.filter((x) => !vodLocked.has(x.group || T('Bez kategorii')));
    if (st.cat === '@cont') { /* najpierw ostatnio oglądane */ } else if (st.sort === 'name') a.sort((x, y) => x.name.localeCompare(y.name, LANG));
    else if (st.sort === 'year') a.sort((x, y) => (y.y || 0) - (x.y || 0));
    else if (st.sort === 'rate') a.sort((x, y) => (y.r || 0) - (x.r || 0));
    else if (st.sort === 'new') a.sort((x, y) => (y.t || 0) - (x.t || 0));
    vItems = a; vDone = vodKeyNow();
  }
  function vodPoster(x) {
    if (S.showLogo && x.logo && !badLogo.has(x.logo)) return `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(logoSrc(x.logo, 280))}" data-logo="${esc(x.logo)}" alt="">`;
    return '';
  }
  function vodRender(keepScroll) {
    slim(); const st = VS[view]; vodCompute();
    const here = view === 'movies' ? T('Filmy') : T('Seriale');
    if (setHtml($('#vclist'), (isTv ? `<li class="vhd">${here}</li>` : '') + vCats.map((c, i) => `<li class="gi${c.id === st.cat ? ' cur' : ''}" data-i="${i}">${vodLocked.has(c.id) ? IC.lock : ''}<span class="gn">${esc(c.name)}</span><small>${c.n}</small></li>`).join(''))) vCatEls = $$('#vclist .gi');
    vCatEls.forEach((li, i) => li.classList.toggle('sel', zone === 'vcats' && i === st.ci));
    { const cat = st.cat !== '@all' && vCats.find((c) => c.id === st.cat); const n = st.q || !vCats.length ? vItems.length : (cat || vCats[0]).n; $('#vtitle').innerHTML = isTv ? `<span>${here}</span><small>${esc(cat ? cat.name : T('Wszystkie'))} · ${n}</small>` : `${here} · ${n}`; }
    $('#vsort').textContent = T('Sortuj') + ': ' + sortName(st.sort);
    $('#vq').value = st.q;
    st.idx = Math.max(0, Math.min(st.idx, vItems.length - 1));
    if (st.idx >= st.lim) st.lim = Math.ceil((st.idx + 1) / PAGE) * PAGE;
    const g = $('#vgrid'), key = vDone + '|' + S.showLogo, end = Math.min(st.lim, vItems.length);
    const more = () => (end < vItems.length ? `<div class="vmore muted">…</div>` : '') + (!vItems.length ? vodState[view] === 'ok' ? `<div class="vempty muted">${T('Brak pozycji.')}</div>` : '<div class="vempty"><i class="spin" style="display:inline-block"></i></div>' : '');
    if (vShown !== key || g._n > end) { const top = keepScroll ? g.scrollTop : 0; const h = vItems.slice(0, end).map(vodCard).join('') + more(); if (h !== g._h || !g.firstChild) { g.innerHTML = g._h = h; vSel = null; } g.scrollTop = top; vShown = key; }
    else { if (g._n < end) { g._h = ''; const m = g.querySelector('.vmore'); if (m) m.remove(); g.insertAdjacentHTML('beforeend', vItems.slice(g._n, end).map((x, i) => vodCard(x, g._n + i)).join('') + more()); } if (!keepScroll) g.scrollTop = 0; }
    g._n = end; if (vSel) vSel.classList.remove('sel'); vSel = zone === 'vgrid' && end ? g.children[st.idx] : null; if (vSel) vSel.classList.add('sel');
    const bs = $('#vsort'); bs.classList.toggle('sel', zone === 'vbar' && zoneIdx === 0);
    const bq = $('#vq'); bq.classList.toggle('sel', zone === 'vbar' && zoneIdx === 1);
    const s = zone === 'vgrid' ? vSel : zone === 'vcats' ? vCatEls[st.ci] : null;
    needVod(view);
    if (s) s.scrollIntoView({ block: 'nearest' });
  }
  function vodCard(x, i) { return `<div class="vc" data-i="${i}"><div class="vp"><b class="vn">${esc((x.name || '?').replace(/^\W+/, '').slice(0, 2))}</b>${vodPoster(x)}${x.r ? `<span class="vr">★ ${x.r.toFixed(1)}</span>` : ''}${vProg(x)}</div><div class="vt">${esc(x.name)}</div><div class="vs">${x.y ? x.y : ''}</div></div>`; }
  function vProg(x) {
    const e = vCont.get(vref(x)); if (!e || !(e.d > 0)) return '';
    return `<span class="vprog"><i style="width:${Math.min(100, e.t / e.d * 100).toFixed(1)}%"></i></span>`;
  }
  function vodCols() {
    const cs = $$('#vgrid .vc'); if (!cs.length) return 1;
    const t = cs[0].offsetTop; let n = 0; for (const c of cs) { if (c.offsetTop === t) n++; else break; } return Math.max(1, n);
  }
  function vodOpen(x) {
    if (view === 'movies') {
      const l = listById(x.list);
      const url = x.url || C.xtVodUrl(l, 'movie', x.sid, x.ext);
      const meta = [x.y || '', x.r ? '★ ' + x.r.toFixed(1) : '', x.group || ''].filter(Boolean).join(' · ');
      dialog(`<div class="vdet"><div class="vpost">${vodPoster(x)}</div><div class="vinfo"><h2>${esc(x.name)}</h2><p class="muted" id="vmeta">${esc(meta)}</p><p id="vplot" class="vplot"></p></div></div>
        <div class="dbtns"><button class="btn" data-a="close">${T('Zamknij')}</button><button class="btn pri" data-a="play">${T('Odtwórz')}</button></div>`,
      { close: () => closeDialog(), play: () => vodPlay(x.name, url, '', x.logo, { kind: 'movies', ref: vref(x), y: +x.y || 0, tmdb }) }); let tmdb = 0;
      if (x.sid && l && l.type === 'xt') getJson(C.xtApi(l, 'get_vod_info', '&vod_id=' + x.sid)).then((d) => {
        const i = (d && d.info) || {}; tmdb = parseInt(i.tmdb_id || i.tmdb, 10) || 0; const pl = $('#vplot'); if (!pl) return;
        pl.textContent = i.plot || i.description || '';
        const m = [x.y || (i.releasedate || '').slice(0, 4), x.r ? '★ ' + x.r.toFixed(1) : '', i.genre || x.group, i.duration || ''].filter(Boolean).join(' · ');
        $('#vmeta').textContent = m;
      }).catch(() => { /* brak opisu */ });
      return;
    }
    // serial
    const l = listById(x.list);
    dialog(`<h2>${esc(x.name)}</h2><p class="muted">${T('Pobieram odcinki…')}</p>`, { close: () => closeDialog() });
    const p = x.eps ? Promise.resolve(C.m3uEpisodes(x)) : getJson(C.xtApi(l, 'get_series_info', '&series_id=' + x.sid)).then((d) => Object.assign(C.xtEpisodes(l, d), { tmdb: parseInt(d && d.info && (d.info.tmdb || d.info.tmdb_id), 10) || 0 }));
    p.then((d) => seriesDialog(x, d)).catch((e) => { dialog(`<h2>${esc(x.name)}</h2><p>${esc(errorText(e))}</p><div class="dbtns"><button class="btn pri" data-a="close">${T('Zamknij')}</button></div>`, { close: () => closeDialog() }); });
  }
  function seriesDialog(x, d, si) {
    if (!d.seasons.length) { dialog(`<h2>${esc(x.name)}</h2><p>${T('Brak odcinków.')}</p><div class="dbtns"><button class="btn pri" data-a="close">${T('Zamknij')}</button></div>`, { close: () => closeDialog() }); return; }
    si = si || 0; const se = d.seasons[si];
    const meta = [x.y || (d.year || '').slice(0, 4), x.r ? '★ ' + x.r.toFixed(1) : '', d.genre || x.group].filter(Boolean).join(' · ');
    const acts = { close: () => closeDialog(), season: () => seriesDialog(x, d, (si + 1) % d.seasons.length) };
    se.eps.forEach((e, i) => { acts['e' + i] = () => epPlay(x, d, si, i); });
    dialog(`<div class="vdet"><div class="vpost">${vodPoster(x)}</div><div class="vinfo"><h2>${esc(x.name)}</h2><p class="muted">${esc(meta)}</p><p class="vplot">${esc(d.plot || x.plot || '')}</p></div></div>
      <div class="dbtns" style="justify-content:flex-start">${d.seasons.length > 1 ? `<button class="btn" data-a="season">${T('Sezon {s}', { s: se.n })} ▸</button>` : `<span class="muted">${T('Sezon {s}', { s: se.n })}</span>`}<span class="sp"></span><button class="btn" data-a="close">${T('Zamknij')}</button></div>
      <div class="mlist vep">${se.eps.map((e, i) => `<button class="mi${vpos['v:' + C.hash(e.url)] ? ' resume' : ''}" data-a="e${i}"><b>${e.num || i + 1}</b><span>${esc((e.name || '').replace(C.SE_RE, '').replace(/^[\s\-–:._]+/, '') || T('Odcinek {n}', { n: e.num || i + 1 }))}</span>${epMark(e)}${e.dur ? `<small class="muted">${esc(e.dur)}</small>` : ''}</button>`).join('')}</div>`, acts);
    const b = $('#dlg .vep .mi.resume') || $('#dlg .vep .mi'); if (b) setTimeout(() => { b.focus(); b.scrollIntoView({ block: 'nearest' }); }, 40);
  }
  /* Odcinek i jego następca: kolejny w sezonie, a po ostatnim pierwszy z następnego sezonu. */
  function epSub(d, si, i) { const se = d.seasons[si], e = se.eps[i]; return T('Sezon {s}, odcinek {e}', { s: se.n, e: e.num || i + 1 }) + (e.name ? ' · ' + e.name.replace(C.SE_RE, '').replace(/^[\s\-–:._]+/, '') : ''); }
  function epPlay(x, d, si, i, now) {
    const se = d.seasons[si], e = se.eps[i], ni = i + 1 < se.eps.length ? [si, i + 1] : d.seasons[si + 1] && d.seasons[si + 1].eps.length ? [si + 1, 0] : null;
    vodPlay(x.name, e.url, epSub(d, si, i), x.logo, { kind: 'series', ref: vref(x), tmdb: d.tmdb || 0, s: +se.n || 0, e: +(e.num || i + 1) }, { now, next: ni && { sub: epSub(d, ni[0], ni[1]), go: () => epPlay(x, d, ni[0], ni[1], true) } });
  }
  function epMark(e) { const p = vpos['v:' + C.hash(e.url)]; return p ? `<small class="epres">▶ ${fmtDur(p.t)}</small>` : ''; }
  function vodPlay(title, url, sub, logo, meta, more) {
    const key = 'v:' + C.hash(url), sp = vpos[key];
    const go = (start) => {
      closeDialog();
      P.play({ id: 'vod:' + C.hash(url), name: title, url, logo: logo || '', vodSub: sub || '' }, { vod: true, start, key, meta: Object.assign({ title, sub: sub || '' }, meta || {}) }); if (P.cur && more) P.cur.next = more.next;
      goFull();
    };
    if (more && more.now) { go(sp && sp.t >= 30 ? sp.t : 0); return; } // następny odcinek włącza się bez pytania
    if (sp && sp.t >= 30) {
      dialog(`<h2>${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}<p>${T('Obejrzano {t} z {d}.', { t: fmtDur(sp.t), d: fmtDur(sp.d) })}</p>
        <div class="dbtns"><button class="btn" data-a="start">${T('Od początku')}</button><button class="btn pri" data-a="resume">${T('Wznów od {t}', { t: fmtDur(sp.t) })}</button></div>`,
      { start: () => go(0), resume: () => go(sp.t) });
      return;
    }
    go(0);
  }
  function vodKey(k) {
    const st = VS[view];
    if (zone === 'vcats') {
      if (railHorizontal()) {
        if (k === 'up' || k === 'back') { toRail(); vodRender(true); return true; }
        if (k === 'left' || k === 'right') { st.ci = Math.max(0, Math.min(vCats.length - 1, st.ci + (k === 'left' ? -1 : 1))); vodRender(true); return true; }
        if (k === 'ok' || k === 'down') { vodPickCat(vCats[st.ci], true); return true; }
      }
      if (k === 'up') { st.ci = Math.max(0, st.ci - 1); vodRender(true); return true; }
      if (k === 'down') { st.ci = Math.min(vCats.length - 1, st.ci + 1); vodRender(true); return true; }
      if (k === 'left') { zone = 'rail'; zoneIdx = Math.max(0, $$('#rail .ri').findIndex((b) => b.classList.contains('cur'))); paintFocus(); vodRender(true); return true; }
      if (k === 'ok' || k === 'right') { vodPickCat(vCats[st.ci], k === 'right'); return true; }
      if (k === 'long' || k === 'menu') { vodCatMenu(vCats[st.ci]); return true; }
      return false;
    }
    if (zone === 'vbar') {
      if (k === 'left' && zoneIdx > 0) { zoneIdx = 0; vodRender(true); return true; }
      if (k === 'left') { zone = 'vcats'; vodRender(true); return true; }
      if (k === 'right') { zoneIdx = 1; vodRender(true); return true; }
      if (k === 'down') { zone = 'vgrid'; vodRender(true); return true; }
      if (k === 'up') { if (railHorizontal()) { zone = 'vcats'; vodRender(true); } return true; }
      if (k === 'ok') {
        if (zoneIdx === 0) { st.sort = SORTS[(SORTS.indexOf(st.sort) + 1) % SORTS.length]; st.idx = 0; st.lim = PAGE; vodRender(); }
        else promptDlg(T('Szukaj'), st.q, { ph: T('Tytuł…'), voice: true }).then((v) => { if (v != null) { st.q = v.trim(); st.idx = 0; st.lim = PAGE; vodRender(); } });
        return true;
      }
      return false;
    }
    if (zone === 'vgrid') {
      const cols = vodCols(), n = vItems.length;
      if (!n) { if (k === 'up') { zone = 'vbar'; zoneIdx = 0; vodRender(true); return true; } if (k === 'left') { zone = 'vcats'; vodRender(true); return true; } return k !== 'back'; }
      let i = st.idx;
      if (k === 'left') { if (i % cols === 0) { zone = 'vcats'; vodRender(true); return true; } i--; }
      else if (k === 'right') i = Math.min(n - 1, i + 1);
      else if (k === 'down') { if (i + cols < Math.min(n, st.lim + 0)) i += cols; else if (i + cols < n) { st.lim += PAGE; i += cols; } else i = Math.min(n - 1, i); }
      else if (k === 'up') { if (i < cols) { zone = 'vbar'; zoneIdx = 0; vodRender(true); return true; } i -= cols; }
      else if (k === 'pgdn' || k === 'chdown') i = Math.min(n - 1, i + cols * 3);
      else if (k === 'pgup' || k === 'chup') i = Math.max(0, i - cols * 3);
      else if (k === 'ok') { vodOpen(vItems[i]); return true; }
      else return false;
      st.idx = i; vodRender(true); return true;
    }
    return false;
  }
  async function vodPickCat(c, enter) {
    if (!c) return;
    const st = VS[view];
    if (vodLocked.has(c.id) && !(await askPin())) return;
    st.cat = c.id; st.idx = 0; st.lim = PAGE;
    if (enter) zone = 'vgrid';
    vodRender();
  }
  function vodCatMenu(c) {
    if (!c || c.id === '@all') return;
    if (c.id === '@cont') {
      menu(c.name, [[T('Wyczyść listę „Kontynuuj oglądanie”'), () => {
        for (const k of Object.keys(vpos)) if (vpos[k] && vpos[k].kind === view) delete vpos[k];
        store.set('vpos', vpos); vodVer++; VS[view].cat = '@all'; vodRender();
      }]]);
      return;
    }
    menu(c.name, [[vodLocked.has(c.id) ? T('Odblokuj grupę') : T('Zablokuj grupę (PIN)'), async () => {
      if (!S.pin) { if (!(await setPin())) return; S.pinOn = true; save(); } else if (!(await askPin(true))) return;
      if (vodLocked.has(c.id)) vodLocked.delete(c.id); else vodLocked.add(c.id);
      store.set('vlocked', [...vodLocked]); vodVer++; $('#vclist')._h = ''; vodRender(true);
    }]]);
  }
  $('#vclist').onclick = (e) => { const li = e.target.closest('.gi'); if (!li) return; zone = 'vcats'; VS[view].ci = +li.dataset.i; vodPickCat(vCats[+li.dataset.i]); };
  $('#vclist').addEventListener('contextmenu', (e) => { const li = e.target.closest('.gi'); if (li) { e.preventDefault(); vodCatMenu(vCats[+li.dataset.i]); } });
  $('#vgrid').onclick = (e) => { const c = e.target.closest('.vc'); if (!c) return; zone = 'vgrid'; VS[view].idx = +c.dataset.i; vodRender(true); vodOpen(vItems[+c.dataset.i]); };
  $('#vgrid').addEventListener('scroll', () => { const g = $('#vgrid'), st = VS[view]; if (st && st.lim < vItems.length && g.scrollTop + g.clientHeight > g.scrollHeight - 300) { st.lim += PAGE; vodRender(true); } });
  $('#vsort').onclick = () => { zone = 'vbar'; zoneIdx = 0; vodKey('ok'); };
  $('#vq').onclick = () => { zone = 'vbar'; zoneIdx = 1; vodKey('ok'); };


  /* ====================== serwisy telewizyjne ====================== */
  /* Legalne serwisy z własnym logowaniem; free = serwis sam udostępnia część kanałów bez opłat (sprawdzone w grudniu 2026). */
  const SITES = [
    { id: 'pilot', n: 'Pilot WP', u: 'https://pilot.wp.pl/', free: 1 },
    { id: 'sweet', n: 'SWEET.TV', u: 'https://sweet.tv/pl', free: 1 },
    { id: 'canal', n: 'CANAL+', u: 'https://www.canalplus.com/pl/ogladaj-za-darmo', free: 1 },
    { id: 'tvp', n: 'TVP VOD', u: 'https://vod.tvp.pl/', free: 1 },
    { id: 'player', n: 'Player', u: 'https://player.pl/', free: 1 },
    { id: 'megogo', n: 'MEGOGO', u: 'https://megogo.net/pl', free: 1 },
    { id: 'polsat', n: 'Polsat Box Go', u: 'https://polsatboxgo.pl/' },
    { id: 'gonet', n: 'goNET.TV', u: 'https://www.gonet.tv/' },
    { id: 'playnow', n: 'PLAY NOW', u: 'https://playnow.pl/' },
    { id: 'tvsmart', n: 'TV Smart (Vectra)', u: 'https://tvsmart.pl/' },
  ];
  const siteUrl = (v) => { try { const u = new URL(String(v).trim()); return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password ? u.href : ''; } catch (e) { return ''; } };
  const COOK = [['accept', T('Akceptuj wszystkie')], ['reject', T('Odrzucaj zbędne')], ['ask', T('Pytaj za każdym razem')]];
  const canCook = () => !!((D && D.openSite) || (A && A.openSiteWith));
  /* pytamy raz, przy pierwszym serwisie; potem decyduje ustawienie */
  function askCookies() {
    return new Promise((res) => { const acts = { close: () => { closeDialog(); res(false); } }; COOK.forEach(([v]) => { acts[v] = () => { S.cookies = v; save(); res(true); closeDialog(); }; });
      dialog(`<h2>${T('Okna o plikach cookie')}</h2><p>${T('Serwisy pytają o zgodę na pliki cookie i śledzenie przez partnerów reklamowych. Program może odpowiadać za Ciebie. Zmienisz to w Ustawienia → Ogólne.')}</p><div class="mlist">${COOK.map(([v, l]) => `<button class="mi" data-a="${v}"><span>${esc(l)}</span></button>`).join('')}</div>`, acts, () => res(false)); });
  }
  async function openSite(x) {
    const u = siteUrl(x.u); if (!u) return;
    if (canCook() && !S.cookies && !(await askCookies())) return;
    if (P.cur) { if (fs) exitFull(); P.stop(); renderRows(); } // serwis ma własny dźwięk
    if (A && A.openSiteWith) A.openSiteWith(u, x.n, S.cookies || 'ask'); else if (A && A.openSite) A.openSite(u, x.n); else if (D && D.openSite) D.openSite(u, S.cookies); else window.open(u, '_blank', 'noopener');
  }
  /* „Serwisy TV” to zwykła strona programu, tak jak Filmy: po zamknięciu serwisu od razu można wybrać następny */
  async function openSites() { if (S.pinOn && !(await askPin())) return; setView('sites'); zone = 'sites'; paintFocus(); const f = $('#sites .tvgo'); if (f) f.focus(); }
  function renderSites() {
    const own = store.get('sites', []).filter((x) => x && siteUrl(x.u)), all = SITES.concat(own), d = $('#sites');
    d.innerHTML = `<div id="tvSites"><h2>${T('Serwisy TV')}</h2><p class="muted small">${T('To skróty do oficjalnych stron. Otwierają się w osobnym oknie, a oglądasz tam na swoim koncie danego serwisu.')}</p>${lists.length ? '' : `<div class="tvown"><span>${T('Kanały od Twojego dostawcy grają w programie. Aby je zobaczyć, dodaj listę M3U albo Xtream.')}</span><button type="button" class="btn pri" data-own>${IC.plus} ${T('Dodaj listę')}</button></div>`}
      <div class="tvs">${all.map((x, i) => `<div class="tvsite"><button type="button" class="tvgo" data-s="${i}"><b data-h="${i}">${esc(x.n.slice(0, 1))}</b><span>${esc(x.n)}<small>${x.free ? T('strona serwisu, część kanałów za darmo') : T('strona serwisu')}</small></span></button>${i >= SITES.length ? `<button type="button" class="tvrm" data-r="${i - SITES.length}" aria-label="${T('Usuń')}: ${esc(x.n)}">${IC.x}</button>` : ''}</div>`).join('')}
        <div class="tvsite"><button type="button" class="tvgo" data-s="add"><b>${IC.plus}</b><span>${T('Dodaj serwis')}</span></button></div></div>
      <p class="muted small">${T('Darmowe kanały i ich lista zależą od serwisu i mogą się zmieniać.')}</p></div>`;
    d.onclick = async (e) => {
      if (e.target.closest('[data-own]')) { if (!S.pinOn || !S.pinLists || await askPin()) { $('#rail [data-nav=live]').click(); addListDialog(); } return; }
      const g = e.target.closest('[data-s]'), x = e.target.closest('[data-r]'); zone = 'sites'; paintFocus();
      if (x) { own.splice(+x.dataset.r, 1); store.set('sites', own); renderSites(); return; } if (!g) return;
      if (g.dataset.s === 'add') await addSite(); else await openSite(all[+g.dataset.s]);
      const f = $(`#sites [data-s="${g.dataset.s}"]`); if (f && view === 'sites') { zone = 'sites'; f.focus(); }
    };
    /* oryginalna ikona ze strony serwisu; gdy jej nie ma, zostaje pierwsza litera */
    $$('[data-h]', d).forEach((b) => {
      const x = all[+b.dataset.h], h = new URL(x.u), urls = [new URL('/favicon.ico', h).href].concat(x.id ? ['https://www.google.com/s2/favicons?sz=64&domain=' + h.hostname] : []);
      const im = new Image(); let n = 0; im.alt = ''; im.referrerPolicy = 'no-referrer';
      const next = () => { if (n < urls.length) im.src = urls[n++]; };
      im.onload = () => { if (im.naturalWidth < 16) next(); else { b.textContent = ''; b.appendChild(im); b.classList.add('img'); } }; im.onerror = next; next();
    });
  }
  async function addSite() {
    const n = await promptDlg(T('Nazwa serwisu'), ''); if (!n || !n.trim()) return;
    const v = await promptDlg(T('Adres strony serwisu'), 'https://'); if (v == null) return;
    const u = siteUrl(v); if (!u) { toast(T('Podaj adres strony zaczynający się od https://'), 3000); return; }
    store.set('sites', store.get('sites', []).concat({ n: n.trim().slice(0, 40), u }).slice(-30)); renderSites();
  }
  /* strzałki i pilot: kafelek w bok, rząd w pionie; z lewej krawędzi do menu */
  function sitesKey(k) {
    const f = $$('#sites button').filter((x) => x.offsetParent), a = document.activeElement, i = f.indexOf(a);
    if (k === 'back') { toRail(); return true; } if (!/^(up|down|left|right)$/.test(k)) return k === 'ok' && i >= 0 ? (a.click(), true) : false; if (i < 0) { if (f[0]) f[0].focus(); return true; }
    const o = a.getBoundingClientRect(), cx = o.left + o.width / 2, cy = o.top + o.height / 2; let best = null, low = Infinity;
    for (const x of f) { if (x === a) continue; const q = x.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy, m = { left: -dx, right: dx, up: -dy, down: dy }[k], side = Math.abs(k === 'left' || k === 'right' ? dy : dx); if (m < 8 || ((k === 'left' || k === 'right') && side > o.height)) continue; const c = m + side * 2; if (c < low) { low = c; best = x; } }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); } else if (k === 'left' || (k === 'up' && railHorizontal())) toRail(); return true;
  }

  /* ====================== instrukcja „Jak to działa” ====================== */
  /* Wspólna dla strony i programu (pakersoft.com/pomoc); otwiera się na temacie tego, co jest na ekranie. */
  function howTo() {
    const title = T('Jak to działa');
    if (!navigator.onLine) { toast(T('Do obejrzenia instrukcji potrzebny jest internet.'), 4000); return; }
    const g = !chans.size ? 0 : isVodView() ? 3 : activeNav === 'fav' ? 2 : isTv ? 4 : 1;
    const u = 'https://pakersoft.com/pomoc/?app=iptv&embed=1&g=' + g + '&lang=' + LANG + '&theme=' + (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
    const d = dialog(`<div class="gh"><h2>${title}</h2><button type="button" class="btn" data-a="close" aria-label="${esc(T('Zamknij'))}">${IC.x}</button></div><iframe src="${esc(u)}" title="${esc(title)}"></iframe>`, { close: () => closeDialog() }, () => toRail());
    d.firstChild.classList.add('guide');
    if (isTv) { const f = $('iframe', d); f.onload = () => f.focus(); } // pilot: Lewo/Prawo zmienia krok, Wstecz zamyka
  }

  /* ====================== nawigacja ====================== */
  function setView(v) {
    activeNav = v;
    view = v === 'fav' ? 'live' : v;
    clearTimeout(vodFree); if ((android || TV) && !isVodView()) vodFree = setTimeout(() => { if (!isVodView()) { vodDrop(); $('#vgrid').innerHTML = ''; } }, 600000); // po 10 minutach oglądania telewizji filmy oddają pamięć
    $$('#rail .ri').forEach(b => {
      const current = b.dataset.nav === activeNav;
      b.classList.toggle('cur', current);
      if (current) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
    });
    if (v === 'fav') { const g = groups.find(x => x.id === '@fav'); if (g) selectGroup('@fav'); }
    else if (v === 'live' && curGroup === '@fav') {
      const g = groups.find(x => !x.head && x.id !== '@fav' && !locked.has(x.id));
      if (g) selectGroup(g.id); else selectGroup('@fav');
    }
    renderEmpty();
  }
  const railHorizontal = () => getComputedStyle($('#rail')).flexDirection === 'row';
  const compactGroups = () => getComputedStyle($('#glist')).display === 'flex';
  const activeRailIndex = () => Math.max(0, $$('#rail .ri').findIndex(b => b.dataset.nav === activeNav));
  function toRail() { zone = 'rail'; zoneIdx = activeRailIndex(); paintFocus(); }
  $('#rail').onclick = (e) => { const b = e.target.closest('.ri'); if (b) { zone = 'rail'; zoneIdx = $$('#rail .ri').indexOf(b); railGo(b.dataset.nav); paintFocus(); } };
  function railGo(k) {
    if (k === 'sites') return openSites();
    if (k === 'settings') return openSettings();
    if (k === 'guide') return howTo();
    if (k === 'search') return searchDialog();
    if (k === 'now') return nowDialog();
    setView(k); if (k === 'rec' && recOK) recCmd('state');
    if (!$('#empty').hidden) { zone = 'rail'; zoneIdx = activeRailIndex(); }
    else if (k === 'live' || k === 'fav') { zone = 'groups'; zoneIdx = Math.max(0, groups.findIndex(g => g.id === curGroup)); }
    else if (isVodView() && !$('#vod').hidden) { zone = 'vcats'; VS[view].ci = Math.max(0, vCats.findIndex(c => c.id === VS[view].cat)); vodRender(true); }
  }
  function focusZone(z, i) { zone = z; zoneIdx = i == null ? zoneIdx : i; paintFocus(); }
  /* Telewizor: menu po lewej jest szerokie, gdy się w nim stoi, a dalej zwęża się do ikon i następna kolumna dosuwa się do lewej. W siatce filmów znikają też kategorie. */
  function slim() {
    if (!isTv) return; const h = document.documentElement.classList; if (zone === 'rail') h.remove('slim'); else if (/^(groups|rows|cells|vcats|vgrid|vbar|sites)$/.test(zone)) h.add('slim');
    if (zone === 'vgrid' || zone === 'vbar') h.add('vwide'); else if (zone !== 'panel') h.remove('vwide');
  }
  /* W menu: filmy i seriale zaczynają się wczytywać, zanim ktoś je otworzy. */
  let preT = 0; function preload() { clearTimeout(preT); if (zone === 'rail') preT = setTimeout(() => { if (zone !== 'rail' || document.hidden || booting) return; const n = ($$('#rail .ri')[zoneIdx] || { dataset: {} }).dataset.nav, a = n === 'series' ? ['series', 'movies'] : ['movies', 'series']; needVod(a[0]).then(() => needVod(a[1])).catch(() => { /* wczytają się po wejściu */ }); }, 350); }
  function paintFocus() {
    slim(); preload();
    const rail = $$('#rail .ri');
    rail.forEach((b, i) => b.classList.toggle('sel', zone === 'rail' && i === zoneIdx));
    if (rail.includes(document.activeElement)) {
      if (zone === 'rail' && rail[zoneIdx] && document.activeElement !== rail[zoneIdx]) rail[zoneIdx].focus({preventScroll:true});
      else if (zone !== 'rail') document.activeElement.blur();
    }
    if (zone !== 'empty' && document.activeElement?.closest('#empty')) document.activeElement.blur();
    $$('#glist .gi').forEach((li) => li.classList.toggle('sel', zone === 'groups' && +li.dataset.i === zoneIdx));
    const s = zone === 'groups' ? $('#glist .gi.sel') : zone === 'rail' ? $('#rail .ri.sel') : null;
    if (s) s.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    renderRows(); showInfo(); if (NAT) natState(true);
  }
  const navGroups = () => groups.map((g, i) => (g.head ? -1 : i)).filter((i) => i >= 0);
  let stepT = 0;
  function stepGroup(d) {
    const ids = navGroups(); let k = ids.indexOf(zoneIdx);
    if (k < 0) k = 0; else k += d;
    if (k < 0) return paintFocus();
    zoneIdx = ids[Math.min(ids.length - 1, k)]; paintFocus();
    clearTimeout(stepT); stepT = setTimeout(() => { const g = zone === 'groups' && groups[zoneIdx]; if (g && !g.head && g.id !== curGroup && !locked.has(g.id)) selectGroup(g.id); }, 140); // kanały grupy od razu, bez OK; zablokowana czeka na PIN
  }

  /* Wyniki w dwóch kolumnach (telewizor): góra i dół zostają w swojej kolumnie, lewo i prawo ją zmieniają. Nad pierwszym rzędem są zakładki, pod ostatnim przyciski okna. */
  const inGrid = (x) => !!x && !!x.closest('.sres') && getComputedStyle(x.closest('.sres')).display === 'grid';
  function gridStep(k) {
    const cur = document.activeElement, c = cur.getBoundingClientRect(), box = cur.closest('.sres'); let best = null, top = 0, side = 0;
    for (const x of box.querySelectorAll('button')) {
      if (x === cur) continue; const r = x.getBoundingClientRect(), same = Math.abs(r.top - c.top) < c.height / 2;
      if (k === 'left' || k === 'right') { if (same && (k === 'left' ? r.left < c.left : r.left > c.left)) return x; continue; }
      const gap = k === 'down' ? r.top - c.top : c.top - r.top; if (same || gap <= 0) continue; const s = Math.abs(r.left - c.left);
      if (!best || gap < top - 8 || (gap < top + 8 && s < side)) { best = x; top = gap; side = s; }
    }
    if (best || k === 'left' || k === 'right') return best;
    return k === 'up' ? $('#dlg .sfil:not([hidden]) .on') || $('#dlg input') : $('#dlg .dbtns button');
  }
  let lastBack = 0, longOk = false;
  function key(k, e) {
    // zwraca true, gdy klawisz obsłużono
    if (!$('#splash').hidden) return splashKey(k);
    if (k === 'search') { if (fs) exitFull(); if (!$('#panel').hidden) closePanel(); searchDialog(true); return true; } // przycisk lupy na pilocie
    if (!$('#dlg').hidden) {
      if (k === 'back') { closeDialog(); return true; }
      if (k === 'up' || k === 'down') {
        const f = $$('#dlg button:not([hidden]), #dlg input, #dlg select').filter((x) => x.offsetParent && (!x.closest('.sfil') || x.classList.contains('on') && !(document.activeElement && document.activeElement.closest('.sfil')) || x === document.activeElement)); // zakładki wyników to jeden wiersz
        let i = f.indexOf(document.activeElement);
        if (document.activeElement && document.activeElement.tagName === 'SELECT' && !isTv) return false;
        if (inGrid(document.activeElement)) { const x = gridStep(k); if (x) { x.focus(); return true; } }
        const grid = document.activeElement && document.activeElement.closest('.tvs'); // kafelki: góra i dół przechodzą między rzędami
        const step = grid ? Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length) : 1;
        i = Math.max(0, Math.min(f.length - 1, i + (k === 'down' ? step : -step)));
        if (f[i]) f[i].focus(); return true;
      }
      if ((k === 'left' || k === 'right') && document.activeElement && document.activeElement.tagName === 'BUTTON') {
        const f = $$('#dlg button').filter((x) => x.offsetParent);
        if (inGrid(document.activeElement)) { const x = gridStep(k); if (x) x.focus(); return true; }
        const i = f.indexOf(document.activeElement); const j = Math.max(0, Math.min(f.length - 1, i + (k === 'right' ? 1 : -1))); if (f[j]) f[j].focus(); return true;
      }
      return false;
    }
    if (k === 'rec' || k === 'recstop') { // czerwony ● i ■ na pilocie
      const c = P.cur && !P.cur.vod && !P.cur.arch && (fs || view !== 'live') ? P.cur.ch : view === 'live' ? groupChans[selRow] : null; if (!recOK || !$('#panel').hidden) return true;
      if (k === 'recstop') { const x = recOf(P.cur && P.cur.ch) || recOf(c); if (x) recCmd('stop', { id: x.id }); return true; }
      if (c && recOf(c)) menu(T('Nagrywanie') + ': ' + c.name, [[T('Zatrzymaj nagrywanie'), () => recDialog(c)], [T('Zamknij'), () => {}]]); else if (c && !isHead(c)) recDialog(c); return true;
    }
    if (k === 'tracks') { if (fs) tracksDialog(); return true; }
    if (fs) return fsKey(k);
    if ((zone === 'vcats' || zone === 'vgrid' || zone === 'vbar') && isVodView() && !$('#vod').hidden && $('#panel').hidden) { if (vodKey(k)) return true; }
    if (zone === 'sites' && view === 'sites' && $('#panel').hidden) return sitesKey(k);
    if (zone === 'panel' && !$('#panel').hidden) {
      const f = pItems.map((it, i) => (it.type === 'head' || (it.type === 'info' && !it.fn) ? -1 : i)).filter((i) => i >= 0);
      let j = f.indexOf(pSel);
      if (k === 'up') { pSel = f[Math.max(0, j - 1)]; renderPanel(); return true; }
      if (k === 'down') { pSel = f[Math.min(f.length - 1, j + 1)]; renderPanel(); return true; }
      if (k === 'ok') { panelActivate(pSel); return true; }
      if (k === 'long') { panelActivate(pSel, true); return true; }
      if (k === 'back' || k === 'left') { panelBack(); return true; }
      return true;
    }
    if (bigOn() && $('#panel').hidden) { // duży obraz: Esc wraca do programu TV, strzałki zmieniają kanał
      if (k === 'back') { setBig(false); return true; }
      if (zone === 'rows' || zone === 'cells') { if (k === 'up' || k === 'down') { zap(k === 'up' ? -1 : 1); return true; } if (k === 'ok') { goFull(); return true; } }
    }
    if (k === 'back') {
      if (zone === 'empty') { toRail(); return true; }
      if (zone === 'cells') { zone = 'rows'; renderRows(); showInfo(); return true; }
      if (zone !== 'rail') { zone = 'rail'; zoneIdx = Math.max(0, $$('#rail .ri').findIndex((b) => b.classList.contains('cur'))); paintFocus(); return true; }
      if (android || TV) {
        if (S.confirmExit && Date.now() - lastBack > 2500) { lastBack = Date.now(); toast(T('Naciśnij Wstecz ponownie, aby wyjść.'), 2500); return true; }
        (A || TV).exit(); return true;
      }
      return true;
    }
    if (k === 'menu' || k === 'long') {
      if (zone === 'rows' || zone === 'cells') { chanMenu(groupChans[selRow]); return true; }
      if (zone === 'groups') { groupMenu(groups[zoneIdx]); return true; }
      return true;
    }
    if (k === 'chup' || k === 'chdown') { if (P.cur) { zap(k === 'chup' ? -1 : 1); goFull(); } return true; }
    if (zone === 'rail') {
      const n = $$('#rail .ri').length;
      const horizontal = railHorizontal();
      if (k === (horizontal ? 'left' : 'up')) { zoneIdx = Math.max(0, zoneIdx - 1); paintFocus(); return true; }
      if (k === (horizontal ? 'right' : 'down')) { zoneIdx = Math.min(n - 1, zoneIdx + 1); paintFocus(); return true; }
      if (k === 'ok') { railGo($$('#rail .ri')[zoneIdx].dataset.nav); paintFocus(); return true; }
      if (k === (horizontal ? 'down' : 'right') && view === 'sites') { zone = 'sites'; paintFocus(); const f = $('#sites .tvgo'); if (f) f.focus(); return true; }
      if (k === (horizontal ? 'down' : 'right')) { if (isVodView() && !$('#vod').hidden) { zone = 'vcats'; VS[view].ci = Math.max(0, vCats.findIndex((c) => c.id === VS[view].cat)); paintFocus(); vodRender(true); } else if (view === 'live' && !$('#gcol').hidden) { zone = 'groups'; zoneIdx = groups.findIndex((g) => g.id === curGroup); paintFocus(); } else if (!$('#empty').hidden) { const b = $('#empty button'); if (b) { zone = 'empty'; b.focus(); paintFocus(); } } return true; }
      return true;
    }
    if (zone === 'empty') {
      if (k === 'ok') { const b = $('#empty button'); if (b) b.click(); return true; }
      if (view === 'rec' && (k === 'up' || k === 'down' || k === 'right')) { const l = $$('#empty button'), i = l.indexOf(document.activeElement), n = k === 'up' ? i - 1 : i + 1; if (n < 0) { if (railHorizontal()) toRail(); return true; } if (l[n]) { l[n].focus(); l[n].scrollIntoView({ block: 'nearest' }); } return true; }
      if (k === 'left' || k === 'up' || k === 'back') { toRail(); return true; }
      return true;
    }
    if (zone === 'groups') {
      const horizontal = compactGroups();
      if (k === (horizontal ? 'left' : 'up')) { stepGroup(-1); return true; }
      if (k === (horizontal ? 'right' : 'down')) { stepGroup(1); return true; }
      if (k === 'ok' || k === (horizontal ? 'down' : 'right')) { const g = groups[zoneIdx]; openGroup(g, () => { if ($('#epg').hidden || !groupChans.length) { zone = 'groups'; zoneIdx = groups.indexOf(g); paintFocus(); return; } zone = 'rows'; selRow = 0; renderRows(); showInfo(); }); return true; }
      if (k === (horizontal ? 'up' : 'left')) { toRail(); return true; }
      return true;
    }
    if (zone === 'rows' || zone === 'cells') {
      if (!groupChans.length) { if (k === 'left' && $('#gcol').hidden) toRail(); else if (k === 'left') { zone = 'groups'; zoneIdx = groups.findIndex((g) => g.id === curGroup); paintFocus(); } return true; }
      if (zone === 'rows' && compactGroups() && k === 'up' && selRow === 0) { zone = 'groups'; zoneIdx = Math.max(0, groups.findIndex(g => g.id === curGroup)); paintFocus(); return true; }
      if (k === 'up' || k === 'down' || k === 'pgup' || k === 'pgdn') {
        const d = { up: -1, down: 1, pgup: -8, pgdn: 8 }[k];
        selRow = Math.max(0, Math.min(groupChans.length - 1, selRow + d)); scrollToRow(); showInfo(); return true;
      }
      if (zone === 'rows') {
        if (k === 'left') { zone = 'groups'; zoneIdx = groups.findIndex((g) => g.id === curGroup); paintFocus(); return true; }
        if (k === 'right') { zone = 'cells'; cellT = Math.max(Date.now(), tStart); renderRows(); showInfo(); return true; }
        if (k === 'ok') { const c = groupChans[selRow]; if (P.cur && P.cur.ch.id === c.id && !P.cur.arch) goFull(); else play(c); return true; }
      } else {
        const c = groupChans[selRow]; const hit = progAt(c, cellT);
        if (k === 'left' || k === 'right') {
          const a = hit.a;
          if (!a.length) { cellT += (k === 'right' ? 1 : -1) * 1800000; }
          else if (k === 'right') { const nx = hit.p ? a[hit.i + 1] : a[hit.i]; cellT = nx ? nx[0] : cellT + 1800000; }
          else { const pv = hit.p ? a[hit.i - 1] : a[hit.i - 1]; if (pv) cellT = Math.max(pv[0], cellT - 6 * 3600000); else { zone = 'rows'; } }
          if (cellT < tStart) { tStart = Math.floor(cellT / 1800000) * 1800000; renderTicks(); }
          if (cellT >= tStart + SPAN) { tStart = Math.floor(cellT / 1800000) * 1800000 - 1800000; renderTicks(); }
          if (zone === 'cells' && hit.p && k === 'left' && cellT < tStart) zone = 'rows';
          renderRows(); showInfo(); return true;
        }
        if (k === 'ok') { if (hit.p) cellAction(c, hit.p); else play(c); return true; }
      }
      return true;
    }
    return false;
  }
  function fsKey(k) {
    if (nxOn() && nxKey(k)) return true;
    const L = $('#fsList');
    if (!L.hidden) {
      if (k === 'up' || k === 'down') { fsSel = Math.max(0, Math.min(groupChans.length - 1, fsSel + (k === 'up' ? -1 : 1))); fsListRender(); return true; }
      if (k === 'ok') { play(groupChans[fsSel]); selRow = fsSel; fsListRender(); return true; }
      if (k === 'back' || k === 'left' || k === 'right') { L.hidden = true; return true; }
      return true;
    }
    if (k === 'back') { osdSel = ''; if (scr) { clearTimeout(scrT); scr = null; osdShow(); return true; } if (!$('#osd').hidden) { $('#osd').hidden = true; return true; } exitFull(); return true; }
    if (P.cur && P.cur.vod) {
      if (scr && k === 'ok') { scrubGo(); return true; } if (osdKey(k)) return true;
      if (k === 'left' || k === 'right') { scrub(k === 'left' ? -1 : 1); return true; }
      if (k === 'pgup' || k === 'chup') { P.seek(-60); osdShow(); return true; }
      if (k === 'pgdn' || k === 'chdown') { P.seek(60); osdShow(); return true; }
      if (k === 'ok' || k === 'pause') { P.pause(); osdShow(8000); return true; }
      if (k === 'menu' || k === 'long') { tracksDialog(); return true; }
      if (k === 'up' || k === 'down' || k === 'info') { osdShow(8000); return true; }
      return true;
    }
    if (k === 'up' || k === 'down') { osdSel = ''; if (S.rcChan) zap(k === 'up' ? -1 : 1); else osdShow(); return true; }
    if (k === 'chup' || k === 'chdown') { zap(k === 'chup' ? -1 : 1); return true; }
    if (k === 'left' || k === 'right') { if (P.cur && P.cur.arch && S.rcSeek && P.pos().d > 0 && isTv) scrub(k === 'left' ? -1 : 1); else if (P.cur && P.cur.arch && S.rcSeek) { P.seek(k === 'left' ? -30 : 30); osdShow(); } else { const l = recOK && P.cur && !P.cur.arch ? ['rec', 'tracks'] : ['tracks'], i = $('#osd').hidden ? -1 : l.indexOf(osdSel); osdSel = i < 0 ? l[0] : l[Math.max(0, Math.min(l.length - 1, i + (k === 'right' ? 1 : -1)))]; osdShow(8000); } return true; }
    if (k === 'ok' && osdSel && !$('#osd').hidden) { const r = osdSel === 'rec'; osdSel = ''; osdUpdate(); if (r) recDialog(P.cur.ch); else tracksDialog(); return true; }
    osdSel = '';
    if ((k === 'menu' || k === 'long') && recOK && P.cur && !P.cur.arch) { const c = P.cur.ch; menu(c.name, [[recOf(c) ? T('Zatrzymaj nagrywanie') : '● ' + T('Nagraj'), () => recDialog(c)], [T('Dźwięk i napisy'), tracksDialog]]); return true; }
    if (k === 'ok') { if (S.rcList && groupChans.length) { if (NAT) exitFull(); else fsListShow(); } else osdShow(); return true; }
    if (k === 'menu' || k === 'long') { tracksDialog(); return true; }
    if (k === 'info') { osdShow(8000); return true; }
    if (k === 'pause') { P.pause(); osdShow(); return true; }
    return true;
  }
  /* Numery w każdej grupie od 1; nagłówki w rodzaju „##### SPORT #####” nie zajmują numeru. Numery dostawcy włącza ustawienie. */
  const isHead = (c) => /^\W*[#*=]{2,}/.test(c.name || '');
  let numArr = [], numFor = null;
  function numsOf() { if (numFor !== groupChans || numArr.length !== groupChans.length) { let n = 0; numArr = groupChans.map((c) => (isHead(c) ? 0 : ++n)); numFor = groupChans; } return numArr; }
  function chNum(c, i) { if (S.numList && c.chno) return c.chno; return i >= 0 && groupChans[i] === c ? numsOf()[i] || '' : ''; }
  /* wpisywanie numeru kanału cyframi */
  let digits = '', digT = 0;
  function digit(n) {
    digits += n; clearTimeout(digT);
    toast(digits, 0);
    digT = setTimeout(() => {
      const num = +digits; digits = ''; toast('', 1);
      const all = groups.find((g) => g.id === '@all') ? groups.find((g) => g.id === '@all').chans : [...chans.values()].filter(openCh);
      let c = S.numList ? all.find((x) => x.chno === num) || groupChans[num - 1] : groupChans[numsOf().indexOf(num)];
      if (c) { if (groupChans.indexOf(c) < 0) { const g = groups.find((x) => !x.head && !x.special && x.chans.indexOf(c) >= 0); if (g) selectGroup(g.id); } selRow = groupChans.indexOf(c); play(c); if (fs) osdShow(); else scrollToRow(); }
    }, 1500);
  }
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', ' ': 'ok', Escape: 'back', BrowserBack: 'back', Backspace: 'back', PageUp: 'pgup', PageDown: 'pgdn', ContextMenu: 'menu', MediaPlayPause: 'pause', ChannelUp: 'chup', ChannelDown: 'chdown', F11: 'f11', Info: 'info' };
  let okDown = 0, holdT = 0;
  document.addEventListener('keydown', (e) => {
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || (t.tagName === 'SELECT' && !isTv));
    let k = KEYS[e.key];
    if (typing && k !== 'back' && !(k === 'up' || k === 'down')) return;
    if (typing && k === 'back' && e.key === 'Backspace') return;
    if (k === 'ok' && e.repeat && longOk) { e.preventDefault(); return; } // przytrzymane OK otworzyło okno: nie naciska od razu jego przycisku
    if (k === 'ok' && t && (t.tagName === 'BUTTON' || t.tagName === 'A') && (!fs || !$('#dlg').hidden)) return; // natywny Enter/Space dla rzeczywistego fokusu
    if (/^[0-9]$/.test(e.key) && !typing && $('#dlg').hidden) { digit(e.key); e.preventDefault(); return; }
    if (k === 'f11') { if (fs) exitFull(); else goFull(); e.preventDefault(); return; }
    if (!k) return;
    if (k === 'ok') { if (e.repeat) { if (!longOk) { longOk = true; key('long', e); } e.preventDefault(); return; } okDown = Date.now(); longOk = false; e.preventDefault(); clearTimeout(holdT); if (isTv) holdT = setTimeout(() => { if (okDown && !longOk) { longOk = true; key('long', e); } }, 550); return; } // nie każdy pilot powtarza przytrzymany klawisz
    if (key(k, e)) e.preventDefault();
  });
  document.addEventListener('keyup', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && okDown) {
      clearTimeout(holdT);
      const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
      const wasLong = longOk; okDown = 0; longOk = false;
      if (typing || wasLong) return;
      if (!$('#dlg').hidden && t && t.tagName === 'BUTTON') return;
      if (t && t.tagName === 'BUTTON' && t.closest('#empty')) { t.click(); return; }
      key('ok', e); e.preventDefault();
    }
  });
  /* ---------- pad od konsoli ----------
     Komputer, przeglądarka oraz Samsung i LG; na Androidzie pada obsługuje sam system. Krzyżak i gałka = strzałki, A = OK, B = Wstecz, X = pauza, Y albo Start = menu, LB i RB = kanał. */
  if (!android && navigator.getGamepads) {
    const MAP = { 0: 'Enter', 1: 'Escape', 2: 'MediaPlayPause', 3: 'ContextMenu', 4: 'ChannelDown', 5: 'ChannelUp', 9: 'ContextMenu', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
    let on = false, held = new Map(), real = 0; document.addEventListener('keydown', (e) => { if (e.isTrusted) real = Date.now(); }, true);
    const send = (type, name, repeat) => { if (Date.now() - real < 150) return; (document.activeElement || document.body).dispatchEvent(new KeyboardEvent(type, { key: name, repeat: !!repeat, bubbles: true, cancelable: true })); }; // gdy urządzenie samo zamienia pada na klawisze, nie robimy tego drugi raz
    const press = (name) => { const t = document.activeElement; if (name === 'Enter' && t && /^(BUTTON|A)$/.test(t.tagName) && (!fs || !$('#dlg').hidden)) { if (Date.now() - real >= 150) t.click(); return 'click'; } send('keydown', name); return 'key'; };
    const loop = () => {
      const pads = Array.from(navigator.getGamepads()).filter(Boolean); if (!pads.length) { on = false; held.clear(); return; } const now = Date.now(), down = new Set();
      if (!document.hidden && document.hasFocus()) for (const p of pads) { p.buttons.forEach((b, i) => { if (MAP[i] && b.pressed) down.add(MAP[i]); }); const x = p.axes[0] || 0, y = p.axes[1] || 0; if (Math.abs(y) > 0.55 && Math.abs(y) >= Math.abs(x)) down.add(y < 0 ? 'ArrowUp' : 'ArrowDown'); else if (Math.abs(x) > 0.55) down.add(x < 0 ? 'ArrowLeft' : 'ArrowRight'); }
      for (const [k, h] of held) if (!down.has(k)) { held.delete(k); if (h.how === 'key') send('keyup', k); }
      for (const k of down) { const h = held.get(k); if (!h) held.set(k, { how: press(k), next: now + (k === 'Enter' ? 550 : 420) }); else if (now >= h.next && h.how === 'key' && /^(Arrow|Enter)/.test(k)) { h.next = k === 'Enter' ? Infinity : now + 130; send('keydown', k, true); } }
      setTimeout(loop, 40);
    };
    const begin = () => { if (!on) { on = true; loop(); } }; window.addEventListener('gamepadconnected', begin); if (Array.from(navigator.getGamepads()).some(Boolean)) begin();
  }
  /* OK z pilota na urządzeniu, które podaje się za telefon albo tablet: pytamy raz, czy to telewizor */
  window.IPTV.askTv = async () => { if (await confirmDlg(T('Oglądasz na telewizorze? Program dopasuje wtedy układ do pilota i dużego ekranu.'), T('Tak, to telewizor'))) A.setDevice('tv'); };
  // klawisze przekazane z Androida (Wstecz, Kanał+/-, Menu, Info, Pauza)
  window.IPTV.key = (k) => { key(k); if (NAT) natSync(); return 'ok'; };
  document.addEventListener('focusin', (e) => {
    const b = e.target.closest('#rail .ri'); if (b) { zone = 'rail'; zoneIdx = $$('#rail .ri').indexOf(b); paintFocus(); }
    else if (e.target.closest('#empty button')) { zone = 'empty'; paintFocus(); }
  });
  document.addEventListener('mousedown', (e) => {
    if (e.target.closest('#rail')) zone = 'rail';
    else if (e.target.closest('#gcol')) zone = 'groups';
    else if (e.target.closest('#rows')) zone = 'rows';
    else if (e.target.closest('#panel')) zone = 'panel';
  });
  document.addEventListener('click', e => {
    const ad = e.target.closest('#paker-ad');
    if (!ad || (!android && !desktop)) return;
    try {
      const u = new URL(ad.href);
      if (u.protocol === 'https:' && ['pakersoft.com','jkusa87-art.github.io'].includes(u.hostname)) {
        e.preventDefault(); e.stopImmediatePropagation(); openUrl(u.href);
      }
    } catch (_) {}
  }, true);
  $('#hlogo').onclick = () => { if (!$('#panel').hidden) closePanel(); };
  document.addEventListener('click', (e) => { if (!$('#panel').hidden && !e.target.closest('#panel') && !e.target.closest('#dlg') && !e.target.closest('#rail')) closePanel(); }, true);

  /* ====================== pierwsze uruchomienie (Android) ====================== */
  let splashSel = 0;
  function splash() {
    const s = $('#splash'); s.hidden = false;
    s.innerHTML = `<img class="anim big" src="icon-anim.webp" alt=""><h1>${esc(NAME)}</h1>`;
    setTimeout(() => {
      const codes = Object.keys(I.NAMES); splashSel = codes.indexOf(LANG);
      s.innerHTML = `<img class="anim" src="icon-anim.webp" alt=""><h2>${T('Wybierz język')}</h2><div class="langs">${codes.map((c, i) => `<button class="lb${i === splashSel ? ' sel' : ''}" data-c="${c}">${I.NAMES[c]}</button>`).join('')}</div>`;
      s.onclick = (e) => { const b = e.target.closest('.lb'); if (b) finishSplash(b.dataset.c); };
    }, 1600);
  }
  function splashKey(k) {
    const b = $$('#splash .lb'); if (!b.length) return true;
    const cols = isTv ? 4 : 2;
    if (k === 'left') splashSel--; else if (k === 'right') splashSel++; else if (k === 'up') splashSel -= cols; else if (k === 'down') splashSel += cols;
    else if (k === 'ok') { finishSplash(b[splashSel].dataset.c); return true; }
    splashSel = Math.max(0, Math.min(b.length - 1, splashSel));
    b.forEach((x, i) => x.classList.toggle('sel', i === splashSel)); b[splashSel].scrollIntoView({ block: 'nearest' });
    return true;
  }
  function finishSplash(c) { store.set('welcomed', true); if (c !== LANG) setLang(c); else { $('#splash').hidden = true; } }

  /* ====================== nowa wersja ======================
     Raz na uruchomienie pytamy GitHuba o najnowsze wydanie. „Pomiń” dotyczy tylko tej jednej wersji. Okna nie pokazujemy na filmie ani na innym oknie. */
  const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  async function checkUpdate() {
    if (!android && !desktop) return; let v = '';
    try { const r = await fetch('https://api.github.com/repos/jkusa87-art/IPTV-by-Paker/releases/latest', { cache: 'no-store', credentials: 'omit' }); if (r.ok) v = String((await r.json()).tag_name || '').replace(/^v/, ''); } catch (e) { /* bez internetu */ }
    if (!/^\d+\.\d+\.\d+$/.test(v) || !newer(v, VERSION) || store.get('skipV', '') === v) return;
    const t = setInterval(() => {
      if (fs || !$('#dlg').hidden || !$('#panel').hidden || !$('#splash').hidden) return; clearInterval(t);
      dialog(`<h2>${T('Znaleziono nową wersję')}</h2><p>${T('Dostępna jest wersja {v}, a masz {m}.', { v: esc(v), m: esc(VERSION) })}</p><div class="dbtns"><button class="btn" data-a="skip">${T('Pomiń')}</button><button class="btn pri" data-a="upd" autofocus>${T('Aktualizuj')}</button></div>`,
        { skip: () => { store.set('skipV', v); closeDialog(); }, upd: () => { closeDialog(); getUpdate(); } });
    }, 1000);
  }
  function getUpdate() { // Android: Menedżer aplikacji Paker, a gdy go nie ma – plik z wydania
    if (A && A.openManager && A.openManager()) return;
    const os = D && D.platform ? D.platform() : '', file = android ? 'IPTV-Android.apk' : os === 'linux' ? 'IPTV-Linux.AppImage' : os === 'darwin' ? 'IPTV-macOS-AppleSilicon.dmg' : 'IPTV-Windows.exe';
    openUrl('https://github.com/jkusa87-art/IPTV-by-Paker/releases/latest/download/' + file);
  }

  /* ====================== start ====================== */
  (async function start() {
    if (android && !store.get('welcomed', false)) splash();
    if (D && D.setUA) D.setUA(S.ua);
    const safe = /[?&]safe\b/.test(location.search); // okno padło i otwieramy je na nowo: bez automatycznego odtwarzania
    setView('live'); setTimeout(checkUpdate, 5000);
    /* ostatni kanał gra od razu, zanim wczyta się cała lista */
    wantCh = (A && A.startChannel && A.startChannel()) || wantCh;
    const last = S.lastOnStart && !safe && (!wantCh || wantCh === store.get('last', '')) ? store.get('lastCh', null) : null, quick = last && last.id === store.get('last', '') && enabledLists().some((l) => l.id === last.list) && openCh(last) ? last : null;
    if (quick) { if (A && A.playing && A.playing() === quick.id) P.adopt(quick); else P.play(quick); startView(); await new Promise((ok) => setTimeout(ok, 50)); }
    else if (A && A.playing && A.playing()) { A.stop(); if (last && !openCh(last) && A.remember) A.remember(''); }
    await loadStored(); booting = false; if (recOK) recCmd('state', { texts: { name: T('Nagrywanie'), rec: T('Nagrywanie'), wait: T('Nagrania') + ': ' + T('Zaplanowane') } });
    rebuild(); if (NAT) { natEpg(); A.natData('ready', '{}'); }
    if (quick && P.cur && P.cur.ch === quick) { const c = chans.get(quick.id); if (c) { P.cur.ch = c; const i = groupChans.indexOf(c); if (i >= 0) selRow = i; renderRows(); } else if (chans.size) { P.stop(); exitFull(); } }
    zone = chans.size && !$('#epg').hidden ? 'rows' : 'rail'; zoneIdx = activeRailIndex(); paintFocus();
    const guide = loadEpg().catch(() => { /* brak */ }); loadVodMeta();
    const tapped = wantCh; wantCh = ''; if (tapped) { if (!quick || tapped !== quick.id || !P.cur) openChannel(tapped); } else if (S.lastOnStart && !safe && !quick) { const c = chans.get(store.get('last', '')); if (c && openCh(c)) { const i = groupChans.indexOf(c); if (i >= 0) selRow = i; play(c); startView(); } }
    if (MOUSE && P.cur && !fs) { P.place(); scrollToRow(); showInfo(); }
    if (android && chans.size) await new Promise((ok) => setTimeout(ok, 6000)); // najpierw obraz i menu, potem pobieranie
    const stale = lists.some((l) => l.on !== false && (!l.at || Date.now() - l.at > 86400000 || (l.type === 'xt' && !l.vod && l.vodv !== 2)));
    if (store.get('needUpdate', false) || ((S.listsOnStart || lists.some((l) => l.on !== false && l.type === 'xt' && !l.vod && l.vodv !== 2)) && stale)) { store.set('needUpdate', false); await updateLists(null, true); }
    /* przewodnik sięga kilka dni naprzód, więc nie pobieramy go przy każdym włączeniu */
    const age = Date.now() - (epgMeta.at || 0); if (epgMeta.v !== EPGV || age > S.epgEvery * 3600000 || (S.epgOnStart && age > (epgMeta.status === 'ok' ? 12 : 1) * 3600000)) updateEpg(true); else guide.then(askFreeEpg);
    setInterval(() => { if (Date.now() - (epgMeta.at || 0) > S.epgEvery * 3600000) updateEpg(true); }, 3600000);
  })();
})();


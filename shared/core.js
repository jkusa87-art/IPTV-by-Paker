/* IPTV by Paker – rdzeń bez interfejsu: listy M3U, Xtream Codes, przewodnik XMLTV, catch-up.
   GPL-3.0, (C) 2026 PakerSoft (pakersoft.com). Działa w przeglądarce i w Node (testy). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerIPTV = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- pomocnicze ---------- */
  function hash(s) { // FNV-1a 32 bit, krótki stały identyfikator
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }
  const SE_RE = /\bS(\d{1,2})\s*E(\d{1,3})\b/i;
  const VOD_RE = /\/(movie|movies|series|vod)\/|\.(mp4|mkv|avi|mov|wmv|m4v)(\?|$)/i;
  function attrs(s) {
    const o = Object.create(null); const re = /([\w-]+)\s*=\s*"([^"]*)"|([\w-]+)\s*=\s*'([^']*)'|([\w-]+)\s*=\s*([^\s"',]+)/g; let m;
    while ((m = re.exec(s))) o[(m[1] || m[3] || m[5]).toLowerCase()] = m[2] != null ? m[2] : m[4] != null ? m[4] : m[6];
    return o;
  }
  function splitExtinf(line) { // przecinek poza cudzysłowem oddziela atrybuty od nazwy
    let q = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === ',') return [line.slice(0, i), line.slice(i + 1)];
    }
    return [line, ''];
  }
  const MAX_LIST = 64 * 1024 * 1024, MAX_M3U = 1024 * 1024 * 1024, MAX_FILE = 128 * 1024 * 1024, MAX_LINE = 2 * 1024 * 1024, MAX_EPG = 1536 * 1024 * 1024, MAX_XML_RECORD = 2 * 1024 * 1024;
  function normUrl(u) {
    u = String(u || '').trim();
    if (u && !/^[a-z][\w+.-]*:\/\//i.test(u)) u = 'https://' + u;
    return u.replace(/\/+$/, '');
  }
  function httpUrl(u) {
    try { const x = new URL(u); return ['http:', 'https:'].includes(x.protocol) ? x : null; } catch { return null; }
  }
  /* Adres wpisany bez początku: z własnym portem to u dostawców zwykle http, bez portu https. */
  function fixUrl(u) {
    u = String(u || '').replace(/\s+/g, ''); if (!u || /^[a-z][a-z0-9+.-]*:\/\//i.test(u) || !/^[^\/?#@:]+\.[^\/?#@:]+(:\d+)?([\/?#]|$)/.test(u)) return u;
    const m = /^[^\/?#]+:(\d+)/.exec(u); return (m && !/^(443|8443)$/.test(m[1]) ? 'http://' : 'https://') + u;
  }
  function safeSource(u) { const x = httpUrl(u); return x ? x.origin : '—'; }
  // Komunikat nigdy nie zawiera adresu z query, ścieżki Xtream ani danych logowania.
  function networkError(e) {
    const m = /^(HTTP [1-5]\d{2})$/.exec(String(e && e.message || e));
    return m ? m[1] : e && e.code === 'LIMIT' ? 'LIMIT' : 'NETWORK';
  }
  function limitError() { const e = new Error('Data size limit exceeded'); e.code = 'LIMIT'; return e; }
  async function textStream(body, onText, max = MAX_LIST) {
    if (!body) return;
    const rd = body.getReader();
    let received = 0, decoded = 0, reader;
    try {
      const prefix = [];
      while (received < 2) {
        const first = await rd.read();
        if (first.done) break;
        received += first.value.byteLength;
        if (received > max) throw limitError();
        prefix.push(first.value);
      }
      if (!received) return;
      const head = new Uint8Array(received);
      let offset = 0; for (const part of prefix) { head.set(part, offset); offset += part.length; }
      let src = new ReadableStream({
        start(c) { c.enqueue(head); },
        async pull(c) {
          const x = await rd.read();
          if (x.done) { c.close(); return; }
          received += x.value.byteLength;
          if (received > max) { c.error(limitError()); return; }
          c.enqueue(x.value);
        },
        cancel() { return rd.cancel(); }
      });
      if (head[0] === 0x1f && head[1] === 0x8b) src = src.pipeThrough(new DecompressionStream('gzip'));
      reader = src.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const x = await reader.read();
        if (x.done) break;
        decoded += x.value.byteLength;
        if (decoded > max) throw limitError();
        const t = decoder.decode(x.value, { stream: true });
        if (t) onText(t);
      }
      const tail = decoder.decode(); if (tail) onText(tail);
    } finally {
      if (reader) { try { await reader.cancel(); } catch {} reader.releaseLock(); }
      try { await rd.cancel(); } catch {} rd.releaseLock();
    }
  }

  /* Tablica JSON czytana na bieżąco, pozycja po pozycji: lista filmów u dużych dostawców ma ponad 100 MB, więc nie trzymamy jej całej w pamięci.
     Pojedyncza uszkodzona pozycja jest pomijana. onItem dostaje obiekt; wynik: { n, ok } – ok = false, gdy odpowiedź urwała się w połowie albo nie jest tablicą. */
  const MAX_ITEMS = 1024 * 1024 * 1024;
  async function jsonItems(body, onItem) {
    let buf = '', pos = 0, depth = 0, start = -1, str = false, esc = false, open = false, closed = false, other = false, n = 0;
    await textStream(body, (t) => {
      if (closed || other) return;
      buf += t;
      for (; pos < buf.length; pos++) {
        const c = buf.charCodeAt(pos);
        if (str) { if (esc) esc = false; else if (c === 92) esc = true; else if (c === 34) str = false; continue; }
        if (c === 34) { str = true; if (!open) { other = true; return; } continue; }
        if (!open) { if (c === 91) open = true; else if (c > 32 && c !== 0xFEFF) { other = true; return; } continue; }
        if (c === 123 || c === 91) { if (depth++ === 0) start = c === 123 ? pos : -1; } else if (c === 125 || c === 93) {
          if (depth === 0) { closed = true; break; }
          if (--depth === 0 && start >= 0) { let o = null; try { o = JSON.parse(buf.slice(start, pos + 1)); } catch (e) { /* uszkodzona pozycja */ } start = -1; if (o) { n++; onItem(o); } }
        }
      }
      if (start < 0) { buf = ''; pos = 0; } else { buf = buf.slice(start); pos -= start; start = 0; if (buf.length > MAX_XML_RECORD) throw limitError(); }
    }, MAX_ITEMS);
    return { n, ok: closed };
  }

  /* ---------- M3U ---------- */
  /* Lista M3U czytana na bieżąco, wiersz po wierszu: z filmami i serialami miewa kilkaset MB, więc nie trzymamy jej całej w pamięci.
     onMovie odbiera filmy od razu; bez niego trafiają do out.movies. */
  const own = (x) => JSON.parse(JSON.stringify(x)); // wycięty tekst trzymałby w pamięci cały pobrany kawałek
  function M3uParser(listId, onMovie) {
    const out = { channels: [], vod: 0, epg: [], groups: [], movies: [], series: [] };
    const sermap = new Map();
    const gset = new Set();
    let cur = null, grp = '', opts = {}, n = 0;
    function take(raw) {
      const line = raw.trim();
      if (!line) return;
      if (/^#EXTM3U/i.test(line)) {
        const a = attrs(line);
        for (const k of ['url-tvg', 'x-tvg-url', 'tvg-url']) if (a[k]) a[k].split(',').forEach((u) => { u = u.trim(); if (u && out.epg.indexOf(u) < 0) out.epg.push(u); });
        if (a.catchup) out.catchup = a.catchup;
        return;
      }
      if (/^#EXTINF/i.test(line)) {
        const [a, name] = splitExtinf(line.replace(/^#EXTINF:\s*/i, ''));
        const at = attrs(a);
        cur = { name: (name || at['tvg-name'] || '').trim(), tvgId: at['tvg-id'] || '', tvgName: at['tvg-name'] || '', logo: at['tvg-logo'] || at.logo || '',
          group: at['group-title'] || '', chno: at['tvg-chno'] || at['channel-number'] || '', catchup: at.catchup || at['catchup-type'] || '',
          catchupDays: +(at['catchup-days'] || at.timeshift || 0) || 0, catchupSrc: at['catchup-source'] || '', shift: +(at['tvg-shift'] || 0) || 0 };
        if (/^(1|true)$/i.test(at['tvg-rec'] || '') && !cur.catchup) { cur.catchup = 'default'; cur.catchupDays = cur.catchupDays || +at['tvg-rec'] || 1; }
        return;
      }
      if (/^#EXTGRP:/i.test(line)) { grp = line.slice(8).trim(); return; }
      if (/^#EXTVLCOPT:/i.test(line)) { const m = /http-user-agent=(.*)$/i.exec(line); if (m) opts.ua = m[1].trim(); const r = /http-referrer=(.*)$/i.exec(line); if (r) opts.ref = r[1].trim(); return; }
      if (line[0] === '#') return;
      // adres strumienia
      const c = cur || { name: line, tvgId: '', tvgName: '', logo: '', group: '', chno: '', catchup: '', catchupDays: 0, catchupSrc: '', shift: 0 };
      if (!c.group) c.group = grp;
      let url = line, ua = opts.ua || '';
      const pipe = url.indexOf('|'); // kodi: url|User-Agent=...
      if (pipe > 0) { const q = url.slice(pipe + 1); url = url.slice(0, pipe); const m = /User-Agent=([^&]+)/i.exec(q); if (m) { try { ua = decodeURIComponent(m[1]); } catch { /* błędny opcjonalny nagłówek */ } } }
      if (VOD_RE.test(url) || SE_RE.test(c.name)) {
        const g = c.group || grp || '';
        const m = SE_RE.exec(c.name);
        if (m || /\/series\//i.test(url)) {
          const mm = m || /(\d+)\D+(\d+)\s*$/.exec(c.name);
          const title = (m ? c.name.slice(0, m.index) : c.name).replace(/[\s\-–:_.|]+$/, '').trim() || c.name;
          const key = fold(title);
          let sr = sermap.get(key);
          if (!sr) { sr = own({ id: listId + ':s' + hash(key), list: listId, name: title, logo: c.logo, group: g, eps: [] }); sermap.set(own(key), sr); out.series.push(sr); }
          if (!sr.logo && c.logo) sr.logo = c.logo;
          sr.eps.push(own([mm ? +(m ? m[1] : mm[1]) : 1, mm ? +(m ? m[2] : mm[2]) : sr.eps.length + 1, c.name, url]));
        } else {
          const y = /[(\[](19|20)\d\d[)\]]/.exec(c.name);
          const mv = { id: listId + ':m' + hash(url), list: listId, name: c.name || url, url, logo: c.logo, group: g, y: y ? +y[0].slice(1, 5) : 0 };
          out.vod++; if (onMovie) onMovie(mv); else out.movies.push(mv);
        }
        cur = null; grp = ''; opts = {}; return;
      }
      n++;
      const ch = { id: listId + ':' + hash(url), list: listId, n, name: c.name || ('#' + n), url, group: c.group || '', logo: c.logo, tvg: c.tvgId || c.tvgName || '', tvgName: c.tvgName || c.name, chno: +c.chno || 0 };
      if (ua) ch.ua = ua;
      if (c.catchup || out.catchup) { ch.cu = c.catchup || out.catchup; ch.cud = c.catchupDays || 1; if (c.catchupSrc) ch.cus = c.catchupSrc; }
      if (c.shift) ch.shift = c.shift;
      out.channels.push(own(ch));
      if (ch.group && !gset.has(ch.group)) { const g = own(ch.group); gset.add(g); out.groups.push(g); }
      cur = null; grp = ''; opts = {};
    }
    let buf = '', first = true;
    return {
      push(t) {
        if (first && t) { first = false; t = t.replace(/^\uFEFF/, ''); }
        buf += t; let at = 0;
        for (let i; (i = buf.indexOf('\n', at)) >= 0; at = i + 1) take(buf.slice(at, i));
        if (at) buf = buf.slice(at);
        if (buf.length > MAX_LINE) throw limitError();
      },
      end() { take(buf); buf = ''; return out; }
    };
  }
  function parseM3U(text, listId) {
    const p = M3uParser(listId); text = String(text);
    for (let i = 0; i < text.length; i += 1048576) p.push(text.slice(i, i + 1048576));
    return p.end();
  }
  /* Adres get.php zawiera dane Xtream Codes: przez nie tę samą listę można pobrać w częściach, gdy serwer nie wydaje całego pliku. */
  function xtFromUrl(u) {
    const x = httpUrl(u), m = x && /^(.*)\/get\.php$/i.exec(x.pathname); if (!m || x.username || x.password) return null;
    const user = x.searchParams.get('username'), pass = x.searchParams.get('password'); if (!user || !pass) return null;
    return { type: 'xt', server: x.origin + m[1], user, pass, fmt: /^(hls|m3u8)$/i.test(x.searchParams.get('output') || '') ? 'hls' : 'ts' };
  }


  /* ---------- Xtream Codes ---------- */
  function xtApi(l, action, extra) {
    return normUrl(l.server) + '/player_api.php?username=' + encodeURIComponent(l.user) + '&password=' + encodeURIComponent(l.pass) + (action ? '&action=' + action : '') + (extra || '');
  }
  function xtEpgUrl(l) { return normUrl(l.server) + '/xmltv.php?username=' + encodeURIComponent(l.user) + '&password=' + encodeURIComponent(l.pass); }
  function xtBuild(l, info, cats, streams) {
    const base = (info && info.server_info && info.server_info.url) ? null : null; // adres zostaje taki, jaki podał użytkownik
    void base;
    const srv = normUrl(l.server);
    const cmap = Object.create(null); const groups = [];
    for (const c of cats || []) { cmap[c.category_id] = c.category_name; groups.push(c.category_name); }
    const ext = l.fmt === 'hls' ? 'm3u8' : 'ts';
    const out = { channels: [], vod: 0, epg: [xtEpgUrl(l)], groups };
    let n = 0;
    for (const s of streams || []) {
      n++;
      const url = srv + '/live/' + encodeURIComponent(l.user) + '/' + encodeURIComponent(l.pass) + '/' + s.stream_id + '.' + ext;
      const ch = { id: l.id + ':' + s.stream_id, list: l.id, n, name: String(s.name || '').trim() || ('#' + n), url, group: cmap[s.category_id] || '', logo: s.stream_icon || '',
        tvg: s.epg_channel_id || '', tvgName: s.name || '', chno: +s.num || 0, sid: s.stream_id };
      if (+s.is_adult === 1) ch.xx = 1;
      if (+s.tv_archive) { ch.cu = 'xc'; ch.cud = +s.tv_archive_duration || 1; }
      out.channels.push(ch);
    }
    return out;
  }


  /* ---------- Xtream: filmy i seriale ---------- */
  function xtVodUrl(l, kind, id, ext) { return normUrl(l.server) + '/' + kind + '/' + encodeURIComponent(l.user) + '/' + encodeURIComponent(l.pass) + '/' + id + '.' + (ext || 'mp4'); }
  const catMap = (cats) => { const cm = Object.create(null); for (const c of Array.isArray(cats) ? cats : []) cm[c.category_id] = c.category_name; return cm; };
  function xtMovies(l, cats, streams, cm = catMap(cats)) {
    const out = [];
    for (const s of streams || []) {
      const y = /(19|20)\d\d/.exec(s.year || s.releasedate || '') || /[(\[]((19|20)\d\d)[)\]]/.exec(s.name || '');
      out.push({ id: l.id + ':m' + s.stream_id, list: l.id, name: String(s.name || '').trim() || ('#' + s.stream_id), logo: s.stream_icon || '', group: cm[s.category_id] || '', y: y ? +(y[1] && y[1].length === 4 ? y[1] : y[0]) : 0,
        r: +s.rating_5based ? Math.round(+s.rating_5based * 20) / 10 : (+s.rating || 0), t: +s.added || 0, sid: s.stream_id, ext: s.container_extension || 'mp4' }); if (+s.is_adult === 1) out[out.length - 1].xx = 1;
    }
    return out;
  }
  function xtSeriesList(l, cats, list, cm = catMap(cats)) {
    const out = [];
    for (const s of list || []) {
      const y = /(19|20)\d\d/.exec(s.releaseDate || s.release_date || s.year || '');
      out.push({ id: l.id + ':s' + s.series_id, list: l.id, name: String(s.name || '').trim() || ('#' + s.series_id), logo: s.cover || '', group: cm[s.category_id] || '', y: y ? +y[0] : 0,
        r: +s.rating_5based ? Math.round(+s.rating_5based * 20) / 10 : (+s.rating || 0), t: +s.last_modified || 0, sid: s.series_id, plot: s.plot || '' });
    }
    return out;
  }
  /* odpowiedź get_series_info -> sezony z odcinkami */
  function xtEpisodes(l, info) {
    const seasons = Object.create(null);
    const e = info && info.episodes;
    const arr = Array.isArray(e) ? e.map((x, i) => (Array.isArray(x) ? x : [x])) : Object.keys(e || {}).map((k) => e[k]);
    arr.forEach((list) => { for (const x of list || []) {
      const n = +x.season || 1;
      (seasons[n] || (seasons[n] = [])).push({ num: +x.episode_num || 0, name: x.title || '', url: xtVodUrl(l, 'series', x.id, x.container_extension), plot: (x.info && x.info.plot) || '', dur: (x.info && x.info.duration) || '' });
    } });
    const out = Object.keys(seasons).map(Number).sort((a, b) => a - b).map((n) => ({ n, eps: seasons[n].sort((a, b) => a.num - b.num) }));
    const i = (info && info.info) || {};
    return { seasons: out, plot: i.plot || '', cast: i.cast || '', genre: i.genre || '', year: i.releaseDate || i.release_date || '' };
  }
  /* odcinki z listy M3U -> sezony */
  function m3uEpisodes(sr) {
    const seasons = Object.create(null);
    for (const [s, n, name, url] of sr.eps) (seasons[s] || (seasons[s] = [])).push({ num: n, name, url, plot: '', dur: '' });
    return { seasons: Object.keys(seasons).map(Number).sort((a, b) => a - b).map((k) => ({ n: k, eps: seasons[k].sort((a, b) => a.num - b.num) })), plot: '', cast: '', genre: '', year: '' };
  }

  /* ---------- catch-up (archiwum) ---------- */
  const pad = (x) => String(x).padStart(2, '0');
  function catchupUrl(ch, start, stop, list) {
    // start/stop w ms (UTC). Zwraca adres archiwum albo '' gdy kanał go nie ma.
    if (!ch.cu) return '';
    const dur = Math.max(1, Math.round((stop - start) / 60000));
    const d = new Date(start);
    if (ch.cu === 'xc' && list) {
      const loc = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ':' + pad(d.getHours()) + '-' + pad(d.getMinutes());
      return normUrl(list.server) + '/timeshift/' + encodeURIComponent(list.user) + '/' + encodeURIComponent(list.pass) + '/' + dur + '/' + loc + '/' + ch.sid + '.ts';
    }
    const s = Math.floor(start / 1000), e = Math.floor(stop / 1000), now = Math.floor(Date.now() / 1000);
    const vars = { utc: s, start: s, end: e, utcend: e, lutc: now, now, timestamp: now, duration: dur * 60, offset: now - s,
      Y: d.getUTCFullYear(), m: pad(d.getUTCMonth() + 1), d: pad(d.getUTCDate()), H: pad(d.getUTCHours()), M: pad(d.getUTCMinutes()), S: pad(d.getUTCSeconds()) };
    const fill = (tpl) => tpl.replace(/\$\{(\w+)\}|\{(\w+)(?::[^}]*)?\}/g, (m, a, b) => { const k = a || b; return k in vars ? String(vars[k]) : m; });
    if (ch.cus) {
      const src = fill(ch.cus);
      return /^[a-z]+:\/\//i.test(src) ? src : ch.url + src;
    }
    if (ch.cu === 'append') return ch.url + (ch.url.indexOf('?') >= 0 ? '&' : '?') + 'utc=' + s + '&lutc=' + now;
    if (ch.cu === 'shift' || ch.cu === 'default' || ch.cu === 'timeshift') return ch.url + (ch.url.indexOf('?') >= 0 ? '&' : '?') + 'utc=' + s + '&lutc=' + now;
    if (ch.cu === 'flussonic' || ch.cu === 'fs') {
      return ch.url.replace(/\/(index|video|mono)(-[^/]*)?\.(m3u8|ts)(\?.*)?$/i, (m, kind, x, ext, q) => '/' + (kind === 'index' ? 'index' : kind) + '-' + s + '-' + (dur * 60) + '.' + ext + (q || ''))
        .replace(/\/mpegts(\?.*)?$/i, (m, q) => '/timeshift_abs-' + s + '.ts' + (q || ''));
    }
    return '';
  }

  /* ---------- XMLTV (strumieniowo, bez DOM) ---------- */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function unesc(s) {
    return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] != null ? ENT[e] : m));
  }
  function xmltvTime(s) {
    const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*([+-]\d{4}|Z)?/.exec(String(s || '').trim());
    if (!m) return 0;
    let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    if (m[7] && m[7] !== 'Z') { const sg = m[7][0] === '-' ? -1 : 1; t -= sg * ((+m[7].slice(1, 3)) * 60 + (+m[7].slice(3, 5))) * 60000; }
    return t;
  }
  const TAGS = Object.create(null);
  function tag(body, name) {
    const re = TAGS[name] || (TAGS[name] = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i')); const m = re.exec(body);
    return m ? unesc(m[1]).trim() : '';
  }
  /* Rodzaj programu albo kanału do ekranu „Teraz w TV”: m film, e serial, s sport, n wiadomości, k dla dzieci, '' nie wiadomo. Kolejność ma znaczenie: „serial animowany dla dzieci” to dzieci, a „film sportowy” to film. */
  const KIND_RE = [
    ['k', /(^|[^a-z])(?:dzieci|dziec|dla dzieci|bajk|kresk|kids?|children|cartoons?|kinder|enfants?|jeunesse|infantil|ninos|bambini|ragazzi|criancas|kinderen|jeugd|deti|detsk|dets?ki|cocuk|junior|baby)|дет(?:ск|и)|дит[яи]ч|мульт|少儿|儿童/],
    ['e', /(^|[^a-z])(?:serial|serien|series?\b(?! [ab]\b)|telenowel|telenovel|sitcom|soap|seifenoper|feuilleton|dizi|episod)|сериал|серіал|电视剧/],
    ['m', /(^|[^a-z])(?:film|movies?\b|kino|cinema|cine\b|spielfilm|pelicula|filme|sinema|box office|vod\b)|фильм|фільм|кино|кіно|电影/],
    ['s', /(^|[^a-z])(?:sport|pilka nozna|pilkarsk|football|fussball|soccer|futbol|calcio|eurosport|tennis|tenis|boks\b|boxing|mma\b|ufc\b|nba\b|nfl\b|nhl\b|formula 1|zuzel|deportes|deportivo|desporto|mecz)|спорт|体育/],
    ['n', /(^|[^a-z])(?:wiadomosc|informacyjn|informacje|serwis informac|news|nachrichten|actualites|journal|noticias|noticiario|notizie|telegiornale|nieuws|zpravy|zpravodaj|spravy|spravodaj|haber|publicystyk|current affairs)|новост|новин|新闻/],
  ];
  const kindSeen = new Map();
  /* Znane kanały, których ani grupa, ani nazwa nie zdradza. */
  const CHAN_KIND = [
    ['k', /^(?:minimini|nick|nicktoons|disney|cartoon|boomerang|cbeebies|tvpabc|teletoon|(?:polsat)?jimjam|baby|duck|topkids|4funkids|alfa ?tvp|stars?tv)/],
    ['s', /^(?:eurosport|eleven|polsatsport|canalplussport|tvpsport|extremesports|fightklub|motowizja|dazn|skysport|sport|nsport|golf|setanta|bein|espn)/],
    ['n', /^(?:tvn24|polsatnews|tvpinfo|tvpworld|wydarzenia24|tvrepublika|republika|wpolsce|superstacja|biznes24|bbcnews|cnn|euronews|skynews|aljazeera|cnbc|bloomberg|welt|ntv$|dw$|france24|foxnews|trt)/],
    ['m', /^(?:hbo|cinemax|filmbox|kino|alekino|stopklatka|axn|amc|paramount|warnertv|tvnfabula|fx$|fxcomedy|fox$|polsatfilm|canalplusfilm|canalpluspremium|canalplus1$|skyshowtime|tntfilm|tcm|tnt$|epicdrama|sundance|romance|novelas|scifi|13ulica|sky ?cinema|canalpluscinema)/],
  ];
  function chanKind(c) {
    const g = progKind([c.group || '', c.name]); if (g) return g; const n = epgName(c.name).replace(/^(?:tv|hd)(?=nick|disney)/, '');
    for (const [k, re] of CHAN_KIND) if (re.test(n)) return k; return '';
  }
  /* Podpis serwisu z przewodnikiem przed tytułem: „Brak źródła. EPG dostarcza serwis http://…. Pokaz nocny” to „Pokaz nocny”. */
  const progTitle = (t) => t.replace(/^\s*(?:brak źródła\.?\s*)?epg dostarcza serwis\s+\S+\s*/i, '').trim();
  function progKind(list) {
    const k = list.join('|'); let v = kindSeen.get(k); if (v != null) return v; v = ''; const f = list.map((x) => fold(x)).join(' | ');
    let at = 0; for (const [id, re] of KIND_RE) { const m = re.exec(f); if (!m) continue; if (!v) { v = id; at = m.index; if (id !== 'e') break; } else { if (id === 'm' && m.index < at) v = id; break; } } // „Filmy i seriale” to filmy, „Serial filmowy” to serial
    if (kindSeen.size > 5000) kindSeen.clear(); kindSeen.set(k, v); return v;
  }
  function cats(block) { const out = []; let i = 0; for (;;) { const a = block.indexOf('<category', i); if (a < 0) return out; const b = block.indexOf('>', a), e = b < 0 ? -1 : block.indexOf('</category>', b); if (e < 0) return out; out.push(unesc(block.slice(b + 1, e)).trim()); i = e + 11; } }
  /* Parser przyrostowy: push(tekst) wiele razy, potem end(). Woła onChannel({id,names,icon}) i onProg(id,[start,stop,tytuł,opis]). */
  function XmlTv(onChannel, onProg, opt) {
    opt = opt || {};
    let buf = '';
    const from = opt.from || 0, to = opt.to || Infinity, want = opt.want || null, desc = opt.desc !== false;
    function scan(final) {
      let i = 0;
      for (;;) {
        const a = buf.indexOf('<', i);
        if (a < 0) { buf = ''; return; }
        if (buf.startsWith('<programme', a)) {
          const e = buf.indexOf('</programme>', a);
          if (e < 0) { buf = buf.slice(a); return; }
          if (e - a > MAX_XML_RECORD) throw limitError();
          i = e + 12;
          const at = attrs(buf.slice(a, buf.indexOf('>', a) + 1));
          const ch = at.channel && at.channel.indexOf('&') >= 0 ? unesc(at.channel) : at.channel;
          if (!ch || (want && !want.has(ch))) continue;
          const block = buf.slice(a, e);
          const st = xmltvTime(at.start), sp = xmltvTime(at.stop) || st + 3600000;
          if (sp < from || st > to) continue;
          const pr = [st, sp, progTitle(tag(block, 'title')), desc ? tag(block, 'desc').slice(0, 600) : ''], kind = block.indexOf('<category') < 0 ? '' : progKind(cats(block)); if (kind) pr.push(kind);
          onProg(ch, pr);
        } else if (buf.startsWith('<channel', a) && /^<channel[\s>]/.test(buf.slice(a, a + 9))) {
          const e = buf.indexOf('</channel>', a);
          if (e < 0) { buf = buf.slice(a); return; }
          if (e - a > MAX_XML_RECORD) throw limitError();
          const block = buf.slice(a, e);
          i = e + 10;
          const at = attrs(block.slice(0, block.indexOf('>') + 1));
          const names = []; const re = /<display-name[^>]*>([\s\S]*?)<\/display-name>/gi; let m;
          while ((m = re.exec(block))) names.push(unesc(m[1]).trim());
          const ic = /<icon[^>]*src="([^"]*)"/i.exec(block);
          if (at.id) onChannel({ id: unesc(at.id), names, icon: ic ? unesc(ic[1]) : '' });
        } else {
          const e = buf.indexOf('>', a);
          if (e < 0) { buf = buf.slice(a); return; }
          i = e + 1;
        }
        if (final && i >= buf.length) { buf = ''; return; }
      }
    }
    return { push(t) { buf += t; scan(false); if (buf.length > MAX_XML_RECORD) throw limitError(); }, end() { scan(true); buf = ''; } };
  }

  /* dopasowanie kanału do przewodnika: tvg-id, potem nazwa */
  const normName = (s) => String(s || '').toLowerCase().replace(/^\s*(\|[^|]*\||[a-z]{2,3}\s*[|:-])\s*/i, '').replace(/\b(fhd|uhd|hd|sd|4k|hevc|h265|raw|backup|\+1)\b/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

  /* dopasowanie do darmowego przewodnika: bez przedrostka „PL-VIP|”, oznaczeń jakości, spacji i polskich znaków, np. „PL| TVP 2 FHD” i „TVP2 HD” to „tvp2” */
  const epgName = (s) => fold(s).replace(/\p{Lm}+/gu, ' ').replace(/^\s*(?:[^|]{0,14}\|)+/, '').replace(/^\s*[\[(]?[a-z]{2}[\])]?\s*[:-]\s+/, '').replace(/\.[a-z]{2}$/, '').replace(/[\[(][^\])]*[\])]/g, ' ').replace(/(^|[^a-z0-9])(?:fhd|uhd|hd|sd|4k|8k|hevc|h26[45]|raw|vip|backup|50fps|60fps|1080p?|2160p?|720p?|3840p?|ᴿᴬᵂ|ᴴᴰ|ᶠᴴᴰ|ᵁᴴᴰ)(?![a-z0-9])/g, '$1').replace(/(^|[^a-z0-9])(?:fhd|uhd|hd|raw|vip|hevc)(?![a-z0-9])/g, '$1').replace(/\+/g, 'plus').replace(/&/g, 'i').replace(/[^\p{L}\p{N}]+/gu, '');
  /* Luźniejsze dopasowanie, gdy dokładna nazwa nie pasuje: bez „TV”, „Channel”, „PL” i z tymi samymi kanałami pod inną nazwą („Kuchnia+” to „CANAL+ Kuchnia”, „FOX” to „FX”). */
  const EPG_ALIAS = { fox: 'fx', foxcomedy: 'fxcomedy', domoplus: 'canalplusdomo', kuchniaplus: 'canalpluskuchnia', superstacja: 'wydarzenia24', viasathistory: 'polsatviasathistory', viasatexplore: 'polsatviasatexplore', viasatnature: 'polsatviasatnature',
    comedycentralextra: 'polsatcomedycentralextra', comedycentralfamily: 'polsatcomedycentralextra', jimjam: 'polsatjimjam', crimeinvestigationpolsat: 'cipolsat', crimeinvestigation: 'cipolsat', polsatci: 'cipolsat', cbeebies: 'bbccbeebies', investigationdiscovery: 'id', discoveryid: 'id', idinvestigationdiscovery: 'id', discoveryturboxtra: 'dtx', discoverydtx: 'dtx', discoveryhistory: 'discoveryhistoria',
    natgeo: 'nationalgeographic', natgeowild: 'nationalgeographicwild', ngwild: 'nationalgeographicwild', nationalgeographicpeople: 'natgeopeople', scifiuniversal: 'scifi', iconcerts: 'stingrayiconcerts', djazz: 'stingraydjazz', stingrayclassic: 'stingrayclassica', classica: 'stingrayclassica', nickelodeonjr: 'nickjr', nickjunior: 'nickjr', trzynastaulica: '13ulica',
    eleven1: 'elevensports1', eleven2: 'elevensports2', eleven3: 'elevensports3', eleven4: 'elevensports4', eurosport: 'eurosport1', canalplus: 'canalpluspremium', wpolscepl: 'wpolsce', wpolsce24: 'wpolsce', tvnbis: 'tvn24bis', tvn24biznesiswiat: 'tvn24bis', tvnbiznes: 'tvn24bis', minimini: 'miniminiplus', alekino: 'alekinoplus', teletoon: 'teletoonplus', planete: 'planeteplus', novelas: 'novelasplus' };
  const epgLoose = (s) => { const k = epgName(String(s || '').replace(/[._]+/g, ' ').replace(/(^|[^\p{L}\p{N}])(?:tv|channel|pl|hq|lq|hdr|sdr|\d{2} ?fps|low|orig|test|\d{3,4}p?\*)(?=$|[^\p{L}\p{N}])/giu, '$1 ')); const r = EPG_ALIAS[k] || k; return /[a-z]/.test(r) || /tv/i.test(s) ? r : ''; };
  /* Program jednego kanału: pierwsze źródło ma pierwszeństwo, następne tylko uzupełniają luki; pozycje nigdy na siebie nie nachodzą. */
  function mergeProgs(have, add) {
    const a = (have || []).slice(), n = a.length, src = add.slice().sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    let i = 0; for (const x of src) { while (i < n && a[i][1] <= x[0] + 60000) i++; if (i < n && a[i][0] < x[1] - 60000) continue; a.push(x); }
    a.sort((x, y) => x[0] - y[0]); const out = [];
    for (const x of a) { const l = out[out.length - 1]; if (l && x[0] - l[0] < 60000) continue; if (l && l[1] > x[0]) { const y = l.slice(); y[1] = x[0]; out[out.length - 1] = y; } out.push(x); }
    return out;
  }
  /* Kanały przewodnika pasujące do kanałów z listy. left: Map (nazwa epgName -> nazwa z listy) jednego kraju. cc ustawiony = źródło z wielu krajów,
     więc kanał z końcówką innego kraju („Discovery.de”) nie pasuje. pairs(): najpierw nazwy dokładne, potem luźniejsze – tylko gdy pasuje dokładnie jeden kanał. */
  let keyCh = null, keyVal = null;
  const chKeys = (ch) => { if (keyCh !== ch) { keyCh = ch; const all = [...ch.names, ch.id]; keyVal = /\((?:niem|ang|czes|ros|węg)\.?\)/i.test(all.join(' ')) ? [] : all.map((x) => [epgName(x), epgLoose(x)]); } return keyVal; }; // obcojęzyczne odmiany pomijamy
  function epgMatcher(left, cc) {
    const nm = new Map(), lm = new Map(), loose = new Set(); for (const x of left.values()) { const z = epgLoose(x); if (z) loose.add(z); }
    const home = (ch) => { const m = /\.([a-z]{2})\d?$/i.exec(ch.id); let c = m ? m[1].toUpperCase() : ''; if (c === 'UK') c = 'GB'; return c || groupCountry(ch.names[0]); };
    return {
      add(ch) { // true, gdy kanał przewodnika do czegoś pasuje
        let hit = false, ok = !cc;
        for (const [k, z] of chKeys(ch)) {
          const a = left.has(k), b = z && loose.has(z); if (!a && !b) continue;
          if (!ok) { const h = home(ch); if (h && h !== cc && h !== { '@en': 'GB' }[cc]) return false; ok = true; }
          if (a) { if (!nm.has(k)) nm.set(k, []); nm.get(k).push(ch.id); hit = true; }
          if (b) { if (!lm.has(z)) lm.set(z, new Map()); const v = lm.get(z); if (!v.has(k)) v.set(k, []); v.get(k).push(ch.id); hit = true; }
        }
        return hit;
      },
      pairs() { const out = [...nm]; for (const [k, name] of left) { const v = !nm.has(k) && lm.get(epgLoose(name)); if (v && v.size === 1) out.push([k, [...v.values()][0]]); } return out; }
    };
  }
  /* Kraj kanału do wyboru przewodnika; gdy ani grupa, ani nazwa go nie zdradza („SPORT”), przyjmujemy kraj użytkownika. */
  const epgCc = (c, home) => groupCountry(c.group) || groupCountry(c.name) || home || '';
  const homeCc = (langs) => { for (const x of langs || []) { const l = String(x || '').toLowerCase(), m = /-([a-z]{2})$/.exec(l), c = { pl: 'PL', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', nl: 'NL', cs: 'CZ', sk: 'SK', uk: 'UA', ru: 'RU', tr: 'TR', zh: 'CN', pt: 'PT' }[l] || (m && m[1].toUpperCase()); if (c) return c; } return ''; };
  /* Klucz programu dla kanału. get(klucz) -> program, n(nazwa) -> klucz. Najpierw to, co ma program na najbliższe godziny. */
  const freshIn = (a, now) => !!a && a.some((x) => x[1] > now && x[0] < now + 43200000);
  /* Na ile program jest kompletny: 0–1 to część najbliższych 8 godzin, +1 gdy wiadomo, co leci teraz. */
  function epgScore(a, now) {
    if (!a) return 0; const end = now + 28800000; let sum = 0, on = 0; for (const x of a) { if (x[1] <= now) continue; if (x[0] >= end) break; if (x[0] <= now) on = 1; sum += Math.min(x[1], end) - Math.max(x[0], now); }
    return on + Math.min(1, sum / 28800000);
  }
  const epgGood = (a, now) => epgScore(a, now) >= 1.75;
  /* zaślepki, które dostawcy wstawiają zamiast programu */
  const epgDummy = (t) => !t || /^(?:brak (?:informacji|danych|programu|opisu|epg|źródła)|no (?:information|info|data|epg|programm?e?|program)\b|not available|n\/a$|tba$|to be announced|unknown$|[-–.\s]+$|keine (?:informationen|programminformation|daten))/i.test(t);
  /* Dostawca potrafi przypisać kanałowi „PL| HBO 3 HD” program z innego kraju („HBO3.bg”): taki bierzemy dopiero, gdy nie ma własnego. */
  const LATIN = /^(PL|DE|AT|CH|FR|BE|ES|PT|IT|NL|CZ|SK|HU|RO|HR|SI|GB|IE|US|CA|DK|SE|NO|FI|EE|LV|LT|TR|AL|@en)$/;
  function epgFar(k, a, cc) {
    if (!cc) return false; const m = /\.([a-z]{2})\d?$/i.exec(k); let x = m && !/^F:/.test(k) ? groupCountry('[' + m[1].toUpperCase() + '] x') : '';
    if (x && x[0] !== '@' && cc[0] !== '@' && x !== cc) return true; if (!LATIN.test(cc) || !a.length) return false;
    let n = 0, f = 0; for (const p of a) { if (/\p{L}/u.test(p[2])) { n++; if (/[\u0370-\u03ff\u0400-\u04ff\u0590-\u06ff]/.test(p[2])) f++; } if (n > 23) break; } return f * 2 > n;
  }
  function epgFind(c, get, n, free, home, now) { // pierwszy kompletny program, a gdy żaden taki nie jest – najpełniejszy
    let any = '', top = -1, far = '', ftop = -1; const own = epgCc(c, home), seen = (k) => { if (!k) return false; const a = get(k); if (!a) return false; const v = epgScore(a, now); if (epgFar(k, a, own)) { if (v > ftop) { ftop = v; far = k; } return false; } if (v > top) { top = v; any = k; } return v >= 1.75; };
    if (seen(c.tvg)) return c.tvg;
    let k = n(normName(c.tvgName || c.name)); if (seen(k)) return k;
    if (c.tvgName && c.tvgName !== c.name) { k = n(normName(c.name)); if (seen(k)) return k; }
    const cc = epgCc(c, home), nm = epgName(c.name); k = n('~' + cc + '|' + nm); if (seen(k)) return k;
    if (free) { k = n(cc + '|' + nm); if (seen(k)) return k; }
    return top > 0 || !far ? any : far;
  }
  /* get_short_epg: krótki program jednego kanału prosto od dostawcy (tytuły w base64) */
  function xtShort(d) {
    const un = (v) => { v = String(v || ''); try { return new TextDecoder().decode(Uint8Array.from(atob(v), (x) => x.charCodeAt(0))).trim(); } catch (e) { return v; } };
    return mergeProgs(null, ((d && d.epg_listings) || []).map((x) => [+x.start_timestamp * 1000, +x.stop_timestamp * 1000, un(x.title), un(x.description).slice(0, 600)]).filter((x) => x[0] > 0 && x[1] > x[0] && x[2]));
  }

  /* ---------- portal Stalker / Ministra (adres MAC) ----------
     Adres od dostawcy to zwykle http://serwer/c/, a zapytania idą do portal.php albo server/load.php. Adresy kanałów są jednorazowe, więc pobieramy je dopiero przy włączaniu. */
  const MAG_UA = 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3';
  function normMac(m) { const h = String(m || '').replace(/[^0-9a-f]/gi, '').toUpperCase(); return h.length === 12 && !/[^0-9a-f:\-.\s]/i.test(String(m)) ? h.match(/../g).join(':') : ''; }
  function stApis(url) {
    const u = httpUrl(url); if (!u) return []; let b = u.pathname.replace(/\/[^/]*\.(php|html?)$/i, '/');
    const own = /\.php$/i.test(u.pathname) ? [u.origin + u.pathname] : [];
    b = b.replace(/\/+$/, '').replace(/\/server$/i, '').replace(/\/c$/i, ''); const r = u.origin + b;
    const l = /stalker_portal/i.test(b) ? [r + '/server/load.php', r + '/portal.php'] : [r + '/portal.php', r + '/server/load.php', r + '/stalker_portal/server/load.php'];
    return [...new Set(own.concat(l))];
  }
  function stHeaders(l, token) { return Object.assign({ 'User-Agent': MAG_UA, 'X-User-Agent': 'Model: MAG250; Link: WiFi', Cookie: 'mac=' + encodeURIComponent(l.mac) + '; stb_lang=en; timezone=Europe%2FWarsaw' + (l.sn ? '; sn=' + encodeURIComponent(l.sn) : ''), Referer: httpUrl(l.server) ? httpUrl(l.server).href : '' }, token ? { Authorization: 'Bearer ' + token } : {}); }
  function stBuild(l, genres, data, api) {
    const gm = Object.create(null), groups = [], out = { channels: [], vod: 0, epg: [], groups, movies: [], series: [] }; for (const g of genres || []) if (g && String(g.id) !== '*') { const t = String(g.title || g.alias || '').trim(); gm[g.id] = t; if (t && groups.indexOf(t) < 0) groups.push(t); }
    const seen = new Set(), base = String(api || '').replace(/\/(portal\.php|server\/load\.php)$/, '');
    for (const c of data || []) {
      if (!c || c.id == null || seen.has(String(c.id))) continue; seen.add(String(c.id)); const cmd = String(c.cmd || (c.cmds && c.cmds[0] && (c.cmds[0].url || c.cmds[0].cmd)) || ''); if (!cmd) continue;
      const lg = String(c.logo || ''), ch = { id: l.id + ':' + c.id, list: l.id, n: out.channels.length + 1, name: String(c.name || '').trim() || '#' + c.id, url: 'stalker:' + cmd, group: gm[c.tv_genre_id] || '', logo: /^https?:/i.test(lg) ? lg : lg && base ? base + '/misc/logos/320/' + encodeURIComponent(lg) : '',
        tvg: 'st:' + l.id + ':' + c.id, tvgName: String(c.name || ''), chno: +c.number || 0, sid: String(c.id), pt: 1, ua: MAG_UA };
      if (+c.censored === 1) ch.xx = 1; out.channels.push(ch);
    }
    return out;
  }
  /* „ffmpeg http://…” -> adres; część portali zwraca pusty numer strumienia, który jest w poleceniu kanału */
  function stLink(cmd, from) {
    let u = String(cmd || '').trim().replace(/^\S+\s+(?=[a-z]+:\/\/)/i, ''); if (!/^(https?|rtsp|rtmp|udp|rtp):\/\//i.test(u) || /^https?:\/\/(localhost|127\.0\.0\.1)\//i.test(u) && !/^\S+\s+/.test(from || '')) return '';
    if (/[?&]stream=(&|$)/.test(u)) { const m = /\/ch\/(\d+)|[?&]stream=(\d+)/.exec(from || ''); if (m) u = u.replace(/([?&]stream=)(?=&|$)/, '$1' + (m[1] || m[2])); }
    return u.split(/\s/)[0];
  }
  const stProgs = (a) => mergeProgs(null, (Array.isArray(a) ? a : []).map((x) => [+x.start_timestamp * 1000, +x.stop_timestamp * 1000, String(x.name || '').trim(), String(x.descr || '').trim().slice(0, 600)]).filter((x) => x[0] > 0 && x[1] > x[0] && x[2]));
  function stExp(...o) { for (const x of o) for (const k of ['end_date', 'expire_billing_date', 'expires', 'exp_date', 'phone']) { const v = x && x[k]; if (!v || /^0/.test(v)) continue; const t = /^\d{10}$/.test(v) ? +v * 1000 : Date.parse(String(v).replace(/^(\d{4}-\d\d-\d\d) /, '$1T')); if (t > 1e12 && t < 4e12) return t; } return 0; }

  /* darmowe przewodniki dla kraju, w kolejności prób */
  const freeEpg = (cc) => { const c = { '@en': 'GB' }[cc] || cc; if (!/^[A-Z]{2}$/.test(c)) return []; const l = c.toLowerCase(); return [...(c === 'PL' ? ['https://epg.ovh/pl.gz'] : []), `https://iptv-epg.org/files/epg-${l}.xml.gz`, ...(c === 'PL' ? ['https://epgshare01.online/epgshare01/epg_ripper_PL1.xml.gz'] : [])]; };

  /* szukanie: bez wielkości liter i polskich znaków */
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');

  /* Kraj w nazwie grupy: „PL| Sport”, „[DE] Kino”, „FR - Films”, „🇮🇹 Serie A”, „Polska: Filmy”, „USA News”. Wynik: kod kraju, „@xx” dla języka (arabski, angielski) albo ''. */
  const CC3 = { POL: 'PL', USA: 'US', GER: 'DE', DEU: 'DE', FRA: 'FR', ITA: 'IT', ESP: 'ES', TUR: 'TR', ALB: 'AL', BUL: 'BG', BGR: 'BG', ROM: 'RO', ROU: 'RO', SWE: 'SE', NOR: 'NO', DEN: 'DK', DNK: 'DK', FIN: 'FI', NED: 'NL', NLD: 'NL', HOL: 'NL', POR: 'PT', PRT: 'PT', GRE: 'GR', GRC: 'GR', CZE: 'CZ', SVK: 'SK', HUN: 'HU', UKR: 'UA', RUS: 'RU', SRB: 'RS', HRV: 'HR', CRO: 'HR', BIH: 'BA', SLO: 'SI', SVN: 'SI', AUT: 'AT', SUI: 'CH', CHE: 'CH', BEL: 'BE', IRL: 'IE', CAN: 'CA', AUS: 'AU', BRA: 'BR', MEX: 'MX', IND: 'IN', LTU: 'LT', LAT: 'LV', LVA: 'LV', EST: 'EE', UAE: 'AE', GBR: 'GB', ENG: 'GB', UK: 'GB', EN: '@en', AR: '@ar', ARA: '@ar', EXYU: '@exyu', YU: '@exyu' };
  const CNAME = { polska: 'PL', polskie: 'PL', polish: 'PL', polski: 'PL', deutsch: 'DE', german: 'DE', deutschland: 'DE', english: '@en', angielskie: '@en', french: 'FR', francais: 'FR', italian: 'IT', italiano: 'IT', italia: 'IT', spanish: 'ES', espana: 'ES', turkish: 'TR', turkiye: 'TR', turk: 'TR', portuguese: 'PT', dutch: 'NL', holland: 'NL', nederland: 'NL', russian: 'RU', ukrainian: 'UA', romanian: 'RO', arabic: '@ar', arabskie: '@ar', arab: '@ar', czech: 'CZ', usa: 'US', america: 'US', 'united states': 'US', 'united kingdom': 'GB', england: 'GB', 'ex yu': '@exyu', exyu: '@exyu', 'ex yugoslavia': '@exyu', greek: 'GR', swedish: 'SE', hungarian: 'HU', bulgarian: 'BG', albanian: 'AL', brasil: 'BR' };
  let regions = null, names = null;
  const namer = (l) => { try { return new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }); } catch (e) { return null; } };
  function loadRegions() {
    regions = new Set(); names = new Map(Object.entries(CNAME)); const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', all = ['en', 'pl', 'de', 'fr', 'es', 'it'].map(namer).filter(Boolean);
    if (!all.length) { for (const k in CC3) if (CC3[k][0] !== '@') regions.add(CC3[k]); return; }
    for (const a of L) for (const b of L) { const c = a + b; if (/^(EU|EZ|UN|XA|XB|XK|ZZ|UK|QO|SU|YU|DD|FX|TP|ZR|AN|CS|NT|BU|HD|VD|YD|RH|HV|DY)$/.test(c) && c !== 'XK') continue; let ok = false; for (const n of all) { let t; try { t = n.of(c); } catch (e) { t = null; } if (t && t !== c) { ok = true; const k = fold(t).replace(/[^a-z0-9]+/g, ' ').trim(); if (k.length > 3 && !names.has(k)) names.set(k, c); } } if (ok) regions.add(c); }
  }
  const NOTCC = /^(TV|SD|VO|HD)$/, AMBIG = /^(IN|TO|MY|SO|DO|AS|AM|IS|ME|BY|LA|PM|NO|BE|AT|SH|ST|MC|DJ|VI|MS|CD|PS|GG|IO|AI|EN)$/;
  const code = (t) => { const c = CC3[t] || t; return c[0] === '@' || (regions.has(c) && !NOTCC.test(c)) ? c : ''; };
  const ccCache = new Map();
  function groupCountry(name) {
    const s = String(name || '').trim(); if (ccCache.has(s)) return ccCache.get(s); if (!regions) loadRegions();
    let r = '', m = /([\u{1F1E6}-\u{1F1FF}])([\u{1F1E6}-\u{1F1FF}])/u.exec(s);
    if (m) r = code(String.fromCharCode(m[1].codePointAt(0) - 0x1F1E6 + 65, m[2].codePointAt(0) - 0x1F1E6 + 65));
    if (!r && (m = /^[^\p{L}\p{N}]*([A-Za-z]{2,4})\s*(?:[^\p{L}\p{N}\s&+.'’/]|$)/u.exec(s)) && (m[1] === m[1].toUpperCase() || /^[^\p{L}\p{N}]*[A-Za-z]{2}\s*[|:\])]/u.test(s))) r = code(m[1].toUpperCase());
    if (!r && (m = /[|\[(]\s*([A-Z]{2,3})\s*[|\])]?\s*$/.exec(s))) r = code(m[1]);
    if (!r && (m = /^([A-Z]{2,3})\s+\S/.exec(s)) && !AMBIG.test(m[1])) r = code(m[1]);
    if (!r && (m = /\S\s+([A-Z]{2,3})$/.exec(s)) && !AMBIG.test(m[1])) r = code(m[1]);
    if (!r) { const w = fold(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' '); for (let n = Math.min(4, w.length); n && !r; n--) r = names.get(w.slice(0, n).join(' ')) || ''; if (!r && w.length > 1) r = names.get(w[w.length - 1]) || ''; }
    if (ccCache.size > 20000) ccCache.clear(); ccCache.set(s, r); return r;
  }
  function countryName(c, lang) {
    if (c === '@exyu') return 'EX-YU'; let t = ''; try { t = new Intl.DisplayNames([lang], { type: c[0] === '@' ? 'language' : 'region' }).of(c.replace('@', '')); } catch (e) { /* starszy system */ }
    t = t || c.replace('@', '').toUpperCase(); return t.charAt(0).toLocaleUpperCase(lang) + t.slice(1);
  }

  /* ---------- treści dla dorosłych ----------
     Dostawcy podpisują je różnie („XXX”, „18+”, „EROTYCZNE”, „For Adults”, „Для взрослых”), dlatego sprawdzamy nazwę grupy i nazwę kanału.
     W tytułach filmów szukamy tylko jednoznacznych słów: „xXx”, „Dorośli” albo „Seks w wielkim mieście” to zwykłe filmy. */
  const ADULT = /(^|[^\p{L}])(adult(e|es|s|os|i|os)?(?![\p{L}]| ?swim)|eroti|erotyk|erotycz|erotik|erotis|érot|erót|porn(o|os|os?tars?|hub|ografi\p{L}*)?(?!\p{L})|hentai|nsfw|x-?rated|эроти|порно|взросл|дорослих|еротик)|成人|色情|للكبار/iu;
  const ADULT_GROUP = /(^|[^\p{L}\p{N}])(xxx|xxl? ?adult|18 ?\+|\+ ?18|sex|sexy|sexe|sexo|seks|sekso\p{L}*|doro[sś][lł](i|ych|e|ym)|dosp[eě]l(e|é|í|ých|ych)|dospel(í|i|ých|ych)|erwachsene\p{L}*|volwassen\p{L}*|yet[iİı][sş]k[iİı]n\p{L}*|feln[oő]tt\p{L}*|vuxen|playboy|brazzers|hustler|dorcel|redlight|milf)(?![\p{L}\p{N}])/iu;
  const ADULT_CHAN = /(^|[^\p{L}\p{N}])(xxx|18 ?\+|\+ ?18|doros[lł]ych|sex(y|tv)?|sextreme|playboy|brazzers|(blue )?hustler|dorcel|red ?light|penthouse|vivid (tv|red|touch)|babes tv|reality ?kings|bang ?bros|bang ?u|blacked|vixen|tushy|evil ?angel|digital playground|naughty america|private (tv|hd|gold)|spice tv|exotica|extasy|sct|cento ?x ?cento|super ?one|dusk!|passion ?xxx|pink ?[o0'] ?tv|leo tv|men tv|x-?mo|french lover|television ?x|girls ?4 ?u|но[чк]н\p{L}* клуб|русская ночь|russ(ia|kaya) no(ch|ght)|о-ля-ля|o-la-la)(?![\p{L}\p{N}])/iu;
  const ADULT_FILM = /(^|[^\p{L}])(brazzers|blacked raw|bang ?bros|reality ?kings|naughty america|evil ?angel|digital playground|marc dorcel|jacquie et michel|onlyfans)(?!\p{L})/iu;
  const agc = new Map(), adultGroup = (g) => { g = String(g || ''); let v = agc.get(g); if (v == null) { if (agc.size > 5000) agc.clear(); agc.set(g, v = ADULT.test(g) || ADULT_GROUP.test(g)); } return v; };
  const adultItem = (x, film) => !!x.xx || adultGroup(x.group) || ADULT.test(x.name) || (film ? ADULT_FILM : ADULT_CHAN).test(x.name);

  return { adultGroup, adultItem, epgFar, epgScore, epgGood, epgDummy, epgMatcher, epgCc, homeCc, epgFind, freshIn, xtShort, groupCountry, countryName, hash, attrs, MAG_UA, normMac, stApis, stHeaders, stBuild, stLink, stProgs, stExp, parseM3U, M3uParser, xtFromUrl, MAX_M3U, MAX_FILE, xtVodUrl, catMap, xtMovies, xtSeriesList, xtEpisodes, m3uEpisodes, SE_RE, xtApi, xtEpgUrl, xtBuild, catchupUrl, xmltvTime, progKind, chanKind, XmlTv, jsonItems, epgName, epgLoose, mergeProgs, freeEpg, normName, normUrl, fixUrl, httpUrl, safeSource, networkError, textStream, MAX_LIST, MAX_EPG, MAX_XML_RECORD, fold, VOD_RE };
});

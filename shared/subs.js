/* IPTV by Paker – napisy z pliku i z OpenSubtitles: rozpoznawanie kodowania i formatu, szukanie, pobieranie. Bez okien (te są w app.js). GPL-3.0, (C) 2026 PakerSoft (pakersoft.com). */
(function (root) {
  'use strict';
  const fail = (code) => Object.assign(new Error(code), { code });
  /* ---------- plik -> tekst ---------- */
  function decode(b, lang) {
    b = b instanceof Uint8Array ? b : new Uint8Array(b); const dec = (e, x) => new TextDecoder(e, x).decode(b);
    if (b[0] === 0xff && b[1] === 0xfe) return dec('utf-16le'); if (b[0] === 0xfe && b[1] === 0xff) return dec('utf-16be');
    try { return dec('utf-8', { fatal: true }); } catch (e) { /* starsze kodowanie */ }
    if (/^(ru|uk)/.test(lang)) return dec('windows-1251'); if (/^tr/.test(lang)) return dec('windows-1254'); if (/^zh/.test(lang)) return dec('gb18030');
    if (/^(pl|cs|sk)/.test(lang)) { let win = 0, iso = 0; for (const c of b) { if (c === 0xb9 || c === 0x9c || c === 0x9f) win++; else if (c === 0xb1 || c === 0xb6 || c === 0xbc) iso++; } return dec(iso > win ? 'iso-8859-2' : 'windows-1250'); }
    return dec('windows-1252');
  }
  /* Napisy często są w pliku .zip: bierzemy największy plik z napisami. */
  async function unzip(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = -1; for (let i = b.length - 22; i >= 0 && i > b.length - 66000; i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; } if (e < 0) throw fail('ZIP');
    let p = v.getUint32(e + 16, true), best = null; const n = v.getUint16(e + 10, true);
    for (let i = 0; i < n && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50; i++) {
      const nl = v.getUint16(p + 28, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)), size = v.getUint32(p + 24, true), f = { name, size, m: v.getUint16(p + 10, true), c: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) };
      if (/\.(srt|sub|txt|ass|ssa|vtt)$/i.test(name) && size < 5e6 && (!best || (/\.txt$/i.test(best.name) && !/\.txt$/i.test(name)) || size > best.size && /\.txt$/i.test(best.name) === /\.txt$/i.test(name))) best = f; p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    if (!best) throw fail('ZIP'); const s = best.at + 30 + v.getUint16(best.at + 26, true) + v.getUint16(best.at + 28, true), d = b.subarray(s, s + best.c); if (best.m === 0) return { name: best.name.split('/').pop(), data: d }; if (best.m !== 8) throw fail('ZIP');
    let ds; try { ds = new DecompressionStream('deflate-raw'); } catch (x) { throw fail('ZIP'); } // starszy telewizor
    return { name: best.name.split('/').pop(), data: new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(ds)).arrayBuffer()) };
  }
  /* ---------- tekst -> [początek, koniec, napis] w sekundach; \u0001…\u0002 = pochylenie ---------- */
  const tidy = (s) => s.replace(/<\s*i\s*>/gi, '\u0001').replace(/<\s*\/\s*i\s*>/gi, '\u0002').replace(/<[^>\n]{0,200}>/g, '').replace(/\{\\i1\}/g, '\u0001').replace(/\{\\i0?\}/g, '\u0002').replace(/\{\\[^}]*\}/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').split('\n').map((x) => x.trim()).filter((x) => x.replace(/[\u0001\u0002]/g, '')).join('\n').trim();
  const T1 = '(?:(\\d{1,2}):)?(\\d{1,2}):(\\d{1,2})[.,:](\\d{1,3})', TM = new RegExp('^\\s*' + T1 + '\\s*--+>\\s*' + T1), sec = (h, m, s, f) => (+h || 0) * 3600 + +m * 60 + +s + +('0.' + f);
  function parse(t) {
    t = String(t || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); const l = t.split('\n'), out = [], add = (a, b, x) => { x = tidy(x); if (x && b > a && a >= 0) out.push([a, b, x]); }; let m;
    if (/^\s*\[Script Info\]|^Dialogue:/im.test(t)) {
      let f = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
      for (const x of l) { if (/^Format:/i.test(x) && /text/i.test(x)) f = x.slice(7).split(',').map((q) => q.trim().toLowerCase()); else if (/^Dialogue:/i.test(x)) { const c = x.slice(9).split(','), g = (k) => c[f.indexOf(k)] || '', a = /(\d+):(\d+):(\d+)[.:](\d+)/.exec(g('start')), b = /(\d+):(\d+):(\d+)[.:](\d+)/.exec(g('end')), s = c.slice(f.indexOf('text')).join(','); if (a && b && !/\\p[1-9]/.test(s)) add(sec(...a.slice(1)), sec(...b.slice(1)), s.replace(/\\N|\\n/g, '\n').replace(/\\h/g, ' ')); } }
    } else if (l.some((x) => TM.test(x))) {
      for (let i = 0; i < l.length; i++) { if (!(m = TM.exec(l[i]))) continue; const s = []; let j = i + 1; for (; j < l.length && !TM.test(l[j]); j++) s.push(l[j]); if (j < l.length) { while (s.length && !s[s.length - 1].trim()) s.pop(); if (/^\s*\d+\s*$/.test(s[s.length - 1] || '') && (s.length < 2 || !s[s.length - 2].trim())) s.pop(); } add(sec(m[1], m[2], m[3], m[4]), sec(m[5], m[6], m[7], m[8]), s.join('\n')); i = j - 1; }
    } else if (l.some((x) => /^\s*\{\d+\}\{\d*\}/.test(x))) { // MicroDVD: numery klatek
      let fps = 23.976; for (const x of l) { if (!(m = /^\s*\{(\d+)\}\{(\d*)\}(.*)$/.exec(x))) continue; const r = /^\s*(\d{2}(?:[.,]\d+)?)\s*$/.exec(m[3]); if (+m[1] <= 1 && r) { fps = +r[1].replace(',', '.'); continue; } add(m[1] / fps, (m[2] ? +m[2] : +m[1] + 4 * fps) / fps, m[3].split('|').map((q) => (/^\{y:[^}]*i[^}]*\}/i.test(q) || q[0] === '/' ? '\u0001' + q.replace(/^\//, '') + '\u0002' : q).replace(/\{[a-z]:[^}]*\}/gi, '')).join('\n')); }
    } else if (l.some((x) => /^\s*\[\d+\]\[\d*\]/.test(x))) { // MPL2: dziesiąte części sekundy
      for (const x of l) if ((m = /^\s*\[(\d+)\]\[(\d*)\](.*)$/.exec(x))) add(m[1] / 10, (m[2] ? +m[2] : +m[1] + 40) / 10, m[3].split('|').map((q) => (q[0] === '/' ? '\u0001' + q.slice(1) + '\u0002' : q)).join('\n'));
    } else { // TMPlayer: sam początek
      const a = []; for (const x of l) if ((m = /^\s*(\d{1,2}):(\d\d):(\d\d)[:=,]\s*(.*)$/.exec(x))) a.push([sec(m[1], m[2], m[3], '0'), m[4]]); a.forEach((x, i) => add(x[0], Math.min(x[0] + 5, a[i + 1] && a[i + 1][0] > x[0] ? a[i + 1][0] : x[0] + 5), x[1].split('|').join('\n')));
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  /* napisy na daną chwilę; szukanie połówkowe, bo film ma ich ponad tysiąc */
  function at(c, t) { let a = 0, b = c.length; while (a < b) { const m = (a + b) >> 1; if (c[m][0] <= t) a = m + 1; else b = m; } const r = []; for (let i = a - 1; i >= 0 && i > a - 8; i--) if (c[i][1] > t) r.unshift(c[i][2]); return r.join('\n'); }
  async function read(bytes, name, lang) { let b = new Uint8Array(bytes); if (b.length > 6e6) throw fail('BAD'); if (b[0] === 0x50 && b[1] === 0x4b) { const z = await unzip(b); b = z.data; name = z.name; } const cues = parse(decode(b, lang)); if (!cues.length) throw fail('BAD'); return { name: String(name || '').slice(0, 200), cues }; }

  /* ---------- tytuł z listy dostawcy -> to, czego szukamy ---------- */
  function clean(n) {
    n = String(n || ''); const ys = n.match(/\b(?:19[2-9]\d|20[0-4]\d)\b/g), y = /[([]\s*((?:19|20)\d\d)\s*[)\]]/.exec(n); let year = y ? +y[1] : 0;
    let q = n.replace(/^\s*(?:\|[^|]{1,12}\|\s*|[[(][A-Z0-9 +-]{2,10}[\])]\s*[-|:]?\s*|(?:4K|UHD|FHD|HD|VOD|[A-Z]{2,3})(?:[ -][A-Z0-9]{2,6})?\s*(?:[|:]|\s[-–]\s)\s*)+/, '').replace(/[[(][^\])]*[\])]/g, ' ').replace(/\b(?:4K|UHD|FHD|HDR10?\+?|HDR|HEVC|[xh]\.?26[45]|\d{3,4}p|WEB-?DL|WEBRip|BluRay|BRRip|LEKTOR|NAPISY|DUBBING|MULTI|SUBBED|DUBBED)\b.*$/i, ' ');
    if (!year && ys) { const m = new RegExp('^(.*\\S.*?)[\\s.\\-–]+(' + ys[ys.length - 1] + ')[\\s.]*$').exec(q.trim()); if (m) { year = +m[2]; q = m[1]; } }
    q = q.replace(/\bS\d{1,2}\s*E\d{1,3}\b.*$/i, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–|:]+|[\s\-–|:]+$/g, ''); return { q: q || n.trim(), year };
  }
  /* ---------- OpenSubtitles (REST) ---------- */
  const API = 'https://api.opensubtitles.com/api/v1/', BUILT = ''; // klucz programu; pusty = każdy wpisuje własny w ustawieniach
  const osLang = (l) => ({ pt: 'pt-pt,pt-br', zh: 'zh-cn,zh-tw' }[l] || l);
  async function ask(url, o, body, bin) {
    const h = o.key ? { 'Api-Key': o.key, Accept: 'application/json', 'Content-Type': 'application/json' } : {}, ua = 'IPTV by Paker v' + (o.ver || '1'), ac = new AbortController(), tm = setTimeout(() => ac.abort(), 25000); let r, s, b;
    try {
      if (o.android) { r = await fetch('/proxy?s=1&u=' + encodeURIComponent(url) + '&ua=' + encodeURIComponent(ua) + '&h=' + encodeURIComponent(JSON.stringify(Object.assign({ 'User-Agent': ua }, h))) + (body ? '&b=' + encodeURIComponent(JSON.stringify(body)) : ''), { cache: 'no-store', signal: ac.signal }); b = new Uint8Array(await r.arrayBuffer()); s = +new TextDecoder().decode(b.subarray(0, 3)); b = b.subarray(3); }
      else { r = await fetch(url, { method: body ? 'POST' : 'GET', headers: o.key ? Object.assign({ 'X-User-Agent': ua }, h) : {}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', credentials: 'omit', signal: ac.signal }); s = r.status; b = new Uint8Array(await r.arrayBuffer()); }
    } catch (e) { throw fail('NET'); } finally { clearTimeout(tm); }
    if (s === 401 || s === 403) throw fail('KEY'); if (s === 406 || s === 429) throw fail('QUOTA'); if (s < 200 || s > 299) throw fail('NET'); if (bin) return b; try { return JSON.parse(new TextDecoder().decode(b)); } catch (e) { throw fail('NET'); }
  }
  /* q: { q, year, tmdb, s, e, langs } */
  async function search(q, o) {
    if (!o.key) throw fail('KEY'); const ls = [...new Set(q.langs.map(osLang).join(',').split(','))].sort().join(',');
    const go = async (p) => { const u = Object.keys(p).filter((k) => p[k]).sort().map((k) => k + '=' + encodeURIComponent(String(p[k]).toLowerCase()).replace(/%20/g, '+').replace(/%2C/g, ',')).join('&'); return ((await ask(API + 'subtitles?' + u, o)).data || []); };
    const ep = q.s && q.e ? { season_number: q.s, episode_number: q.e } : {}, title = () => go(Object.assign({ query: q.q, languages: ls, type: q.s ? 'episode' : 'movie', year: q.s ? 0 : q.year }, ep));
    let d = q.tmdb ? await go(Object.assign({ languages: ls }, q.s ? { parent_tmdb_id: q.tmdb } : { tmdb_id: q.tmdb }, ep)) : []; if (!d.length) d = await title(); if (!d.length && q.year && !q.s) d = await go({ query: q.q, languages: ls, type: 'movie' });
    const first = q.langs[0]; return d.map((x) => { const a = x.attributes || {}, f = (a.files || [])[0], g = a.feature_details || {}; return f && f.file_id ? { id: f.file_id, lang: a.language || '', rel: a.release || f.file_name || g.movie_name || '', title: g.parent_title || g.title || g.movie_name || '', year: g.year || 0, n: +a.download_count || 0, hi: !!a.hearing_impaired, ai: !!(a.ai_translated || a.machine_translated), ok: !!a.from_trusted } : null; }).filter(Boolean)
      .sort((a, b) => (b.lang.slice(0, 2) === first) - (a.lang.slice(0, 2) === first) || a.ai - b.ai || a.hi - b.hi || b.n - a.n).slice(0, 40);
  }
  async function download(id, o) { const d = await ask(API + 'download', o, { file_id: id, sub_format: 'srt' }); if (!d.link || !/^https:\/\//.test(d.link)) throw fail(d.remaining <= 0 ? 'QUOTA' : 'NET'); return { data: await ask(d.link, { android: o.android, ver: o.ver }, null, true), name: d.file_name || '', left: d.remaining }; }
  root.PakerSubs = { decode, parse, at, read, unzip, clean, search, download, BUILT };
})(typeof self !== 'undefined' ? self : globalThis);

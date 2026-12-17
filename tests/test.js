// Testy bez zależności: parsery list i przewodnika, catch-up, tłumaczenia.
globalThis.self = globalThis;
const assert = require('assert');
const C = require('../shared/core.js');
const m3u = `#EXTM3U url-tvg="http://e.pl/epg.xml.gz"
#EXTINF:-1 tvg-id="tvp1.pl" tvg-logo="http://l/1.png" group-title="PL| OGÓLNE" catchup="default" catchup-days="3",PL| TVP 1 HD
http://s/live/1.ts
#EXTINF:-1 tvg-name="Kino, Polska" group-title="Filmy",Kino, Polska
#EXTVLCOPT:http-user-agent=Test/1
http://s/live/2.m3u8
#EXTINF:-1 group-title="VOD",Film
http://s/movie/u/p/3.mp4
#EXTGRP:Inne
http://s/live/4.ts|User-Agent=Abc%201
`;
const r = C.parseM3U(m3u, 'L1');
assert.strictEqual(r.channels.length, 3);
assert.strictEqual(r.vod, 1);
assert.deepStrictEqual(r.epg, ['http://e.pl/epg.xml.gz']);
assert.strictEqual(r.channels[0].name, 'PL| TVP 1 HD');
assert.strictEqual(r.channels[0].tvg, 'tvp1.pl');
assert.strictEqual(r.channels[0].cu, 'default');
assert.strictEqual(r.channels[1].name, 'Kino, Polska');
assert.strictEqual(r.channels[1].ua, 'Test/1');
assert.strictEqual(r.channels[2].group, 'Inne');
assert.strictEqual(r.channels[2].ua, 'Abc 1');
assert.strictEqual(r.channels[2].url, 'http://s/live/4.ts');
assert.deepStrictEqual(r.groups, ['PL| OGÓLNE', 'Filmy', 'Inne']);
// Xtream
const l = { id: 'X', server: 'host.tv:8080/', user: 'u', pass: 'p w' };
assert.strictEqual(C.xtApi(l, 'get_live_streams'), 'http://host.tv:8080/player_api.php?username=u&password=p%20w&action=get_live_streams');
const x = C.xtBuild(l, {}, [{ category_id: '5', category_name: 'Sport' }], [{ stream_id: 9, name: 'Eurosport', category_id: '5', epg_channel_id: 'es.pl', tv_archive: 1, tv_archive_duration: 2 }]);
assert.strictEqual(x.channels[0].url, 'http://host.tv:8080/live/u/p%20w/9.ts');
assert.strictEqual(x.channels[0].group, 'Sport');
const t0 = new Date(2026, 11, 17, 21, 25).getTime();
assert.strictEqual(C.catchupUrl(x.channels[0], t0, t0 + 55 * 60000, l), 'http://host.tv:8080/timeshift/u/p%20w/55/2026-12-17:21-25/9.ts');
assert.match(C.catchupUrl(r.channels[0], t0, t0 + 60000), /^http:\/\/s\/live\/1\.ts\?utc=\d+&lutc=\d+$/);
assert.strictEqual(C.catchupUrl({ url: 'http://a/b.m3u8', cu: 'default', cus: '?start={utc}&d={duration}' }, 1000000, 1060000), 'http://a/b.m3u8?start=1000&d=60');
assert.strictEqual(C.catchupUrl(r.channels[1], t0, t0 + 1), '');
// XMLTV
assert.strictEqual(C.xmltvTime('20261217212500 +0100'), Date.UTC(2026, 11, 17, 20, 25));
const chans = [], progs = [];
const p = C.XmlTv((c) => chans.push(c), (id, pr) => progs.push([id, pr]));
const xml = `<?xml version="1.0"?><tv><channel id="tvp1.pl"><display-name>TVP 1</display-name><icon src="http://i/a.png"/></channel>
<programme start="20261217212500 +0100" stop="20261217222000 +0100" channel="tvp1.pl"><title lang="pl">Komisarz Alex &amp; spółka</title><desc>Opis</desc></programme>
<programme start="20261217222000 +0100" stop="20261217230000 +0100" channel="tvp1.pl"><title>Wiadomości</title></programme></tv>`;
for (let i = 0; i < xml.length; i += 37) p.push(xml.slice(i, i + 37));
p.end();
assert.strictEqual(chans.length, 1); assert.deepStrictEqual(chans[0].names, ['TVP 1']); assert.strictEqual(chans[0].icon, 'http://i/a.png');
assert.strictEqual(progs.length, 2); assert.strictEqual(progs[0][1][2], 'Komisarz Alex & spółka'); assert.strictEqual(progs[0][1][3], 'Opis');
assert.strictEqual(C.normName('PL| TVP 1 HD'), C.normName('TVP 1'));
assert.strictEqual(C.fold('Łódź Żółć'), 'lodz zolc');
// tłumaczenia
const I = require('../shared/i18n.js');
assert.strictEqual(Object.keys(I.NAMES).length, 14);
for (const [k, v] of Object.entries(I.D)) assert.strictEqual(v.length, 13, 'tłumaczenia: ' + k);
assert.strictEqual(I.pick('', ['xx-YY']), 'en');
assert.strictEqual(I.pick('', ['de-AT']), 'de');
console.log('OK – wszystkie testy przeszły');

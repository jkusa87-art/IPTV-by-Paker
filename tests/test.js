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
assert.strictEqual(r.movies.length, 1);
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
assert.strictEqual(C.xtApi(l, 'get_live_streams'), 'https://host.tv:8080/player_api.php?username=u&password=p%20w&action=get_live_streams');
const x = C.xtBuild(l, {}, [{ category_id: '5', category_name: 'Sport' }], [{ stream_id: 9, name: 'Eurosport', category_id: '5', epg_channel_id: 'es.pl', tv_archive: 1, tv_archive_duration: 2 }]);
assert.strictEqual(x.channels[0].url, 'https://host.tv:8080/live/u/p%20w/9.ts');
assert.strictEqual(x.channels[0].group, 'Sport');
const t0 = new Date(2026, 11, 17, 21, 25).getTime();
assert.strictEqual(C.catchupUrl(x.channels[0], t0, t0 + 55 * 60000, l), 'https://host.tv:8080/timeshift/u/p%20w/55/2026-12-17:21-25/9.ts');
assert.match(C.catchupUrl(r.channels[0], t0, t0 + 60000), /^http:\/\/s\/live\/1\.ts\?utc=\d+&lutc=\d+$/);
assert.strictEqual(C.catchupUrl({ url: 'http://a/b.m3u8', cu: 'default', cus: '?start={utc}&d={duration}' }, 1000000, 1060000), 'http://a/b.m3u8?start=1000&d=60');
assert.strictEqual(C.catchupUrl(r.channels[1], t0, t0 + 1), '');

// filmy i seriale z M3U
const vm = C.parseM3U(`#EXTM3U
#EXTINF:-1 group-title="Kino" tvg-logo="http://l/f.png",Matrix (1999)
http://s/movie/u/p/10.mkv
#EXTINF:-1 group-title="Seriale",Dom S01E02 - Drugi
http://s/series/u/p/21.mp4
#EXTINF:-1 group-title="Seriale",Dom S01E01 - Pierwszy
http://s/series/u/p/20.mp4
#EXTINF:-1 group-title="Seriale",Dom S02E01
http://s/series/u/p/22.mp4
#EXTINF:-1,Kanał
http://s/live/1.ts
`, 'V');
assert.strictEqual(vm.channels.length, 1);
assert.strictEqual(vm.movies.length, 1);
assert.strictEqual(vm.movies[0].y, 1999);
assert.strictEqual(vm.series.length, 1);
assert.strictEqual(vm.series[0].name, 'Dom');
const me = C.m3uEpisodes(vm.series[0]);
assert.deepStrictEqual(me.seasons.map((x) => [x.n, x.eps.map((e) => e.num)]), [[1, [1, 2]], [2, [1]]]);
// Xtream: filmy, seriale, odcinki
const xm = C.xtMovies(l, [{ category_id: '1', category_name: 'Akcja' }], [{ stream_id: 7, name: 'Film (2020)', category_id: '1', rating_5based: '3.5', container_extension: 'mkv', added: '100' }]);
assert.strictEqual(xm[0].group, 'Akcja'); assert.strictEqual(xm[0].y, 2020); assert.strictEqual(xm[0].r, 7);
assert.strictEqual(C.xtVodUrl(l, 'movie', 7, 'mkv'), 'https://host.tv:8080/movie/u/p%20w/7.mkv');
const xs = C.xtSeriesList(l, [], [{ series_id: 3, name: 'Serial', cover: 'c.jpg', plot: 'x' }]);
assert.strictEqual(xs[0].sid, 3);
const xe = C.xtEpisodes(l, { episodes: { 1: [{ id: '55', episode_num: 2, title: 'B', season: 1, container_extension: 'mp4' }, { id: '54', episode_num: 1, title: 'A', season: 1, container_extension: 'mp4' }], 2: [{ id: '60', episode_num: 1, title: 'C', season: 2 }] }, info: { plot: 'p' } });
assert.strictEqual(xe.seasons.length, 2); assert.strictEqual(xe.seasons[0].eps[0].url, 'https://host.tv:8080/series/u/p%20w/54.mp4'); assert.strictEqual(xe.plot, 'p');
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
// kraj w nazwie grupy
for (const [g, c] of [['PL| SPORTOWE', 'PL'], ['PL| INFORMACYJNE', 'PL'], ['|DE| Kino', 'DE'], ['[FR] Films', 'FR'], ['UK: News', 'GB'], ['IT - Serie A', 'IT'], ['🇪🇸 Deportes', 'ES'], ['Polska', 'PL'], ['Filmy [PL]', 'PL'], ['USA Movies', 'US'], ['EX-YU Sport', '@exyu'], ['AR| MBC', '@ar'], ['Germany Sport', 'DE'], ['EN| MOVIES', '@en'], ['PL VOD', 'PL'], ['4K UHD 3840P', ''], ['CHRISTMAS', ''], ['TV| Rozrywka', ''], ['Sport', ''], ['Filmy', ''], ['IN THEATERS', ''], ['HD', ''], ['', ''], ['Seriale PL', 'PL'], ['VIP | SPORT', '']]) assert.strictEqual(C.groupCountry(g), c, g);
assert.strictEqual(C.countryName('PL', 'pl'), 'Polska'); assert.strictEqual(C.countryName('@ar', 'pl'), 'Arabski'); assert.strictEqual(C.countryName('@exyu', 'pl'), 'EX-YU');
console.log('OK kraje grup');

for (const [a, b] of [['PL| KUCHNIA+ FHD', 'CANAL+ KUCHNIA HD'], ['PL| DISCOVERY FHD ᴿᴬᵂ', 'Discovery Channel'], ['PL| ESKA', 'Eska TV HD'], ['PL| NAT GEO WILD 4K', 'National Geographic Wild HD'], ['PL| TV REPUBLIKA', 'Republika.pl'], ['PL| VIASAT HISTORY', 'Polsat Viasat History HD'], ['PL| EUROSPORT', 'Eurosport 1'], ['PL| FOX COMEDY', 'FX Comedy HD'], ['PL| TV 4 FHD', 'TV.4.HD.pl']]) assert.strictEqual(C.epgLoose(a), C.epgLoose(b), a); assert.notStrictEqual(C.epgLoose('TVN 7'), C.epgLoose('TVN')); assert.notStrictEqual(C.epgLoose('Kino Polska'), C.epgLoose('Kino TV')); assert.notStrictEqual(C.epgLoose('TV 4'), C.epgLoose('TV 6'));
for (const [a, b] of [['PL| TVP 2 FHD', 'tvp2'], ['TVP2 HD', 'tvp2'], ['PL-VIP| TVN Fabuła RAW', 'tvnfabula'], ['TVN Fabula', 'tvnfabula'], ['PL: Polsat Sport 1 [FHD]', 'polsatsport1'], ['CANAL+ Premium HD', 'canalplus' + 'premium'], ['TVP2.pl', 'tvp2'], ['13 Ulica', '13ulica'], ['TTV', 'ttv']]) assert.strictEqual(C.epgName(a), b, a);
assert.deepStrictEqual(C.freeEpg('PL'), ['https://epg.ovh/pl.gz', 'https://iptv-epg.org/files/epg-pl.xml.gz', 'https://epgshare01.online/epgshare01/epg_ripper_PL1.xml.gz']); assert.deepStrictEqual(C.freeEpg('@ar'), []); assert.deepStrictEqual(C.freeEpg('@en'), ['https://iptv-epg.org/files/epg-gb.xml.gz']);
(async () => { // filmy z serwera czytane na bieżąco: kawałki w dowolnym miejscu, klamry w tekście, uszkodzona pozycja, ucięta odpowiedź
  const body = (t, k) => { const b = new TextEncoder().encode(t); return new ReadableStream({ start(c) { for (let i = 0; i < b.length; i += k) c.enqueue(b.slice(i, i + k)); c.close(); } }); };
  const items = [{ stream_id: 1, name: 'Ala {ma} "kota" \\', c: [1, { x: [2] }] }, { stream_id: 2, name: 'Żółć ]}' }, { stream_id: 3 }];
  for (const k of [1, 2, 3, 7, 1000]) { const got = []; const q = await C.jsonItems(body(' \n' + JSON.stringify(items), k), (o) => got.push(o)); assert.deepStrictEqual(got, items); assert.deepStrictEqual(q, { n: 3, ok: true }); }
  let got = []; let q = await C.jsonItems(body('[{"a":1},{"a":,},{"a":3}]', 4), (o) => got.push(o.a)); assert.deepStrictEqual([got, q.ok], [[1, 3], true]);
  got = []; q = await C.jsonItems(body('[{"a":1},{"a":2},{"a"', 5), (o) => got.push(o.a)); assert.deepStrictEqual([got, q.ok], [[1, 2], false]);
  q = await C.jsonItems(body('{"user_info":{}}', 5), () => assert.fail()); assert.deepStrictEqual(q, { n: 0, ok: false });
  const t0 = Date.now(); let n = 0; const one = JSON.stringify({ stream_id: 1, name: 'Film '.repeat(20), plot: 'x'.repeat(400) }) + ','; const chunk = new TextEncoder().encode(one.repeat(2000)); let sent = 0; const big = new ReadableStream({ pull(c) { if (!sent) c.enqueue(new TextEncoder().encode('[')); if (sent++ < 80) c.enqueue(chunk); else { c.enqueue(new TextEncoder().encode('{"stream_id":2}]')); c.close(); } } });
  q = await C.jsonItems(big, () => { n++; }); assert.deepStrictEqual([n, q.ok], [160001, true]); console.log('OK lista filmów ' + Math.round(80 * chunk.length / 1048576) + ' MB w ' + (Date.now() - t0) + ' ms');
})().catch((e) => { console.error(e); process.exit(1); });

{ const M = 60000, x = (a, b, t) => [a * M, b * M, t, '']; // przewodnik: pozycje nie nachodzą na siebie, drugie źródło tylko uzupełnia
  assert.deepStrictEqual(C.mergeProgs([x(0, 30, 'A'), x(60, 90, 'C')], [x(0, 31, 'a'), x(10, 20, 'zz'), x(30, 60, 'B'), x(90, 100, 'D')]).map((p) => p[2]).join(''), 'ABCD');
  assert.deepStrictEqual(C.mergeProgs(null, [x(0, 40, 'A'), x(30, 60, 'B'), x(30, 45, 'b')]).map((p) => p[0] / M + '-' + p[1] / M + p[2]), ['0-30A', '30-60B']); console.log('OK przewodnik bez nakładania'); }

/* treści dla dorosłych: nazwy grup, kanałów i filmów */
{ const yes = ['|PL| EROTYCZNE', 'XXX', 'PL| DLA DOROSŁYCH', 'For Adults', 'FR| ADULTES', 'DE| Erotik', 'RU| Для взрослых', '18+', 'TR| YETİŞKİN', 'CZ| PRO DOSPĚLÉ'], no = ['PL| FILMOWE', 'Adult Swim', 'FILMY 2018+', 'Essex', 'BAJKI', 'PL| KRYMINALNE', 'MARVEL/DC'];
  for (const x of yes) assert.ok(C.adultGroup(x), x); for (const x of no) assert.ok(!C.adultGroup(x), x);
  for (const x of ['PL| PLAYBOY TV', 'Hustler TV', 'DORCEL TV HD', 'Русская ночь']) assert.ok(C.adultItem({ name: x, group: 'PL' }), x); for (const x of ['PL| TVN Style', 'Adult Swim HD', 'MTV 80s', 'Pink TV']) assert.ok(!C.adultItem({ name: x, group: 'PL' }), x);
  for (const x of ['xXx: Reaktywacja (2017)', 'Seks w wielkim mieście', 'Dorośli (2023)', 'Sex Education']) assert.ok(!C.adultItem({ name: x, group: 'PL| KOMEDIE' }, true), x); console.log('OK treści dla dorosłych'); }

{ // portal Stalker
  assert.equal(C.normMac('00-1a-79-12-34-56'), '00:1A:79:12:34:56'); assert.equal(C.normMac('001A79123456'), '00:1A:79:12:34:56'); assert.equal(C.normMac('00:1A:79:12:34'), ''); assert.equal(C.normMac('00:1A:79:12:34:5Z'), '');
  assert.deepEqual(C.stApis('http://a.pl:80/c/'), ['http://a.pl/portal.php', 'http://a.pl/server/load.php', 'http://a.pl/stalker_portal/server/load.php']); assert.equal(C.stApis('http://a.pl/stalker_portal/c/index.html')[0], 'http://a.pl/stalker_portal/server/load.php'); assert.equal(C.stApis('http://a.pl/x/portal.php')[0], 'http://a.pl/x/portal.php');
  assert.equal(C.stLink('ffmpeg http://a.pl/live/1.ts?t=1'), 'http://a.pl/live/1.ts?t=1'); assert.equal(C.stLink('ffrt http://a.pl/play/live.php?mac=1&stream=&extension=ts', 'ffmpeg http://localhost/ch/77_'), 'http://a.pl/play/live.php?mac=1&stream=77&extension=ts'); assert.equal(C.stLink('javascript:alert(1)'), ''); assert.equal(C.stLink(null), '');
  const b = C.stBuild({ id: 'S' }, [{ id: 1, title: 'PL' }], [{ id: 5, name: 'A', cmd: 'ffmpeg http://localhost/ch/5_', tv_genre_id: 1, logo: 'a.png', censored: 1 }, { id: 5, name: 'dubel', cmd: 'x' }, { id: 6, name: 'bez adresu' }], 'http://a.pl/portal.php');
  assert.equal(b.channels.length, 1); assert.equal(b.channels[0].group, 'PL'); assert.equal(b.channels[0].xx, 1); assert.equal(b.channels[0].logo, 'http://a.pl/misc/logos/320/a.png');
  assert.equal(C.stExp({ phone: '0' }, { end_date: '2031-03-05 00:00:00' }), Date.parse('2031-03-05T00:00:00')); assert.equal(C.stExp({ phone: '+48 600 100 200' }), 0); console.log('OK portal Stalker'); }
{ // tytuł z podpisem serwisu, rodzaj programu i kanału
  const got = [], x = C.XmlTv(() => {}, (id, p) => got.push(p)); x.push('<tv><programme start="20260101000000 +0000" stop="20260101010000 +0000" channel="a"><title>Brak źródła. EPG dostarcza serwis http://przyklad.pl. Pokaz nocny I</title><category>serial animowany dla dzieci</category></programme><programme start="20260101000000 +0000" stop="20260101010000 +0000" channel="b"><title>Brak źródła. EPG dostarcza serwis http://przyklad.pl.</title></programme></tv>'); x.end();
  assert.strictEqual(got[0][2], 'Pokaz nocny I'); assert.strictEqual(got[0][4], 'k'); assert.ok(C.epgDummy(got[1][2]) && C.epgDummy('Brak źródła'));
  for (const [name, group, k] of [['PL-VIP| TVN24 FHD', 'PL| VIP', 'n'], ['PL| POLSAT NEWS RAW', '', 'n'], ['PL| NICK JR POLSKA', '', 'k'], ['PL| HBO 2 HD', '', 'm'], ['PL| ELEVEN SPORTS 1', '', 's'], ['PL| TVP 1 HD', 'PL| OGÓLNE', ''], ['Canal+ Sport 2', '', 's']]) assert.strictEqual(C.chanKind({ name, group }), k, name);
  for (const [c, k] of [['Serie A', ''], ['film sportowy', 'm'], ['Filmy i seriale', 'm'], ['serial filmowy', 'e'], ['Nachrichten', 'n']]) assert.strictEqual(C.progKind([c]), k, c); console.log('OK rodzaje programów');
}

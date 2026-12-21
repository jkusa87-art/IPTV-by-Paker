'use strict';
const assert=require('node:assert/strict');
const F=require('../shared/free-tv.js');
const json=require('../shared/free-tv-catalog.json');
assert.deepEqual(F.normalize(json),F.seed);
assert(F.seed.channels.length>=12);
assert(new Set(F.seed.channels.map(c=>c.country)).size>=8);
assert(F.filter(F.seed,{country:'PL'}).every(c=>c.country==='PL'));
assert.equal(F.filter(F.seed,{query:'nasa'})[0].id,'nasa');
assert(F.filter(F.seed,{language:'fr',category:'news'}).every(c=>c.language==='fr'&&c.category==='news'));
assert.deepEqual(F.filter(F.seed,{favs:new Set(['nasa'])}).map(c=>c.id),['nasa']);
assert.deepEqual(F.filter(F.seed,{query:'unknown no match'}),[]);
for(const url of ['http://www.nasa.gov/live/','https://evil.example/live','https://evil@www.nasa.gov/live/','https://www.nasa.gov:8080/live/','javascript:alert(1)','https://www.youtube.com/redirect?q=evil','https://www.nasa.gov.evil.test/live/']){
 const d=structuredClone(json);d.channels[0].url=url;assert.throws(()=>F.normalize(d),undefined,url);
}
for(const patch of [{id:json.channels[1].id},{url:json.channels[1].url},{country:'Poland'},{account:'false'}]){
 const d=structuredClone(json);Object.assign(d.channels[0],patch);assert.throws(()=>F.normalize(d));
}
assert.throws(()=>F.normalize({schema:2,channels:[]}));
console.log('PASS Paker Free TV: bundled catalog, filters, favorites, invalid URLs, duplicates and schema');

const registry=require('../shared/free-tv-registry.json');
const expanded=F.normalize({...json,checked:'2026-12-21',channels:[...json.channels,...registry].map(c=>({...c,pageStatus:'reachable'}))});
assert.equal(expanded.channels.length,json.channels.length+registry.length);
assert.equal(F.filter(expanded,{category:'public'})[0].id,'un-webtv');
assert.deepEqual(F.sort(expanded.channels,'name').map(c=>c.name),expanded.channels.map(c=>c.name).sort((a,b)=>a.localeCompare(b)));
for(const mode of ['country','category']) {
 const key=mode;const sorted=F.sort(expanded.channels,mode);
 assert.deepEqual(sorted.map(c=>c[key]),sorted.map(c=>c[key]).sort((a,b)=>a.localeCompare(b)));
}
for(const patch of [{pageStatus:'playing'},{url:'https://www.nasa.gov/some-other-page'},{name:'Unverified'},{id:'unapproved'}]){
 const d=structuredClone(json);Object.assign(d.channels[0],patch);assert.throws(()=>F.normalize(d));
}
console.log('PASS official registry, status, sorting and exact source validation');

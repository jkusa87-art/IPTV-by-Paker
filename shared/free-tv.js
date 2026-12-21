/* Paker Free TV: reviewed links to broadcasters' own players.
 * Only HTTPS official destinations. No extracted streams, credentials or automatic playback.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PakerFreeTV=api;})(typeof globalThis !== 'undefined'?globalThis:this,function(){
  'use strict';
  const seed = {
  "schema": 1,
  "reviewed": "2026-12-21",
  "channels": [
    {
      "id": "tvp-vod",
      "name": "TVP VOD – TV",
      "country": "PL",
      "language": "pl",
      "category": "general",
      "url": "https://vod.tvp.pl/",
      "account": true
    },
    {
      "id": "euronews-pl",
      "name": "Euronews Polska",
      "country": "FR",
      "language": "pl",
      "category": "news",
      "url": "https://pl.euronews.com/live",
      "account": false
    },
    {
      "id": "euronews-en",
      "name": "Euronews English",
      "country": "FR",
      "language": "en",
      "category": "news",
      "url": "https://www.euronews.com/live",
      "account": false
    },
    {
      "id": "france24-fr",
      "name": "France 24",
      "country": "FR",
      "language": "fr",
      "category": "news",
      "url": "https://www.youtube.com/watch?v=a47ckXKZjxI",
      "account": false
    },
    {
      "id": "france24-en",
      "name": "France 24 English",
      "country": "FR",
      "language": "en",
      "category": "news",
      "url": "https://www.youtube.com/watch?v=HvZt-nh9sGg",
      "account": false
    },
    {
      "id": "dw",
      "name": "DW News",
      "country": "DE",
      "language": "en",
      "category": "news",
      "url": "https://www.youtube.com/channel/UCknLrEdhRCp1aegoMqRaCZg",
      "account": false
    },
    {
      "id": "sky",
      "name": "Sky News",
      "country": "GB",
      "language": "en",
      "category": "news",
      "url": "https://news.sky.com/watch-live",
      "account": false
    },
    {
      "id": "aj",
      "name": "Al Jazeera English",
      "country": "QA",
      "language": "en",
      "category": "news",
      "url": "https://www.aljazeera.com/video/live",
      "account": false
    },
    {
      "id": "abc-au",
      "name": "ABC News Australia",
      "country": "AU",
      "language": "en",
      "category": "news",
      "url": "https://iview.abc.net.au/show/abc-news-24",
      "account": false
    },
    {
      "id": "nasa",
      "name": "NASA Live",
      "country": "US",
      "language": "en",
      "category": "science",
      "url": "https://www.nasa.gov/live/",
      "account": false
    },
    {
      "id": "ebs",
      "name": "Europe by Satellite",
      "country": "BE",
      "language": "en",
      "category": "news",
      "url": "https://audiovisual.ec.europa.eu/en/ebs/live/1",
      "account": false
    },
    {
      "id": "ebs-plus",
      "name": "Europe by Satellite+",
      "country": "BE",
      "language": "en",
      "category": "news",
      "url": "https://audiovisual.ec.europa.eu/en/ebs/live/2",
      "account": false
    }
  ]
};
  const endpoint = 'https://raw.githubusercontent.com/jkusa87-art/IPTV-by-Paker/free-tv-data/catalog.json';
  const candidates = [{"id":"euronews-ar","name":"Euronews العربية","country":"FR","language":"ar","category":"news","url":"https://ar.euronews.com/live","account":false},{"id":"euronews-de","name":"Euronews Deutsch","country":"FR","language":"de","category":"news","url":"https://de.euronews.com/live","account":false},{"id":"euronews-el","name":"Euronews Ελληνικά","country":"FR","language":"el","category":"news","url":"https://el.euronews.com/live","account":false},{"id":"euronews-es","name":"Euronews Español","country":"FR","language":"es","category":"news","url":"https://es.euronews.com/live","account":false},{"id":"euronews-fa","name":"Euronews فارسی","country":"FR","language":"fa","category":"news","url":"https://fa.euronews.com/live","account":false},{"id":"euronews-fr","name":"Euronews Français","country":"FR","language":"fr","category":"news","url":"https://fr.euronews.com/live","account":false},{"id":"euronews-hu","name":"Euronews Magyar","country":"FR","language":"hu","category":"news","url":"https://hu.euronews.com/live","account":false},{"id":"euronews-it","name":"Euronews Italiano","country":"FR","language":"it","category":"news","url":"https://it.euronews.com/live","account":false},{"id":"euronews-pt","name":"Euronews Português","country":"FR","language":"pt","category":"news","url":"https://pt.euronews.com/live","account":false},{"id":"euronews-ru","name":"Euronews Русский","country":"FR","language":"ru","category":"news","url":"https://ru.euronews.com/live","account":false},{"id":"euronews-tr","name":"Euronews Türkçe","country":"FR","language":"tr","category":"news","url":"https://tr.euronews.com/live","account":false},{"id":"un-webtv","name":"UN Web TV","country":"US","language":"en","category":"public","url":"https://webtv.un.org/","account":false}];
  const approved = new Map([...seed.channels,...candidates].map(c=>[c.id,c]));
  const allowed = new Set([...approved.values()].map(c=>new URL(c.url).hostname));
  const categories = ['general','news','science','public'];
  function normalize(doc){
    if (!doc || doc.schema!==1 || !/^\d{4}-\d{2}-\d{2}$/.test(doc.reviewed) || !Array.isArray(doc.channels) || doc.channels.length<1 || doc.channels.length>500) throw new Error('Invalid catalog');
    if(doc.checked!==undefined && !/^\d{4}-\d{2}-\d{2}$/.test(doc.checked))throw new Error('Invalid check date');
    const ids=new Set(), urls=new Set();
    const channels=doc.channels.map(c=>{
      if(!c || !/^[a-z0-9-]{1,60}$/.test(c.id) || ids.has(c.id) || typeof c.name!=='string' || !c.name.trim() || c.name.length>100 || !/^[A-Z]{2}$/.test(c.country) || !/^[a-z]{2}$/.test(c.language) || !categories.includes(c.category) || typeof c.account!=='boolean' || typeof c.url!=='string' || c.url.length>500) throw new Error('Invalid channel');
      const u=new URL(c.url);
      if(u.protocol!=='https:' || u.port || u.username || u.password || !allowed.has(u.hostname) || urls.has(u.href)) throw new Error('Unapproved or duplicate URL');
      // Keep video-platform links limited to explicitly reviewed videos/channels, never arbitrary redirects.
      if(u.hostname==='www.youtube.com' && !(/^\/channel\/UC[A-Za-z0-9_-]+$/.test(u.pathname) && !u.search || u.pathname==='/watch' && /^\?v=[A-Za-z0-9_-]{11}$/.test(u.search))) throw new Error('Invalid video URL');
      if(u.hash || (u.hostname!=='www.youtube.com' && u.search)) throw new Error('Unexpected URL parameters');
      const approvedChannel=approved.get(c.id);
      if(!approvedChannel || ['name','country','language','category','url','account'].some(k=>c[k]!==approvedChannel[k]))throw new Error('Unreviewed source');
      if(c.pageStatus!==undefined && !['reachable','unavailable','unknown'].includes(c.pageStatus))throw new Error('Invalid page status');
      ids.add(c.id);urls.add(u.href);
      return {id:c.id,name:c.name.trim(),country:c.country,language:c.language,category:c.category,url:u.href,account:c.account,...(c.pageStatus!==undefined?{pageStatus:c.pageStatus}:{})};
    });
    if(seed.channels.some(c=>!ids.has(c.id)))throw new Error('Incomplete catalog');
    return {schema:1,reviewed:doc.reviewed,...(doc.checked?{checked:doc.checked}:{}),channels};
  }
  function fold(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l');}
  function filter(doc,opts={}){
    const q=fold(opts.query).trim();
    return doc.channels.filter(c=>(!opts.country||c.country===opts.country)&&(!opts.language||c.language===opts.language)&&(!opts.category||c.category===opts.category)&&(!opts.favs||opts.favs.has(c.id))&&(!q||fold([c.name,c.country,c.language,c.category,opts.countryName?.(c.country),opts.languageName?.(c.language),opts.categoryName?.(c.category)].join(' ')).includes(q)));
  }
  function sort(channels,mode='country',names={}) {
    const cmp=(a,b)=>a.localeCompare(b,names.locale);
    const country=c=>names.countryName?.(c.country)||c.country;
    const category=c=>names.categoryName?.(c.category)||c.category;
    return [...channels].sort((a,b)=>(mode==='name'?cmp(a.name,b.name):mode==='category'?cmp(category(a),category(b))||cmp(country(a),country(b)):cmp(country(a),country(b))||cmp(category(a),category(b)))||cmp(a.name,b.name)||cmp(a.id,b.id));
  }
  return {seed:normalize(seed),normalize,filter,sort,endpoint};
});

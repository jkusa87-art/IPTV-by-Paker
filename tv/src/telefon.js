/* Lista z telefonu na telewizorze Samsung i LG. Program w telewizorze nie może przyjmować połączeń z sieci, więc telefon i telewizor
   spotykają się na publicznych brokerach MQTT (te same co w Pomocy i Dostępie Zdalnym). Klucz jest tylko w kodzie QR (część adresu po „#”, której
   przeglądarka nie wysyła). Broker widzi losowy temat i zaszyfrowane bajty (NaCl secretbox), a nic nie jest na nim zapisywane.
   Ten sam plik działa w telewizorze i na stronie pakersoft.com/iptv-tv/telefon/. GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function (root) {
  'use strict';
  var N = root.nacl, HOSTS = [['wss://broker.emqx.io:8084/mqtt', 'ws://broker.emqx.io:8083/mqtt'], ['wss://broker.hivemq.com:8884/mqtt', 'ws://broker.hivemq.com:8000/mqtt']];
  function bytes(s) { s = unescape(encodeURIComponent(s)); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function text(a) { var s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return decodeURIComponent(escape(s)); }
  function hex(a) { var s = ''; for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16); return s; }
  function join() { var n = 0, i, o, at = 0; for (i = 0; i < arguments.length; i++) n += arguments[i].length; o = new Uint8Array(n); for (i = 0; i < arguments.length; i++) { o.set(arguments[i], at); at += arguments[i].length; } return o; }
  function toUrl(a) { return btoa(String.fromCharCode.apply(null, a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function fromUrl(s) { try { s = atob(s.replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { return null; } if (s.length !== 32) return null; var a = new Uint8Array(32); for (var i = 0; i < 32; i++) a[i] = s.charCodeAt(i); return a; }
  /* z klucza z kodu QR powstają osobno: temat, klucz w stronę telewizora i klucz odpowiedzi */
  function part(key, name) { return N.hash(join(bytes(name), key)).subarray(0, 32); }
  function seal(k, o) { var n = N.randomBytes(24); return join(n, N.secretbox(bytes(JSON.stringify(o)), n, k)); }
  function open(k, a) { try { var b = a.length > 40 && N.secretbox.open(a.subarray(24), a.subarray(0, 24), k); return b ? JSON.parse(text(b)) : null; } catch (e) { return null; } }

  /* ---------- tyle MQTT 3.1.1, ile trzeba: połączenie, jeden temat, wiadomości bez zapisywania na serwerze ---------- */
  function str(s) { var b = bytes(s); return join([b.length >> 8, b.length & 255], b); }
  function packet(type, body) { var n = body.length, l = []; do { var d = n % 128; n = Math.floor(n / 128); l.push(n ? d | 128 : d); } while (n); return join([type], l, body); }
  function line(urls, topic, got, up) { // połączenie z jednym brokerem; po zerwaniu próbuje dalej
    var ws = null, ready = false, dead = false, turn = 0, tm = 0, ping = 0, buf = new Uint8Array(0);
    function again() { clearInterval(ping); ready = false; ws = null; if (!dead) { clearTimeout(tm); tm = setTimeout(start, Math.min(8000, 1000 * ++turn)); } }
    function start() {
      if (dead) return; var w; buf = new Uint8Array(0);
      try { w = ws = new WebSocket(urls[turn % urls.length], 'mqtt'); } catch (e) { again(); return; } w.binaryType = 'arraybuffer';
      var slow = setTimeout(function () { if (!ready) w.close(); }, 9000);
      w.onopen = function () { w.send(packet(0x10, join(str('MQTT'), [4, 2, 0, 60], str('paker' + hex(N.randomBytes(8))))).buffer); };
      w.onclose = function () { clearTimeout(slow); if (ws === w) again(); }; w.onerror = function () { /* po błędzie przychodzi onclose */ };
      w.onmessage = function (e) {
        if (typeof e.data === 'string') return; buf = join(buf, new Uint8Array(e.data));
        for (;;) {
          var n = 0, m = 1, i = 1, d; do { if (i >= buf.length) return; d = buf[i++]; n += (d & 127) * m; m *= 128; } while (d & 128 && i < 5);
          if (n > 200000) { w.close(); return; } if (buf.length < i + n) return;
          var t = buf[0] >> 4, q = buf[0] >> 1 & 3, b = buf.subarray(i, i + n); buf = buf.slice(i + n);
          if (t === 2) { if (b[1]) { w.close(); return; } w.send(packet(0x82, join([0, 1], str(topic), [0])).buffer); ping = setInterval(function () { try { w.send(new Uint8Array([0xc0, 0]).buffer); } catch (x) { /* zerwane */ } }, 30000); }
          else if (t === 9) { clearTimeout(slow); if (b[2] === 128) { w.close(); return; } ready = true; turn = 0; up(); }
          else if (t === 3) got(b.subarray(2 + (b[0] << 8 | b[1]) + (q ? 2 : 0)));
        }
      };
    }
    start();
    return { send: function (to, a) { if (ready) try { ws.send(packet(0x30, join(str(to), a)).buffer); return true; } catch (e) { /* zerwane */ } return false; }, stop: function () { dead = true; clearTimeout(tm); clearInterval(ping); if (ws) try { ws.close(); } catch (e) { /* już zamknięte */ } } };
  }
  function meet(key, mine, other, got, up, secure) {
    var topic = 'paker/iptv/' + hex(part(key, 'temat')).slice(0, 32) + '/', l = HOSTS.map(function (u) { return line(secure ? u.slice(0, 1) : u, topic + mine, got, up); });
    return { send: function (a) { return l.filter(function (x) { return x.send(topic + other, a); }).length; }, stop: function () { l.forEach(function (x) { x.stop(); }); } };
  }

  root.PakerTelefon = {
    /* telewizor: got(tekst JSON) najwyżej raz, up() gdy któryś serwer odpowiedział; działa do zamknięcia okna, najdłużej 15 minut */
    tv: function (got, up) {
      var key = N.randomBytes(32), k = part(key, 'do telewizora'), back = part(key, 'do telefonu'), done = false, m = null, end = 0;
      function stop() { clearTimeout(end); if (m) m.stop(); m = null; }
      m = meet(key, 'tv', 'tel', function (a) {
        var o = open(k, a); if (!o || typeof o !== 'object' || !o.id) return; if (m) m.send(seal(back, { ok: o.id })); // potwierdzenie także dla powtórzonej wiadomości
        if (done) return; done = true; got(JSON.stringify(o.d));
      }, up || function () { /* bez znaczenia */ }, false);
      end = setTimeout(stop, 900000);
      return { key: toUrl(key), stop: function () { if (done) setTimeout(stop, 4000); else stop(); } };
    },
    /* telefon: done(true), gdy telewizor potwierdził, a done(false) po 25 sekundach bez odpowiedzi */
    phone: function (code, d, done) {
      var key = fromUrl(code); if (!key) { done(false); return; }
      var id = hex(N.randomBytes(8)), box = seal(part(key, 'do telewizora'), { id: id, d: d }), back = part(key, 'do telefonu'), m = null, over = false, rep = 0, lim = 0;
      function end(ok) { if (over) return; over = true; clearInterval(rep); clearTimeout(lim); m.stop(); done(ok); }
      m = meet(key, 'tel', 'tv', function (a) { var o = open(back, a); if (o && o.ok === id) end(true); }, function () { if (!over) m.send(box); }, true);
      rep = setInterval(function () { m.send(box); }, 3000); lim = setTimeout(function () { end(false); }, 25000);
    },
    valid: function (code) { return !!fromUrl(code || ''); }
  };
})(this);

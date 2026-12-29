/* IPTV by Paker na telewizorach Samsung (Tizen) i LG (webOS): przyciski pilota, odtwarzacz AVPlay Samsunga, wyjście i powrót do programu.
   GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function () {
  'use strict';
  var tizen = window.tizen, lg = window.webOSSystem || window.PalmSystem, H = document.documentElement;
  function exit() {
    if (tizen) { try { tizen.application.getCurrentApplication().exit(); return; } catch (e) { /* podgląd w przeglądarce */ } }
    if (lg && lg.platformBack) lg.platformBack(); else window.close();
  }
  function flexGap() { // starsze telewizory znają odstępy tylko w siatce, a nie w wierszach
    var a = document.createElement('div'); a.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    a.appendChild(document.createElement('div')); a.appendChild(document.createElement('div')); H.appendChild(a);
    var ok = a.scrollHeight === 1; a.parentNode.removeChild(a); return ok;
  }
  if (!flexGap()) H.classList.add('nogap');

  /* ---------- odtwarzacz Samsunga (AVPlay): zna MPEG-TS, HLS, HEVC i Dolby. Obraz leży pod stroną, a wymiary zawsze liczą się jak na ekranie 1920 × 1080 ---------- */
  function avPlay() {
    var V = window.webapis && window.webapis.avplay; if (!V) return null;
    var turn = 0, box = null, ready = false, area = null, live = true;
    function tell(s, i) { if (window.IPTV && window.IPTV.onPlayer) window.IPTV.onPlayer(s, i); }
    function state() { try { return V.getState(); } catch (e) { return 'NONE'; } }
    function place() { if (!area) return; try { V.setDisplayRect(area[0], area[1], area[2], area[3]); V.setDisplayMethod(area[4]); } catch (e) { /* jeszcze nie otwarty */ } }
    function pos(ms, playing) { var d = 0; if (!live) try { d = V.getDuration(); } catch (e) { /* na żywo */ } if (window.IPTV && window.IPTV.onPos) window.IPTV.onPos(+ms || 0, d, playing); }
    function tracks() {
      var out = [], cur = -1; try { V.getCurrentStreamInfo().forEach(function (t) { if (t.type === 'AUDIO') cur = t.index; }); } catch (e) { /* bez wyboru */ }
      try { V.getTotalTrackInfo().forEach(function (t) { if (t.type !== 'AUDIO') return; var x = {}; try { x = JSON.parse(t.extra_info); } catch (e) { /* bez opisu */ } out.push({ type: 'audio', lang: String(x.language || '').trim(), label: '', ch: parseInt(x.channels, 10) || 0, sel: t.index === cur, i: t.index }); }); } catch (e) { /* brak */ }
      if (window.IPTV && window.IPTV.onTracks) window.IPTV.onTracks(JSON.stringify(out));
    }
    return {
      open: function (url, o) {
        this.close(); var my = ++turn; live = o.live;
        if (!box) { box = document.createElement('object'); box.type = 'application/avplayer'; box.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:-1'; document.body.insertBefore(box, document.body.firstChild); }
        function fail(e) { if (my === turn) tell('error', String((e && e.name) || e || 'avplay').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 60)); }
        V.open(url);
        if (o.ua) try { V.setStreamingProperty('USER_AGENT', o.ua); } catch (e) { /* starszy telewizor */ }
        var sec = { s: 4, m: 6, l: 10 }[o.buffer] || 6; try { V.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', sec); V.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', sec); } catch (e) { /* zostaje domyślny */ }
        V.setListener({
          onbufferingstart: function () { if (my === turn) tell('buffering'); }, onbufferingcomplete: function () { if (my === turn && ready) tell('playing'); },
          oncurrentplaytime: function (ms) { if (my === turn && ready) pos(ms, state() === 'PLAYING'); },
          onstreamcompleted: function () { if (my === turn) tell('ended'); }, onerror: fail
        });
        place();
        V.prepareAsync(function () {
          if (my !== turn) return; place();
          function go() { if (my !== turn) return; try { V.play(); ready = true; tell('playing'); setTimeout(function () { if (my === turn) tracks(); }, 1500); } catch (e) { fail(e); } }
          if (o.start > 0 && !live) try { V.seekTo(Math.round(o.start * 1000), go, go); return; } catch (e) { /* bez przewijania */ }
          go();
        }, fail);
      },
      close: function () { turn++; ready = false; var s = state(); if (s === 'NONE') return; try { if (s !== 'IDLE') V.stop(); } catch (e) { /* już stoi */ } try { V.close(); } catch (e) { /* już zamknięty */ } },
      rect: function (r, a) { var k = 1920 / innerWidth, m = { fill: 'PLAYER_DISPLAY_MODE_FULL_SCREEN', zoom: 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO' }[a] || 'PLAYER_DISPLAY_MODE_LETTER_BOX'; area = [Math.round(r.x * k), Math.round(r.y * k), Math.round(r.w * k), Math.round(r.h * k), m]; place(); },
      seek: function (sec) { if (ready) try { V.seekTo(Math.round(sec * 1000), function () { pos(sec * 1000, state() === 'PLAYING'); }, function () { /* nie da się przewinąć */ }); } catch (e) { /* na żywo */ } },
      pause: function () { try { if (state() === 'PLAYING') { V.pause(); pos(V.getCurrentTime(), false); } else { V.play(); pos(V.getCurrentTime(), true); } } catch (e) { /* jeszcze się łączy */ } },
      track: function (i) { try { V.setSelectTrack('AUDIO', i); } catch (e) { /* niedostępna */ } }
    };
  }
  window.PakerTv = true;
  window.PakerTvApp = { name: tizen ? 'samsung' : 'lg', version: '__VERSION__', av: avPlay(), exit: exit };

  /* ---------- pilot ---------- */
  if (tizen && tizen.tvinputdevice) ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaRewind', 'MediaFastForward', 'ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Info'].forEach(function (k) {
    try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* pilot bez tego klawisza */ }
  });
  var KEYS = { 10009: 'back', 461: 'back', 27: 'back', 10252: 'pause', 415: 'pause', 19: 'pause', 413: 'pause', 417: 'pgdn', 412: 'pgup', 427: 'chup', 428: 'chdown', 33: 'chup', 34: 'chdown', 457: 'info', 403: 'menu', 404: 'search', 405: 'tracks', 406: 'info' };
  window.addEventListener('keydown', function (e) {
    var k = KEYS[e.keyCode], a = document.activeElement, R = window.IPTV; if (!R || !R.key || !e.isTrusted) return;
    if (k) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat || /^(ch|pg)/.test(k)) R.key(k); return; }
    var n = e.keyCode >= 48 && e.keyCode <= 57 ? e.keyCode - 48 : e.keyCode >= 96 && e.keyCode <= 105 ? e.keyCode - 96 : -1; // cyfry z pilota bez nazwy klawisza
    if (n >= 0 && !/^\d$/.test(e.key) && !(a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) { e.stopImmediatePropagation(); document.dispatchEvent(new KeyboardEvent('keydown', { key: String(n), bubbles: true, cancelable: true })); }
  }, true);
  document.addEventListener('visibilitychange', function () { if (window.IPTV_SLEEP) window.IPTV_SLEEP(document.hidden); });
})();

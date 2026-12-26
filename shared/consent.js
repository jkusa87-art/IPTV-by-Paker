/* Okna o plikach cookie na stronach serwisów. MODE: 'reject' odrzuca zbędne, 'accept' akceptuje wszystkie (tylko na wyraźne życzenie z ustawień).
   Nie dotyka regulaminów, wieku, logowania ani zakupów – wyłącznie okien zgody na pliki cookie. */
(function (MODE) {
  'use strict';
  if (window.__pakerConsent) return; window.__pakerConsent = true;
  var yes = MODE === 'accept', left = 40, clicks = 0, last = null;
  var shown = function (e) { if (!e) return false; var r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  var q = function (s) { return document.querySelector(s); };
  /* znane systemy zgód: pasek i jego przyciski (akceptuj | odrzuć) */
  var KNOWN = [
    ['#onetrust-banner-sdk', '#onetrust-accept-btn-handler', '#onetrust-reject-all-handler,.ot-pc-refuse-all-handler', function () { return window.OneTrust && (yes ? window.OneTrust.AllowAll : window.OneTrust.RejectAll); }],
    ['#didomi-notice,#didomi-popup', '#didomi-notice-agree-button', '#didomi-notice-disagree-button,.didomi-continue-without-agreeing', function () { return window.Didomi && (yes ? window.Didomi.setUserAgreeToAll : window.Didomi.setUserDisagreeToAll); }],
    ['#CybotCookiebotDialog', '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll,#CybotCookiebotDialogBodyButtonAccept', '#CybotCookiebotDialogBodyButtonDecline'],
    ['#sp-cc', '#sp-cc-accept', '#sp-cc-rejectall-link,#sp-cc-rejectall-container a'],
    ['[data-a-target="consent-banner"],.consent-banner', '[data-a-target="consent-banner-accept"]', '[data-a-target="consent-banner-reject"],[data-a-target="consent-banner-decline"]'],
    ['#truste-consent-track', '#truste-consent-button', '#truste-consent-required'],
    ['#usercentrics-root', '', '', function () { return window.UC_UI && (yes ? window.UC_UI.acceptAllConsents : window.UC_UI.denyAllConsents); }]
  ];
  var YES = /^(akceptuj[eę]?|akceptuj[eę]? (wszystkie|wszystko)( pliki cookie| cookies)?|zaakceptuj( wszystkie| wszystko)?( pliki cookie)?|(za)?akceptuj[eę]?( wszystkie| wszystko)? i (zamknij|przejd[zź] dalej|przejd[zź] do serwisu|kontynuuj)|accept (and|&) (close|continue)|zgadzam si[eę]|przejd[zź] do serwisu|accept|accept all( cookies)?|allow all( cookies)?|i agree|agree|alle akzeptieren|tout accepter|aceptar todo|accetta tutto)$/;
  var NO = /^(odrzu[cć]( wszystkie| wszystko| opcjonalne| zb[eę]dne)?|odrzucam( wszystkie)?|nie zgadzam si[eę]|(akceptuj[eę]? )?tylko (niezb[eę]dne|obowi[aą]zkowe|wymagane)|kontynuuj bez (akceptacji|akceptowania|zgody)|reject|reject all( cookies)?|decline( all| optional cookies)?|(only|use) necessary( cookies)?( only)?|necessary only|continue without accepting|alle ablehnen|ablehnen|tout refuser|refuser|rechazar todo|rifiuta tutto)$/;
  /* zgoda na śledzenie bez słowa „cookie” (np. Dailymotion): mowa o partnerach i danych osobowych */
  var PART = /(IAB|zaufan\w+|our|nasi\w*)[\s\S]{0,40}partner[\s\S]*(tracker|personal data|dan\w+ osobow)|(tracker|personal data|dan\w+ osobow)[\s\S]*(IAB|zaufan\w+)[\s\S]{0,20}partner/i;
  function press(b) { if (!b || b === last && clicks > 1) return false; last = b; clicks++; b.click(); return true; }
  function known() {
    for (var i = 0; i < KNOWN.length; i++) {
      var k = KNOWN[i], box = q(k[0]); if (!box || k[0] !== '#usercentrics-root' && !shown(box)) continue;
      var list = (yes ? k[1] : k[2]) ? Array.prototype.slice.call(document.querySelectorAll(yes ? k[1] : k[2])) : [], b = list.filter(shown)[0];
      if (b) return press(b);
      var f = k[3] && k[3](); if (typeof f === 'function' && clicks < 3) { clicks++; try { f.call(k[0].indexOf('onetrust') > 0 ? window.OneTrust : k[0].indexOf('didomi') > 0 ? window.Didomi : window.UC_UI); if (window.OneTrust && window.OneTrust.Close && k[0].indexOf('onetrust') > 0) window.OneTrust.Close(); } catch (e) { /* inna wersja */ } return true; }
      if (list[0]) return press(list[0]);
    }
    return false;
  }
  /* inne okna: przycisk o jednoznacznym napisie w oknie, które mówi o plikach cookie i nie zawiera formularza */
  function other() {
    var all = document.querySelectorAll('button,[role=button],a,input[type=button],input[type=submit]');
    for (var i = 0; i < all.length && i < 1500; i++) {
      var b = all[i], t = (b.textContent || b.value || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/[.!✕×]+$/, ''); if (t.length > 45 || !(yes ? YES : NO).test(t) || !shown(b)) continue;
      for (var p = b.parentElement, n = 0; p && p !== document.body && n < 9; p = p.parentElement, n++) {
        var s = getComputedStyle(p); if (s.position !== 'fixed' && s.position !== 'sticky' && p.getAttribute('role') !== 'dialog' && p.getAttribute('aria-modal') !== 'true' && p.tagName !== 'DIALOG' && !PART.test((p.textContent || '').slice(0, 6000))) continue;
        var x = (p.textContent || '').slice(0, 6000);
        if ((/cookie|ciastecz/i.test(x) || PART.test(x)) && !/18\+|uko[nń]czone 18|over 18|years old|subskrypcj|subscribe/i.test(x) && !p.querySelector('input[type=password],input[type=email],input[type=tel]')) return press(b);
        break;
      }
    }
    return false;
  }
  var t = setInterval(function () { try { if (known() || other()) left = Math.min(left, 12); } catch (e) { /* strona w trakcie zmian */ } if (--left <= 0 || clicks > 5) clearInterval(t); }, 500);
})('__MODE__');

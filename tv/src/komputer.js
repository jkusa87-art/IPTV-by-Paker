/* Program otwarty z komputera w domu: każde zapytanie poza ten komputer idzie przez niego (desktop/telewizor.js). Działa na stronie i w wątku w tle.
   GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function (g) {
  'use strict';
  var own = g.location.origin + '/';
  function via(u) { u = String(u); return /^https?:\/\//i.test(u) && u.indexOf(own) !== 0 ? own + 'p?u=' + encodeURIComponent(u) : u; }
  var ask = g.fetch; g.fetch = function (u, o) { return ask.call(g, typeof u === 'string' || u instanceof URL ? via(u) : u, o && o.credentials ? Object.assign({}, o, { credentials: 'same-origin' }) : o); };
  var open = g.XMLHttpRequest.prototype.open; g.XMLHttpRequest.prototype.open = function (m, u) { var a = Array.prototype.slice.call(arguments); a[1] = via(u); return open.apply(this, a); };
  g.PakerKomputer = via;
  /* kanał, którego telewizor nie umie pokazać: komputer zamienia dźwięk lub obraz i podaje gotowy strumień */
  via.ffOpen = function (o) { return ask.call(g, own + 'ff?u=' + encodeURIComponent(o.url) + '&s=' + (o.start || 0) + '&h=' + (o.hevc ? 1 : 0) + '&t=' + (o.hevc10 ? 1 : 0), { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('start'); return r.json(); }).then(function (q) { if (q.url) q.url = own + q.url.slice(1); return q; }); };
})(self);

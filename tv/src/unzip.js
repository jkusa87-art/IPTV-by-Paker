/* Rozpakowywanie gzip w telewizorach bez DecompressionStream (Chromium starsze niż 80): przewodniki TV przychodzą spakowane. Potrzebuje fflate. Działa też w wątku worker.js. */
(function (g) {
  if (g.DecompressionStream) return;
  var RS = g.ReadableStream, old = RS && RS.prototype.pipeThrough;
  g.DecompressionStream = function (f) { this.paker = f; };
  if (RS) RS.prototype.pipeThrough = function (t, o) {
    if (!t || !t.paker) return old.call(this, t, o);
    var rd = this.getReader(), z = t.paker === 'gzip' ? new g.fflate.Gunzip() : new g.fflate.Inflate(), out = [];
    z.ondata = function (d) { if (d && d.length) out.push(d); };
    return new RS({
      pull: function (c) {
        return rd.read().then(function next(x) {
          z.push(x.done ? new Uint8Array(0) : x.value, x.done);
          var n = out.length; out.forEach(function (d) { c.enqueue(d); }); out = [];
          if (x.done) c.close(); else if (!n) return rd.read().then(next);
        });
      },
      cancel: function () { return rd.cancel(); }
    });
  };
})(self);

/* IPTV by Paker – wątek pracy w tle (jobs.js). GPL-3.0, (C) 2026 PakerSoft (pakersoft.com). */
importScripts('core.js', 'jobs.js');
onmessage = async (e) => {
  const { id, op, arg } = e.data;
  try {
    if (arg && arg.o && arg.o.android) { const t = await fetch('/proxy?ping=1').then((r) => r.text()).catch(() => ''); if (t !== 'ok') { postMessage({ id, bad: true }); return; } } // stary WebView nie przepuszcza pobrań z tego wątku
    if (self.location.protocol === 'blob:') try { await self.PakerJobs.DB.get('proba'); } catch (x) { postMessage({ id, bad: true }); return; } // wątek z tekstu bez dostępu do bazy
    postMessage({ id, res: await self.PakerJobs.run(op, arg) });
  } catch (x) { postMessage({ id, err: { code: x && x.code, message: String((x && x.message) || x) } }); }
};

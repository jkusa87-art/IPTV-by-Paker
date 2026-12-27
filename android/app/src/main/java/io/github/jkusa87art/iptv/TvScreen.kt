package io.github.jkusa87art.iptv

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import android.util.Log
import android.util.LruCache
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min

/**
 * Szybki ekran telewizora: grupy, kanały, opis i przewodnik TV rysowane wprost na ekranie, bez strony.
 * Obraz jest zawsze na całym ekranie, a na nim jeden przezroczysty panel naraz: menu (rysuje je strona) → grupy → kanały → przewodnik.
 * Leży nad obrazem, a pod przezroczystą stroną, więc menu, ustawienia i okna strony pokazują się nad nim.
 * Dane i czynności (odtwarzanie, PIN, menu kanału) należą do strony; ekran sam chodzi po liście i mówi stronie, co wybrano ([send]).
 * Ostatnia lista jest zapisana, więc przy następnym włączeniu widać ją, zanim strona się wczyta.
 */
class TvScreen(ctx: Context, private val pics: () -> Pictures, private val send: (JSONObject, ((String) -> Unit)?) -> Unit) : View(ctx) {
    class Ch(val id: String, val name: String, val logos: List<String>, flags: Int, val chno: Int) {
        val fav = flags and 1 != 0; val arch = flags and 2 != 0; val head = flags and 4 != 0
        val ini: String by lazy { name.replace(Regex("^\\s*[^|]{0,14}\\|\\s*"), "").replace(Regex("^[^\\p{L}\\p{N}]*([A-Z]{2,3}[^\\p{L}\\p{N}]+)?", RegexOption.IGNORE_CASE), "").take(2).uppercase() }
    }
    class Gr(val id: String, val name: String, val kind: Int, val count: Int, val list: List<Ch>) {
        val head get() = kind == 1; val guarded get() = kind == 2; val lock get() = kind >= 2
        val nums: IntArray by lazy { var n = 0; IntArray(list.size) { if (list[it].head) 0 else ++n } }
    }
    class Guide(val s: LongArray, val e: LongArray, val t: Array<String>) {
        fun at(time: Long): Int { var lo = 0; var hi = s.size - 1; while (lo <= hi) { val m = (lo + hi) ushr 1; if (e[m] <= time) lo = m + 1 else if (s[m] > time) hi = m - 1 else return m }; return -lo - 1 }
    }
    private class Look(j: JSONObject) {
        val bg = col(j, "bg", "#0d1526"); val bg2 = col(j, "bg2", "#13203a"); val panel2 = col(j, "panel2", "#1e3154"); val line = col(j, "line", "#263b63")
        val txt = col(j, "txt", "#e8eef9"); val mut = col(j, "mut", "#93a3c3"); val acc = col(j, "acc", "#3b9eff"); val cell = col(j, "cell", "rgba(255,255,255,.07)"); val past = col(j, "past", "rgba(255,255,255,.04)")
        val fs = j.optDouble("fs", 1.0).toFloat(); val num = j.optBoolean("num", true); val numList = j.optBoolean("numList"); val logo = j.optBoolean("logo", true); val count = j.optBoolean("count", true)
        val ov = j.optDouble("ov", .85).toFloat().coerceIn(.2f, 1f); private fun see(c: Int) = Color.argb((255 * ov).toInt(), Color.red(c), Color.green(c), Color.blue(c)); val glass = see(bg)
        val lang: Locale = Locale.forLanguageTag(j.optString("lang", "pl")); private val t = j.optJSONObject("t") ?: JSONObject()
        fun s(k: String): String = t.optString(k)
        private fun col(j: JSONObject, k: String, def: String): Int {
            val v = j.optString(k).ifBlank { def }
            return try {
                val m = Regex("rgba?\\(([^)]*)\\)").find(v)
                if (m != null) { val a = m.groupValues[1].split(',').map { it.trim().toFloat() }; Color.argb(((a.getOrNull(3) ?: 1f) * 255).toInt(), a[0].toInt(), a[1].toInt(), a[2].toInt()) }
                else if (v.length == 4) Color.parseColor("#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]) else Color.parseColor(v)
            } catch (e: Exception) { Color.GRAY }
        }
    }

    private enum class Zone { RECENT, MORE, GROUPS, ROWS, CELLS }
    private val span = 2 * 3600000L
    private var look = Look(JSONObject())
    private var groups: List<Gr> = emptyList()
    private var byId: Map<String, Ch> = emptyMap()
    @Volatile private var guide: Map<String, Guide> = emptyMap()
    private var zone = Zone.ROWS
    private var gi = 0; private var ri = 0; private var row = 0; private var top = 0
    private var cellT = 0L; private var tStart = half(System.currentTimeMillis())
    private var recent: List<String> = emptyList(); private var recentOpen = false
    private var playing = ""; private var msg = ""; private var railOn = false
    var active = false; private set
    var focusHere = false; private set
    private var touched = false; private var ready = false
    private val pending = ArrayList<JSONObject>()
    private val ui = Handler(Looper.getMainLooper())
    private val work = Executors.newSingleThreadExecutor()
    private val dir = File(ctx.filesDir, "ekran")

    /* ---------- miejsca na ekranie (piksele) ---------- */
    private var d = resources.displayMetrics.density
    private val rg = Rect(); private val ri2 = Rect(); private val re = Rect(); private val area = Rect()

    /** Panel zależy od tego, gdzie jest wybór: widać tylko jeden. */
    private val seen get() = if (railOn) Zone.GROUPS else zone // w menu strony obok widać grupy
    private fun arrange() {
        val a = area; if (a.isEmpty) return; val w = a.width()
        rg.setEmpty(); re.setEmpty(); ri2.setEmpty()
        when (seen) {
            Zone.RECENT, Zone.MORE, Zone.GROUPS -> rg.set(a.left, a.top, a.left + min(w * .45f, w * .31f * look.fs).toInt(), a.bottom)
            Zone.ROWS -> { re.set(a.left, a.top, a.left + min(w * .5f, max(w * .35f, 290 * d) * look.fs).toInt(), a.bottom); val m = (14 * d).toInt(); ri2.set(re.right + m, max(a.top + m, a.bottom - m - (150 * look.fs * d).toInt()), a.right - m, a.bottom - m) }
            Zone.CELLS -> { val h = min((128 * look.fs * d).toInt(), (a.height() * .4f).toInt()); ri2.set(a.left, a.top, a.right, a.top + h); re.set(a.left, a.top + h, a.right, a.bottom) }
        }
    }

    init { setWillNotDraw(false); visibility = GONE }
    private fun half(t: Long) = t / 1800000 * 1800000

    /* ====================== dane ====================== */
    /** Zapisana lista z poprzedniego razu; [show] pokazuje ją od razu (gdy ostatni kanał nie włącza się sam na cały ekran). */
    fun restore(show: Boolean) = work.execute {
        try {
            val l = File(dir, "lista"); if (!l.exists()) return@execute
            val place = File(dir, "miejsca").takeIf { it.exists() }?.readText(); val state = File(dir, "stan").takeIf { it.exists() }?.readText()
            val parsed = parseList(JSONObject(l.readText()))
            ui.post { if (!ready) { setList(parsed); if (state != null) applyState(JSONObject(state)); if (place != null) applyPlace(JSONObject(place), show) } }
            val g = readGuide(File(dir, "program")); if (g != null) ui.post { if (guide.isEmpty()) { guide = g; invalidate() } }
        } catch (e: Exception) { Log.w("PakerIPTV", "zapisana lista", e) }
    }
    private fun keep(name: String, text: String) { try { dir.mkdirs(); val t = File(dir, "$name.nowy"); t.writeText(text); if (!t.renameTo(File(dir, name))) t.delete() } catch (e: Exception) { /* brak miejsca */ } }

    private var epFile: java.io.BufferedWriter? = null
    private var epBase = 0L
    private var epNew = HashMap<String, Guide>()
    /** Wiadomości od strony; przetwarzamy je kolejno poza wątkiem ekranu. */
    fun data(kind: String, json: String) { if (!work.isShutdown) try { work.execute { handle(kind, json) } } catch (e: Exception) { /* zamykanie programu */ } }
    private fun handle(kind: String, json: String) {
        try {
            when (kind) {
                "list" -> { val p = parseList(JSONObject(json)); keep("lista", json); ui.post { setList(p) } }
                "ep0" -> { epBase = JSONObject(json).getLong("base"); epNew = HashMap(); epFile?.close(); dir.mkdirs(); epFile = File(dir, "program.nowy").bufferedWriter().also { it.write(epBase.toString()); it.newLine() } }
                "ep" -> { addGuide(JSONArray(json), epBase, epNew); epFile?.let { it.write(json); it.newLine() } }
                "ep1" -> { val g = epNew; epFile?.close(); epFile = null; File(dir, "program.nowy").renameTo(File(dir, "program")); ui.post { guide = g; descKey = ""; invalidate() } }
                "state" -> { val j = JSONObject(json); ui.post { applyState(j) } }
                "place" -> { val j = JSONObject(json); if (j.optBoolean("on") && !j.optBoolean("rail")) keep("miejsca", json); ui.post { applyPlace(j, true) } }
                "ready" -> ui.post { ready = true; val a = ArrayList(pending); pending.clear(); a.forEach { tell(it) } }
            }
        } catch (e: Exception) { Log.w("PakerIPTV", "ekran: $kind", e) }
    }
    private fun parseList(j: JSONObject): Triple<Look, List<Gr>, Map<String, Ch>> {
        val a = j.getJSONArray("ch"); val ch = ArrayList<Ch>(a.length())
        for (i in 0 until a.length()) { val c = a.getJSONArray(i); val l = c.getJSONArray(2); ch.add(Ch(c.getString(0), c.getString(1), List(l.length()) { l.getString(it) }, c.getInt(3), c.optInt(4))) }
        val g = j.getJSONArray("gr"); val gr = ArrayList<Gr>(g.length())
        for (i in 0 until g.length()) { val x = g.getJSONArray(i); val l = x.getJSONArray(4); gr.add(Gr(x.getString(0), x.getString(1), x.getInt(2), x.getInt(3), List(l.length()) { ch[l.getInt(it)] })) }
        return Triple(Look(j.getJSONObject("look")), gr, ch.associateBy { it.id })
    }
    private fun addGuide(a: JSONArray, base: Long, to: HashMap<String, Guide>) {
        for (i in 0 until a.length()) {
            val x = a.getJSONArray(i); val ids = x.getJSONArray(0); val f = x.getJSONArray(1); val n = f.length() / 3
            val g = Guide(LongArray(n) { (base + f.getLong(it * 3)) * 60000 }, LongArray(n) { (base + f.getLong(it * 3 + 1)) * 60000 }, Array(n) { f.getString(it * 3 + 2) })
            for (k in 0 until ids.length()) to[ids.getString(k)] = g
        }
    }
    private fun readGuide(f: File): Map<String, Guide>? {
        if (!f.exists()) return null; val out = HashMap<String, Guide>()
        f.bufferedReader().use { r -> val base = r.readLine()?.toLongOrNull() ?: return null; while (true) { val l = r.readLine() ?: break; if (l.isNotEmpty()) addGuide(JSONArray(l), base, out) } }
        return out
    }
    private fun setList(p: Triple<Look, List<Gr>, Map<String, Ch>>) {
        val g = groups.getOrNull(gi)?.id; val c = chan()?.id; look = p.first; groups = p.second; byId = p.third
        texts.evictAll(); titleKey = ""; descKey = ""; paints(); logoBad.clear()
        gi = groups.indexOfFirst { it.id == g }.takeIf { it >= 0 } ?: groups.indexOfFirst { !it.head }.coerceAtLeast(0)
        if (c != null) { val i = list().indexOfFirst { it.id == c }; if (i >= 0) row = i }
        clamp(); invalidate()
    }
    private fun applyState(j: JSONObject) {
        playing = j.optString("play"); msg = j.optString("msg"); val r = j.optJSONArray("recent") ?: JSONArray(); recent = List(r.length()) { r.getString(it) }
        if (j.has("sel")) {
            if (touched) { touched = false; tellRow(0) } // ktoś już wybrał coś na zapisanej liście: strona ma się dostosować
            else if (SystemClock.uptimeMillis() - movedAt < 1000) { if (zone != Zone.RECENT && zone != Zone.MORE) tellRow(0) } // strona nie zna jeszcze ostatniego ruchu pilotem: nie cofamy go
            else {
                val g = groups.indexOfFirst { it.id == j.optString("group") }; if (g >= 0) { if (g != gi) top = 0; gi = g }
                val i = list().indexOfFirst { it.id == j.optString("sel") }; if (i >= 0) row = if (i == 0) first() else i
                when (j.optString("zone")) { "rows" -> zone = if (j.has("time")) Zone.CELLS.also { cellT = j.getLong("time") } else Zone.ROWS; "groups" -> zone = Zone.GROUPS; "recent" -> { zone = Zone.RECENT; ri = 0 } }
                clamp(); follow()
            }
            if (ready) remember()
        }
        invalidate()
    }
    private fun rect(j: JSONObject, k: String, to: Rect) { val a = j.optJSONArray(k) ?: return; to.set(a.getInt(0), a.getInt(1), a.getInt(0) + a.getInt(2), a.getInt(1) + a.getInt(3)) }
    private fun applyPlace(j: JSONObject, show: Boolean) {
        if (j.optBoolean("on")) { d = j.optDouble("d", d.toDouble()).toFloat(); rect(j, "a", area); paints() }
        railOn = j.optBoolean("rail"); active = show && j.optBoolean("on") && groups.isNotEmpty(); focusHere = active && ((j.optBoolean("focus") && !railOn) || !ready); refresh(); clamp(); invalidate()
    }
    var covered = false; set(v) { field = v; refresh() } // obraz na całym ekranie
    private fun refresh() { visibility = if (active && !covered) VISIBLE else GONE }

    /* ====================== wybór i pilot ====================== */
    private fun list(): List<Ch> = groups.getOrNull(gi)?.list ?: emptyList()
    private fun chan(): Ch? = list().getOrNull(row)
    private fun prog(c: Ch?): Guide? = c?.let { guide[it.id] }
    private fun rowH() = (if (zone == Zone.CELLS) 40f else 45f) * look.fs * d
    private fun itemH() = 31f * look.fs * d
    private fun visRows() = max(1, ((re.bottom - re.top - headH()) / rowH()).toInt())
    private fun headH() = if (zone == Zone.CELLS) 3.6f * rem() else 3.3f * rem()
    private fun rem() = 13.5f * look.fs * d
    private fun recents(): List<Ch> { val a = recent.mapNotNull { byId[it] }; return if (recentOpen) a.take(10) else a.take(3) }
    private fun clamp() { row = row.coerceIn(0, max(0, list().size - 1)); follow() }
    private fun follow() { arrange(); val v = visRows(); if (row < top) top = row; if (row >= top + v) top = row - v + 1; top = top.coerceIn(0, max(0, list().size - v)) }

    private fun tell(o: JSONObject, back: ((String) -> Unit)? = null) { if (ready) send(o, back) else if (back == null) { pending.removeAll { it.optString("do") == o.optString("do") }; pending.add(o) } }
    private fun ev(what: String): JSONObject { val o = JSONObject().put("do", what); groups.getOrNull(gi)?.let { o.put("g", it.id) }; chan()?.let { o.put("c", it.id).put("i", row) }; return o }
    private val sayRow = Runnable { tell(ev(if (zone == Zone.GROUPS) "group" else "row")) }
    private fun tellRow(ms: Long = 140) { ui.removeCallbacks(sayRow); ui.postDelayed(sayRow, ms); remember() }
    /** Miejsce na liście do pokazania przy następnym włączeniu; zapis dopiero po chwili bez ruchu. */
    private val saveSpot = Runnable { val g = groups.getOrNull(gi); if (g != null) { val j = JSONObject().put("group", g.id).put("sel", chan()?.id ?: "").put("zone", "rows").put("play", playing).put("recent", JSONArray(recent)).toString(); try { work.execute { keep("stan", j) } } catch (e: Exception) { /* zamykanie */ } } }
    private fun remember() { ui.removeCallbacks(saveSpot); ui.postDelayed(saveSpot, 1500) }
    private var movedAt = -9999L
    private fun act(o: JSONObject) { movedAt = -9999L; ui.removeCallbacks(sayRow); tell(o) }

    private var okAt = 0L; private var okLong = false
    private val hold = Runnable { if (okAt > 0 && !okLong && active && focusHere) { okLong = true; menu(); invalidate() } } // liczymy czas sami: nie każdy pilot powtarza przytrzymany klawisz
    /** true = klawisz obsłużony tutaj, strona go nie dostaje. */
    fun key(e: KeyEvent): Boolean {
        if (!active || covered || railOn || !focusHere) return false
        val c = e.keyCode; val down = e.action == KeyEvent.ACTION_DOWN
        if (c == KeyEvent.KEYCODE_DPAD_CENTER || c == KeyEvent.KEYCODE_ENTER || c == KeyEvent.KEYCODE_NUMPAD_ENTER) {
            if (down) { if (e.repeatCount == 0) { okAt = SystemClock.uptimeMillis(); okLong = false; ui.postDelayed(hold, 500) } }
            else if (okAt > 0) { val was = okLong; okAt = 0; ui.removeCallbacks(hold); if (!was) ok() }
            return true
        }
        val k = when (c) {
            KeyEvent.KEYCODE_DPAD_UP -> 'u'; KeyEvent.KEYCODE_DPAD_DOWN -> 'd'; KeyEvent.KEYCODE_DPAD_LEFT -> 'l'; KeyEvent.KEYCODE_DPAD_RIGHT -> 'r'
            KeyEvent.KEYCODE_PAGE_UP -> 'U'; KeyEvent.KEYCODE_PAGE_DOWN -> 'D'; KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> 'b'; KeyEvent.KEYCODE_MENU -> 'm'; else -> return false
        }
        if (!down) return true; if ((k == 'b' || k == 'm') && e.repeatCount > 0) return true
        if (!ready) touched = true
        when (k) { 'm' -> menu(); 'b' -> { movedAt = SystemClock.uptimeMillis(); back() }; else -> { movedAt = SystemClock.uptimeMillis(); move(k) } }
        follow()
        invalidate(); return true
    }
    private fun rail() { ui.removeCallbacks(sayRow); movedAt = -9999L; if (ready) { focusHere = false; railOn = true; refresh(); follow(); send(JSONObject().put("do", "rail"), null) } }
    private fun back() { if (zone == Zone.CELLS) { zone = Zone.ROWS; tStart = half(System.currentTimeMillis()) } else if (zone == Zone.ROWS) toGroups() else rail() }
    private fun toGroups() { zone = Zone.GROUPS; tellRow() }
    private fun menu() { when (zone) { Zone.ROWS, Zone.CELLS -> if (chan() != null) act(ev("menu")); Zone.GROUPS -> act(ev("gmenu")); else -> {} } }
    private fun ok() {
        if (!ready) touched = true
        when (zone) {
            Zone.RECENT -> recents().getOrNull(ri)?.let { act(JSONObject().put("do", "recent").put("c", it.id)) }
            Zone.MORE -> { recentOpen = !recentOpen; if (!recentOpen) ri = 0 }
            Zone.GROUPS -> into()
            Zone.ROWS -> if (chan() != null) act(ev("ok"))
            Zone.CELLS -> if (chan() != null) act(ev("cell").put("s", cellT))
        }
        follow(); invalidate()
    }
    private fun into() { val g = groups.getOrNull(gi) ?: return; if (g.guarded) { act(ev("lock")); return }; if (g.list.isEmpty()) { tellRow(0); return }; zone = Zone.ROWS; row = first(); middle(); tellRow() }
    /** Po wejściu do grupy zaznaczony jest kanał, który gra, a gdy gra coś z innej grupy – pierwszy (nagłówek „##### SPORT #####” nie jest kanałem). */
    private fun first(): Int { val on = if (playing.isEmpty()) -1 else list().indexOfFirst { it.id == playing }; return if (on >= 0) on else list().indexOfFirst { !it.head }.coerceAtLeast(0) }
    private fun middle() { arrange(); top = row - visRows() / 2; follow() } // sąsiednie kanały widać z obu stron
    private fun stepGroup(v: Int) {
        var i = gi + v; while (i in groups.indices && groups[i].head) i += v
        if (i < 0) { if (recents().isNotEmpty()) { zone = if (recent.size > 3) Zone.MORE else Zone.RECENT; ri = recents().size - 1 }; return }
        if (i >= groups.size) return; gi = i; row = first(); top = 0; tStart = half(System.currentTimeMillis()); if (!groups[i].guarded) tellRow(220)
    }
    private fun move(k: Char) {
        when (zone) {
            Zone.RECENT, Zone.MORE -> when (k) {
                'u' -> if (zone == Zone.MORE) { zone = Zone.RECENT; ri = recents().size - 1 } else ri = max(0, ri - 1)
                'd' -> if (zone == Zone.RECENT && ri < recents().size - 1) ri++ else if (zone == Zone.RECENT && recent.size > 3) zone = Zone.MORE else { zone = Zone.GROUPS; gi = groups.indexOfFirst { !it.head }.coerceAtLeast(0); row = 0; top = 0; tellRow() }
                'l' -> rail(); 'r' -> if (list().isNotEmpty()) { zone = Zone.ROWS; tellRow() }
            }
            Zone.GROUPS -> when (k) { 'u' -> stepGroup(-1); 'd' -> stepGroup(1); 'U' -> repeat(6) { stepGroup(-1) }; 'D' -> repeat(6) { stepGroup(1) }; 'l' -> rail(); 'r' -> into() }
            Zone.ROWS, Zone.CELLS -> when (k) {
                'u', 'd', 'U', 'D' -> { val was = row; row += when (k) { 'u' -> -1; 'd' -> 1; 'U' -> -8; else -> 8 }; clamp(); if (row != was) tellRow() }
                'l' -> if (zone == Zone.ROWS) toGroups() else cellMove(-1)
                'r' -> if (zone == Zone.ROWS) { zone = Zone.CELLS; cellT = max(System.currentTimeMillis(), tStart) } else cellMove(1)
            }
        }
    }
    private fun cellMove(v: Int) {
        val g = prog(chan())
        if (g == null) cellT += v * 1800000L
        else {
            val i = g.at(cellT); val cur = i >= 0; val ix = if (cur) i else -i - 1
            if (v > 0) { val n = if (cur) ix + 1 else ix; cellT = if (n < g.s.size) g.s[n] else cellT + 1800000L }
            else if (ix - 1 >= 0) cellT = max(g.s[ix - 1], cellT - 6 * 3600000L) else zone = Zone.ROWS
        }
        if (cellT < tStart) tStart = half(cellT); if (cellT >= tStart + span) tStart = half(cellT) - 1800000L
    }

    /* mysz albo touchpad w pilocie */
    override fun onTouchEvent(e: MotionEvent): Boolean {
        val x = e.x.toInt(); val y = e.y.toInt(); if (!area.contains(x, y)) return false; if (e.action != MotionEvent.ACTION_UP) return true
        if (re.contains(x, y)) { val i = top + ((y - re.top - headH()) / rowH()).toInt(); if (y > re.top + headH() && i in list().indices) { val same = i == row; row = i; if (same && zone == Zone.ROWS) ok() else tellRow(0) } }
        else if (rg.contains(x, y)) { val i = groupAt(y); if (i >= 0) { gi = i; zone = Zone.GROUPS; into() } }
        follow(); invalidate(); return true
    }

    /* ====================== rysowanie ====================== */
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG); private val pic = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val tp = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
    private val medium = Typeface.create("sans-serif-medium", Typeface.NORMAL); private val normal = Typeface.create("sans-serif", Typeface.NORMAL)
    private val box = RectF(); private val dark = Color.parseColor("#04101f")
    private val texts = LruCache<String, String>(900)
    private var hm = SimpleDateFormat("HH:mm", Locale.getDefault()); private var dm = SimpleDateFormat("EEE, d MMM", Locale.getDefault()); private var fmtFor: Locale? = null
    private fun paints() { if (fmtFor != look.lang) { fmtFor = look.lang; hm = SimpleDateFormat("HH:mm", look.lang); dm = SimpleDateFormat(android.text.format.DateFormat.getBestDateTimePattern(look.lang, "EEEdMMM"), look.lang) } }
    private val date = Date(); private fun f(fm: SimpleDateFormat, t: Long): String { date.time = t; return fm.format(date) }

    private fun text(c: Canvas, s: String, x: Float, mid: Float, w: Float, size: Float, color: Int, bold: Boolean = false): Float {
        if (w < 4 || s.isEmpty()) return 0f
        tp.textSize = size; tp.color = color; tp.typeface = if (bold) medium else normal
        val k = "${size.toInt()}|${w.toInt()}|$bold|$s"; val v = texts.get(k) ?: TextUtils.ellipsize(s, tp, w, TextUtils.TruncateAt.END).toString().also { texts.put(k, it) }
        c.drawText(v, x, mid - (tp.ascent() + tp.descent()) / 2, tp); return tp.measureText(v)
    }
    private fun round(c: Canvas, l: Float, t: Float, r: Float, b: Float, rad: Float, color: Int) { fill.color = color; box.set(l, t, r, b); c.drawRoundRect(box, rad, rad, fill) }
    private fun block(c: Canvas, r: Rect, color: Int) { fill.color = color; c.drawRect(r, fill) }

    override fun onDraw(c: Canvas) {
        if (area.isEmpty) return; arrange()
        try { when (seen) { Zone.RECENT, Zone.MORE, Zone.GROUPS -> drawGroups(c); Zone.ROWS -> { drawList(c); drawOnAir(c); drawInfo(c) }; Zone.CELLS -> { drawInfo(c); drawGuide(c) } } } catch (e: Exception) { Log.w("PakerIPTV", "rysowanie", e) }
        ui.removeCallbacks(minute); ui.postDelayed(minute, 30000)
    }
    private val minute = Runnable { if (active && !covered) invalidate() }

    /* ---------- grupy ---------- */
    private var gTop = 0f; private var gScroll = 0f
    private fun groupAt(y: Int): Int { val i = ((y - gTop + gScroll) / itemH()).toInt(); return if (y >= gTop && i in groups.indices && !groups[i].head) i else -1 }
    private fun drawGroups(c: Canvas) {
        block(c, rg, look.glass); c.save(); c.clipRect(rg); val p = 6 * d; val l = rg.left + p; val r = rg.right - p; var y = rg.top + p; val rec = recents()
        text(c, look.s("live"), l + 8 * d, y + 12 * d, r - l - 16 * d, rem() * 1.12f, look.acc, true); y += 28 * d // nazwa zakładki
        if (rec.isNotEmpty()) {
            text(c, look.s("recent").uppercase(look.lang), l + 8 * d, y + 10 * d, r - l, rem() * .78f, look.mut, true); y += 21 * d; val h = 29 * look.fs * d
            rec.forEachIndexed { i, ch -> val on = focusHere && zone == Zone.RECENT && i == ri; if (on) round(c, l, y, r, y + h, 8 * d, look.acc); logo(c, ch, l + 8 * d, y + h / 2 - 10 * d, 28 * d, 20 * d); text(c, ch.name, l + 44 * d, y + h / 2, r - l - 50 * d, rem(), if (on) dark else look.txt); y += h }
            if (recent.size > 3) { val on = focusHere && zone == Zone.MORE; val s = look.s(if (recentOpen) "less" else "more"); tp.textSize = rem() * .88f; tp.typeface = normal; val w = tp.measureText(s); val x = (l + r - w) / 2; if (on) round(c, x - 10 * d, y, x + w + 10 * d, y + 24 * d, 8 * d, look.acc); text(c, s, x, y + 12 * d, r - l, rem() * .88f, if (on) dark else look.acc); y += 26 * d }
            y += 4 * d; fill.color = look.line; c.drawRect(rg.left.toFloat(), y, rg.right.toFloat(), y + max(1f, d), fill); y += 6 * d
        }
        gTop = y; val h = itemH(); val room = rg.bottom - y; val all = groups.size * h; val sel = gi * h
        if (sel - gScroll < h * .5f) gScroll = sel - h * .5f; if (sel + h - gScroll > room - h * .5f) gScroll = sel + h * 1.5f - room; gScroll = gScroll.coerceIn(0f, max(0f, all - room))
        c.clipRect(rg.left.toFloat(), y, rg.right.toFloat(), rg.bottom.toFloat())
        val a = max(0, (gScroll / h).toInt()); val b = min(groups.size, a + (room / h).toInt() + 2)
        for (i in a until b) {
            val g = groups[i]; val t = y + i * h - gScroll; val m = t + h / 2; if (g.head) { text(c, g.name.uppercase(look.lang), l + 10 * d, m, r - l - 14 * d, rem() * .78f, look.mut, true); continue }
            val on = focusHere && zone == Zone.GROUPS && i == gi; if (on) round(c, l, t, r, t + h - d, 10 * d, look.acc)
            val col = if (on) dark else look.txt; var right = r - 10 * d
            if (look.count) { val s = g.count.toString(); tp.textSize = rem() * .83f; tp.typeface = normal; val w = tp.measureText(s); text(c, s, right - w, m, w + 2, rem() * .83f, if (on) dark else look.mut); right -= w + 8 * d }
            var x = l + 10 * d; if (g.lock) { lockIcon(c, x + 6 * d, m, col); x += 20 * d }; text(c, g.name, x, m, right - x, rem(), col, true)
        }
        c.restore(); fill.color = look.line; c.drawRect(rg.right - max(1f, d), rg.top.toFloat(), rg.right.toFloat(), rg.bottom.toFloat(), fill)
    }
    private fun lockIcon(c: Canvas, x: Float, y: Float, col: Int) { round(c, x - 5 * d, y - d, x + 5 * d, y + 6 * d, 2 * d, col); fill.style = Paint.Style.STROKE; fill.strokeWidth = 1.6f * d; box.set(x - 3 * d, y - 6 * d, x + 3 * d, y + 3 * d); c.drawArc(box, 180f, 180f, false, fill); fill.style = Paint.Style.FILL }

    /* ---------- opis nad przewodnikiem ---------- */
    private var titleKey = ""; private var title: StaticLayout? = null; private var descKey = ""; private var desc: StaticLayout? = null; private var descText = ""
    private fun lay(s: String, w: Int, size: Float, col: Int, lines: Int, bold: Boolean): StaticLayout { val p = TextPaint(Paint.ANTI_ALIAS_FLAG); p.textSize = size; p.color = col; p.typeface = if (bold) medium else normal; return StaticLayout.Builder.obtain(s, 0, s.length, p, max(10, w)).setAlignment(Layout.Alignment.ALIGN_NORMAL).setMaxLines(lines).setEllipsize(TextUtils.TruncateAt.END).setIncludePad(false).build() }
    private fun drawInfo(c: Canvas) {
        val ch = chan() ?: return; val card = zone == Zone.ROWS
        if (card) round(c, ri2.left.toFloat(), ri2.top.toFloat(), ri2.right.toFloat(), ri2.bottom.toFloat(), 12 * d, look.glass) else { block(c, ri2, look.glass); fill.color = look.line; c.drawRect(ri2.left.toFloat(), ri2.bottom - max(1f, d), ri2.right.toFloat(), ri2.bottom.toFloat(), fill) }
        c.save(); c.clipRect(ri2); val l = ri2.left + 14 * d; val w = ri2.right - l - 12 * d; var y = ri2.top + 8 * d; val now = System.currentTimeMillis()
        logo(c, ch, l, y, 44 * d, 30 * d); val n = num(row); text(c, (if (n > 0) "$n · " else "") + ch.name, l + 52 * d, y + 15 * d, w - 52 * d, rem(), look.mut); y += 36 * d
        val g = prog(ch); val i = g?.at(if (zone == Zone.CELLS) cellT else now) ?: -1
        if (g == null || i < 0) { text(c, look.s("noinfo"), l, y + 12 * d, w, rem() * 1.35f, look.mut, true); val s = look.s("hint"); if (s.isNotEmpty() && !ch.head) lay(s, w.toInt(), rem() * .95f, look.mut, 2, false).also { c.translate(l, y + 30 * d); it.draw(c) }; c.restore(); return }
        val tk = "${ch.id}|${g.s[i]}|${w.toInt()}"; if (titleKey != tk) { titleKey = tk; title = lay(g.t[i], w.toInt(), rem() * 1.4f, look.acc, 2, true); descText = ""; desc = null; if (descKey != tk) { descKey = tk; askDesc(ch.id, g.s[i], tk) } }
        title?.let { c.save(); c.translate(l, y); it.draw(c); c.restore(); y += it.height + 6 * d }
        val tw = text(c, f(dm, g.s[i]) + ", " + f(hm, g.s[i]) + " – " + f(hm, g.e[i]), l, y + 8 * d, w, rem(), look.mut)
        if (now in g.s[i] until g.e[i]) { val x = l + tw + 12 * d; val bw = min(110 * d, ri2.right - x - 10 * d); if (bw > 20 * d) { round(c, x, y + 6 * d, x + bw, y + 10 * d, 2 * d, look.line); round(c, x, y + 6 * d, x + bw * (now - g.s[i]) / (g.e[i] - g.s[i]), y + 10 * d, 2 * d, look.acc) } }
        y += 22 * d; if (descText.isNotEmpty() && desc == null) desc = lay(descText, w.toInt(), rem(), look.txt, 3, false)
        desc?.let { if (y + it.height * .5f < ri2.bottom) { c.save(); c.translate(l, y); it.draw(c); c.restore(); y += it.height + 6 * d } }
        if (zone != Zone.CELLS && i + 1 < g.s.size && y + 14 * d < ri2.bottom) text(c, look.s("next") + ": " + f(hm, g.s[i + 1]) + " " + g.t[i + 1], l, y + 8 * d, w, rem() * .9f, look.mut)
        c.restore()
    }
    private val askLater = Handler(Looper.getMainLooper())
    private fun askDesc(id: String, s: Long, k: String) { askLater.removeCallbacksAndMessages(null); if (!ready) return; askLater.postDelayed({ send(JSONObject().put("do", "desc").put("c", id).put("s", s)) { r -> if (k == titleKey) { descText = r; desc = null; invalidate() } } }, 120) }

    /** Co naprawdę gra: wybór na liście może już być na innym kanale. */
    private fun drawOnAir(c: Canvas) {
        val ch = byId[playing] ?: return; val i = if (list().getOrNull(row)?.id == playing) row else list().indexOfFirst { it.id == playing }; val n = num(i); val s = (if (n > 0) "$n · " else "") + ch.name
        val l = re.right + 14 * d; val t = area.top + 14 * d; val room = area.right - 14 * d - l; tp.textSize = rem(); tp.typeface = medium; val w = min(room, tp.measureText(s) + 42 * d); val h = 28 * look.fs * d
        round(c, l, t, l + w, t + h, 9 * d, look.glass); play(c, l + 12 * d, t + h / 2, look.acc); text(c, s, l + 28 * d, t + h / 2, w - 36 * d, rem(), look.txt, true)
        if (msg.isNotEmpty()) { val m = lay(msg, (room - 28 * d).toInt(), rem(), look.txt, 4, false); val y = t + h + 8 * d; round(c, l, y, l + room, y + m.height + 20 * d, 9 * d, look.glass); c.save(); c.translate(l + 14 * d, y + 10 * d); m.draw(c); c.restore() }
    }
    private val tri = android.graphics.Path()
    private fun play(c: Canvas, x: Float, y: Float, col: Int) { val a = 5 * d; tri.rewind(); tri.moveTo(x, y - a); tri.lineTo(x + a * 1.6f, y); tri.lineTo(x, y + a); tri.close(); fill.color = col; c.drawPath(tri, fill) }

    /* ---------- lista kanałów z tym, co teraz leci ---------- */
    private fun drawList(c: Canvas) {
        block(c, re, look.glass); val l = re.left + 8 * d; val r = re.right - 8 * d; val now = System.currentTimeMillis(); val hh = headH(); val h = rowH(); val items = list(); val g0 = groups.getOrNull(gi)
        text(c, look.s("live"), l + 12 * d, re.top + hh * .26f, r - l - 16 * d, rem() * .82f, look.mut, true)
        if (g0 != null) text(c, g0.name, l + 12 * d, re.top + hh * .64f, r - l - 16 * d, rem() * 1.1f, look.acc, true)
        tp.textSize = rem(); tp.typeface = normal; val nw = if (look.num) tp.measureText("8".repeat(max(2, max(num(row), num(items.size - 1)).toString().length))) else 0f // tyle miejsca, ile trzeba na numery w tej grupie
        val y0 = re.top + hh; c.save(); c.clipRect(re.left.toFloat(), y0, re.right.toFloat(), re.bottom.toFloat())
        for (i in top until min(items.size, top + visRows() + 2)) {
            val ch = items[i]; val y = y0 + (i - top) * h; val m = y + h / 2; val on = i == row && focusHere; if (on) round(c, l, y, r, y + h - 2 * d, 10 * d, look.acc)
            if (ch.head) { text(c, ch.name, l + 12 * d, m, r - l - 20 * d, rem() * .85f, if (on) dark else look.mut, true); continue }
            val air = ch.id == playing; val col = if (on) dark else if (air) look.acc else look.txt; val soft = if (on) dark else look.mut; var x = l + 3 * d
            if (air) play(c, x, m, col); x += 11 * d
            if (look.num) { val n = num(i); if (n > 0) { val s = n.toString(); tp.textSize = rem(); tp.typeface = normal; text(c, s, x + nw - tp.measureText(s), m, nw + 2, rem(), soft) }; x += nw + 7 * d }
            logo(c, ch, x, m - 13 * d, 40 * d, 26 * d, on); x += 48 * d
            var e = r - 6 * d; if (ch.arch) { e -= 12 * d; clock(c, e + 5 * d, m, soft); e -= 6 * d }; if (ch.fav) { e -= 16 * d; text(c, "★", e, m, 20 * d, rem(), if (on) dark else Color.parseColor("#f5b53d")) }
            val g = prog(ch); val k = g?.at(now) ?: -1
            if (g == null || k < 0) { text(c, ch.name, x, m, e - x - 4 * d, rem() * 1.05f, col, true); continue }
            text(c, ch.name, x, y + h * .29f, e - x - 4 * d, rem() * 1.05f, col, true); text(c, g.t[k], x, y + h * .63f, e - x - 4 * d, rem() * .9f, soft)
            val bw = e - x - 4 * d; val by = y + h * .84f; round(c, x, by, x + bw, by + 2.5f * d, d, if (on) Color.argb(70, 4, 16, 31) else look.line); round(c, x, by, x + bw * (now - g.s[k]) / (g.e[k] - g.s[k]), by + 2.5f * d, d, if (on) dark else look.acc)
        }
        c.restore()
    }

    /* ---------- przewodnik ---------- */
    private fun num(i: Int): Int { if (i < 0) return 0; val g = groups.getOrNull(gi) ?: return 0; val c = g.list.getOrNull(i) ?: return 0; return if (!look.num) 0 else if (look.numList && c.chno > 0) c.chno else g.nums[i] }
    private fun drawGuide(c: Canvas) {
        block(c, re, look.glass); val l = re.left.toFloat(); val w = re.width().toFloat(); val x0 = l + w * .34f; val per = (w - w * .34f) / span; val now = System.currentTimeMillis(); val hh = headH(); val y0 = re.top + hh
        text(c, f(dm, tStart) + ", " + f(hm, now), l + 10 * d, re.top + hh * .3f, w * .5f, rem() * .9f, look.acc)
        var t = tStart; while (t < tStart + span) { text(c, f(hm, t), x0 + (t - tStart) * per + 2 * d, re.top + hh * .73f, 80 * d, rem() * .9f, look.acc); t += 1800000L }
        fill.color = look.line; c.drawRect(l, y0 - max(1f, d), re.right.toFloat(), y0, fill)
        c.save(); c.clipRect(l, y0, re.right.toFloat(), re.bottom.toFloat()); val h = rowH(); val items = list(); val last = min(items.size, top + visRows() + 2)
        for (i in top until last) drawRow(c, items[i], i, y0 + (i - top) * h, h, l, x0, per, now)
        c.restore(); val nx = x0 + (now - tStart) * per
        if (now >= tStart && nx < re.right) { fill.color = look.acc; c.drawRect(nx, re.top + hh * .48f, nx + 2 * d, re.bottom.toFloat(), fill) }
        if (focusHere && zone == Zone.CELLS) drawPicked(c, items, y0, h, x0, per)
    }
    private fun drawRow(c: Canvas, ch: Ch, i: Int, y: Float, h: Float, l: Float, x0: Float, per: Float, now: Long) {
        val m = y + h / 2; val on = i == row && focusHere && zone == Zone.ROWS; val soft = i == row && !on; if (on) round(c, l, y, x0, y + h - d, 8 * d, look.acc) else if (soft) round(c, l, y, x0, y + h - d, 8 * d, look.panel2)
        var x = l + 8 * d; val col = if (on) dark else if (ch.id == playing) look.acc else look.txt; if (ch.id == playing) play(c, l + 4 * d, m, col)
        if (look.num) { val n = num(i); val nw = 2.2f * rem(); if (n > 0) { val s = n.toString(); tp.textSize = rem(); tp.typeface = normal; val sw = tp.measureText(s); text(c, s, x + nw - sw, m, nw + 2, rem(), if (on) dark else look.mut) }; x += nw + 8 * d }
        logo(c, ch, x, m - 13 * d, 40 * d, 26 * d); x += 48 * d
        var r = x0 - 8 * d; if (ch.arch) { r -= 14 * d; clock(c, r + 6 * d, m, if (on) dark else look.mut) }; if (ch.fav) { r -= 16 * d; text(c, "★", r, m, 20 * d, rem(), if (on) dark else Color.parseColor("#f5b53d")) }
        text(c, ch.name, x, m, r - x - 4 * d, rem(), col, true)
        val g = prog(ch); val end = tStart + span; var any = false
        if (g != null) {
            var k = g.at(tStart); if (k < 0) k = -k - 1
            while (k < g.s.size && g.s[k] < end) {
                if (g.e[k] > tStart) { any = true; val a = max(g.s[k], tStart); val b = min(g.e[k], end); val xl = x0 + (a - tStart) * per; val xr = max(xl + 2, x0 + (b - tStart) * per - 2 * d)
                    round(c, xl, y + 3 * d, xr, y + h - 3 * d, 6 * d, if (g.e[k] <= now) look.past else if (g.s[k] <= now) look.panel2 else look.cell)
                    if (xr - xl > 26 * d) text(c, g.t[k], xl + 8 * d, m, xr - xl - 12 * d, rem() * .95f, if (g.e[k] <= now) look.mut else look.txt) }
                k++
            }
        }
        if (!any) { round(c, x0, y + 3 * d, x0 + span * per - 2 * d, y + h - 3 * d, 6 * d, look.cell); text(c, look.s("none"), x0 + 10 * d, m, 300 * d, rem() * .95f, look.mut) }
        fill.color = look.line; c.drawRect(l, y + h - max(1f, d * .5f), re.right.toFloat(), y + h, fill)
    }
    /** Wybrany program na wierzchu: gdy nazwa się nie mieści, rozwija się, a przy prawej krawędzi – w lewo. */
    private fun drawPicked(c: Canvas, items: List<Ch>, y0: Float, h: Float, x0: Float, per: Float) {
        if (row !in items.indices) return; val g = prog(items[row]); val y = y0 + (row - top) * h; val k = g?.at(cellT) ?: -1; val end = tStart + span
        val a: Long; val b: Long; val s: String; if (g != null && k >= 0) { a = max(g.s[k], tStart); b = min(g.e[k], end); s = g.t[k] } else { a = max(cellT, tStart); b = min(cellT + 1800000L, end); s = look.s("none") }
        var xl = x0 + (a - tStart) * per; val base = x0 + (b - tStart) * per - 2 * d; tp.textSize = rem() * .95f; tp.typeface = medium; val need = min(tp.measureText(s) + 22 * d, re.width() * .6f); var xr = max(base, xl + need); if (xr > re.right) { xl = max(x0, xl - (xr - re.right)); xr = re.right.toFloat() }
        round(c, xl, y + 3 * d, xr, y + h - 3 * d, 6 * d, look.acc); text(c, s, xl + 10 * d, y + h / 2, xr - xl - 16 * d, rem() * .95f, dark, true)
    }
    private fun clock(c: Canvas, x: Float, y: Float, col: Int) { fill.color = col; fill.style = Paint.Style.STROKE; fill.strokeWidth = 1.5f * d; c.drawCircle(x, y, 6 * d, fill); c.drawLine(x, y - 3 * d, x, y, fill); c.drawLine(x, y, x + 2.5f * d, y + 1.5f * d, fill); fill.style = Paint.Style.FILL }

    /* ---------- logo ---------- */
    private val logos = object : LruCache<String, Bitmap>(16 * 1024 * 1024) { override fun sizeOf(k: String, v: Bitmap) = v.byteCount }
    private val logoBad = ConcurrentHashMap<String, Long>(); private val logoBusy = ConcurrentHashMap.newKeySet<String>(); private val loaders = Executors.newFixedThreadPool(3)
    private val dst = RectF()
    private val darkLogo = ConcurrentHashMap.newKeySet<String>() // czarne logo na ciemnym tle byłoby niewidoczne: dostaje jasny podkład
    private val lightLogo = ConcurrentHashMap.newKeySet<String>() // białe znika na jasnym tle zaznaczonego wiersza: tam dostaje ciemny podkład
    private fun shade(id: String, b: Bitmap) {
        var n = 0; var lo = 0; var hi = 0; var all = 0; val sx = max(1, b.width / 24); val sy = max(1, b.height / 16)
        for (y in 0 until b.height step sy) for (x in 0 until b.width step sx) { all++; val p = b.getPixel(x, y); if (Color.alpha(p) < 120) continue; n++; val v = (Color.red(p) * 299 + Color.green(p) * 587 + Color.blue(p) * 114) / 1000; if (v < 60) lo++ else if (v > 150) hi++ }
        if (n == 0 || n > all * 9 / 10) return; if (lo * 10 > n * 4) darkLogo.add(id) else if (hi * 10 > n * 5) lightLogo.add(id)
    }
    private fun logo(c: Canvas, ch: Ch, x: Float, y: Float, w: Float, h: Float, on: Boolean = false) {
        val b = logos.get(ch.id)
        if (b != null) { val k = min(w / b.width, h / b.height); val bw = b.width * k; val bh = b.height * k; if (on && lightLogo.contains(ch.id)) round(c, x - 2 * d, y - d, x + w + 2 * d, y + h + d, 5 * d, look.bg) else if (darkLogo.contains(ch.id)) round(c, x - 2 * d, y - d, x + w + 2 * d, y + h + d, 5 * d, Color.argb(215, 232, 238, 249)); dst.set(x + (w - bw) / 2, y + (h - bh) / 2, x + (w + bw) / 2, y + (h + bh) / 2); c.drawBitmap(b, null, dst, pic); return }
        round(c, x, y, x + w, y + h, 6 * d, look.panel2); tp.textSize = rem() * .75f; tp.typeface = medium; val tw = tp.measureText(ch.ini); text(c, ch.ini, x + (w - tw) / 2, y + h / 2, w, rem() * .75f, look.mut, true)
        if (!look.logo || ch.logos.isEmpty() || SystemClock.elapsedRealtime() - (logoBad[ch.id] ?: -600000L) < 180000 || !logoBusy.add(ch.id)) return
        loaders.execute {
            var got: Bitmap? = null
            for (u in ch.logos) { try { val raw = pics().open(u, 120, "", Uri.parse(u).path?.endsWith(".svg", true) == true).use { it.readBytes() }; if (raw.isNotEmpty()) got = BitmapFactory.decodeByteArray(raw, 0, raw.size) } catch (e: Exception) { /* następne źródło */ } catch (e: OutOfMemoryError) { break }; if (got != null) break }
            val ok = got; if (ok != null) { shade(ch.id, ok); logos.put(ch.id, ok) } else logoBad[ch.id] = SystemClock.elapsedRealtime()
            logoBusy.remove(ch.id); if (ok != null) postInvalidate()
        }
    }
    fun trim() { logos.trimToSize(4 * 1024 * 1024) }
    fun close() { work.shutdownNow(); loaders.shutdownNow(); ui.removeCallbacksAndMessages(null); askLater.removeCallbacksAndMessages(null); try { epFile?.close() } catch (e: Exception) { /* już zamknięty */ } }

    /** Do testów: co gra i co jest wybrane. */
    fun onAir(): String = byId[playing]?.name ?: ""
    fun probe(): String = "$zone|${groups.getOrNull(gi)?.name}|${chan()?.name}|$row|${prog(chan())?.let { g -> val i = g.at(if (zone == Zone.CELLS) cellT else System.currentTimeMillis()); if (i >= 0) g.t[i] else "" }}|$active|$focusHere|${visibility == VISIBLE}"
}

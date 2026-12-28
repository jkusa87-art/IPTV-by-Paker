package io.github.jkusa87art.iptv

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import android.os.StatFs
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.system.Os
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import org.json.JSONArray
import org.json.JSONObject

/** Lista nagrań i samo nagrywanie. Pracą kieruje RecService, więc nagranie trwa także po wyjściu z programu. Strona wydaje polecenia przez cmd(). */
object Recorder {
    private const val LOW = 200_000_000L; private const val BIG = 3_900_000_000L; private const val MAX = 24 * 3600000L
    private val WAIT = longArrayOf(500, 1000, 2000, 4000, 8000, 15000)
    private val http: OkHttpClient by lazy { OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS).followRedirects(true).followSslRedirects(true).retryOnConnectionFailure(true).build() }
    private var items: ArrayList<JSONObject>? = null
    private val jobs = ConcurrentHashMap<String, Job>()
    /** Zmiany dla strony; null, gdy program jest zamknięty. */
    @Volatile var listener: ((String) -> Unit)? = null

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("nagrania", Context.MODE_PRIVATE)
    @Synchronized private fun all(c: Context): ArrayList<JSONObject> = items ?: ArrayList<JSONObject>().also { l ->
        try { val a = JSONArray(prefs(c).getString("items", "[]")); for (i in 0 until a.length()) l.add(a.getJSONObject(i)) } catch (e: Exception) { /* pierwszy raz */ }
        for (x in l) if (x.optString("state") == "rec") x.put("state", if (System.currentTimeMillis() < late(x)) "wait" else if (x.optLong("size") > 0) "done" else "bad") // system zamknął program w trakcie
        items = l
    }
    private fun late(x: JSONObject) = x.optLong("end") - minOf(30000L, (x.optLong("end") - x.optLong("start")) / 2)
    @Synchronized private fun save(c: Context) { prefs(c).edit().putString("items", JSONArray(all(c)).toString()).apply() }
    @Synchronized private fun put(x: JSONObject, vararg v: Pair<String, Any>) { for ((k, a) in v) x.put(k, a) }
    @Synchronized internal fun find(c: Context, id: String) = all(c).find { it.optString("id") == id }
    internal fun job(id: String): Job? = jobs[id]
    fun busy() = jobs.size
    @Synchronized fun next(c: Context): Long = all(c).filter { it.optString("state") == "wait" }.minOfOrNull { it.optLong("start") } ?: 0L
    fun word(c: Context, k: String, or: String): String = prefs(c).getString("t_$k", null) ?: or

    private fun free(c: Context): Long = if (PakerFolder.chosen(c) != null) -1L else try { StatFs(Environment.getExternalStorageDirectory().path).availableBytes } catch (e: Exception) { -1L }
    /** Dane dla strony, bez adresów (zawierają hasła). */
    @Synchronized fun state(c: Context): JSONObject {
        val a = JSONArray(); for (x in all(c)) { val o = JSONObject(x.toString()); for (k in listOf("url", "ua", "st", "uri")) o.remove(k); jobs[x.optString("id")]?.let { o.put("size", it.size) }; a.put(o) }
        return JSONObject().put("items", a).put("free", free(c)).put("dir", if (Build.VERSION.SDK_INT < 29 && PakerFolder.chosen(c) == null) "" else PakerFolder.label(c))
    }
    fun tell(c: Context) { listener?.let { f -> f(state(c).toString()) } }
    private fun exists(c: Context, uri: String) = try { c.contentResolver.openFileDescriptor(Uri.parse(uri), "r")?.use { true } ?: false } catch (e: Exception) { false }

    fun cmd(ctx: Context, op: String, a: JSONObject): JSONObject {
        val c = ctx.applicationContext; val x = a.optString("id").let { if (it.isEmpty()) null else find(c, it) }
        when (op) {
            "state" -> { a.optJSONObject("texts")?.let { t -> val e = prefs(c).edit(); for (k in t.keys()) e.putString("t_$k", t.optString(k)); e.apply() }; val l = synchronized(this) { ArrayList(all(c)) }; for (i in l) if (i.optString("state") == "done") put(i, "gone" to !exists(c, i.optString("uri"))); if (next(c) > 0 && jobs.isEmpty()) RecService.go(c) }
            "add" -> {
                val now = System.currentTimeMillis(); val start = maxOf(now, a.optLong("start")); val end = minOf(a.optLong("end"), start + MAX)
                if (end <= now || (a.optString("st").isEmpty() && !Regex("^https?://\\S+$", RegexOption.IGNORE_CASE).matches(a.optString("url")))) return state(c).put("error", "data")
                val o = JSONObject().put("id", UUID.randomUUID().toString().replace("-", "")).put("start", start).put("end", end).put("state", "wait").put("size", 0L).put("err", "").put("xx", a.optInt("xx"))
                for (k in listOf("ch", "list", "chan", "title", "logo", "url", "ua", "st")) o.put(k, a.optString(k).take(4096))
                synchronized(this) { all(c).add(o) }; if (start <= now) begin(c, o); save(c); RecService.go(c)
            }
            "stop" -> if (x != null) { val j = jobs[x.optString("id")]; if (j != null) j.finish("") else if (x.optString("state") == "wait") { synchronized(this) { all(c).remove(x) }; save(c); RecService.go(c) } }
            "del" -> if (x != null) {
                jobs[x.optString("id")]?.finish(""); val u = x.optString("uri")
                if (u.isNotEmpty() && exists(c, u) && !remove(c, Uri.parse(u))) return state(c).put("error", "DISK")
                synchronized(this) { all(c).remove(x) }; save(c)
            }
            "file" -> if (x != null && exists(c, x.optString("uri"))) return JSONObject().put("url", x.optString("uri"))
        }
        return state(c)
    }
    private fun remove(c: Context, u: Uri): Boolean = try { when { u.scheme == "file" -> File(u.path ?: "").delete(); DocumentsContract.isDocumentUri(c, u) -> DocumentsContract.deleteDocument(c.contentResolver, u); else -> c.contentResolver.delete(u, null, null) > 0 } } catch (e: Exception) { false }

    private fun begin(c: Context, x: JSONObject) { val id = x.optString("id"); if (jobs.containsKey(id)) return; put(x, "state" to "rec", "err" to ""); val j = Job(c, x); jobs[id] = j; j.start() }
    /** Co sekundę z RecService: zaczyna zaplanowane, kończy na czas. */
    fun tick(c: Context) {
        val now = System.currentTimeMillis(); var change = false
        for (x in synchronized(this) { ArrayList(all(c)) }) if (x.optString("state") == "wait" && now >= x.optLong("start")) { change = true; if (now < late(x)) begin(c, x) else put(x, "state" to "bad", "err" to "late") }
        for (j in jobs.values) if (now >= j.x.optLong("end")) j.finish("")
        if (change) { save(c); tell(c) }
    }

    /** Jedno nagranie: własny wątek, który po zerwaniu łączy się od nowa i dopisuje do tego samego pliku. */
    class Job internal constructor(private val c: Context, internal val x: JSONObject) : Thread("nagranie") {
        @Volatile var size = x.optLong("size"); @Volatile var running = true; internal val marks = Marks(); @Volatile private var grab: Grab? = null; @Volatile private var why = ""; private var told = 0L; private var saved = 0L
        internal val uri: Uri? get() = x.optString("uri").let { if (it.isEmpty()) null else Uri.parse(it) }
        private class Disk : RuntimeException()

        private fun name(): String {
            fun ok(s: String) = s.take(120).replace(Regex("[\\\\/:*?\"<>|\\x00-\\x1f]+"), " ").replace(Regex("\\s+"), " ").trim(' ', '.')
            val t = ok(x.optString("title")); val n = ok(x.optString("chan")); return listOf(t.ifEmpty { n }, if (t.isEmpty()) "" else n, SimpleDateFormat("yyyy-MM-dd HH.mm.ss", Locale.US).format(Date())).filter { it.isNotEmpty() }.joinToString(" - ") + ".ts"
        }
        private fun create(): Uri {
            val r = c.contentResolver; val f = name(); val mime = "application/octet-stream" // bez tego Android dopisuje do nazwy własne rozszerzenie
            PakerFolder.chosen(c)?.let { t -> try { DocumentsContract.createDocument(r, DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t)), mime, f)?.let { return it } } catch (e: Exception) { /* folder usunięto albo odłączono pamięć: zapis w domyślnym */ } }
            if (Build.VERSION.SDK_INT >= 29) try { r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply { put(MediaStore.MediaColumns.DISPLAY_NAME, f); put(MediaStore.MediaColumns.MIME_TYPE, mime); put(MediaStore.MediaColumns.RELATIVE_PATH, PakerFolder.relative(c)); put(MediaStore.MediaColumns.IS_PENDING, 1) })?.let { return it } } catch (e: Exception) { /* brak wspólnej pamięci: folder programu */ }
            val d = c.getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: c.filesDir; d.mkdirs(); return Uri.fromFile(File(d, f))
        }
        private fun open(): FileOutputStream {
            var u = uri; if (u == null || !exists(c, u.toString())) { u = create(); size = 0; put(x, "uri" to u.toString(), "began" to System.currentTimeMillis()) }
            return if (u.scheme == "file") FileOutputStream(File(u.path!!), true) else ParcelFileDescriptor.AutoCloseOutputStream(c.contentResolver.openFileDescriptor(u, "wa") ?: throw IOException("brak pliku"))
        }
        override fun run() {
            var out: FileOutputStream? = null
            try {
                out = try { open() } catch (e: Exception) { throw Disk() }; val o = out; var n = 0; var checked = 0L; tell(c)
                fun left() = try { val s = Os.fstatvfs(o.fd); s.f_bavail * s.f_frsize } catch (e: Exception) { Long.MAX_VALUE }
                if (left() < LOW) throw Disk()
                while (running) {
                    var got = 0L
                    try {
                        val url = x.optString("st").let { if (it.isEmpty()) x.optString("url") else Portal.link(http, JSONObject(it)) }
                        val g = Grab(http, x.optString("ua"), { running }, { ts -> if (!ts) put(x, "hls" to 1) }) { b, k ->
                            if (!running) return@Grab
                            try { o.write(b, 0, k) } catch (e: IOException) { throw Disk() }
                            val now = System.currentTimeMillis(); marks.add(b, k, size, now); size += k; got += k; if (got > 500000) n = 0
                            if (x.optString("err").isNotEmpty()) put(x, "err" to "")
                            if (now - checked > 20000) { checked = now; if (left() < LOW) throw Disk() }
                            if (now - told > 2000) { told = now; tell(c) }; if (now - saved > 30000) { saved = now; put(x, "size" to size); save(c) }
                        }
                        grab = g; g.run(url)
                    } catch (e: Grab.Stop) { put(x, "err" to e.why); if (e.why == "kind") { why = "kind"; break } } catch (e: IOException) { if (got == 0L && running) put(x, "err" to if (e is java.net.UnknownHostException || e is java.net.ConnectException) "network" else "timeout") }
                    if (!running) break; tell(c); var ms = WAIT[minOf(n++, WAIT.size - 1)]; while (ms > 0 && running) { sleep(100); ms -= 100 }
                }
            } catch (e: Disk) { why = "DISK" } catch (e: Exception) { why = "data" }
            running = false; try { out?.close() } catch (e: Exception) { /* pamięć odłączona */ }
            val u = uri; put(x, "size" to size, "ended" to System.currentTimeMillis(), "state" to if (size > 0) "done" else "bad"); if (why.isNotEmpty()) put(x, "err" to why) else if (size == 0L && x.optString("err").isEmpty()) put(x, "err" to "timeout")
            if (u != null) { if (size == 0L) { remove(c, u); put(x, "uri" to "") } else if (Build.VERSION.SDK_INT >= 29 && u.authority == MediaStore.AUTHORITY) try { c.contentResolver.update(u, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null) } catch (e: Exception) { /* plik i tak zostaje */ } }
            /* pamięć USB (FAT32) mieści pliki do 4 GB: ciąg dalszy w następnym pliku */
            if (why == "DISK" && size > BIG && System.currentTimeMillis() < late(x)) { val o = JSONObject(x.toString()); for (k in listOf("uri", "ended", "began", "gone")) o.remove(k); val t = x.optString("title").ifEmpty { x.optString("chan") }; val m = Regex(" \\((\\d+)\\)$").find(t); o.put("id", UUID.randomUUID().toString().replace("-", "")).put("title", t.replace(Regex(" \\(\\d+\\)$"), "") + " (${(m?.groupValues?.get(1)?.toIntOrNull() ?: 1) + 1})").put("start", System.currentTimeMillis()).put("size", 0L).put("err", "").put("state", "wait"); put(x, "err" to ""); synchronized(Recorder) { all(c).add(o) } }
            jobs.remove(x.optString("id")); save(c); tell(c); RecService.go(c)
        }
        /** Kończy nagranie i chwilę czeka, aż plik będzie zamknięty. */
        fun finish(e: String) { if (e.isNotEmpty()) why = e; running = false; grab?.cancel(); if (currentThread() !== this && Looper.myLooper() != Looper.getMainLooper()) join(4000) }
    }
}

/** Usługa na pierwszym planie: nagrywa i czeka na zaplanowane nagrania, także gdy program jest schowany. Znika, gdy nie ma nic do zrobienia. */
class RecService : Service() {
    companion object {
        private const val ID = 71; private const val CH = "nagrywanie"; private const val SOON = 15 * 60000L
        fun needed(c: Context) = Recorder.busy() > 0 || Recorder.next(c) > 0
        fun go(c: Context) {
            val i = Intent(c, RecService::class.java)
            try { if (running) c.startService(i) else if (needed(c)) { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i) } } catch (e: Exception) { android.util.Log.w("PakerIPTV", "nagrywanie w tle: " + e.javaClass.simpleName) }
        }
        @Volatile private var running = false
    }
    private val h = Handler(Looper.getMainLooper()); private var wake: PowerManager.WakeLock? = null; private var wifi: WifiManager.WifiLock? = null; private var shown = ""
    private val loop = Runnable { step() }
    override fun onBind(i: Intent?): IBinder? = null
    override fun onCreate() { super.onCreate(); running = true; if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CH, Recorder.word(this, "name", "IPTV"), NotificationManager.IMPORTANCE_LOW)) }
    override fun onStartCommand(i: Intent?, f: Int, n: Int): Int { shown = ""; show(); step(); return START_STICKY }
    override fun onDestroy() { running = false; h.removeCallbacks(loop); awake(false); super.onDestroy() }
    private fun show() {
        val t = if (Recorder.busy() > 0) Recorder.word(this, "rec", "● REC") else Recorder.word(this, "wait", "IPTV"); if (t == shown) return; shown = t
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        @Suppress("DEPRECATION") val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CH) else Notification.Builder(this)
        startForeground(ID, b.setSmallIcon(android.R.drawable.presence_video_online).setContentTitle(getString(R.string.app_name)).setContentText(t).setContentIntent(open).setOngoing(true).build())
    }
    private fun step() {
        h.removeCallbacks(loop); Recorder.tick(this)
        if (!needed(this)) { awake(false); running = false; @Suppress("DEPRECATION") stopForeground(true); stopSelf(); return }
        show(); val left = if (Recorder.busy() > 0) 0L else Recorder.next(this) - System.currentTimeMillis(); awake(left < SOON)
        if (left >= SOON) (getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + left - SOON + 1000, PendingIntent.getService(this, 1, Intent(this, RecService::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)) // urządzenie śpi, a kwadrans przed nagraniem przestaje
        h.postDelayed(loop, if (left < 20000) 1000L else minOf(left / 2, 60000L))
    }
    @Suppress("DEPRECATION") private fun awake(on: Boolean) {
        if (on && wake == null) {
            wake = (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "paker:nagrywanie").also { it.setReferenceCounted(false); it.acquire(25 * 3600000L) }
            wifi = try { (applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "paker:nagrywanie").also { it.setReferenceCounted(false); it.acquire() } } catch (e: Exception) { null }
        } else if (!on && wake != null) { try { wake?.release(); wifi?.release() } catch (e: Exception) { /* już zwolnione */ }; wake = null; wifi = null }
    }
}

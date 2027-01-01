@file:androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])

package io.github.jkusa87art.iptv

import android.app.Activity
import android.app.UiModeManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioCapabilities
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.webkit.WebViewAssetLoader
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.concurrent.TimeUnit

/** IPTV by Paker – interfejs to wspólny kod z folderu shared/ (WebView), obraz odtwarza ExoPlayer pod przezroczystą stroną. */
class MainActivity : Activity() {

    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private lateinit var pv: PlayerView
    private var player: ExoPlayer? = null
    private var playerKey = ""
    private var opts = JSONObject()
    private var texts: Context? = null
    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var hidden = false

    private val http: OkHttpClient by lazy {
        OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(180, TimeUnit.SECONDS)
            .followRedirects(true).followSslRedirects(true).retryOnConnectionFailure(true).build()
    }
    /* odtwarzacz: serwer, który zamilkł, ma dać błąd po chwili, a nie po trzech minutach; długie czekanie jest tylko dla list i przewodnika */
    private val httpLive: OkHttpClient by lazy { http.newBuilder().readTimeout(10, TimeUnit.SECONDS).build() }
    private val httpFilm: OkHttpClient by lazy { http.newBuilder().readTimeout(40, TimeUnit.SECONDS).build() }
    private var nowUrl = ""; private var nowUa = ""
    private val guard by lazy { LiveGuard(root, { player }, { pv.isShown && !hidden && !opts.optBoolean("tunnel") }, { s, i -> emit(s, i) }, { n ->
        if (opts.optBoolean("fresh")) { emit("expired"); return@LiveGuard } // adres na jedno połączenie: strona poprosi portal o nowy
        if (n % 3 == 0) playerKey = "" // kolejne próby nie pomogły: zupełnie nowy odtwarzacz
        pv.setKeepContentOnPlayerReset(true); try { open(nowUrl, nowUa, true) } catch (e: Exception) { emit("error", e.javaClass.simpleName) }
    }) }

    companion object {
        /** Test na emulatorze telefonu: zachowuj się jak telewizor. */
        @JvmField var likeTv = false
        private const val REQ_FILE = 12
        private const val HOST = "appassets.androidplatform.net"
        private val OK_SCHEME = Regex("^(https?|mailto):", RegexOption.IGNORE_CASE)
    }

    private val isTv: Boolean by lazy {
        likeTv || when (prefs.getString("device", "")) { "tv" -> true; "phone" -> false; else -> looksLikeTv() }
    }
    /** Telewizor, przystawka albo box. Tanie boxy podają się za tablet, ale nie mają baterii ani telefonu. */
    private fun looksLikeTv(): Boolean {
        if ((getSystemService(Context.UI_MODE_SERVICE) as UiModeManager).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) return true
        val pm = packageManager
        if (listOf("android.software.leanback", "android.hardware.type.television", "amazon.hardware.fire_tv").any { pm.hasSystemFeature(it) }) return true
        if (pm.hasSystemFeature("android.hardware.telephony") || pm.hasSystemFeature("org.chromium.arc") || pm.hasSystemFeature("android.hardware.type.automotive") || pm.hasSystemFeature("android.hardware.type.pc")) return false
        val b = try { registerReceiver(null, android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED)) } catch (e: Exception) { null } ?: return false
        return !b.getBooleanExtra(android.os.BatteryManager.EXTRA_PRESENT, true)
    }
    /** Szerokość układu na telewizorze: 960, gdy ekran podaje nietypową gęstość (wszystko byłoby malutkie albo za duże); 0 – bez zmian. */
    private fun fitWidth(): Int {
        if (!isTv) return 0; val m = resources.displayMetrics; val css = maxOf(m.widthPixels, m.heightPixels) / m.density
        return if (css < 840 || css > 1100) 960 else 0
    }

    /** Kanał dotknięty na widżecie: przy starcie czeka na stronę, a w otwartym programie włącza się od razu. */
    private var wanted = ""
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent); val id = intent.getStringExtra(ChannelWidget.CHANNEL).orEmpty(); if (id.isEmpty()) return
        if (!::web.isInitialized) { wanted = id; return }
        web.evaluateJavascript("window.IPTV&&IPTV.channel?(IPTV.channel(${JSONObject.quote(id)}),1):0") { r -> if (r != "1") wanted = id }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) wanted = intent?.getStringExtra(ChannelWidget.CHANNEL).orEmpty()
        if (isTv) requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        window.statusBarColor = Color.parseColor("#0B101B")
        window.navigationBarColor = Color.parseColor("#0B101B")
        immersive()

        root = FrameLayout(this)
        root.setBackgroundColor(Color.parseColor("#0B101B"))
        pv = PlayerView(this).apply {
            useController = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShutterBackgroundColor(Color.BLACK)
            setBackgroundColor(Color.BLACK) // pasy nad i pod filmem albo po bokach zawsze czarne, niezależnie od koloru programu
            setKeepContentOnPlayerReset(false)
            isFocusable = false
            visibility = View.INVISIBLE
        }
        root.addView(pv, FrameLayout.LayoutParams(1, 1))
        checkLastExit()
        Recorder.listener = { s -> js("window.IPTV&&IPTV.onRec&&IPTV.onRec(${JSONObject.quote(s)})") }
        if (isTv) tv = TvScreen(this, { pictures }) { o, back -> if (::web.isInitialized) web.evaluateJavascript("window.IPTV&&IPTV.nat?IPTV.nat($o):''") { x -> back?.invoke(try { JSONArray("[$x]").optString(0) } catch (e: Exception) { "" }) } }.also { root.addView(it, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)) }
        setContentView(PakerEdge.wrap(this, root))
        val playsNow = isTv && savedInstanceState == null && bootChannel()
        tv?.restore(!playsNow)
        // najpierw obraz i zapisana lista, dopiero potem ciężka strona
        if (isTv) root.post { if (!isDestroyed) buildWeb("") } else buildWeb("")
        // klawiatura ekranowa nie może zasłaniać pola: strona dostaje tylko widoczną część ekranu
        val seen = android.graphics.Rect(); val at = IntArray(2)
        if (isTv) root.viewTreeObserver.addOnGlobalLayoutListener {
            if (!::web.isInitialized) return@addOnGlobalLayoutListener
            root.getWindowVisibleDisplayFrame(seen); root.getLocationOnScreen(at); val hidden = at[1] + root.height - seen.bottom
            val pad = if (hidden > root.height / 5) hidden else 0
            if ((web.layoutParams as FrameLayout.LayoutParams).bottomMargin != pad) { (web.layoutParams as FrameLayout.LayoutParams).bottomMargin = pad; web.requestLayout() }
        }

    }

    /* ---------- miejsce obrazu ---------- */
    private val still = android.os.Handler(android.os.Looper.getMainLooper())
    private fun placeVideo(x: Int, y: Int, w: Int, h: Int) {
        val all = full || (w >= root.width - 2 && h >= root.height - 2); val m = FrameLayout.LayoutParams.MATCH_PARENT
        val lp = if (all) FrameLayout.LayoutParams(m, m) else FrameLayout.LayoutParams(w, h).also { it.leftMargin = x; it.topMargin = y }
        val was = pv.layoutParams as FrameLayout.LayoutParams; pv.visibility = View.VISIBLE
        val same = was.width == lp.width && was.height == lp.height && was.leftMargin == lp.leftMargin && was.topMargin == lp.topMargin
        if (!same) pv.layoutParams = lp
        still.removeCallbacksAndMessages(null); still.postDelayed({ checkVideo() }, 90); if (!same && isTv) still.postDelayed({ nudge() }, 280)
    }
    /** Na niektórych telewizorach obraz zostawał w okienku podglądu: gdy układ się nie przeliczył, wymuszamy go od góry. */
    private fun checkVideo() {
        if (isDestroyed) return; val lp = pv.layoutParams as FrameLayout.LayoutParams
        val w = if (lp.width < 0) root.width else lp.width; val h = if (lp.height < 0) root.height else lp.height
        if (pv.width == w && pv.height == h && pv.left == lp.leftMargin && pv.top == lp.topMargin) return
        android.util.Log.w("PakerIPTV", "obraz ${pv.width}x${pv.height} zamiast ${w}x$h")
        var v: View? = pv; while (v != null && v !== root.rootView) { v.forceLayout(); v = v.parent as? View }; root.rootView.requestLayout()
    }
    /** Warstwa sprzętowa filmu przesuwa się dopiero przy zmianie rozmiaru, a pierwszą potrafi zgubić: druga, o włos inna, ją poprawia. */
    private fun nudge() { if (isDestroyed) return; pv.setPadding(0, 0, 0, 2); still.postDelayed({ if (!isDestroyed) pv.setPadding(0, 0, 0, 0) }, 70) }

    /* ---------- ostatni kanał od razu po włączeniu ---------- */
    private var tv: TvScreen? = null
    private var boot = "" // kanał włączony, zanim otworzyła się strona
    private var lastState = ""; private var lastInfo = ""; private var lastTracks = ""
    private fun bootChannel(): Boolean {
        val j = try { JSONObject(prefs.getString("last", "") ?: "") } catch (e: Exception) { return false }
        val url = j.optString("url"); if (url.isBlank()) return false
        return try {
            opts = j.optJSONObject("opts") ?: JSONObject(); boot = j.optString("id"); aspect(); start(url, j.optString("ua"), true)
            pv.layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT); pv.visibility = View.VISIBLE; tv?.covered = true; true
        } catch (e: Exception) { boot = ""; stopPlayer(); false }
    }

    private var goneAt = -60000L
    private fun buildWeb(query: String) {
        web = WebView(this)
        web.setBackgroundColor(Color.TRANSPARENT)
        root.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val s = web.settings
        browserUa = s.userAgentString ?: browserUa
        s.javaScriptEnabled = true
        if (isTv) s.setNeedInitialFocus(false)
        if (fitWidth() > 0) { s.useWideViewPort = true; s.loadWithOverviewMode = true }
        s.domStorageEnabled = true
        s.databaseEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url
                if (u.host == HOST && u.path == "/proxy") return proxy(u)
                return loader.shouldInterceptRequest(u)
            }
            /* Gdy systemowi zabraknie pamięci, zamyka proces strony. Bez tej obsługi Android zamykał wtedy cały program; teraz otwieramy stronę od nowa. */
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                if (view !== web) { view.destroy(); return true }
                val now = android.os.SystemClock.elapsedRealtime()
                if (now - goneAt < 20000) return false // pada raz za razem: nie kręcimy się w kółko
                goneAt = now
                stopPlayer(); full = false; tv?.covered = false; immersive()
                root.removeView(view); view.destroy(); buildWeb("?safe")
                return true
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = request.url.host != HOST &&
                !(!request.isForMainFrame && request.url.scheme == "https" && request.url.host == "pakersoft.com") // instrukcja w ramce wewnątrz programu
        }
        web.webChromeClient = object : WebChromeClient() {
            // bez domyślnego szarego obrazka ze strzałką w pustym filmie
            override fun getDefaultVideoPoster(): android.graphics.Bitmap = android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888)
            override fun onShowFileChooser(webView: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null)
                fileCb = callback
                return try {
                    val i = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    startActivityForResult(Intent.createChooser(i, null), REQ_FILE); true
                } catch (e: Exception) { fileCb = null; toast(tr(R.string.no_app)); false }
            }
        }
        web.addJavascriptInterface(Bridge(), "PakerAndroid")
        web.addJavascriptInterface(PakerFolder.Js(this), "PakerFolderAndroid")
        web.loadUrl("https://$HOST/assets/index.html$query")
    }

    /** Telewizor: zawsze pełny ekran. Telefon: paski Androida znikają tylko przy oglądaniu na pełnym ekranie, inaczej zasłaniałyby belki programu. */
    private var full = false
    @Suppress("DEPRECATION")
    private fun immersive() {
        val hide = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        val v = window.decorView
        v.systemUiVisibility = if (isTv || full) v.systemUiVisibility or hide else v.systemUiVisibility and hide.inv()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) immersive() }

    /* ---------- pobieranie list i przewodnika w imieniu strony (bez CORS i z http) ---------- */
    private val pictures by lazy { Pictures(java.io.File(cacheDir, "obrazki"), http, browserUa) }
    private var browserUa = "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}; ${Build.MODEL}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
    /** Odpowiedź oddajemy oknu od razu, a z serwerem łączymy się przy pierwszym czytaniu. Okno pyta o adresy po kolei, więc czekanie tutaj na wolny serwer zatrzymywało wszystko inne. */
    private class Later(private val open: () -> java.io.InputStream) : java.io.InputStream() {
        private var s: java.io.InputStream? = null
        private var closed = false
        private fun src(): java.io.InputStream { s?.let { return it }; val n = open(); synchronized(this) { s = n; if (closed) { n.close() } }; return n }
        override fun read(): Int = src().read()
        override fun read(b: ByteArray, off: Int, len: Int): Int = src().read(b, off, len)
        override fun available(): Int = 0
        override fun close() { synchronized(this) { closed = true; try { s?.close() } catch (e: Exception) { /* już zamknięty */ } } }
    }
    private fun proxy(u: Uri): WebResourceResponse {
        val img = u.getQueryParameter("img") == "1"
        val target = u.getQueryParameter("u") ?: ""
        val ua = u.getQueryParameter("ua") ?: ""
        val cors = mapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to if (img) "max-age=86400" else "no-store")
        fun answer(mime: String, body: java.io.InputStream) = WebResourceResponse(mime, null, 200, "OK", cors, body)
        if (u.getQueryParameter("ping") == "1") return answer("text/plain", "ok".byteInputStream())
        if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(target)) return WebResourceResponse("text/plain", "utf-8", 400, "Bad Request", cors, "bad url".byteInputStream())
        if (img) {
            val w = (u.getQueryParameter("w")?.toIntOrNull() ?: 120).coerceIn(32, 640)
            val svg = Uri.parse(target).path?.endsWith(".svg", true) == true
            return answer(if (svg) "image/svg+xml" else "image/png", Later { pictures.open(target, w, ua, svg) })
        }
        return answer("application/octet-stream", Later { download(target, ua, u.getQueryParameter("h"), u.getQueryParameter("b")) }) // pierwsze trzy znaki to kod odpowiedzi serwera
    }
    private fun download(target: String, ua: String, more: String? = null, body: String? = null): java.io.InputStream = try {
        val rb = Request.Builder().url(target)
        if (ua.isNotBlank()) rb.header("User-Agent", ua)
        if (more != null) portalHeaders(rb, more)
        if (body != null) rb.post(okhttp3.RequestBody.create(null, body.toByteArray())) // OpenSubtitles: prośba o plik
        val r = http.newCall(rb.build()).execute()
        val code = if (r.code in 200..599 && r.code !in 300..399) r.code else 502
        val raw = r.body?.byteStream() ?: "".byteInputStream()
        /* spakowany plik (np. epg.xml.gz) rozpakowuje program: starsze telewizory nie potrafią tego w oknie */
        val p = java.io.PushbackInputStream(raw, 2); val a = p.read(); val b = if (a < 0) -1 else p.read()
        if (b >= 0) p.unread(b); if (a >= 0) p.unread(a)
        java.io.SequenceInputStream("$code".byteInputStream(), if (a == 0x1f && b == 0x8b) java.util.zip.GZIPInputStream(p, 65536) else p)
    } catch (e: Exception) { "502".byteInputStream() }

    /* ---------- odtwarzacz ---------- */
    private fun js(code: String) = runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(code, null) }
    /* pozycja i długość materiału dla paska przewijania i „Kontynuuj oglądanie” (co sekundę) */
    private val tick = object : Runnable {
        override fun run() {
            val p = player
            if (p != null && p.mediaItemCount > 0) {
                val d = p.duration.let { if (it == C.TIME_UNSET) -1L else it }
                js("window.IPTV&&IPTV.onPos&&IPTV.onPos(${p.currentPosition},$d,${p.isPlaying})")
                root.postDelayed(this, 1000)
            }
        }
    }
    private fun startTick() { root.removeCallbacks(tick); root.postDelayed(tick, 500) }

    /* ścieżki dźwięku i napisy: lista dla menu w programie */
    private fun emitTracks(tracks: Tracks) {
        val a = JSONArray()
        tracks.groups.forEachIndexed { gi, g ->
            val type = when (g.type) { C.TRACK_TYPE_AUDIO -> "audio"; C.TRACK_TYPE_TEXT -> "text"; else -> null } ?: return@forEachIndexed
            for (i in 0 until g.length) {
                if (!g.isTrackSupported(i)) continue
                val f = g.getTrackFormat(i)
                a.put(JSONObject().put("type", type).put("g", gi).put("i", i).put("label", f.label ?: "").put("lang", f.language ?: "")
                    .put("ch", if (f.channelCount > 0) f.channelCount else 0).put("codec", f.sampleMimeType ?: "").put("sel", g.isTrackSelected(i)))
            }
        }
        lastTracks = a.toString(); js("window.IPTV&&IPTV.onTracks&&IPTV.onTracks(${JSONObject.quote(lastTracks)})")
    }

    private fun emit(state: String, info: String = "") { lastState = state; lastInfo = info; say(state, info) }
    private fun say(state: String, info: String) = js("window.IPTV&&IPTV.onPlayer(${JSONObject.quote(state)},${JSONObject.quote(info)})")

    /**
     * Ile filmu trzymać w pamięci. Film z serwera przychodzi szybciej, niż się ogląda, a domyślny bufor odtwarzacza rośnie wtedy do ponad 130 MB –
     * więcej, niż wiele telewizorów daje całej aplikacji. Kanał na żywo nigdy tyle nie zbierze, dlatego program wyłączał się tylko przy filmach.
     */
    private fun bufferBytes(): Int {
        val mb = 1024 * 1024
        val low = (getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager).isLowRamDevice
        val share = Runtime.getRuntime().maxMemory() / (if (opts.optString("buffer") == "l") 3 else 5)
        val top = if (careful || low) 16L else if (opts.optString("buffer") == "l") 80L else 40L
        return share.coerceIn(12L * mb, top * mb).toInt()
    }

    /* ---------- nagłe zamknięcia ---------- */
    private val prefs by lazy { getSharedPreferences("iptv", Context.MODE_PRIVATE) }
    private val myVersion: String by lazy { try { packageManager.getPackageInfo(packageName, 0).versionName ?: "" } catch (e: Exception) { "" } }
    /** Film wyłączył już ten program na tym urządzeniu: odtwarzamy ostrożniej (mały bufor, bez przełączania trybu ekranu i bez tunelowania). */
    private var careful = false
    private var lastExit = ""
    private fun checkLastExit() {
        val film = prefs.getLong("film", 0L)
        var bad = film > 0
        if (Build.VERSION.SDK_INT >= 30) try {
            val am = getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
            val names = mapOf(android.app.ApplicationExitInfo.REASON_CRASH to "CRASH", android.app.ApplicationExitInfo.REASON_CRASH_NATIVE to "CRASH_NATIVE",
                android.app.ApplicationExitInfo.REASON_ANR to "ANR", android.app.ApplicationExitInfo.REASON_LOW_MEMORY to "LOW_MEMORY", android.app.ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE to "RESOURCES")
            val all = am.getHistoricalProcessExitReasons(packageName, 0, 10).filter { it.processName == packageName }
            all.firstOrNull { it.reason in names }?.let {
                val what = (it.description ?: "").lines().first().take(120)
                lastExit = JSONObject().put("at", it.timestamp).put("why", listOf(names[it.reason], if (it.rss > 0) "${it.rss / 1024} MB" else "", what).filter { x -> !x.isNullOrBlank() }.joinToString(" · ")).toString()
            }
            bad = film > 0 && all.any { it.reason in names && it.timestamp >= film }
        } catch (e: Exception) { /* brak danych */ }
        val e = prefs.edit().remove("film")
        if (bad) e.putString("careful", myVersion)
        e.apply()
        careful = bad || prefs.getString("careful", "") == myVersion
    }
    private val filmOk = Runnable { prefs.edit().remove("film").apply() }
    /** Znacznik na czas pierwszej półtorej minuty filmu; zostaje, gdy program nagle zniknie. */
    private fun markFilm(on: Boolean) {
        root.removeCallbacks(filmOk)
        if (on) { prefs.edit().putLong("film", System.currentTimeMillis()).commit(); root.postDelayed(filmOk, 90000) } else if (prefs.contains("film")) filmOk.run()
    }

    private fun buildPlayer(ua: String): ExoPlayer {
        val tunnel = opts.optBoolean("tunnel") && !careful
        val key = listOf(opts.optString("buffer"), opts.optString("decoder"), opts.optBoolean("passthrough", true), tunnel, opts.optBoolean("live", true), ua).joinToString("|")
        player?.let { if (key == playerKey) return it; it.release() }
        playerKey = key
        val sw = opts.optString("decoder") == "sw"
        val pass = opts.optBoolean("passthrough", true)
        val rf = object : DefaultRenderersFactory(this) {
            override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean): AudioSink? {
                val b = DefaultAudioSink.Builder(context).setEnableFloatOutput(enableFloatOutput).setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                @Suppress("DEPRECATION")
                if (!pass) b.setAudioCapabilities(AudioCapabilities.DEFAULT_AUDIO_CAPABILITIES)
                return b.build()
            }
        }
        rf.setEnableDecoderFallback(true)
        if (sw) rf.setMediaCodecSelector(MediaCodecSelector { mime, secure, tunneling ->
            MediaCodecUtil.getDecoderInfos(mime, secure, tunneling).sortedBy { if (it.softwareOnly) 0 else 1 }
        })
        val (minB, maxB) = when (opts.optString("buffer")) { "s" -> 6000 to 20000; "l" -> 30000 to 120000; else -> 15000 to 50000 }
        // ile zebrać przed pierwszym obrazem i po zacięciu: mniej znaczy szybszą zmianę kanału
        val (first, again) = when (opts.optString("buffer")) { "s" -> 400 to 1500; "l" -> 1500 to 6000; else -> 700 to 3500 }
        val lc = DefaultLoadControl.Builder().setBufferDurationsMs(minB, maxB, first, again).setTargetBufferBytes(bufferBytes()).setPrioritizeTimeOverSizeThresholds(false).build()
        val ts = DefaultTrackSelector(this)
        ts.setParameters(ts.buildUponParameters().setTunnelingEnabled(tunnel))
        val ds = OkHttpDataSource.Factory(if (opts.optBoolean("live", true)) httpLive else httpFilm).also { if (ua.isNotBlank()) it.setUserAgent(ua) }
        val p = ExoPlayer.Builder(this, rf).setTrackSelector(ts).setLoadControl(lc)
            .setMediaSourceFactory(DefaultMediaSourceFactory(RecSource.Factory(this, androidx.media3.datasource.DefaultDataSource.Factory(this, ds)), androidx.media3.extractor.DefaultExtractorsFactory().setTsExtractorFlags(androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES))).build()
        p.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                when (state) {
                    Player.STATE_READY -> emit("playing")
                    Player.STATE_BUFFERING -> { emit("buffering"); guard.buffering() }
                    Player.STATE_ENDED -> if (!guard.ended()) emit("ended")
                    else -> {}
                }
            }
            override fun onPlayerError(error: PlaybackException) {
                if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) { p.seekToDefaultPosition(); p.prepare(); return }
                if (!guard.failed()) emit("error", error.errorCodeName)
            }
            override fun onTracksChanged(tracks: Tracks) { autoFrameRate(tracks); emitTracks(tracks) }
        })
        pv.player = p
        player = p
        return p
    }

    /** AFR: przełącza tryb ekranu na odświeżanie pasujące do filmu (ta sama rozdzielczość). */
    private fun autoFrameRate(tracks: Tracks) {
        if (Build.VERSION.SDK_INT < 23) return
        val lp = window.attributes
        if (careful || !opts.optBoolean("afr", true)) { if (lp.preferredDisplayModeId != 0) { lp.preferredDisplayModeId = 0; window.attributes = lp }; return }
        var fps = 0f
        for (g in tracks.groups) if (g.type == C.TRACK_TYPE_VIDEO) for (i in 0 until g.length) if (g.isTrackSelected(i)) fps = g.getTrackFormat(i).frameRate
        if (fps <= 1f) return
        @Suppress("DEPRECATION")
        val d = windowManager.defaultDisplay
        val cur = d.mode
        val best = d.supportedModes.filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
            .minByOrNull { m -> val r = m.refreshRate / fps; val k = Math.round(r).coerceAtLeast(1); Math.abs(r - k) * 100 + k } ?: return
        if (best.modeId != lp.preferredDisplayModeId) { lp.preferredDisplayModeId = best.modeId; window.attributes = lp }
    }

    private fun aspect() {
        pv.resizeMode = when (opts.optString("aspect")) { "fill" -> AspectRatioFrameLayout.RESIZE_MODE_FILL; "zoom" -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM; else -> AspectRatioFrameLayout.RESIZE_MODE_FIT }
    }

    private fun stopPlayer() {
        markFilm(false); guard.end()
        root.removeCallbacks(tick); boot = ""
        player?.let { it.stop(); it.clearMediaItems() }
        pv.visibility = View.INVISIBLE
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= 23) { val lp = window.attributes; if (lp.preferredDisplayModeId != 0) { lp.preferredDisplayModeId = 0; window.attributes = lp } }
    }

    /** Włącza adres w odtwarzaczu. */
    private fun start(url: String, ua: String, first: Boolean = false) {
        if (!first) boot = ""
        guard.end(); pv.setKeepContentOnPlayerReset(false); nowUrl = url; nowUa = ua
        val p = open(url, ua)
        guard.begin(opts.optBoolean("live", true) && opts.optBoolean("retry", true))
        startTick()
        p.volume = 1f
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    /** keep: wznawiamy ten sam kanał, więc wybrany dźwięk i napisy zostają. */
    private fun open(url: String, ua: String, keep: Boolean = false): ExoPlayer {
        val vol = player?.volume ?: 1f
        val p = buildPlayer(ua)
        val b = MediaItem.Builder().setUri(url)
        if (Regex("\\.m3u8?(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url)) b.setMimeType(MimeTypes.APPLICATION_M3U8)
        // blisko „na żywo” tylko na życzenie (mały bufor); inaczej odstęp podaje sam kanał, bo zbyt mały kończy się przycinaniem
        if (opts.optBoolean("live", true) && opts.optString("buffer") == "s") b.setLiveConfiguration(MediaItem.LiveConfiguration.Builder().setTargetOffsetMs(4000).build())
        if (!keep) p.trackSelectionParameters = p.trackSelectionParameters.buildUpon().clearOverrides()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !opts.optBoolean("subs")).setPreferredTextLanguage(opts.optString("lang").ifEmpty { null }).setSelectUndeterminedTextLanguage(true).build() // napisy same z siebie tylko na życzenie; w filmie włącza się je w „Dźwięk i napisy”
        val start = opts.optLong("start", 0L)
        if (start > 0) p.setMediaItem(b.build(), start) else p.setMediaItem(b.build())
        p.prepare(); p.playWhenReady = true; p.volume = vol
        return p
    }

    override fun onStop() { super.onStop(); hidden = true; speech.stop(); markFilm(false); guard.end(); player?.pause() }
    override fun onStart() { super.onStart(); if (hidden) { hidden = false; player?.let { if (it.mediaItemCount > 0) { if (opts.optBoolean("live", true)) it.seekToDefaultPosition(); it.prepare(); it.play(); startTick(); guard.begin(opts.optBoolean("live", true) && opts.optBoolean("retry", true)) } } } }
    override fun onTrimMemory(level: Int) { super.onTrimMemory(level); if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) { pictures.pause(); tv?.trim() } }
    @Volatile private var phone: PhoneSetup? = null
    override fun onDestroy() { Recorder.listener = null; phone?.close(); markFilm(false); if (::root.isInitialized) guard.end(); player?.release(); player = null; tv?.close(); if (::web.isInitialized) { web.removeJavascriptInterface("PakerAndroid"); web.destroy() }; super.onDestroy() }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == Speech.WINDOW) speech.result(resultCode == RESULT_OK, data)
        if (requestCode == REQ_FILE) { fileCb?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data)); fileCb = null }
    }

    /* ---------- szukanie głosem ---------- */
    private val speech by lazy { Speech(this) { o -> js("window.pakerSpeech&&window.pakerSpeech(" + o.toString().replace("\u2028", " ").replace("\u2029", " ") + ")") } }
    override fun onRequestPermissionsResult(code: Int, names: Array<out String>, granted: IntArray) {
        super.onRequestPermissionsResult(code, names, granted)
        if (code == Speech.PERMISSION) speech.permission(granted.firstOrNull() == android.content.pm.PackageManager.PERMISSION_GRANTED)
    }

    /* ---------- pilot: klawisze, których WebView nie przekazuje stronie ---------- */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (tv?.key(event) == true) return true
        if (isTv && ::web.isInitialized && root.findFocus() == null) web.requestFocus() // inaczej pierwszy klawisz przepada na szukanie fokusu
        if (!isTv && event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER && event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0 && prefs.getString("device", "") == "" && !prefs.getBoolean("askedTv", false) && ::web.isInitialized) {
            prefs.edit().putBoolean("askedTv", true).apply(); web.evaluateJavascript("window.IPTV&&IPTV.askTv&&IPTV.askTv()", null); return true
        }
        val k = when (event.keyCode) {
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> "back"
            KeyEvent.KEYCODE_CHANNEL_UP -> "chup"
            KeyEvent.KEYCODE_CHANNEL_DOWN -> "chdown"
            KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_TV_CONTENTS_MENU, KeyEvent.KEYCODE_TV_MEDIA_CONTEXT_MENU -> "menu"
            KeyEvent.KEYCODE_CAPTIONS, KeyEvent.KEYCODE_MEDIA_AUDIO_TRACK -> if (full) "tracks" else null
            KeyEvent.KEYCODE_MEDIA_RECORD, KeyEvent.KEYCODE_DVR, KeyEvent.KEYCODE_PROG_RED -> "rec"
            KeyEvent.KEYCODE_MEDIA_STOP -> "recstop"
            KeyEvent.KEYCODE_INFO, KeyEvent.KEYCODE_GUIDE -> "info"
            KeyEvent.KEYCODE_SEARCH -> "search"
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause"
            else -> null
        } ?: return super.dispatchKeyEvent(event)
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            if (!::web.isInitialized) { if (k == "back") finish(); return true }
            web.evaluateJavascript("window.IPTV&&IPTV.key?IPTV.key(${JSONObject.quote(k)}):'none'") { r -> if (k == "back" && (r == null || r == "\"none\"" || r == "null")) finish() }
        }
        return true
    }

    private fun tr(id: Int): String = (texts ?: this).getString(id)
    private fun toast(msg: String) = runOnUiThread { Toast.makeText(this, msg, Toast.LENGTH_LONG).show() }

    /** Most JS → Android (window.PakerAndroid). */
    inner class Bridge {
        @JavascriptInterface fun fullScreen(on: Boolean) { runOnUiThread { full = on; tv?.covered = on; immersive() } }
        /** Szybki ekran telewizora: dane i stan od strony (TvScreen). */
        @JavascriptInterface fun natData(kind: String, json: String) { tv?.data(kind, json) }
        /** Kanał włączony, zanim otworzyła się strona; pusty, gdy nic nie gra. */
        @JavascriptInterface fun playing(): String = boot
        @JavascriptInterface fun replay() { runOnUiThread { if (lastState.isNotEmpty()) say(lastState, lastInfo); if (lastTracks.isNotEmpty()) js("window.IPTV&&IPTV.onTracks&&IPTV.onTracks(${JSONObject.quote(lastTracks)})") } }
        @JavascriptInterface fun remember(json: String) { prefs.edit().putString("last", json).apply() }
        /** Dane widżetu i kanał, który na nim dotknięto (jeden raz). */
        @JavascriptInterface fun widget(json: String) { ChannelWidget.save(this@MainActivity, json) }
        @JavascriptInterface fun widgetAdd(): Boolean = ChannelWidget.pin(this@MainActivity)
        @JavascriptInterface fun startChannel(): String { val id = wanted; wanted = ""; return id }
        @JavascriptInterface fun isTv(): Boolean = this@MainActivity.isTv
        @JavascriptInterface fun fitWidth(): Int = this@MainActivity.fitWidth()
        /** „tv”, „phone” albo pusty, gdy program rozpoznaje urządzenie sam. */
        @JavascriptInterface fun device(): String = prefs.getString("device", "") ?: ""
        @JavascriptInterface fun setDevice(kind: String) { prefs.edit().putString("device", if (kind == "tv" || kind == "phone") kind else "").apply(); runOnUiThread { stopPlayer(); recreate() } }
        @JavascriptInterface fun version(): String = try { packageManager.getPackageInfo(packageName, 0).versionName ?: "" } catch (e: Exception) { "" }
        @JavascriptInterface fun deviceName(): String = try { Settings.Global.getString(contentResolver, "device_name") ?: "${Build.MANUFACTURER} ${Build.MODEL}" } catch (e: Exception) { "${Build.MANUFACTURER} ${Build.MODEL}" }
        @JavascriptInterface fun setLang(code: String) {
            val cfg = Configuration(resources.configuration); cfg.setLocale(Locale.forLanguageTag(code)); texts = createConfigurationContext(cfg)
        }
        @JavascriptInterface fun play(url: String, ua: String, optsJson: String) {
            runOnUiThread {
                opts = try { JSONObject(optsJson) } catch (e: Exception) { JSONObject() }
                aspect()
                markFilm(!opts.optBoolean("live", true))
                try { start(url, ua) } catch (e: Exception) { emit("error", e.javaClass.simpleName) } // np. nieobsługiwany rodzaj adresu
            }
        }
        /** Szukanie głosem: tekst wraca przez window.pakerSpeech. Na czas mówienia ściszamy kanał. */
        @JavascriptInterface fun voice(go: String, tag: String) { runOnUiThread { if (!isDestroyed) { if (go == "start") { player?.volume = .08f; speech.start(tag) } else { player?.volume = 1f; speech.stop() } } } }
        @JavascriptInterface fun lastExit(): String = this@MainActivity.lastExit
        @JavascriptInterface fun setOpts(optsJson: String) { runOnUiThread { opts = try { JSONObject(optsJson) } catch (e: Exception) { opts }; aspect() } }
        @JavascriptInterface fun stop() { runOnUiThread { stopPlayer() } }
        /** Miejsce obrazu jako części okna strony (0–1): nie zależy od tego, jak telewizor liczy punkty. */
        @JavascriptInterface fun setBox(x: Double, y: Double, w: Double, h: Double) {
            runOnUiThread { val a = web.width; val b = web.height; setRect(web.left + Math.round(x * a).toInt(), web.top + Math.round(y * b).toInt(), Math.round(w * a).toInt(), Math.round(h * b).toInt()) }
        }
        @JavascriptInterface fun setRect(x: Int, y: Int, w: Int, h: Int) {
            runOnUiThread {
                val p = player
                if (w <= 0 || h <= 0 || p == null || p.mediaItemCount == 0) { pv.visibility = View.INVISIBLE; p?.volume = 0f; return@runOnUiThread }
                placeVideo(x, y, w, h); p.volume = 1f
            }
        }
        @JavascriptInterface fun seekTo(ms: Long) { runOnUiThread { player?.let { val to = ms.coerceAtLeast(0)
            // daleki skok: od najbliższej pełnej klatki, więc film rusza od razu; bliski – dokładnie
            it.setSeekParameters(if (kotlin.math.abs(to - it.currentPosition) > 45000) androidx.media3.exoplayer.SeekParameters.CLOSEST_SYNC else androidx.media3.exoplayer.SeekParameters.DEFAULT); it.seekTo(to) } } }
        /** type: "audio" albo "text"; i = -1 wyłącza napisy */
        @JavascriptInterface fun selectTrack(type: String, g: Int, i: Int) {
            runOnUiThread {
                val p = player ?: return@runOnUiThread
                val t = if (type == "text") C.TRACK_TYPE_TEXT else C.TRACK_TYPE_AUDIO
                val b = p.trackSelectionParameters.buildUpon()
                if (i < 0) b.clearOverridesOfType(t).setTrackTypeDisabled(t, true)
                else {
                    val grp = p.currentTracks.groups.getOrNull(g) ?: return@runOnUiThread
                    if (i >= grp.length) return@runOnUiThread
                    b.setTrackTypeDisabled(t, false).setOverrideForType(TrackSelectionOverride(grp.mediaTrackGroup, i))
                }
                p.trackSelectionParameters = b.build()
            }
        }
        @JavascriptInterface fun seekBy(ms: Int) { runOnUiThread { player?.let { it.setSeekParameters(androidx.media3.exoplayer.SeekParameters.DEFAULT); it.seekTo((it.currentPosition + ms).coerceAtLeast(0)) } } }
        @JavascriptInterface fun togglePause() { runOnUiThread { player?.let { if (it.isPlaying) it.pause() else it.play() } } }
        /** Strona dla telefonu w sieci domowej (PhoneSetup): zwraca jej adres albo pusty tekst, gdy telewizor nie jest w takiej sieci. */
        @JavascriptInterface fun phoneStart(html: String): String = synchronized(this) {
            phone?.close(); phone = null
            val at = PhoneSetup.home() ?: return ""
            try { val p = PhoneSetup(html) { js("window.pakerPhone&&pakerPhone(${JSONObject.quote(it)})") }; phone = p; p.start(at) } catch (e: Exception) { phone?.close(); phone = null; "" }
        }
        /** Nagrywanie (Recorder): polecenie i odpowiedź ze stanem wszystkich nagrań. */
        @JavascriptInterface fun rec(op: String, json: String): String = try { Recorder.cmd(applicationContext, op, JSONObject(json)).toString() } catch (e: org.json.JSONException) { "{}" }
        @JavascriptInterface fun phoneStop() { synchronized(this) { phone?.close(); phone = null } }
        @JavascriptInterface fun exit() { runOnUiThread { stopPlayer(); finish() } }
        @JavascriptInterface fun setAutostart(on: Boolean) { getSharedPreferences("iptv", Context.MODE_PRIVATE).edit().putBoolean("autostart", on).apply() }
        @JavascriptInterface fun openExternal(url: String) {
            runOnUiThread {
                try { startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(url), "video/*")) } catch (e: ActivityNotFoundException) { toast(tr(R.string.no_app)) }
            }
        }
        @JavascriptInterface fun openSite(url: String, name: String) {
            if (SiteActivity.address(url) == null) return
            runOnUiThread { stopPlayer(); startActivity(Intent(this@MainActivity, SiteActivity::class.java).putExtra("url", url).putExtra("name", name.take(60))) }
        }
        @JavascriptInterface fun openSiteWith(url: String, name: String, cookies: String) {
            if (SiteActivity.address(url) == null) return
            runOnUiThread { stopPlayer(); startActivity(Intent(this@MainActivity, SiteActivity::class.java).putExtra("url", url).putExtra("name", name.take(60)).putExtra("cookies", cookies)) }
        }
        /** Menedżer aplikacji Paker, z którego instaluje się aktualizacje; false = nie jest zainstalowany. */
        @JavascriptInterface fun openManager(): Boolean {
            val p = "io.github.jkusa87art.pakermenedzer"; val i = packageManager.getLaunchIntentForPackage(p) ?: packageManager.getLeanbackLaunchIntentForPackage(p) ?: return false
            runOnUiThread { try { startActivity(i) } catch (e: ActivityNotFoundException) { toast(tr(R.string.no_app)) } }; return true
        }
        @JavascriptInterface fun openUrl(url: String) {
            if (!OK_SCHEME.containsMatchIn(url)) return
            runOnUiThread { try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: ActivityNotFoundException) { toast(tr(R.string.no_app)) } }
        }
        @JavascriptInterface fun saveText(name: String, text: String): Boolean {
            val safe = name.replace(Regex("[^\\w.\\- ]"), "_")
            return try {
                if (PakerFolder.save(this@MainActivity, safe, "application/json") { it.write(text.toByteArray()) } == null) {
                    if (Build.VERSION.SDK_INT >= 29) throw Exception()
                    val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                    java.io.File(dir, safe).writeText(text)
                }
                toast(tr(R.string.saved).format(PakerFolder.label(this@MainActivity))); true
            } catch (e: Exception) { toast(tr(R.string.save_failed)); false }
        }
    }
}

/** Portal Stalker rozpoznaje dekoder po nagłówkach, których strona sama nie może ustawić; przepuszczamy tylko te; tak samo klucz OpenSubtitles. */
internal fun portalHeaders(rb: Request.Builder, json: String) {
    val j = try { JSONObject(json) } catch (e: org.json.JSONException) { return }
    for (k in listOf("User-Agent", "X-User-Agent", "Cookie", "Authorization", "Referer", "Api-Key", "Accept", "Content-Type")) j.optString(k).let { if (it.isNotBlank()) rb.header(k, it) }
}

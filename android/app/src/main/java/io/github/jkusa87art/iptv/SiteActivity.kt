package io.github.jkusa87art.iptv

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Okno serwisu telewizyjnego (Pilot WP, SWEET.TV…) z własnym, zapamiętanym logowaniem.
 * Strona nie ma żadnego dostępu do programu: okno nie dodaje mostu JavaScript. Pasek u góry pokazuje domenę, na której jest użytkownik.
 */
class SiteActivity : Activity() {
    companion object {
        private var goneAt = -60_000L
        /** Tylko adresy https bez danych logowania w środku. */
        fun address(v: String?): Uri? {
            if (v == null || v.length > 2048 || v.any { it.isWhitespace() || it.isISOControl() || it == '\\' }) return null
            val u = Uri.parse(v)
            return if (u.scheme == "https" && !u.host.isNullOrEmpty() && u.userInfo == null) u else null
        }
    }

    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private lateinit var page: LinearLayout
    private lateinit var where: TextView
    private var custom: View? = null
    /** Telewizor bez dotyku: po stronie i po pasku u góry chodzi się kulką jak w Przeglądarce by Paker. */
    private var cursor: PakerCursor? = null
    private var customCb: WebChromeClient.CustomViewCallback? = null

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun key(sign: String, act: () -> Unit) = TextView(this).apply {
        text = sign; textSize = 20f; setTextColor(Color.WHITE); gravity = Gravity.CENTER; isFocusable = true; isClickable = true
        setOnFocusChangeListener { v, f -> v.setBackgroundColor(if (f) Color.parseColor("#F97316") else Color.TRANSPARENT) }
        setOnClickListener { act() }
    }

    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val start = address(intent.getStringExtra("url")) ?: run { finish(); return }
        val name = intent.getStringExtra("name") ?: ""
        window.statusBarColor = Color.parseColor("#141B2A")
        window.navigationBarColor = Color.parseColor("#0B101B")
        root = FrameLayout(this).apply { setBackgroundColor(Color.parseColor("#141B2A")) }
        page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        web = WebView(this)
        where = TextView(this).apply { textSize = 12f; setTextColor(Color.parseColor("#9AA7C0")); isSingleLine = true; ellipsize = TextUtils.TruncateAt.END; text = start.host }
        page.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL; setPadding(dp(4), 0, dp(4), 0)
            addView(key("←") { onBackPressed() }, LinearLayout.LayoutParams(dp(48), dp(48)))
            addView(LinearLayout(this@SiteActivity).apply {
                orientation = LinearLayout.VERTICAL
                addView(TextView(this@SiteActivity).apply { text = name; textSize = 16f; setTextColor(Color.WHITE); isSingleLine = true; ellipsize = TextUtils.TruncateAt.END })
                addView(where)
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            addView(key("⟳") { web.reload() }, LinearLayout.LayoutParams(dp(48), dp(48)))
            // otwiera oficjalną aplikację serwisu, jeśli jest w telefonie, a inaczej przeglądarkę
            addView(key("↗") { outside(address(web.url) ?: start) }, LinearLayout.LayoutParams(dp(48), dp(48)))
            addView(key("✕") { finish() }, LinearLayout.LayoutParams(dp(48), dp(48)))
        })
        page.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        root.addView(page, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        page.setOnApplyWindowInsetsListener { v, i ->
            if (Build.VERSION.SDK_INT >= 30) {
                val b = i.getInsets(android.view.WindowInsets.Type.systemBars() or android.view.WindowInsets.Type.displayCutout() or android.view.WindowInsets.Type.ime())
                v.setPadding(b.left, b.top, b.right, b.bottom)
            }
            i
        }
        setContentView(root)
        if (PakerCursor.tv(this)) cursor = PakerCursor(this)
        web.settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false; allowContentAccess = false; mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            useWideViewPort = true; loadWithOverviewMode = true
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = address(request.url.toString()) == null
            /* Brak pamięci: system zamyka proces strony. Bez tej obsługi Android zamykał cały program, razem z nagrywaniem. */
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                android.util.Log.w("PakerIPTV", "Site renderer gone, crash=" + detail.didCrash())
                if (custom != null) hideFull(); page.removeView(view); gone = true; if (shown) root.post { revive() }
                return true
            }
            override fun onPageFinished(view: WebView, url: String?) {
                val mode = intent.getStringExtra("cookies"); if (mode != "accept" && mode != "reject") return
                try { view.evaluateJavascript(assets.open("consent.js").use { it.readBytes().toString(Charsets.UTF_8) }.replace("__MODE__", mode), null) } catch (_: Exception) { /* strona w trakcie zmian */ }
            }
            override fun onPageStarted(view: WebView, url: String?, icon: Bitmap?) { where.text = address(url)?.host ?: "" }
        }
        web.webChromeClient = object : WebChromeClient() {
            // bez domyślnego szarego obrazka ze strzałką w pustym filmie
            override fun getDefaultVideoPoster(): android.graphics.Bitmap = android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888)
            // Tylko odtwarzanie treści zabezpieczonych; kamera, mikrofon i reszta są odrzucane.
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID))) request.grant(request.resources) else request.deny()
            }
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (custom != null) { callback.onCustomViewHidden(); return }
                custom = view; customCb = callback
                root.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                page.visibility = View.GONE; bars(false); cursor?.let { it.film = true; view.requestFocus() }
            }
            override fun onHideCustomView() = hideFull()
        }
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(start.toString())
        cursor?.let { web.requestFocus(); it.show() }
    }

    override fun dispatchKeyEvent(e: android.view.KeyEvent): Boolean {
        if (e.keyCode == android.view.KeyEvent.KEYCODE_BACK && e.action == android.view.KeyEvent.ACTION_DOWN && e.isLongPress && cursor != null) { finish(); return true }
        return cursor?.page(e, web) == true || super.dispatchKeyEvent(e)
    }

    private var shown = false
    private var gone = false
    override fun onStart() { super.onStart(); shown = true; if (gone) root.post { revive() } }
    override fun onStop() { super.onStop(); shown = false }
    /** Serwis wczytuje się od nowa, gdy okno widać; gdy pada raz za razem, okno się zamyka. */
    private fun revive() {
        if (!gone || isFinishing || isDestroyed) return
        gone = false; val now = android.os.SystemClock.elapsedRealtime(); val again = now - goneAt < 10_000; goneAt = now
        if (again) finish() else recreate()
    }

    private fun hideFull() {
        custom?.let { root.removeView(it) }
        custom = null; customCb?.onCustomViewHidden(); customCb = null
        page.visibility = View.VISIBLE; bars(true); cursor?.let { it.film = false; web.requestFocus() }
    }

    @Suppress("DEPRECATION")
    private fun bars(show: Boolean) {
        window.decorView.systemUiVisibility = if (show) View.SYSTEM_UI_FLAG_VISIBLE else View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }

    private fun outside(u: Uri) {
        try { startActivity(Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: Exception) { }
    }

    override fun onSaveInstanceState(outState: Bundle) { super.onSaveInstanceState(outState); if (::web.isInitialized) web.saveState(outState) }
    override fun onPause() { super.onPause(); if (::web.isInitialized) { web.onPause(); CookieManager.getInstance().flush() } }
    override fun onResume() { super.onResume(); if (::web.isInitialized) web.onResume() }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        when {
            custom != null -> hideFull()
            web.canGoBack() -> web.goBack()
            else -> @Suppress("DEPRECATION") super.onBackPressed()
        }
    }

    override fun onDestroy() {
        if (::web.isInitialized) { CookieManager.getInstance().flush(); web.destroy() }
        super.onDestroy()
    }
}

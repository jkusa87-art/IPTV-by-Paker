package io.github.jkusa87art.iptv

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.os.SystemClock
import android.view.Choreographer
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView

/**
 * Kulka na telewizorze: strzałki pilota ją przesuwają (dłużej = szybciej), OK klika, przytrzymane OK działa jak długie dotknięcie,
 * a brzeg ekranu i klawisze kanałów przewijają. Program dostaje zwykły dotyk, więc działa wszystko, co działa palcem.
 * Użycie: `cursor = PakerCursor(this)` po setContentView i `if (cursor.key(e)) return true` w dispatchKeyEvent.
 * Okno z obcą stroną (WebView): twórz tylko, gdy `PakerCursor.tv(this)`, po otwarciu wywołaj `show()`, a klawisze podawaj przez `page(e, web)`.
 * @param center punkt, nad którym ma się przewijać (np. środek strony); null = środek ekranu.
 * @param roll własne przewijanie (piksele, dodatnie = w górę), gdy strona nie przyjmuje kółka myszy; zob. `roll(web, px)`.
 */
class PakerCursor(private val act: Activity, private val center: () -> FloatArray? = { null }, private val roll: ((Float) -> Unit)? = null) {
    companion object {
        /** Telewizor albo inny ekran bez dotyku. Telefon, tablet i radio w samochodzie mają dotyk, więc kulki nie dostają. */
        fun tv(a: Activity): Boolean {
            val c = a.resources.configuration
            return !a.packageManager.hasSystemFeature("android.hardware.touchscreen") || c.touchscreen == Configuration.TOUCHSCREEN_NOTOUCH || (c.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION
        }
        /** Przewija to, co leży na środku strony. */
        fun roll(web: WebView, px: Float) = web.evaluateJavascript("(d=>{let e=document.elementFromPoint(innerWidth/2,innerHeight/2);while(e&&e!==document.body&&e!==document.documentElement){const s=getComputedStyle(e).overflowY;if((s==='auto'||s==='scroll')&&e.scrollHeight>e.clientHeight+1){const t=e.scrollTop;e.scrollBy({top:d,behavior:'instant'});if(e.scrollTop!==t)return}e=e.parentElement}scrollBy({top:d,behavior:'instant'})})(" + -px / web.resources.displayMetrics.density + ")", null)
        private const val PLAY = "(()=>{const v=[...document.querySelectorAll('video')].sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];if(!v)return false;v.paused?v.play():v.pause();return true})()"
    }
    private val dp = act.resources.displayMetrics.density
    private val root get() = act.window.decorView
    private val held = LinkedHashSet<Int>()
    private var x = -1f; private var y = -1f; private var since = 0L; private var frame = 0L; private var running = false
    private var down = 0L; private var seen = 0L
    /** Film na pełnym ekranie: kulka pokazuje się dopiero po strzałce w górę albo w dół, a boczne strzałki przewijają film. */
    var film = false; set(v) { if (field != v) { field = v; held.clear(); if (v) ball.visibility = View.GONE else wake() } }

    /** Strzałki obsługuje teraz coś innego (np. klawiatura z literami): kulka znika i czeka. */
    var rest = false; set(v) { if (field != v) { field = v; release(); if (v) ball.visibility = View.GONE else wake() } }

    private val ball = object : View(act) {
        private val p = Paint(Paint.ANTI_ALIAS_FLAG); private var fill: Shader? = null
        override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) { fill = RadialGradient(w * .4f, h * .36f, w * .36f, intArrayOf(Color.rgb(255, 190, 120), Color.rgb(249, 115, 22), Color.rgb(214, 84, 8)), floatArrayOf(0f, .55f, 1f), Shader.TileMode.CLAMP) }
        override fun onDraw(c: Canvas) {
            val m = width / 2f; val r = width * .3f * if (down != 0L) .8f else 1f
            p.shader = null; p.style = Paint.Style.FILL; p.color = 0x55000000; c.drawCircle(m, m + 2 * dp, r + 4 * dp, p); p.color = Color.WHITE; c.drawCircle(m, m, r + 2.5f * dp, p); p.shader = fill; c.drawCircle(m, m, r, p)
        }
    }
    private val hide = Runnable { if (film) ball.visibility = View.GONE else ball.animate().alpha(.35f).setDuration(400).start() }

    init {
        val s = (40 * dp).toInt(); ball.isClickable = false; ball.isFocusable = false; ball.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        act.addContentView(ball, ViewGroup.LayoutParams(s, s)); ball.elevation = 100 * dp; ball.outlineProvider = null
        root.addOnLayoutChangeListener { _, l, t, r, b, _, _, _, _ -> if (r > l && b > t) { if (x < 0) { x = (r - l) / 2f; y = (b - t) / 2f }; put() } }
        root.viewTreeObserver.addOnWindowFocusChangeListener { if (!it) release() }
    }
    private fun put() {
        x = x.coerceIn(0f, (root.width - 1f).coerceAtLeast(0f)); y = y.coerceIn(0f, (root.height - 1f).coerceAtLeast(0f))
        val at = IntArray(2); (ball.parent as? View)?.getLocationInWindow(at); ball.translationX = x - at[0] - ball.layoutParams.width / 2f; ball.translationY = y - at[1] - ball.layoutParams.height / 2f
    }
    private fun wake() { if (rest) return; seen = SystemClock.uptimeMillis(); ball.animate().cancel(); ball.alpha = 1f; ball.visibility = View.VISIBLE; ball.bringToFront(); ball.removeCallbacks(hide); ball.postDelayed(hide, if (film) 4000 else 7000) }
    /** Pokazuje kulkę od razu po otwarciu strony. */
    fun show() = wake()
    private fun release() { held.clear(); if (down != 0L) touch(MotionEvent.ACTION_CANCEL) }

    fun key(e: KeyEvent): Boolean {
        val press = e.action == KeyEvent.ACTION_DOWN
        when (e.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN -> {
                if (film && ball.visibility != View.VISIBLE && (e.keyCode == KeyEvent.KEYCODE_DPAD_LEFT || e.keyCode == KeyEvent.KEYCODE_DPAD_RIGHT)) return false
                if (!press) { held.remove(e.keyCode); return true }
                wake(); if (e.repeatCount == 0 || held.isEmpty()) { if (held.isEmpty()) since = SystemClock.uptimeMillis(); held.add(e.keyCode); step(14 * dp); if (!running) { running = true; frame = 0; Choreographer.getInstance().postFrameCallback(loop) } }
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_BUTTON_A -> {
                if (film && ball.visibility != View.VISIBLE) return false
                if (press) { wake(); if (e.repeatCount == 0 && down == 0L) touch(MotionEvent.ACTION_DOWN) } else if (down != 0L) touch(MotionEvent.ACTION_UP)
                return true
            }
            KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_PAGE_UP -> { if (press) page(1f); return true }
            KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_PAGE_DOWN -> { if (press) page(-1f); return true }
        }
        return false
    }

    /** Klawisz w oknie z obcą stroną; w filmie na pełnym ekranie, gdy kulka jest schowana, OK zatrzymuje i wznawia film. */
    fun page(e: KeyEvent, web: WebView): Boolean {
        if (key(e)) return true
        if (!film || e.keyCode != KeyEvent.KEYCODE_DPAD_CENTER && e.keyCode != KeyEvent.KEYCODE_ENTER && e.keyCode != KeyEvent.KEYCODE_NUMPAD_ENTER) return false
        if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount == 0) web.evaluateJavascript(PLAY) { if (it != "true") wake() }
        return true
    }

    private val loop = object : Choreographer.FrameCallback {
        override fun doFrame(now: Long) {
            if (held.isEmpty()) { running = false; return }
            val dt = if (frame == 0L) .016f else ((now - frame) / 1e9f).coerceAtMost(.05f); frame = now; val t = SystemClock.uptimeMillis() - since
            if (t > 180) step(dp * dt * (230 + 900 * ((t - 180) / 900f).coerceAtMost(1f)))
            Choreographer.getInstance().postFrameCallback(this)
        }
    }
    private fun step(d: Float) {
        val dx = (if (KeyEvent.KEYCODE_DPAD_RIGHT in held) 1 else 0) - (if (KeyEvent.KEYCODE_DPAD_LEFT in held) 1 else 0); val dy = (if (KeyEvent.KEYCODE_DPAD_DOWN in held) 1 else 0) - (if (KeyEvent.KEYCODE_DPAD_UP in held) 1 else 0)
        val over = y + dy * d; x += dx * d; y += dy * d; put(); wake()
        if (dy > 0 && over > root.height - 1) scroll(-d * 1.4f) else if (dy < 0 && over < 0) scroll(d * 1.4f) // brzeg ekranu: przewijanie
        if (down != 0L) touch(MotionEvent.ACTION_MOVE) else hover()
    }
    private var left = 0f
    private fun page(dir: Float) { left = dir * root.height * .7f; root.removeCallbacks(glide); root.post(glide) }
    private val glide = object : Runnable { override fun run() { val d = if (Math.abs(left) < 2 * dp) left else left * .22f; if (d == 0f) return; scroll(d); left -= d; root.postDelayed(this, 16) } }

    private fun event(action: Int, px: Float, py: Float, source: Int, from: Long, v: Float = 0f): MotionEvent {
        val pp = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = if (source == InputDevice.SOURCE_MOUSE) MotionEvent.TOOL_TYPE_MOUSE else MotionEvent.TOOL_TYPE_FINGER })
        val pc = arrayOf(MotionEvent.PointerCoords().apply { x = px; y = py; pressure = 1f; size = 1f; if (v != 0f) setAxisValue(MotionEvent.AXIS_VSCROLL, v) })
        return MotionEvent.obtain(from, SystemClock.uptimeMillis(), action, 1, pp, pc, 0, 0, 1f, 1f, 0, 0, source, 0)
    }
    private fun touch(action: Int) {
        if (action == MotionEvent.ACTION_DOWN) down = SystemClock.uptimeMillis()
        val e = event(action, x, y, InputDevice.SOURCE_TOUCHSCREEN, down); if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) down = 0L
        act.dispatchTouchEvent(e); e.recycle(); ball.invalidate()
    }
    private fun hover() { val e = event(MotionEvent.ACTION_HOVER_MOVE, x, y, InputDevice.SOURCE_MOUSE, SystemClock.uptimeMillis()); act.dispatchGenericMotionEvent(e); e.recycle() }
    private fun scroll(px: Float) {
        if (roll != null) { roll.invoke(px); return }
        val c = center(); val e = event(MotionEvent.ACTION_SCROLL, c?.get(0) ?: x, c?.get(1) ?: (root.height / 2f), InputDevice.SOURCE_MOUSE, SystemClock.uptimeMillis(), px / (64 * dp)); act.dispatchGenericMotionEvent(e); e.recycle()
    }
}

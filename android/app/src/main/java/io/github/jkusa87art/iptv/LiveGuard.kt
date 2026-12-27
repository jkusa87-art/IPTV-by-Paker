package io.github.jkusa87art.iptv

import android.os.SystemClock
import android.view.View
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer

/**
 * Czuwa nad kanałem na żywo. Serwery dostawców urywają nadawanie albo milkną bez błędu, a dekoder potrafi stanąć, choć dźwięk gra dalej:
 * wtedy na ekranie zostaje jedna klatka. Tutaj co sekundę sprawdzamy, czy czas i obraz naprawdę się przesuwają, a gdy nie – łączymy się od nowa.
 * Dotyczy tylko kanału, który już grał; kanał, który w ogóle nie ruszył, obsługuje strona (trzy próby i komunikat).
 */
class LiveGuard(private val view: View, private val player: () -> ExoPlayer?, private val seen: () -> Boolean, private val say: (String, String) -> Unit, private val open: (Int) -> Unit) {
    var revived = 0; private set // ile razy wznowiono od włączenia kanału
    private var on = false; private var played = false; private var pending = false; private var holding = 0
    private var tries = 0; private var good = 0; private var still = 0; private var frozen = 0; private var frozenMax = FROZEN
    private var lastPos = -1L; private var lastFrames = -1; private var anyFrame = false
    private val cuts = ArrayDeque<Long>(); private var heldAt = 0L

    private val tick = Runnable { check() }
    private val again = Runnable { pending = false; fresh(); val p = player(); if (on && p != null) { open(tries); next() } }
    private fun next() { view.removeCallbacks(tick); view.postDelayed(tick, 1000) }
    private fun fresh() { good = 0; still = 0; frozen = 0; lastPos = -1; lastFrames = -1; anyFrame = false; holding = 0 }

    fun begin(live: Boolean) {
        end(); on = live; played = false; tries = 0; revived = 0; frozenMax = FROZEN; cuts.clear(); heldAt = 0; fresh()
        if (on) next()
    }
    fun end() { on = false; pending = false; view.removeCallbacks(tick); view.removeCallbacks(again) }

    /** true: zajęliśmy się tym, strona nie musi nic robić */
    fun failed(): Boolean { if (!on || !played) return false; revive(); return true }
    fun ended(): Boolean { if (!on) return false; if (played) revive() else { end(); say("error", "NO_DATA") }; return true }

    /** Obraz przycina się raz za razem: jedna dłuższa chwila na zapas zamiast wielu krótkich przerw. */
    fun buffering() {
        if (!on || !played || pending || holding > 0) return
        val now = SystemClock.uptimeMillis(); cuts.addLast(now); while (now - cuts.first() > 120000) cuts.removeFirst()
        if (cuts.size >= 3 && (heldAt == 0L || now - heldAt > 60000)) { heldAt = now; cuts.clear(); holding = 1; player()?.pause() }
    }

    private fun check() {
        val p = player(); if (!on || p == null || p.mediaItemCount == 0) return
        if (pending) return
        next()
        if (holding > 0) {
            if (p.playWhenReady) holding = 0 // wznowione pilotem
            else if (p.totalBufferedDuration >= 8000 || ++holding > 12) { holding = 0; p.play() }
            still = 0; return
        }
        if (!p.playWhenReady) { still = 0; frozen = 0; return }
        val pos = p.currentPosition; val moved = p.playbackState == Player.STATE_READY && pos != lastPos; lastPos = pos
        if (moved) { still = 0; if (++good >= 2) played = true; if (good >= 20) tries = 0 } else { still++; good = 0 }
        val c = p.videoDecoderCounters
        if (c == null || p.videoFormat == null || !seen()) frozen = 0
        else {
            c.ensureUpdated(); val n = c.renderedOutputBufferCount
            if (n != lastFrames) { if (lastFrames >= 0) anyFrame = true; lastFrames = n; frozen = 0 } else if (moved && anyFrame) frozen++
        }
        if (frozen >= frozenMax) { frozenMax = minOf(frozenMax * 2, 600); revive(); return } // dźwięk bez obrazu bywa zamierzony, więc następnym razem czekamy dłużej
        if (played) { if (still >= if (tries == 0) STILL else STILL + 4 + 2 * minOf(tries, 4)) revive() }
        else if (still >= START) { end(); p.stop(); say("error", "TIMEOUT") }
    }

    private fun revive() {
        if (!on || pending) return
        pending = true; view.removeCallbacks(tick); val wait = WAITS[minOf(tries, WAITS.size - 1)]; tries++; revived++
        if (tries > 1) say("reviving", "") // pierwsza próba trwa chwilę, więc bez napisu
        player()?.let { if (holding > 0) it.play(); it.stop() } // stare połączenie musi się zamknąć: wielu dostawców pozwala na jedno
        view.postDelayed(again, wait)
    }

    companion object { private const val STILL = 8; private const val FROZEN = 6; private const val START = 25; private val WAITS = longArrayOf(400, 1000, 2000, 4000, 8000, 15000, 30000) }
}

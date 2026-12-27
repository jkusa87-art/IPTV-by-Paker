package io.github.jkusa87art.iptv

import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Kanał na żywo, który stanął w trakcie oglądania, ma wrócić sam. Serwer: tests/film-server.cjs (/zywo/…). */
@RunWith(AndroidJUnit4::class)
class LiveTest {
    private fun findWeb(v: View): WebView? { if (v is WebView) return v; if (v is ViewGroup) for (i in 0 until v.childCount) findWeb(v.getChildAt(i))?.let { return it }; return null }
    private fun eval(sc: ActivityScenario<MainActivity>, js: String): String {
        val out = AtomicReference("null"); val done = CountDownLatch(1)
        sc.onActivity { a -> val w = findWeb(a.window.decorView); if (w == null) done.countDown() else w.evaluateJavascript(js) { out.set(it ?: "null"); done.countDown() } }
        done.await(15, TimeUnit.SECONDS); return out.get()
    }
    private fun player(sc: ActivityScenario<MainActivity>): ExoPlayer? { var p: ExoPlayer? = null; sc.onActivity { a -> val f = MainActivity::class.java.getDeclaredField("player"); f.isAccessible = true; p = f.get(a) as ExoPlayer? }; return p }
    /** czas odtwarzacza i liczba pokazanych klatek */
    private fun now(sc: ActivityScenario<MainActivity>): Triple<Long, Int, Int> { val p = player(sc); var r = Triple(-1L, 0, 0); sc.onActivity { if (p != null) r = Triple(p.currentPosition, p.videoDecoderCounters?.renderedOutputBufferCount ?: 0, p.playbackState) }; return r }
    private fun plays(sc: ActivityScenario<MainActivity>): Boolean { val a = now(sc); Thread.sleep(1500); val b = now(sc); return b.third == Player.STATE_READY && b.first > a.first + 700 && b.second > a.second + 5 }
    private fun revived(sc: ActivityScenario<MainActivity>): Int { var n = -1; sc.onActivity { a -> val m = MainActivity::class.java.getDeclaredMethod("getGuard"); m.isAccessible = true; n = (m.invoke(a) as LiveGuard).revived }; return n }

    private fun back(name: String) {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(60); while (eval(sc, "!!(window.IPTV&&window.PakerAndroid)") != "true" && System.nanoTime() < end) Thread.sleep(300)
            eval(sc, "PakerAndroid.play('http://127.0.0.1:8099/zywo/$name.ts','',JSON.stringify({live:true,buffer:'m',afr:false}));PakerAndroid.setRect(0,0,innerWidth*devicePixelRatio,innerHeight*devicePixelRatio);true")
            fun wait(what: String, sec: Long, ok: () -> Boolean) { val e = System.nanoTime() + TimeUnit.SECONDS.toNanos(sec); while (System.nanoTime() < e) if (ok()) return else Thread.sleep(200); fail("$name: $what; ${now(sc)} wznowień=${revived(sc)}") }
            wait("kanał nie ruszył", 40) { plays(sc) }
            val t = System.nanoTime(); wait("kanał nie został wznowiony", 60) { revived(sc) > 0 }
            wait("po wznowieniu obraz stoi", 40) { plays(sc) }
            val s = "ŻYWO $name: wrócił po ${(System.nanoTime() - t) / 1000000000} s od startu próby, wznowień ${revived(sc)}"; Log.i("PAKER_IPTV_TEST", s); println(s)
            Thread.sleep(8000); assertTrue("$name: znów stanął", plays(sc)); assertTrue("$name: za dużo prób ${revived(sc)}", revived(sc) <= 3)
            eval(sc, "PakerAndroid.stop();true")
        }
    }
    @Test fun serwerUrwalNadawanie() = back("urwany")
    @Test fun serwerZamilkl() = back("cisza")
}

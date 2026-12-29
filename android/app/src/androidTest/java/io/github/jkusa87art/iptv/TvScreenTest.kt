package io.github.jkusa87art.iptv

import android.os.SystemClock
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Szybki ekran telewizora: rysowanie, pilot, odtwarzanie, okna strony i start przed wczytaniem strony. Serwer: tests/film-server.cjs. */
@RunWith(AndroidJUnit4::class)
class TvScreenTest {
    private val ins = InstrumentationRegistry.getInstrumentation()
    @Before fun tv() { MainActivity.likeTv = true; sh("mkdir -p /sdcard/Pictures/paker") }
    @After fun phone() { MainActivity.likeTv = false }
    private fun sh(c: String) { ins.uiAutomation.executeShellCommand(c).let { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).use { s -> s.readBytes() } } }
    private fun shot(n: String) { Thread.sleep(500); sh("screencap -p /sdcard/Pictures/paker/$n.png") }
    private fun findWeb(v: View): WebView? { if (v is WebView) return v; if (v is ViewGroup) for (i in 0 until v.childCount) findWeb(v.getChildAt(i))?.let { return it }; return null }
    private fun eval(sc: ActivityScenario<MainActivity>, js: String): String {
        val out = AtomicReference("null"); val done = CountDownLatch(1)
        sc.onActivity { a -> val w = findWeb(a.window.decorView); if (w == null) done.countDown() else w.evaluateJavascript(js) { out.set(it ?: "null"); done.countDown() } }
        done.await(15, TimeUnit.SECONDS); return out.get()
    }
    private fun <T> field(a: MainActivity, n: String): T? { val f = MainActivity::class.java.getDeclaredField(n); f.isAccessible = true; @Suppress("UNCHECKED_CAST") return f.get(a) as T? }
    private fun probe(sc: ActivityScenario<MainActivity>): List<String> { var r = ""; sc.onActivity { r = field<TvScreen>(it, "tv")?.probe() ?: "" }; return r.split("|").let { if (it.size > 8) it else it } }
    private fun raw(sc: ActivityScenario<MainActivity>): String = probe(sc).joinToString("|")
    private fun wait(sc: ActivityScenario<MainActivity>, what: String, sec: Long = 40, ok: () -> Boolean) { val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(sec); while (System.nanoTime() < end) { if (ok()) return; Thread.sleep(150) }; shot("blad"); fail("nie doczekano: $what; ekran=${raw(sc)}; strona=" + eval(sc, "JSON.stringify([document.documentElement.className,document.querySelector('#toast')?.textContent,localStorage.getItem('paker-iptv-lists')])")) }
    private fun video(sc: ActivityScenario<MainActivity>, what: String) { Thread.sleep(700); sc.onActivity { a -> val v = field<View>(a, "pv")!!; val r = field<View>(a, "root")!!; assertEquals("obraz nie zajmuje całego ekranu: $what", "0,0,${r.width},${r.height},0", "${v.left},${v.top},${v.width},${v.height},${v.paddingBottom}"); assertEquals("pasy przy obrazie nie są czarne", android.graphics.Color.BLACK, (v.background as android.graphics.drawable.ColorDrawable).color) } }
    private fun press(c: Int, n: Int = 1) { repeat(n) { ins.sendKeyDownUpSync(c) }; ins.waitForIdleSync() }

    @Test fun listaPilotFilmyIStart() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            wait(sc, "strona") { eval(sc, "!!(window.IPTV&&document.querySelector('#rail'))") == "true" }
            eval(sc, """localStorage.setItem('paker-iptv-welcomed','true');localStorage.setItem('paker-iptv-lang','"pl"');localStorage.setItem('paker-lang','pl');localStorage.setItem('paker-iptv-freeEpgAsked','true');localStorage.setItem('paker-theme','dark');localStorage.setItem('paker-iptv-settings',JSON.stringify({lastOnStart:true}));localStorage.setItem('paker-iptv-lists',JSON.stringify([{id:'L1',name:'T',type:'xt',server:'http://127.0.0.1:8099',user:'tv',pass:'p',fmt:'ts',on:true}]));location.reload();true""")
            wait(sc, "kanały na szybkim ekranie", 60) { raw(sc).let { it.contains("Kanał") || it.contains("#####") } && raw(sc).endsWith("true|true|true") }
            wait(sc, "przewodnik", 60) { eval(sc, "(JSON.parse(localStorage.getItem('paker-iptv-epgMeta')||'{}').count||0)>1000") == "true" }
            if (raw(sc).startsWith("GROUPS")) press(KeyEvent.KEYCODE_DPAD_RIGHT)
            press(KeyEvent.KEYCODE_DPAD_DOWN, 2); wait(sc, "trzeci wiersz z programem") { raw(sc).contains("Audycja") && raw(sc).startsWith("ROWS") }
            shot("1-kanaly")
            val t = SystemClock.uptimeMillis(); press(KeyEvent.KEYCODE_DPAD_DOWN, 8); press(KeyEvent.KEYCODE_DPAD_UP, 7); val ms = (SystemClock.uptimeMillis() - t) / 15
            Log.i("PAKER_IPTV_TEST", "PILOT $ms ms na klawisz"); println("PILOT $ms ms na klawisz"); assertTrue("wolny pilot: $ms ms", ms < 120)
            press(KeyEvent.KEYCODE_DPAD_RIGHT, 2); assertTrue(raw(sc), raw(sc).startsWith("CELLS")); shot("2-program"); press(KeyEvent.KEYCODE_BACK); assertTrue(raw(sc), raw(sc).startsWith("ROWS"))
            // OK włącza kanał, drugie OK daje pełny ekran, Wstecz wraca na listę
            press(KeyEvent.KEYCODE_DPAD_CENTER); wait(sc, "obraz") { var p = 0L; sc.onActivity { a -> p = field<ExoPlayer>(a, "player")?.currentPosition ?: 0 }; p > 1500 }; shot("3-podglad")
            press(KeyEvent.KEYCODE_DPAD_CENTER); wait(sc, "pełny ekran") { eval(sc, "document.documentElement.classList.contains('fsmode')") == "true" && raw(sc).endsWith("false") }; shot("4-pelny"); video(sc, "pełny ekran")
            // nagrywanie z pilota: strzałka i OK, czerwony guzik na pełnym ekranie, a dalej to samo na liście
            fun box(what: String) { wait(sc, what) { eval(sc, "!document.querySelector('#dlg').hidden&&/30 min/.test(document.querySelector('#dlg').textContent)") == "true" }; Thread.sleep(300); press(KeyEvent.KEYCODE_BACK); wait(sc, "$what: zamknięte") { eval(sc, "document.querySelector('#dlg').hidden") == "true" } }
            press(KeyEvent.KEYCODE_DPAD_LEFT); Thread.sleep(300); shot("4a-nagraj"); press(KeyEvent.KEYCODE_DPAD_CENTER); box("Nagraj z paska"); press(KeyEvent.KEYCODE_MEDIA_RECORD); box("czerwony guzik"); press(KeyEvent.KEYCODE_BACK); if (eval(sc, "document.documentElement.classList.contains('fsmode')") == "true") press(KeyEvent.KEYCODE_BACK)
            wait(sc, "lista po nagrywaniu") { raw(sc).endsWith("true|true|true") }; press(KeyEvent.KEYCODE_MEDIA_RECORD); box("czerwony guzik na liście"); wait(sc, "lista") { raw(sc).endsWith("true|true|true") }; press(KeyEvent.KEYCODE_DPAD_CENTER); wait(sc, "pełny ekran po nagrywaniu") { eval(sc, "document.documentElement.classList.contains('fsmode')") == "true" && raw(sc).endsWith("false") }
            // OK na pełnym ekranie: przezroczysta lista na obrazie, który nie zmienia rozmiaru
            press(KeyEvent.KEYCODE_DPAD_CENTER); wait(sc, "lista na obrazie") { raw(sc).startsWith("ROWS") && raw(sc).endsWith("true|true|true") }; video(sc, "lista na obrazie"); press(KeyEvent.KEYCODE_DPAD_DOWN); shot("4b-lista"); press(KeyEvent.KEYCODE_DPAD_UP)
            press(KeyEvent.KEYCODE_DPAD_CENTER); wait(sc, "znów pełny ekran") { eval(sc, "document.documentElement.classList.contains('fsmode')") == "true" }; video(sc, "znów pełny ekran")
            press(KeyEvent.KEYCODE_BACK); Thread.sleep(400); if (eval(sc, "document.documentElement.classList.contains('fsmode')") == "true") press(KeyEvent.KEYCODE_BACK)
            wait(sc, "powrót na listę") { raw(sc).endsWith("true|true|true") && raw(sc).startsWith("ROWS") }
            // wyjście do grup i powrót: zaznaczony jest kanał, który gra, a nie początek listy
            press(KeyEvent.KEYCODE_DPAD_DOWN, 6); press(KeyEvent.KEYCODE_DPAD_LEFT); assertTrue(raw(sc), raw(sc).startsWith("GROUPS")); press(KeyEvent.KEYCODE_DPAD_RIGHT); var gra = ""; sc.onActivity { a -> val t = field<TvScreen>(a, "tv")!!; gra = t.onAir() }; assertTrue("${raw(sc)} a gra $gra", gra.isNotEmpty() && raw(sc).contains(gra)); shot("5a-powrot")
            // grupy, menu strony po lewej, ustawienia nad listą
            press(KeyEvent.KEYCODE_DPAD_LEFT); assertTrue(raw(sc), raw(sc).startsWith("GROUPS")); val g = probe(sc); press(KeyEvent.KEYCODE_DPAD_DOWN); assertNotEquals(g, probe(sc)); Thread.sleep(500); shot("5-grupy")
            wait(sc, "strona zna grupę") { eval(sc, "JSON.parse(localStorage.getItem('paker-iptv-group'))").contains("PL|") }
            press(KeyEvent.KEYCODE_DPAD_LEFT); wait(sc, "menu") { eval(sc, "!!document.querySelector('#rail .ri.sel')") == "true" && raw(sc).endsWith("true|false|true") }; shot("9-menu")
            eval(sc, "document.querySelector('[data-nav=settings]').click();true"); wait(sc, "ustawienia") { eval(sc, "!document.querySelector('#panel').hidden") == "true" }; shot("6-ustawienia"); press(KeyEvent.KEYCODE_BACK)
            wait(sc, "ustawienia zamknięte") { eval(sc, "document.querySelector('#panel').hidden") == "true" }
            press(KeyEvent.KEYCODE_DPAD_RIGHT); wait(sc, "z menu do grup") { raw(sc).startsWith("GROUPS") && raw(sc).endsWith("true|true|true") }; Thread.sleep(2500)
        }
        // drugie włączenie: obraz rusza, zanim strona cokolwiek zrobi
        val t0 = SystemClock.uptimeMillis()
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            var boot = ""; var size = 0; sc.onActivity { boot = field<String>(it, "boot") ?: ""; size = field<ExoPlayer>(it, "player")?.mediaItemCount ?: 0 }
            assertTrue("ostatni kanał nie ruszył od razu", boot.startsWith("L1:") && size == 1)
            wait(sc, "obraz po włączeniu") { var p = 0L; sc.onActivity { a -> p = field<ExoPlayer>(a, "player")?.currentPosition ?: 0 }; p > 300 }; val ms = SystemClock.uptimeMillis() - t0; Log.i("PAKER_IPTV_TEST", "START obraz po $ms ms"); println("START obraz po $ms ms")
            wait(sc, "strona przejęła kanał") { eval(sc, "document.documentElement.classList.contains('fsmode')&&JSON.parse(localStorage.getItem('paker-iptv-last')).startsWith('L1:')") == "true" }
            sc.onActivity { boot = field<String>(it, "boot") ?: "" }; assertTrue("strona włączyła kanał drugi raz", boot.startsWith("L1:")); Thread.sleep(1500); shot("7-start")
            press(KeyEvent.KEYCODE_BACK); Thread.sleep(400); if (eval(sc, "document.documentElement.classList.contains('fsmode')") == "true") press(KeyEvent.KEYCODE_BACK)
            wait(sc, "lista po starcie") { raw(sc).endsWith("true|true|true") && raw(sc).contains("Audycja") }
            eval(sc, "const s=JSON.parse(localStorage.getItem('paker-iptv-settings'));s.lastOnStart=false;localStorage.setItem('paker-iptv-settings',JSON.stringify(s));PakerAndroid.remember('');PakerAndroid.stop();true"); Thread.sleep(2500)
        }
        // bez ostatniego kanału: zapisana lista jest od razu
        val t1 = SystemClock.uptimeMillis()
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            wait(sc, "zapisana lista", 10) { raw(sc).endsWith("true|true|true") }; val ms = SystemClock.uptimeMillis() - t1; Log.i("PAKER_IPTV_TEST", "START lista po $ms ms"); println("START lista po $ms ms")
            wait(sc, "strona") { eval(sc, "!!(window.IPTV&&IPTV.nat&&document.querySelector('#rail'))") == "true" }; Thread.sleep(1500); assertTrue(raw(sc), raw(sc).endsWith("true|true|true")); shot("8-lista")
            eval(sc, "localStorage.clear();indexedDB.deleteDatabase('paker-iptv');true"); Thread.sleep(500)
            sc.onActivity { java.io.File(it.filesDir, "ekran").deleteRecursively() }
        }
    }

    /** Box z nietypową gęstością ekranu: układ ma zawsze 960 punktów szerokości, a szybki ekran trafia w miejsce strony. */
    @Test fun nietypowaGestoscEkranu() {
        val m = ins.targetContext.resources.displayMetrics; val low = (maxOf(m.widthPixels, m.heightPixels) * 160 / 1500).coerceAtLeast(72)
        sh("wm density $low"); Thread.sleep(1500)
        try { ActivityScenario.launch(MainActivity::class.java).use { sc ->
            wait(sc, "strona") { eval(sc, "!!(window.IPTV&&document.querySelector('#rail'))") == "true" }
            wait(sc, "szerokość 960") { eval(sc, "Math.abs(innerWidth-960)<4") == "true" }; shot("9-gestosc")
        } } finally { sh("wm density reset"); Thread.sleep(1500) }
    }
}

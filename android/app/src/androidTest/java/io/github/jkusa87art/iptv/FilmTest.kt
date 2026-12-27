package io.github.jkusa87art.iptv

import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.junit.Assert.*
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

/** Film o dużej przepływności, awaria okna strony i praca w tle na prawdziwym Androidzie. Serwer: tests/film-server.cjs przez adb reverse. */
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class FilmTest {
    private val base = "http://127.0.0.1:8099"
    private fun findWeb(v: View): WebView? {
        if (v is WebView) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) findWeb(v.getChildAt(i))?.let { return it }
        return null
    }
    private fun eval(sc: ActivityScenario<MainActivity>, js: String): String {
        val out = AtomicReference("null"); val done = CountDownLatch(1)
        sc.onActivity { a -> val w = findWeb(a.window.decorView); if (w == null) done.countDown() else w.evaluateJavascript(js) { out.set(it ?: "null"); done.countDown() } }
        done.await(15, TimeUnit.SECONDS); return out.get()
    }
    private fun await(sc: ActivityScenario<MainActivity>, js: String, sec: Long = 40) {
        val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(sec); var last = ""
        while (System.nanoTime() < end) { last = eval(sc, js); if (last == "true") return; Thread.sleep(200) }
        fail("nie doczekano: $js; ostatnio=$last; toast=" + eval(sc, "document.querySelector('#toast')?.textContent") + " listy=" + eval(sc, "localStorage.getItem('paker-iptv-lists')"))
    }
    private fun player(sc: ActivityScenario<MainActivity>): Pair<Long, Long> {
        var r = Pair(-1L, -1L)
        sc.onActivity { a -> val f = MainActivity::class.java.getDeclaredField("player"); f.isAccessible = true; (f.get(a) as ExoPlayer?)?.let { r = Pair(it.currentPosition, it.totalBufferedDuration) } }
        return r
    }
    private fun used(): Long { val r = Runtime.getRuntime(); return (r.totalMemory() - r.freeMemory()) / 1048576 }

    @Test fun a_filmDuzejPrzeplywnosci() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            await(sc, "!!(window.IPTV&&document.querySelector('#rail'))")
            System.gc(); Thread.sleep(500); val before = used(); var peak = 0L; var pos = 0L; var buf = 0L
            eval(sc, "PakerAndroid.play('$base/film.mp4','',JSON.stringify({live:false,buffer:'m',afr:true,passthrough:true,aspect:'fit'}));PakerAndroid.setRect(0,0,640,360);true")
            for (i in 0 until 60) { Thread.sleep(500); peak = maxOf(peak, used()); val p = player(sc); pos = maxOf(pos, p.first); buf = maxOf(buf, p.second) }
            Log.i("PAKER_IPTV_TEST", "FILM przed=$before MB szczyt=$peak MB limit=${Runtime.getRuntime().maxMemory() / 1048576} MB pozycja=$pos ms bufor=$buf ms")
            println("FILM przed=$before szczyt=$peak limit=${Runtime.getRuntime().maxMemory() / 1048576} pozycja=$pos bufor=$buf")
            assertTrue("film nie gra: $pos ms", pos > 8000)
            assertTrue("film zajął za dużo pamięci: $before -> $peak MB (bufor $buf ms)", peak - before < 100)
            eval(sc, "PakerAndroid.stop();true")
        }
    }

    @Test fun b_listaPrzewodnikPlakatyIFilmZMenu() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            await(sc, "!!(window.IPTV&&document.querySelector('#rail'))")
            eval(sc, """localStorage.setItem('paker-iptv-welcomed','true');localStorage.setItem('paker-iptv-freeEpgAsked','true');localStorage.setItem('paker-iptv-settings',JSON.stringify({lastOnStart:false}));localStorage.setItem('paker-iptv-lists',JSON.stringify([{id:'L1',name:'T',type:'xt',server:'$base',user:'u',pass:'p',fmt:'ts',on:true}]));location.reload();true""")
            await(sc, "JSON.parse(localStorage.getItem('paker-iptv-lists'))[0].vod===3000", 60)
            await(sc, "(JSON.parse(localStorage.getItem('paker-iptv-epgMeta')||'{}').count===1)&&document.querySelector('#info').textContent.includes('Wiadomości testowe')")
            // wolny serwer nie zatrzymuje reszty okna, a praca w tle ma dostęp do programu
            eval(sc, "window.R={};const t=performance.now();fetch('/proxy?s=1&u='+encodeURIComponent('$base/wolno'));setTimeout(()=>fetch('style.css?x=1').then(r=>r.text()).then(()=>{R.obok=performance.now()-t}),200);const w=new Worker('worker.js');w.onmessage=e=>{R.tlo=e.data.bad?'nie':'tak'};w.postMessage({id:1,op:'migrate',arg:{id:'zz',o:{android:true}}});true")
            await(sc, "!!(window.R.obok&&window.R.tlo)", 20); val r = eval(sc, "JSON.stringify(R)"); println("OKNO $r"); Log.i("PAKER_IPTV_TEST", "OKNO $r")
            assertTrue("wolny serwer zatrzymuje okno: $r", eval(sc, "R.obok<6000") == "true"); assertEquals("\"tak\"", eval(sc, "R.tlo"))
            eval(sc, "document.querySelector('[data-nav=movies]').click();true")
            await(sc, "document.querySelectorAll('#vgrid .vc').length>20")
            await(sc, "(()=>{const i=document.querySelector('#vgrid img');return !!i&&i.complete&&i.naturalWidth>0&&i.naturalWidth<=280})()")
            eval(sc, "document.querySelector('#vgrid .vc').click();true"); await(sc, "!!document.querySelector('#dlg [data-a=play]')")
            eval(sc, "document.querySelector('#dlg [data-a=play]').click();true")
            val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(40); while (System.nanoTime() < end && player(sc).first < 5000) Thread.sleep(300)
            assertTrue("film z menu nie gra", player(sc).first >= 5000); assertEquals("true", eval(sc, "document.documentElement.classList.contains('fsmode')"))
        }
    }

    @Test fun c_awariaOknaNieZamykaProgramu() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            await(sc, "!!(window.IPTV&&document.querySelector('#rail'))"); eval(sc, "window.STARE=1;true")
            sc.onActivity { findWeb(it.window.decorView)!!.loadUrl("chrome://crash") }
            Thread.sleep(3000)
            await(sc, "!window.STARE&&!!(window.IPTV&&document.querySelector('#rail'))"); await(sc, "document.querySelectorAll('#rows .cn').length>0")
            eval(sc, "localStorage.clear();indexedDB.deleteDatabase('paker-iptv');true"); Thread.sleep(500) // następne testy zaczynają od pustego programu
        }
    }
}

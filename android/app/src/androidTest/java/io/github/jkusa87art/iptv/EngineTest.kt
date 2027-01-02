package io.github.jkusa87art.iptv

import android.content.Intent
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test
import org.junit.runner.RunWith

/** System zamyka silnik strony serwisu (brak pamięci): program zostaje, a okno serwisu otwiera się od nowa. */
@RunWith(AndroidJUnit4::class)
class EngineTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private fun web(v: ViewGroup): WebView? { for (i in 0 until v.childCount) { val c = v.getChildAt(i); if (c is WebView) return c; if (c is ViewGroup) web(c)?.let { return it } }; return null }
    private fun fresh(sc: ActivityScenario<SiteActivity>, old: WebView?): WebView {
        val end = SystemClock.elapsedRealtime() + 20_000
        while (SystemClock.elapsedRealtime() < end) { var w: WebView? = null; sc.onActivity { w = web(it.findViewById(android.R.id.content)) }; w?.let { if (it !== old) return it }; Thread.sleep(300) }
        throw AssertionError("okno serwisu nie otworzyło się od nowa")
    }
    @Test fun siteComesBack() {
        ActivityScenario.launch<SiteActivity>(Intent(inst.targetContext, SiteActivity::class.java).putExtra("url", "https://example.com/").putExtra("name", "Test")).use { sc ->
            val a = fresh(sc, null); Thread.sleep(3_000); inst.runOnMainSync { a.loadUrl("chrome://kill") }; fresh(sc, a)
        }
    }
}

package io.github.jkusa87art.iptv

import android.content.pm.ActivityInfo
import android.view.View
import android.view.KeyEvent
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ResponsiveLayoutTest {
    private fun findWeb(v: View): WebView? {
        if (v is WebView) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) findWeb(v.getChildAt(i))?.let { return it }
        return null
    }
    private fun eval(scenario: ActivityScenario<MainActivity>, script: String): String {
        val result = AtomicReference<String>()
        val done = CountDownLatch(1)
        scenario.onActivity { activity ->
            val web = findWeb(activity.window.decorView) ?: error("MainActivity WebView missing")
            web.evaluateJavascript(script) { result.set(it); done.countDown() }
        }
        check(done.await(10, TimeUnit.SECONDS)) { "WebView evaluation timed out" }
        return result.get() ?: "null"
    }
    private fun await(scenario: ActivityScenario<MainActivity>, script: String) {
        val until = System.nanoTime() + TimeUnit.SECONDS.toNanos(25)
        var last = ""
        while (System.nanoTime() < until) {
            last = eval(scenario, script)
            if (last == "true") return
            Thread.sleep(150)
        }
        fail("WebView assertion failed: $script; last=$last")
    }
    @Test fun realNativeWebViewPortraitLandscapeAndDpad() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            await(scenario, "!!(window.IPTV&&document.querySelector('#emptyAdd'))")
            eval(scenario, """localStorage.setItem('paker-iptv-welcomed','true');localStorage.setItem('paker-iptv-settings',JSON.stringify({lastOnStart:false,listsOnStart:false,epgOnStart:false,epgOnLists:false}));localStorage.setItem('paker-iptv-epgMeta',JSON.stringify({at:Date.now(),status:'ok'}));location.reload();true""")
            await(scenario, "!!(window.IPTV&&document.querySelector('#emptyAdd')&&document.querySelector('#splash').hidden)")
            for (orientation in listOf(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE, ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)) {
                scenario.onActivity { it.requestedOrientation = orientation }
                val wide = orientation == ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                await(scenario, if (wide) "innerWidth>innerHeight" else "innerHeight>innerWidth")
                await(scenario, """(()=>{const a=document.querySelector('#paker-ad'),b=document.querySelector('#body'),n=document.querySelector('#rail');return !!a&&!a.hidden&&a.getBoundingClientRect().height>0&&b.getBoundingClientRect().bottom<=a.getBoundingClientRect().top+1&&[...n.querySelectorAll('button span')].every(x=>x.textContent.trim()&&getComputedStyle(x).display!=='none')})()""")
                await(scenario, """(()=>{const h=document.querySelector('header.top'),bar=document.querySelector('#paker-bar');if(!h||!bar)return false;const r=bar.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=h.getBoundingClientRect().bottom+1&&[...bar.querySelectorAll('button')].filter(b=>b.offsetWidth).map(b=>b.id).join()==='paker-settings'&&[...bar.querySelectorAll('button')].filter(b=>b.offsetWidth).every(b=>{const q=b.getBoundingClientRect();return b.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2))});})()""")
                assertEquals("true", eval(scenario, """(()=>{const b=document.querySelector('#emptyAdd');b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()"""))
                val instrumentation = InstrumentationRegistry.getInstrumentation()
                scenario.onActivity { activity -> findWeb(activity.window.decorView)?.requestFocus() }
                eval(scenario, "document.querySelector('[data-nav=live]').focus();true")
                val horizontal = eval(scenario, "getComputedStyle(document.querySelector('#rail')).flexDirection==='row'") == "true"
                instrumentation.sendKeyDownUpSync(if (horizontal) KeyEvent.KEYCODE_DPAD_DOWN else KeyEvent.KEYCODE_DPAD_RIGHT)
                await(scenario, "document.activeElement?.id==='emptyAdd'")
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_DPAD_CENTER)
                await(scenario, "!!document.querySelector('#lType')&&!document.querySelector('#dlg').hidden")
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                await(scenario, "document.querySelector('#dlg').hidden")
                for (theme in listOf("light","dark")) {
                    eval(scenario, "window.PakerTheme.set('$theme');true")
                    await(scenario, """(()=>{const a=document.querySelector('#paker-ad');const x=document.createElement('span');x.style.backgroundColor='var(--bg)';document.body.appendChild(x);const c=getComputedStyle(x).backgroundColor;x.remove();return getComputedStyle(a).backgroundColor===c})()""")
                }
                android.util.Log.i("PAKER_IPTV_TEST", "WEBVIEW_LAYOUT_OK wide=$wide")
            }
        }
    }
}

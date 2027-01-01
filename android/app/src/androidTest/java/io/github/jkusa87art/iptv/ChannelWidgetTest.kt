package io.github.jkusa87art.iptv

import android.os.ParcelFileDescriptor
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Wygląd widżetu: pusty, niski z pięcioma ulubionymi i wysoki z dwoma rzędami. */
@RunWith(AndroidJUnit4::class)
class ChannelWidgetTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private fun sh(c: String) = ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand(c)).use { String(it.readBytes()) }
    @Test fun looks() {
        val ctx = inst.targetContext; val prefs = ctx.getSharedPreferences("widget", 0); val was = prefs.getString("data", null)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { sc ->
                prefs.edit().clear().commit(); val none = ChannelWidget.views(ctx, true, false)
                ChannelWidget.save(ctx, "to nie jest json"); assertNull(prefs.getString("data", null))
                val names = listOf("TVP 1 HD", "Polsat", "PL | TVN 24", "Eurosport 1", "Discovery Channel", "Kino Polska", "TVP Sport")
                ChannelWidget.save(ctx, "{\"last\":{\"id\":\"p\",\"n\":\"Polsat Sport Premium 1 HD\",\"l\":[]},\"favs\":[" + names.mapIndexed { i, n -> "{\"id\":\"c$i\",\"n\":\"$n\",\"l\":[]}" }.joinToString(",") + "]}")
                val low = ChannelWidget.views(ctx, false, true); val high = ChannelWidget.views(ctx, true, true); val d = ctx.resources.displayMetrics.density; val made = ArrayList<View>(); val all = ArrayList<FrameLayout>()
                sc.onActivity { a -> val box = FrameLayout(a); box.setBackgroundColor(0xFF777777.toInt()); all.add(box); a.addContentView(box, FrameLayout.LayoutParams(-1, -1)); for ((i, v) in listOf(none, low, high).withIndex()) { val x = v.apply(a, box); made.add(x); box.addView(x, FrameLayout.LayoutParams((300 * d).toInt(), (listOf(80, 130, 210)[i] * d).toInt()).apply { leftMargin = (10 * d).toInt(); topMargin = (listOf(40, 130, 270)[i] * d).toInt() }) } }
                Thread.sleep(900); sh("mkdir -p /sdcard/Pictures/paker"); sh("screencap -p /sdcard/Pictures/paker/widzet.png")
                sc.onActivity { a ->
                    fun text(i: Int, id: Int) = made[i].findViewById<TextView>(id).text.toString()
                    fun seen(i: Int, id: Int) = made[i].findViewById<View>(id).visibility
                    assertEquals(ctx.getString(R.string.w_empty), text(0, R.id.w_sub)); assertEquals(View.GONE, seen(0, R.id.w_row1))
                    assertEquals("Polsat Sport Premium 1 HD", text(1, R.id.w_name)); assertEquals(View.VISIBLE, seen(1, R.id.w_row1)); assertEquals(View.GONE, seen(1, R.id.w_row2)); assertEquals(View.VISIBLE, seen(2, R.id.w_row2))
                    assertEquals("TVP Sport", made[2].findViewById<View>(R.id.w_f7).contentDescription); assertEquals(View.INVISIBLE, seen(2, R.id.w_f8))
                    for (i in 1..2) for (id in intArrayOf(R.id.w_play, R.id.w_f1, R.id.w_f5)) { val v = made[i].findViewById<View>(id); assertTrue("za mały element", v.width >= 40 * d && v.height >= 40 * d) }
                }
            }
        } finally { prefs.edit().putString("data", was).commit() }
    }
}

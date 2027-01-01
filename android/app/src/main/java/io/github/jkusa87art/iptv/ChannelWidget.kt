package io.github.jkusa87art.iptv

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.RemoteViews
import okhttp3.OkHttpClient
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** Widżet na ekran główny: ostatnio oglądany kanał i ulubione. Dotknięcie otwiera program od razu na tym kanale, na pełnym ekranie.
 *  Listę podaje sam program ([save]); kanały dla dorosłych i zablokowane PIN-em do niej nie trafiają. */
class ChannelWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) { val late = goAsync(); paint(c.applicationContext, m, ids) { late?.finish() } }
    override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) = paint(c.applicationContext, m, intArrayOf(id)) {}

    companion object {
        /** Kanał wybrany na widżecie, przekazany oknu programu. */
        const val CHANNEL = "paker.channel"
        private val io = Executors.newSingleThreadExecutor { r -> Thread(r, "widget").apply { isDaemon = true } }
        private val main = Handler(Looper.getMainLooper())
        private var pictures: Pictures? = null
        private fun prefs(c: Context) = c.getSharedPreferences("widget", Context.MODE_PRIVATE)
        private val SLOTS = intArrayOf(R.id.w_f1, R.id.w_f2, R.id.w_f3, R.id.w_f4, R.id.w_f5, R.id.w_f6, R.id.w_f7, R.id.w_f8, R.id.w_f9, R.id.w_f10)

        /** {last: {id, n: nazwa, l: [logo…]} albo null, favs: [to samo…]} */
        fun save(context: Context, json: String) {
            val c = context.applicationContext; if (json.length > 262144 || prefs(c).getString("data", "") == json) return
            try { JSONObject(json) } catch (e: JSONException) { return }
            prefs(c).edit().putString("data", json).apply(); refresh(c)
        }
        fun refresh(c: Context) {
            try {
                val m = AppWidgetManager.getInstance(c) ?: return // telewizory bez widżetów
                val ids = m.getAppWidgetIds(ComponentName(c, ChannelWidget::class.java)); if (ids.isNotEmpty()) paint(c, m, ids) {}
            } catch (e: RuntimeException) { android.util.Log.w("PakerIPTV", "widget", e) }
        }
        /** Najpierw nazwy i znaczki, a po chwili logo z internetu. */
        private fun paint(c: Context, m: AppWidgetManager, ids: IntArray, done: () -> Unit) = io.execute {
            try { for (net in listOf(false, true)) for (id in ids) m.updateAppWidget(id, views(c, (m.getAppWidgetOptions(id)?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0) >= 200, net)) }
            catch (e: RuntimeException) { android.util.Log.w("PakerIPTV", "widget", e) }
            main.post(done)
        }
        private fun open(c: Context, id: String): PendingIntent = PendingIntent.getActivity(c, 1, Intent(c, MainActivity::class.java).setAction("paker.widget").setData(Uri.fromParts("channel", id, null)).putExtra(CHANNEL, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        internal fun views(c: Context, tall: Boolean, net: Boolean): RemoteViews {
            val o = try { JSONObject(prefs(c).getString("data", "{}") ?: "{}") } catch (e: JSONException) { JSONObject() }
            val a = o.optJSONArray("favs") ?: JSONArray(); val favs = (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.optString("id").isNotEmpty() }
            val last = o.optJSONObject("last")?.takeIf { it.optString("id").isNotEmpty() }
            return RemoteViews(c.packageName, R.layout.widget_channels).apply {
                setTextViewText(R.id.w_name, last?.optString("n") ?: c.getString(R.string.app_name))
                setTextViewText(R.id.w_sub, c.getString(if (last != null) R.string.w_last else if (favs.isEmpty()) R.string.w_empty else R.string.w_about))
                setOnClickPendingIntent(R.id.w_root, open(c, "")); setOnClickPendingIntent(R.id.w_play, open(c, last?.optString("id").orEmpty()))
                if (last != null) { setImageViewBitmap(R.id.w_logo, logo(c, last, net)); setOnClickPendingIntent(R.id.w_logo, open(c, last.optString("id"))) } else setImageViewResource(R.id.w_logo, R.drawable.ic_launcher)
                val n = minOf(favs.size, if (tall) SLOTS.size else SLOTS.size / 2)
                setViewVisibility(R.id.w_row1, if (n == 0) View.GONE else View.VISIBLE); setViewVisibility(R.id.w_row2, if (n > SLOTS.size / 2) View.VISIBLE else View.GONE)
                for ((i, slot) in SLOTS.withIndex()) {
                    setViewVisibility(slot, if (i < n) View.VISIBLE else View.INVISIBLE); if (i >= n) continue
                    setImageViewBitmap(slot, logo(c, favs[i], net)); setContentDescription(slot, favs[i].optString("n")); setOnClickPendingIntent(slot, open(c, favs[i].optString("id")))
                }
            }
        }
        /** Jasny kafelek z logo, a bez logo kolorowy z początkiem nazwy. */
        private fun logo(c: Context, ch: JSONObject, net: Boolean): Bitmap {
            val w = 176; val h = 120; val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); val k = Canvas(out); val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            var art: Bitmap? = null; val l = ch.optJSONArray("l")
            if (net && l != null) for (i in 0 until minOf(l.length(), 3)) {
                val pics = pictures ?: Pictures(File(c.cacheDir, "obrazki"), OkHttpClient(), "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36").also { pictures = it }
                art = try { pics.open(l.optString(i), 160, "", false).use { BitmapFactory.decodeStream(it) } } catch (e: Exception) { null } catch (e: OutOfMemoryError) { null }
                if (art != null) break
            }
            val name = ch.optString("n"); val box = RectF(0f, 0f, w.toFloat(), h.toFloat())
            if (art != null) {
                // białe logo ginęłoby na jasnym tle
                p.color = if (pale(art)) Color.parseColor("#22304B") else Color.WHITE; k.drawRoundRect(box, 20f, 20f, p)
                val s = minOf((w - 20f) / art.width, (h - 20f) / art.height); val aw = art.width * s; val ah = art.height * s
                k.drawBitmap(art, null, RectF((w - aw) / 2, (h - ah) / 2, (w + aw) / 2, (h + ah) / 2), p)
            } else {
                p.color = Color.HSVToColor(floatArrayOf((name.hashCode() and 0x7fffffff) % 360f, .62f, .55f)); k.drawRoundRect(box, 20f, 20f, p)
                val text = name.replace(Regex("^\\s*[^|]{0,14}\\|\\s*"), "").trim().take(9).ifEmpty { "TV" }
                p.color = Color.WHITE; p.typeface = Typeface.DEFAULT_BOLD; p.textAlign = Paint.Align.CENTER; p.textSize = 46f; val tw = p.measureText(text); if (tw > w - 20) p.textSize = 46f * (w - 20) / tw
                k.drawText(text, w / 2f, h / 2f - (p.ascent() + p.descent()) / 2, p)
            }
            return out
        }
        private fun pale(b: Bitmap): Boolean {
            var n = 0; var light = 0; val sx = maxOf(1, b.width / 24); val sy = maxOf(1, b.height / 24)
            for (x in 0 until b.width step sx) for (y in 0 until b.height step sy) { val c = b.getPixel(x, y); if (Color.alpha(c) < 128) continue; n++; if (Color.red(c) > 215 && Color.green(c) > 215 && Color.blue(c) > 215) light++ }
            return n > 0 && light > n * .8 && n < (b.width / sx) * (b.height / sy) * .9
        }
        /** System pyta, czy dodać widżet do ekranu głównego; false, gdy ekran główny tego nie umie. */
        fun pin(c: Context): Boolean = Build.VERSION.SDK_INT >= 26 && try { val m = AppWidgetManager.getInstance(c); m != null && m.isRequestPinAppWidgetSupported && m.requestPinAppWidget(ComponentName(c, ChannelWidget::class.java), null, null) } catch (e: RuntimeException) { false }
    }
}

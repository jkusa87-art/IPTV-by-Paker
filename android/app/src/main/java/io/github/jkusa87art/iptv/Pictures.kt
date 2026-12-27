package io.github.jkusa87art.iptv

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

/**
 * Logo kanałów i plakaty filmów w rozmiarze, w jakim widać je na ekranie, zapamiętane na dysku.
 * Pełny plakat zajmuje po rozpakowaniu nawet kilkanaście MB, a na ekranie jest ich kilkadziesiąt.
 */
class Pictures(private val dir: File, http: OkHttpClient, private val browser: String) {
    private val client = http.newBuilder().connectTimeout(6, TimeUnit.SECONDS).callTimeout(12, TimeUnit.SECONDS).build()
    private val decoding = Semaphore(2)
    /** Serwer, z którym nie da się połączyć, pomijamy przez 2 minuty, żeby nie zajmował kolejki. */
    private val dead = ConcurrentHashMap<String, Pair<Int, Long>>()
    @Volatile private var quietUntil = 0L

    init { Thread { trim() }.start() }

    /** Mało pamięci: przez pół minuty rozpakowujemy po jednym obrazku. */
    fun pause() { quietUntil = System.currentTimeMillis() + 30000 }

    fun open(url: String, width: Int, ua: String, svg: Boolean): InputStream {
        val f = File(dir, name("$width|$url"))
        try {
            if (f.length() > 0) { f.setLastModified(System.currentTimeMillis()); return f.inputStream() }
            val host = url.toHttpUrlOrNull()?.host ?: return none()
            dead[host]?.let { if (it.first >= 5 && System.currentTimeMillis() - it.second < 120000) return none() }
            val raw = try { (load(url, browser) ?: if (ua.isNotBlank()) load(url, ua) else null).also { dead.remove(host) } } catch (e: java.io.IOException) {
                if (e is java.net.ConnectException || e is java.net.UnknownHostException || e is java.net.SocketTimeoutException) dead[host] = Pair((dead[host]?.first ?: 0) + 1, System.currentTimeMillis())
                return none()
            } ?: return none()
            val out = if (svg) raw else shrink(raw, width) ?: return none()
            dir.mkdirs()
            val tmp = File.createTempFile("nowy", null, dir)
            tmp.writeBytes(out); if (!tmp.renameTo(f)) tmp.delete()
            return ByteArrayInputStream(out)
        } catch (e: Exception) { return none() } catch (e: OutOfMemoryError) { pause(); return none() }
    }

    /** Część serwerów z logo (np. Wikimedia) odmawia programom, które nie przedstawiają się jak przeglądarka. */
    private fun load(url: String, ua: String): ByteArray? {
        val rb = Request.Builder().url(url).header("User-Agent", ua).header("Accept", "image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5")
        client.newCall(rb.build()).execute().use { r ->
            val b = r.body
            if (!r.isSuccessful || b == null || b.contentLength() > MAX) return null
            val out = ByteArrayOutputStream(); val buf = ByteArray(16384); val s = b.byteStream()
            while (true) { val n = s.read(buf); if (n < 0) break; out.write(buf, 0, n); if (out.size() > MAX) return null }
            return out.toByteArray()
        }
    }

    private fun shrink(raw: ByteArray, width: Int): ByteArray? {
        val seats = if (System.currentTimeMillis() < quietUntil) 2 else 1
        decoding.acquire(seats)
        try {
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(raw, 0, raw.size, o)
            if (o.outWidth <= 0 || o.outHeight <= 0) return null
            if (o.outWidth <= width && raw.size < 60000) return raw
            var k = 1; while (o.outWidth / (k * 2) >= width) k *= 2
            val big = BitmapFactory.decodeByteArray(raw, 0, raw.size, BitmapFactory.Options().apply { inSampleSize = k }) ?: return null
            val small = if (big.width > width) Bitmap.createScaledBitmap(big, width, (big.height.toLong() * width / big.width).toInt().coerceIn(1, 2000), true) else big
            val out = ByteArrayOutputStream()
            if (small.hasAlpha()) small.compress(Bitmap.CompressFormat.PNG, 100, out) else small.compress(Bitmap.CompressFormat.JPEG, 82, out)
            if (small !== big) big.recycle(); small.recycle()
            return out.toByteArray()
        } finally { decoding.release(seats) }
    }

    /** Najwyżej ok. 60 MB: najdawniej oglądane obrazki znikają pierwsze. */
    private fun trim() {
        try {
            val a = (dir.listFiles() ?: return).sortedByDescending { it.lastModified() }; var sum = 0L
            for (f in a) { sum += f.length(); if (sum > 60L * 1024 * 1024) f.delete() }
        } catch (e: Exception) { /* brak dostępu */ }
    }
    private fun none(): InputStream = ByteArrayInputStream(ByteArray(0))
    private fun name(s: String) = MessageDigest.getInstance("SHA-1").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
    private companion object { const val MAX = 12 * 1024 * 1024 }
}

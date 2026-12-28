package io.github.jkusa87art.iptv

import java.io.IOException
import java.io.InputStream
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec
import okhttp3.Call
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject

/** Pobiera kanał bez zmiany jakości: zwykły strumień TS albo HLS (najlepsza jakość, odcinki po kolei, także szyfrowane AES-128). */
internal class Grab(private val http: OkHttpClient, private val ua: String, private val live: () -> Boolean, private val plain: (Boolean) -> Unit, private val out: (ByteArray, Int) -> Unit) {
    /** Powód, którego powtarzanie nie naprawi od razu: „HTTP 403”, „kind” (nieobsługiwany rodzaj), „data”. */
    class Stop(val why: String) : Exception(why)
    @Volatile private var call: Call? = null
    private val buf = ByteArray(65536)
    private var last = -1L; private var map = ""
    fun cancel() { call?.cancel() }

    private fun get(url: HttpUrl, range: String? = null): Response {
        val rb = Request.Builder().url(url); if (ua.isNotBlank()) rb.header("User-Agent", ua); if (range != null) rb.header("Range", range)
        val c = http.newCall(rb.build()); call = c; if (!live()) throw IOException("koniec"); val r = c.execute()
        if (!r.isSuccessful) { r.close(); throw Stop("HTTP " + r.code) }; return r
    }
    private fun bytes(url: HttpUrl, max: Int): ByteArray = get(url).use { r -> val s = r.body!!.source(); s.request(max.toLong() + 1); if (s.buffer.size > max) throw Stop("data"); s.readByteArray() }

    fun run(url: String) {
        val u = url.toHttpUrlOrNullSafe() ?: throw Stop("kind")
        get(u).use { r ->
            val s = r.body!!.byteStream(); val head = ByteArray(1024); var n = 0; while (n < 8) { val k = s.read(head, n, head.size - n); if (k < 0) break; n += k }
            if (n == 0) throw IOException("pusto")
            val t = String(head, 0, n, Charsets.UTF_8).trimStart('\uFEFF', ' ', '\r', '\n')
            if (t.startsWith("#EXTM3U")) { val rest = s.readBytes(); if (rest.size > 8_000_000) throw Stop("data"); plain(false); hls(r.request.url, String(head, 0, n, Charsets.UTF_8) + String(rest, Charsets.UTF_8)); return }
            if (t.startsWith("<") || t.startsWith("{")) throw Stop("data") // strona albo komunikat zamiast obrazu
            plain(true); out(head, n); copy(s)
        }
    }
    private fun String.toHttpUrlOrNullSafe(): HttpUrl? = try { Request.Builder().url(this).build().url } catch (e: IllegalArgumentException) { null }
    private fun copy(s: InputStream) { while (live()) { val n = s.read(buf); if (n < 0) return; if (n > 0) out(buf, n) } }

    private fun hls(at: HttpUrl, first: String) {
        var u = at; var t = first
        for (i in 0 until 3) if (t.contains("#EXT-X-STREAM-INF")) { u = u.resolve(Hls.best(t) ?: throw Stop("kind")) ?: throw Stop("kind"); t = String(bytes(u, 8_000_000), Charsets.UTF_8) }
        var idle = System.nanoTime(); val keys = HashMap<String, ByteArray>()
        while (live()) {
            val p = Hls.parse(t); if (p.bad) throw Stop("kind"); if (p.segs.isEmpty() && p.end) return
            val top = p.segs.lastOrNull()?.no ?: last
            if (last < 0) last = if (p.end) (p.segs.firstOrNull()?.no ?: 0) - 1 else (p.segs.getOrNull(p.segs.size - 4)?.no ?: ((p.segs.firstOrNull()?.no ?: 0) - 1))
            else if (top < last - 3) last = (p.segs.firstOrNull()?.no ?: 0) - 1 // serwer zaczął numerować od nowa
            for (s in p.segs) {
                if (s.no <= last) continue; if (!live()) return
                if (s.map.isNotEmpty() && s.map != map) { map = s.map; val b = bytes(u.resolve(s.map) ?: throw Stop("kind"), 8_000_000); out(b, b.size) }
                val key = if (s.key.isEmpty()) null else keys.getOrPut(s.key) { bytes(u.resolve(s.key) ?: throw Stop("kind"), 1024).also { if (it.size != 16) throw Stop("kind") } }
                try {
                    get(u.resolve(s.uri) ?: throw Stop("kind"), s.range).use { r ->
                        val raw = r.body!!.byteStream()
                        copy(if (key == null) raw else CipherInputStream(raw, Cipher.getInstance("AES/CBC/PKCS5Padding").apply { init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(s.iv)) }))
                    }
                } catch (e: Stop) { if (e.why != "HTTP 404" && e.why != "HTTP 410") throw e } // odcinek już zniknął z serwera: bierzemy następny
                last = s.no; idle = System.nanoTime()
            }
            if (p.end) return
            if (System.nanoTime() - idle > TimeUnit.SECONDS.toNanos(maxOf(20L, p.target * 5L))) throw IOException("cisza")
            var ms = maxOf(500L, p.target * 500L); while (ms > 0 && live()) { Thread.sleep(minOf(ms, 200L)); ms -= 200 }
            if (live()) t = String(bytes(u, 8_000_000), Charsets.UTF_8)
        }
    }
}

/** Czytanie list HLS; osobno, żeby dało się je sprawdzić bez sieci. */
internal object Hls {
    class Seg(val no: Long, val uri: String, val key: String, val iv: ByteArray, val map: String, val range: String?)
    class List_(val segs: List<Seg>, val target: Int, val end: Boolean, val bad: Boolean)
    private val ATTR = Regex("([A-Z0-9-]+)=(\"[^\"]*\"|[^,]*)")
    fun attrs(l: String): Map<String, String> = ATTR.findAll(l.substringAfter(':')).associate { it.groupValues[1] to it.groupValues[2].trim('"') }
    /** Najlepsza jakość, w której dźwięk idzie razem z obrazem. */
    fun best(t: String): String? {
        val l = t.lines().map { it.trim() }; val apart = l.filter { it.startsWith("#EXT-X-MEDIA:") }.map { attrs(it) }.filter { it["TYPE"] == "AUDIO" && !it["URI"].isNullOrEmpty() }.map { it["GROUP-ID"] }.toSet()
        var top = -1L; var out: String? = null
        l.forEachIndexed { i, x -> if (x.startsWith("#EXT-X-STREAM-INF:")) { val a = attrs(x); val b = a["BANDWIDTH"]?.toLongOrNull() ?: 0; val u = l.drop(i + 1).firstOrNull { it.isNotEmpty() && !it.startsWith("#") }; if (u != null && b > top && !(a["AUDIO"] != null && a["AUDIO"] in apart)) { top = b; out = u } } }
        return out
    }
    fun parse(t: String): List_ {
        var no = 0L; var target = 6; var end = false; var bad = false; var key = ""; var iv = ""; var map = ""; var range: String? = null; var next = 0L; val segs = ArrayList<Seg>()
        for (r in t.lines()) {
            val l = r.trim(); when {
                l.startsWith("#EXT-X-MEDIA-SEQUENCE:") -> no = l.substringAfter(':').trim().toLongOrNull() ?: 0
                l.startsWith("#EXT-X-TARGETDURATION:") -> target = (l.substringAfter(':').trim().toDoubleOrNull() ?: 6.0).toInt().coerceIn(1, 60)
                l.startsWith("#EXT-X-ENDLIST") -> end = true
                l.startsWith("#EXT-X-MAP:") -> { val a = attrs(l); if (a["BYTERANGE"] != null) bad = true; map = a["URI"] ?: "" }
                l.startsWith("#EXT-X-KEY:") -> { val a = attrs(l); when (a["METHOD"]) { "NONE" -> key = ""; "AES-128" -> { key = a["URI"] ?: ""; iv = a["IV"] ?: ""; if (key.isEmpty()) bad = true }; else -> bad = true } }
                l.startsWith("#EXT-X-BYTERANGE:") -> { val (n, o) = (l.substringAfter(':').trim() + "@").split('@'); val a = o.toLongOrNull() ?: next; val k = n.toLongOrNull() ?: 0; range = "bytes=$a-${a + k - 1}"; next = a + k }
                l.isNotEmpty() && !l.startsWith("#") -> { segs.add(Seg(no, l, key, ivOf(iv, no), map, range)); no++; range = null }
            }
        }
        return List_(segs, target, end, bad)
    }
    private fun ivOf(s: String, no: Long): ByteArray {
        val h = s.removePrefix("0x").removePrefix("0X"); val b = ByteArray(16)
        if (h.isNotEmpty() && h.length <= 32) { val x = h.padStart(32, '0'); for (i in 0 until 16) b[i] = x.substring(i * 2, i * 2 + 2).toInt(16).toByte() } else for (i in 0 until 8) b[15 - i] = (no shr (8 * i)).toByte()
        return b
    }
}

/** Miejsca, od których można zacząć oglądać nagrywany kanał: początki opisu strumienia (PAT) w pliku TS, najwyżej co sekundę. */
internal class Marks {
    private val list = ArrayDeque<LongArray>(); private var rest = ByteArray(0); private var at = 0L
    @Synchronized fun add(b: ByteArray, n: Int, base: Long, now: Long) {
        if (rest.isEmpty()) at = base; val d = if (rest.isEmpty()) b else rest + b.copyOf(n); val len = if (rest.isEmpty()) n else d.size; var i = 0
        while (i + 188 <= len) {
            if (d[i] != 0x47.toByte()) { i++; continue }
            if ((d[i + 1].toInt() and 0x5f) == 0x40 && d[i + 2].toInt() == 0 && (list.isEmpty() || now - list.last()[1] >= 1000)) { list.addLast(longArrayOf(at + i, now)); if (list.size > 60) list.removeFirst() }
            i += 188
        }
        rest = d.copyOfRange(i, len); at += i
    }
    /** Miejsce sprzed kilku sekund (zapas na płynny obraz); -1, gdy jeszcze nic nie ma. */
    @Synchronized fun pick(now: Long): Long = (list.lastOrNull { it[1] <= now - 4000 } ?: list.firstOrNull())?.get(0) ?: -1L
}

/** Jednorazowy adres kanału z portalu Stalker, bez udziału strony: nagranie może się zacząć, gdy program jest schowany. */
internal object Portal {
    fun link(http: OkHttpClient, st: JSONObject): String {
        val api = st.optString("api"); val head = st.optJSONObject("head") ?: JSONObject(); val cmd = st.optString("cmd"); var token = ""; fun e(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")
        fun ask(q: String): Any? {
            val h = JSONObject(head.toString()); if (token.isNotEmpty()) h.put("Authorization", "Bearer $token")
            val rb = Request.Builder().url("$api?$q&JsHttpRequest=1-xml"); portalHeaders(rb, h.toString())
            return http.newCall(rb.build()).execute().use { r -> if (!r.isSuccessful) throw Grab.Stop("HTTP " + r.code); val t = r.body!!.string(); val i = t.indexOf('{'); if (i < 0) throw Grab.Stop("MAC"); try { JSONObject(t.substring(i)).opt("js") } catch (x: org.json.JSONException) { throw Grab.Stop("MAC") } }
        }
        if (api.isEmpty()) throw Grab.Stop("MAC")
        token = (ask("type=stb&action=handshake&prehash=0&token=") as? JSONObject)?.optString("token") ?: ""; if (token.isEmpty()) throw Grab.Stop("MAC")
        try { ask("type=stb&action=get_profile&hd=1&num_banks=2&stb_type=MAG250&image_version=218&video_out=hdmi&auth_second_step=1&hw_version=1.7-BD-00&not_valid_token=0&sn=${e(st.optString("sn"))}&device_id=${e(st.optString("dev"))}&device_id2=${e(st.optString("dev"))}&signature=") } catch (x: Grab.Stop) { /* część portali tego nie wymaga */ }
        val got = (ask("type=itv&action=create_link&cmd=${e(cmd)}&series=&forced_storage=undefined&disable_ad=0&download=0") as? JSONObject)?.optString("cmd") ?: ""
        return clean(got, cmd).ifEmpty { clean(cmd, "") }.ifEmpty { throw Grab.Stop("MAC") }
    }
    fun clean(cmd: String, from: String): String {
        var u = cmd.trim().replace(Regex("^\\S+\\s+(?=[a-zA-Z]+://)"), "").substringBefore(' '); if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(u) || Regex("^https?://(localhost|127\\.0\\.0\\.1)/", RegexOption.IGNORE_CASE).containsMatchIn(u)) return ""
        if (Regex("[?&]stream=(&|$)").containsMatchIn(u)) Regex("/ch/(\\d+)|[?&]stream=(\\d+)").find(from)?.let { m -> val id = m.groupValues[1].ifEmpty { m.groupValues[2] }; u = u.replace(Regex("([?&]stream=)(?=&|$)"), "$1$id") }
        return u
    }
}

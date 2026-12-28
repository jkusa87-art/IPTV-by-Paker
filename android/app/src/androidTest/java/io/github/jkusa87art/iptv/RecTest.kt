package io.github.jkusa87art.iptv

import android.content.Context
import android.net.Uri
import android.util.Log
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.net.URL
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Nagrywanie na Androidzie: zwykły strumień, zerwanie, szyfrowany HLS, podgląd z tego samego połączenia, plan, plik i usuwanie. Serwer: tests/film-server.cjs. */
@RunWith(AndroidJUnit4::class)
class RecTest {
    private val c: Context = ApplicationProvider.getApplicationContext(); private val at = "http://127.0.0.1:8099"
    private fun cmd(op: String, vararg v: Pair<String, Any>) = Recorder.cmd(c, op, JSONObject(v.toMap()))
    private fun item(id: String): JSONObject? { val a = cmd("state").getJSONArray("items"); return (0 until a.length()).map { a.getJSONObject(it) }.find { it.getString("id") == id } }
    private fun add(url: String, sec: Int, vararg v: Pair<String, Any>): String { val o = cmd("add", "ch" to "x", "chan" to "Kanał: próba", "url" to url, "end" to System.currentTimeMillis() + sec * 1000L, *v); assertFalse(o.toString(), o.has("error")); assertFalse("adres nie wychodzi do strony", o.toString().contains("8099")); val a = o.getJSONArray("items"); return a.getJSONObject(a.length() - 1).getString("id") }
    private fun wait(what: String, sec: Long, ok: () -> Boolean) { val e = System.nanoTime() + TimeUnit.SECONDS.toNanos(sec); while (System.nanoTime() < e) if (ok()) return else Thread.sleep(200); fail("$what; ${cmd("state")}") }
    private fun player(sc: ActivityScenario<MainActivity>): ExoPlayer? { var p: ExoPlayer? = null; sc.onActivity { a -> val f = MainActivity::class.java.getDeclaredField("player"); f.isAccessible = true; p = f.get(a) as ExoPlayer? }; return p }
    private fun plays(sc: ActivityScenario<MainActivity>): Boolean { fun now(): Triple<Long, Int, Int> { val p = player(sc); var r = Triple(-1L, 0, 0); sc.onActivity { if (p != null) r = Triple(p.currentPosition, p.videoDecoderCounters?.renderedOutputBufferCount ?: 0, p.playbackState) }; return r }; sc.onActivity { it.Bridge().setRect(0, 0, 640, 360) }; val a = now(); Thread.sleep(1500); val b = now(); return b.third == Player.STATE_READY && b.first > a.first + 700 && b.second > a.second + 5 }
    private fun play(sc: ActivityScenario<MainActivity>, url: String, live: Boolean) { sc.onActivity { a -> a.Bridge().play(url, "", JSONObject().put("live", live).put("buffer", "m").put("afr", false).put("fresh", live).toString()); a.Bridge().setRect(0, 0, 640, 360) } }

    @Test fun czytaListyHls() {
        val m = "#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"a\",NAME=\"pl\",URI=\"a.m3u8\"\n#EXT-X-STREAM-INF:BANDWIDTH=900,AUDIO=\"a\"\nosobno.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=500\nrazem.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=300\nslabe.m3u8\n"; assertEquals("razem.m3u8", Hls.best(m))
        val p = Hls.parse("#EXTM3U\r\n#EXT-X-TARGETDURATION:4\r\n#EXT-X-MEDIA-SEQUENCE:258\r\n#EXT-X-KEY:METHOD=AES-128,URI=\"k?a=1,2\"\r\n#EXTINF:4,\r\na.ts\r\n#EXT-X-KEY:METHOD=NONE\r\n#EXT-X-BYTERANGE:100@50\r\n#EXTINF:4,\r\nb.ts\r\n#EXT-X-BYTERANGE:10\r\n#EXTINF:4,\r\nb.ts\r\n#EXT-X-ENDLIST")
        assertEquals(listOf(258L, 259L, 260L), p.segs.map { it.no }); assertEquals("k?a=1,2", p.segs[0].key); assertEquals(1, p.segs[0].iv[14].toInt()); assertEquals(2, p.segs[0].iv[15].toInt()); assertEquals("", p.segs[1].key); assertEquals("bytes=50-149", p.segs[1].range); assertEquals("bytes=150-159", p.segs[2].range); assertTrue(p.end); assertFalse(p.bad); assertTrue(Hls.parse("#EXT-X-KEY:METHOD=SAMPLE-AES,URI=\"x\"").bad)
        assertEquals("http://a.pl/live.php?stream=77&e=ts", Portal.clean("ffrt http://a.pl/live.php?stream=&e=ts", "ffmpeg http://localhost/ch/77_")); assertEquals("", Portal.clean("ffmpeg http://localhost/ch/77_", ""))
        val k = Marks(); val b = ByteArray(188 * 3) { 1 }; for (i in 0..2) b[i * 188] = 0x47; b[189] = 0x40; b[190] = 0; k.add(b, 100, 1000, 5000); assertEquals(-1L, k.pick(6000)); k.add(b.copyOfRange(100, b.size), b.size - 100, 1100, 5000); assertEquals(1188L, k.pick(6000))
    }

    @Test fun nagrywaIPokazujeZJednegoPolaczenia() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            val id = add("$at/nagranie/urwany.ts", 90, "title" to "Mecz: A/B"); wait("nie nagrywa", 30) { (item(id)?.optLong("size") ?: 0) > 200000 }
            play(sc, "paker-rec://live/$id", true); wait("podgląd nie gra", 40) { plays(sc) }
            Thread.sleep(9000); assertTrue("podgląd stanął po zerwaniu", (0..12).any { plays(sc) }); val n = JSONArray(URL("$at/nagranie/licznik").readText()); assertEquals("połączeń naraz", 1, n.getInt(1))
            val s = item(id)!!.getLong("size"); wait("po zerwaniu nie dopisuje", 20) { item(id)!!.getLong("size") > s + 100000 }
            cmd("stop", "id" to id); val x = item(id)!!; assertEquals("done", x.getString("state")); assertFalse(x.getBoolean("gone")); val u = cmd("file", "id" to id).getString("url")
            val real = c.contentResolver.openFileDescriptor(Uri.parse(u), "r")!!.use { it.statSize }; assertEquals(x.getLong("size"), real)
            c.contentResolver.query(Uri.parse(u), arrayOf("_display_name", "relative_path"), null, null, null)?.use { q -> assertTrue(q.moveToFirst()); val nm = q.getString(0); Log.i("PAKER_IPTV_TEST", "PLIK ${q.getString(1)}$nm $real"); assertTrue(nm, nm.startsWith("Mecz A B - Kanał próba - ") && nm.endsWith(".ts")) }
            play(sc, u, false); wait("nagranie nie gra", 40) { plays(sc) }; var d = 0L; val p = player(sc); sc.onActivity { d = p!!.duration }; assertTrue("czas nagrania $d", d > 5000)
            sc.onActivity { it.Bridge().stop() }; cmd("del", "id" to id); assertNull(item(id)); assertTrue(try { c.contentResolver.openFileDescriptor(Uri.parse(u), "r")!!.close(); false } catch (e: Exception) { true })
        }
    }
    @Test fun nagrywaSzyfrowanyHls() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            val id = add("$at/hls/glowna.m3u8", 60); wait("HLS nie nagrywa", 30) { (item(id)?.optLong("size") ?: 0) > 600000 }; play(sc, "paker-rec://live/$id", true); wait("podgląd HLS nie gra", 40) { plays(sc) }
            cmd("stop", "id" to id); play(sc, cmd("file", "id" to id).getString("url"), false); wait("nagranie HLS nie gra", 40) { plays(sc) }; sc.onActivity { it.Bridge().stop() }; cmd("del", "id" to id)
        }
    }
    /** Zaplanowane nagranie zaczyna się i kończy samo, choć program jest schowany. */
    @Test fun nagrywaWedlugPlanuWTle() {
        val id: String
        ActivityScenario.launch(MainActivity::class.java).use { sc -> id = add("$at/zywo/dobry.ts", 26, "start" to System.currentTimeMillis() + 10000); assertEquals("wait", item(id)!!.getString("state")); Thread.sleep(2000); sc.moveToState(androidx.lifecycle.Lifecycle.State.CREATED); wait("plan nie ruszył", 25) { (item(id)?.optLong("size") ?: 0) > 100000 }; wait("plan się nie skończył", 40) { item(id)!!.getString("state") == "done" } }
        assertTrue(item(id)!!.getLong("ended") - item(id)!!.getLong("began") < 24000); cmd("del", "id" to id)
    }
    @Test fun podajePowodBraku() {
        assertTrue(cmd("add", "ch" to "x", "url" to "file:///etc/hosts", "end" to System.currentTimeMillis() + 60000).has("error"))
        ActivityScenario.launch(MainActivity::class.java).use { val id = add("$at/nie-ma.ts", 6); wait("nie skończył", 25) { item(id)!!.getString("state") == "bad" }; assertEquals("HTTP 404", item(id)!!.getString("err")); cmd("del", "id" to id) }
    }
}

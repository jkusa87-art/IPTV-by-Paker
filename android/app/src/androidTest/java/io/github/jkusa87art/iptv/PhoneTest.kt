package io.github.jkusa87art.iptv

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Strona dla telefonu: działa tylko z kluczem, przekazuje dane i zamyka się razem z oknem. */
@RunWith(AndroidJUnit4::class)
class PhoneTest {
    private fun ask(u: String, body: String? = null): Pair<Int, String> {
        val c = URL(u).openConnection() as HttpURLConnection; c.connectTimeout = 3000; c.readTimeout = 5000
        if (body != null) { c.requestMethod = "POST"; c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
        val n = c.responseCode; return n to ((if (n < 400) c.inputStream else c.errorStream)?.bufferedReader()?.readText() ?: "")
    }
    @Test fun portalGetsOnlyKnownHeaders() {
        val rb = okhttp3.Request.Builder().url("http://127.0.0.1/portal.php").header("User-Agent", "stary"); portalHeaders(rb, """{"User-Agent":"MAG200","Cookie":"mac=00%3A1A","Authorization":"Bearer T","Host":"zly"}"""); val r = rb.build()
        assertEquals("MAG200", r.header("User-Agent")); assertEquals("mac=00%3A1A", r.header("Cookie")); assertEquals("Bearer T", r.header("Authorization")); assertNull(r.header("Host")); portalHeaders(rb, "nie json")
    }
    @Test fun phoneSendsThePlaylist() {
        var got = ""; val p = PhoneSetup("<p>Zażółć</p>") { got = it }; val u = p.start(InetAddress.getByName("127.0.0.1"))
        try {
            assertEquals(200 to "<p>Zażółć</p>", ask(u)); assertEquals(404, ask(u.dropLast(1) + "?").first); assertEquals(404, ask(u.substringBeforeLast('/') + "/").first)
            assertEquals(200 to "ok", ask(u, "{\"name\":\"Żółta\"}")); assertEquals("{\"name\":\"Żółta\"}", got)
        } finally { p.close() }
        try { ask(u); fail("nadal działa") } catch (e: java.io.IOException) { /* zamknięte */ }
    }
}

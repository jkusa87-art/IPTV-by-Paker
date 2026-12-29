package io.github.jkusa87art.iptv

import java.io.BufferedInputStream
import java.io.Closeable
import java.io.InputStream
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/** Dodawanie listy z telefonu: telewizor pokazuje kod QR, a telefon w tej samej sieci otwiera stronę podaną przez sam telewizor.
 *  Działa tylko, gdy okno z kodem jest otwarte, najwyżej 15 minut. Bez losowego klucza z adresu nie odpowiada na nic, a dane nie wychodzą poza sieć domową. */
class PhoneSetup(private val page: String, private val got: (String) -> Unit) : Closeable {
    val key: String = SecureRandom().let { r -> (1..12).map { "abcdefghjkmnpqrstuvwxyz23456789"[r.nextInt(31)] }.joinToString("") }
    private var server: ServerSocket? = null
    private var pool: ExecutorService? = null

    fun start(at: InetAddress): String {
        val s = ServerSocket(0, 8, at); server = s
        val p = Executors.newFixedThreadPool(3) { r -> Thread(r, "telefon").apply { isDaemon = true } }; pool = p
        val end = System.currentTimeMillis() + 900_000
        s.soTimeout = 900_000
        Thread({
            try { while (!s.isClosed && System.currentTimeMillis() < end) { val c = s.accept(); try { p.execute { serve(c) } } catch (e: Exception) { c.close() } } } catch (e: Exception) { /* zamknięte albo minął czas */ }
            close()
        }, "telefon-czeka").apply { isDaemon = true }.start()
        return "http://${at.hostAddress}:${s.localPort}/$key"
    }

    private fun line(i: InputStream, left: IntArray): String {
        val b = StringBuilder()
        while (true) { val c = i.read(); if (c < 0 || --left[0] < 0) throw java.io.IOException("koniec"); if (c == 10) return b.toString().trimEnd('\r'); b.append(c.toChar()) }
    }

    private fun serve(c: Socket) {
        try {
            c.use {
                c.soTimeout = 8000
                val i = BufferedInputStream(c.getInputStream()); val left = intArrayOf(16_384)
                val first = line(i, left).split(' '); var size = 0
                while (true) { val h = line(i, left); if (h.isEmpty()) break; if (h.startsWith("content-length:", true)) size = h.substringAfter(':').trim().toIntOrNull() ?: 0 }
                val path = first.getOrElse(1) { "" }.substringBefore('?')
                if (path != "/$key") { answer(c, "404 Not Found", "text/plain", ""); return }
                if (first[0] == "GET") { answer(c, "200 OK", "text/html", page); return }
                if (first[0] != "POST" || size !in 1..4_000_000) { answer(c, "400 Bad Request", "text/plain", ""); return }
                val b = ByteArray(size); var n = 0
                while (n < size) { val k = i.read(b, n, size - n); if (k < 0) return; n += k }
                got(String(b, Charsets.UTF_8)); answer(c, "200 OK", "text/plain", "ok")
            }
        } catch (e: Exception) { /* przerwane połączenie */ }
    }

    private fun answer(c: Socket, code: String, mime: String, text: String) {
        val b = text.toByteArray(Charsets.UTF_8)
        val head = "HTTP/1.1 $code\r\nContent-Type: $mime; charset=utf-8\r\nContent-Length: ${b.size}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n" +
            "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'\r\nConnection: close\r\n\r\n"
        c.getOutputStream().run { write(head.toByteArray(Charsets.US_ASCII)); write(b); flush() }
    }

    override fun close() { try { server?.close() } catch (e: Exception) { /* już zamknięte */ }; pool?.shutdown() }

    companion object {
        /** Adres telewizora w sieci domowej (Wi-Fi albo kabel), bez VPN i sieci komórkowej. */
        fun home(): InetAddress? = try {
            NetworkInterface.getNetworkInterfaces().toList()
                .filter { it.isUp && !it.isLoopback && !it.isPointToPoint && !Regex("^(tun|tap|ppp|rmnet|ccmni|p2p|dummy)").containsMatchIn(it.name) }
                .sortedBy { if (it.name.startsWith("wlan")) 0 else if (it.name.startsWith("eth")) 1 else 2 }
                .flatMap { it.inetAddresses.toList() }.firstOrNull { it is java.net.Inet4Address && it.isSiteLocalAddress }
        } catch (e: Exception) { null }
    }
}

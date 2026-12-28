package io.github.jkusa87art.iptv

import android.content.Context
import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import java.io.FileInputStream
import java.io.IOException
import java.io.InterruptedIOException

/** Nagrywany kanał prosto z rosnącego pliku (paker-rec://live/<id>): dostawca widzi jedno połączenie. Pozostałe adresy idą zwykłą drogą. */
@UnstableApi
class RecSource(private val c: Context, private val up: DataSource) : DataSource {
    class Factory(private val c: Context, private val up: DataSource.Factory) : DataSource.Factory { override fun createDataSource(): DataSource = RecSource(c.applicationContext, up.createDataSource()) }
    private var job: Recorder.Job? = null; private var file: FileInputStream? = null; private var own: Uri? = null
    override fun addTransferListener(l: TransferListener) = up.addTransferListener(l)
    private fun nap() { try { Thread.sleep(100) } catch (e: InterruptedException) { throw InterruptedIOException() } }
    override fun open(s: DataSpec): Long {
        own = null; if (s.uri.scheme != "paker-rec") return up.open(s)
        val j = Recorder.job(s.uri.lastPathSegment ?: "") ?: throw IOException("nagranie skończone"); val end = System.nanoTime() + 25_000_000_000L; var at = j.marks.pick(System.currentTimeMillis())
        while (at < 0) { if (!j.running || System.nanoTime() > end) throw IOException("brak danych"); nap(); at = j.marks.pick(System.currentTimeMillis()) }
        val u = j.uri ?: throw IOException("brak pliku"); val f = if (u.scheme == "file") FileInputStream(u.path!!) else android.os.ParcelFileDescriptor.AutoCloseInputStream(c.contentResolver.openFileDescriptor(u, "r") ?: throw IOException("brak pliku"))
        f.channel.position(at); file = f; job = j; own = s.uri; return C.LENGTH_UNSET.toLong()
    }
    override fun read(b: ByteArray, off: Int, len: Int): Int {
        val f = file ?: return up.read(b, off, len); if (len == 0) return 0
        while (true) { val n = f.read(b, off, len); if (n > 0) return n; if (job?.running != true) return C.RESULT_END_OF_INPUT; nap() }
    }
    override fun getUri(): Uri? = own ?: up.uri
    override fun getResponseHeaders(): Map<String, List<String>> = if (own != null) emptyMap() else up.responseHeaders
    override fun close() { if (file != null) { try { file?.close() } finally { file = null; job = null; own = null } } else up.close() }
}

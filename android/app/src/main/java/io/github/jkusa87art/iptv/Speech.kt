package io.github.jkusa87art.iptv

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import org.json.JSONObject

/** Szukanie głosem: mowę zamienia na tekst usługa systemu (zwykle Google), program dostaje sam tekst.
 *  Mikrofon działa tylko od dotknięcia ikony do końca wypowiedzi. [send] odsyła {partial}, {final} albo {err}. */
class Speech(private val a: Activity, private val send: (JSONObject) -> Unit) {
    companion object { const val PERMISSION = 31; const val WINDOW = 32 }
    private val main = Handler(Looper.getMainLooper())
    private var speech: SpeechRecognizer? = null
    private var lang = "pl-PL"
    private var waiting = false // czekamy na odpowiedź o mikrofonie albo na okno systemu

    private fun err(kind: String) { Log.i("PakerIPTV", "Speech: $kind"); send(JSONObject().put("err", kind)) }

    fun start(tag: String) {
        if (!Regex("[a-z]{2}-[A-Z]{2}").matches(tag)) return
        stop(); lang = tag
        if (!SpeechRecognizer.isRecognitionAvailable(a)) { window(); return }
        if (a.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listen()
        else { waiting = true; a.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), PERMISSION) }
    }

    fun permission(granted: Boolean) { if (!waiting) return; waiting = false; if (granted) listen() else err("permission") }

    private fun request() = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
        .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, a.packageName)

    /** Urządzenie bez usługi w tle: zostaje okno rozpoznawania mowy innego programu, jeśli jest. */
    private fun window() {
        try { waiting = true; @Suppress("DEPRECATION") a.startActivityForResult(request(), WINDOW) } catch (e: Exception) { waiting = false; err("none") }
    }
    fun result(ok: Boolean, data: Intent?) {
        if (!waiting) return; waiting = false
        val t = if (ok) data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull() else null
        if (t.isNullOrBlank()) err("nothing") else send(JSONObject().put("final", t))
    }

    private fun listen() {
        try {
            val s = SpeechRecognizer.createSpeechRecognizer(a); speech = s
            s.setRecognitionListener(Listener(s))
            s.startListening(request().putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true))
            Log.i("PakerIPTV", "Speech: listening $lang")
        } catch (e: Exception) { stop(); err("nothing") }
    }

    fun stop() { waiting = false; val s = speech; speech = null; if (s != null) try { s.cancel(); s.destroy() } catch (e: Exception) { /* usługa już zamknięta */ } }

    private inner class Listener(val mine: SpeechRecognizer) : RecognitionListener {
        private fun best(b: Bundle?) = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
        private fun end() { main.post { if (speech === mine) stop() } }
        override fun onPartialResults(b: Bundle?) { val t = best(b); if (speech === mine && t.isNotBlank()) send(JSONObject().put("partial", t)) }
        override fun onResults(b: Bundle?) { if (speech !== mine) return; val t = best(b); if (t.isBlank()) err("nothing") else send(JSONObject().put("final", t)); end() }
        override fun onError(e: Int) {
            if (speech !== mine) return
            err(when (e) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "network"
                else -> "nothing"
            }); end()
        }
        override fun onReadyForSpeech(b: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(v: Float) {}
        override fun onBufferReceived(b: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onEvent(t: Int, b: Bundle?) {}
    }
}

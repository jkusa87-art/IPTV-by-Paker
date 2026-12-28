package io.github.jkusa87art.iptv

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Uruchamia program po starcie systemu, jeśli włączono to w Ustawienia → Ogólne. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        if (Recorder.next(context) > 0) RecService.go(context) // zaplanowane nagrania
        if (!context.getSharedPreferences("iptv", Context.MODE_PRIVATE).getBoolean("autostart", false)) return
        try {
            context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) { /* system może zablokować start w tle */ }
    }
}

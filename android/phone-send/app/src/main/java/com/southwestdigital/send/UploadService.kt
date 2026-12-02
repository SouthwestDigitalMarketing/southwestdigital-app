package com.southwestdigital.send

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Sends every unfinished batch as a real foreground service (Tom, 2026-12-02: WorkManager jobs sat unsatisfied
 * BACKGROUND_NOT_RESTRICTED and a send stopped at 65%). Started while the app is on screen (the picker hop,
 * the splash), it keeps going after Tom leaves the app. Dropped connections wait 30 seconds, not a growing
 * backoff. Ten minutes waiting for Wi-Fi hands the rest to WorkManager, which waits for Wi-Fi without a service.
 */
class UploadService : Service() {
    @Volatile private var stopping = false
    private var worker: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // startForegroundService needs startForeground soon, even if the picked batch is still being written.
        val first = Store.all(this).firstOrNull { it.state != "sent" } ?: Batch("", System.currentTimeMillis())
        val note = UploadWorker.progressNotification(this, first)
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else startForeground(NOTE, note)
        if (worker?.isAlive != true) worker = Thread({ loop() }, "swapp-send").also { it.start() }
        return START_NOT_STICKY
    }

    private fun loop() {
        val lock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "swapp:send")
        lock.acquire(6 * 3600 * 1000L)
        var wifiWait = 0L
        // The picker hop starts this before its batch is in the Store; give it a moment to land.
        var grace = 20_000L
        try {
            while (!stopping) {
                val batch = Store.all(this).firstOrNull { it.state != "sent" && it.state != "failed" }
                if (batch == null) {
                    if (grace <= 0) break
                    pause(2_000)
                    grace -= 2_000
                    continue
                }
                grace = 0
                if (UploadWorker.waitingForWifi(this)) {
                    if (wifiWait >= 10 * 60 * 1000L) {
                        for (b in Store.all(this)) if (b.state != "sent") UploadWorker.startIfIdle(this, b.id)
                        break
                    }
                    Store.update(this, batch.id) { it.state = "waiting"; it.message = "Waiting for Wi-Fi." }
                    show(batch)
                    pause(15_000)
                    wifiWait += 15_000
                    continue
                }
                wifiWait = 0
                show(batch)
                when (Sender(this, batch.id, { stopping }) { show(it) }.run()) {
                    Sender.Outcome.DONE -> {}
                    Sender.Outcome.RETRY -> pause(30_000)
                    // WorkManager's fallback is on this batch right now; look again shortly.
                    Sender.Outcome.STOPPED -> pause(15_000)
                }
            }
        } finally {
            if (lock.isHeld) lock.release()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    private fun show(batch: Batch) {
        getSystemService(NotificationManager::class.java).notify(NOTE, UploadWorker.progressNotification(this, batch))
    }

    private fun pause(ms: Long) {
        try {
            Thread.sleep(ms)
        } catch (e: InterruptedException) {
            stopping = true
        }
    }

    override fun onDestroy() {
        stopping = true
        worker?.interrupt()
        super.onDestroy()
    }

    companion object {
        private const val NOTE = 7001

        /** True when Android let it start (it refuses from the background on Android 12+). */
        fun start(context: Context): Boolean = try {
            context.startForegroundService(Intent(context, UploadService::class.java))
            true
        } catch (e: Exception) {
            false
        }
    }
}

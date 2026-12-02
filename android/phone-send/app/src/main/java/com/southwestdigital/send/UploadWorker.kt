package com.southwestdigital.send

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit

/** WorkManager fallback for a send UploadService could not take (started from the background, or waiting for Wi-Fi). */
class UploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    private val id get() = inputData.getString("batch") ?: ""

    override suspend fun doWork(): Result {
        val batch = Store.get(applicationContext, id) ?: return Result.success()
        if (batch.state == "paused") return Result.success()
        setForeground(foregroundInfo(batch))
        val outcome = Sender(applicationContext, id, { isStopped }) { b ->
            applicationContext.getSystemService(NotificationManager::class.java).notify(id.hashCode(), progressNotification(applicationContext, b))
        }.run()
        // STOPPED: stopped here, or UploadService is sending this batch right now.
        return if (outcome == Sender.Outcome.RETRY) Result.retry() else Result.success()
    }

    override suspend fun getForegroundInfo(): ForegroundInfo =
        foregroundInfo(Store.get(applicationContext, id) ?: Batch(id, 0))

    private fun foregroundInfo(batch: Batch): ForegroundInfo {
        val note = progressNotification(applicationContext, batch)
        val code = id.hashCode()
        return if (Build.VERSION.SDK_INT >= 29) {
            ForegroundInfo(code, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(code, note)
        }
    }

    companion object {
        const val CHANNEL = "uploads"

        /** Wi-Fi only (Tom, 2026-12-02): on by default, so a big send never runs over mobile data. */
        fun wifiOnly(context: Context): Boolean =
            context.getSharedPreferences("send", Context.MODE_PRIVATE).getBoolean("wifiOnly", true)

        fun setWifiOnly(context: Context, on: Boolean) {
            context.getSharedPreferences("send", Context.MODE_PRIVATE).edit().putBoolean("wifiOnly", on).apply()
            // Queued and running sends take the new network rule; a send cut mid-piece carries on from what ripley has.
            for (b in Store.all(context)) if (b.state != "sent") start(context, b.id)
        }

        /** True when Wi-Fi only is on and the phone is on mobile data (or nothing), so sends wait. */
        fun waitingForWifi(context: Context): Boolean {
            if (!wifiOnly(context)) return false
            val manager = context.getSystemService(ConnectivityManager::class.java)
            val caps = manager.getNetworkCapabilities(manager.activeNetwork) ?: return true
            return !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
        }

        fun start(context: Context, batch: String) = enqueue(context, batch, ExistingWorkPolicy.REPLACE)

        /**
         * Starts the batch unless its send is running right now. A send waiting out its retry delay starts over at
         * once: the linear backoff grows with every dropped connection, and after a day of café Wi-Fi and an app
         * update it held a send for longer than Tom would wait (Tom, 2026-12-02).
         */
        fun startIfIdle(context: Context, batch: String) {
            val running = try {
                WorkManager.getInstance(context).getWorkInfosForUniqueWork(batch).get()
                    .any { it.state == WorkInfo.State.RUNNING }
            } catch (e: Exception) {
                false
            }
            if (!running) start(context, batch)
        }

        private fun enqueue(context: Context, batch: String, policy: ExistingWorkPolicy) {
            val request = OneTimeWorkRequestBuilder<UploadWorker>()
                .setInputData(workDataOf("batch" to batch))
                .setConstraints(Constraints.Builder()
                    .setRequiredNetworkType(if (wifiOnly(context)) NetworkType.UNMETERED else NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(batch, policy, request)
        }

        fun stop(context: Context, batch: String) {
            WorkManager.getInstance(context).cancelUniqueWork(batch)
            context.getSystemService(NotificationManager::class.java).cancel(batch.hashCode())
        }

        fun progressNotification(context: Context, batch: Batch): Notification {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "Uploads to ripley", NotificationManager.IMPORTANCE_LOW))
            val total = batch.items.sumOf { it.size }.coerceAtLeast(1)
            val sent = batch.items.sumOf { it.sent }
            val done = batch.items.count { it.state == "arrived" || it.state == "reused" }
            val pct = (100 * sent / total).toInt()
            // Tap: SWapp on this video's page, the one place status shows (Tom, 2026-12-02).
            val page = MainActivity.episodePath(batch.addTo.ifEmpty { batch.id })
            val open = PendingIntent.getActivity(context, batch.id.hashCode(), MainActivity.swappIntent(context, page),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            return NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_sys_upload)
                .setContentTitle("Sending to ripley: $done of ${batch.items.size} files")
                .setContentText("$pct% sent")
                .setProgress(100, pct, false)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                // No Pause or Cancel here: a stray tap left a send paused for a day (Tom, 2026-11-30).
                .setContentIntent(open)
                .build()
        }
    }
}

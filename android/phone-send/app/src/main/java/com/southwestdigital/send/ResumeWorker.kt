package com.southwestdigital.send

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Every 15 minutes, and each time the app opens, starts any batch not yet all on ripley. Tom never taps
 * Resume (Tom, 2026-11-30: a send sat paused at 73% for a day). Failed files get another try too.
 */
class ResumeWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        resumeAll(applicationContext)
        return Result.success()
    }

    companion object {
        /** Keeps one 15-minute check scheduled; calling it again changes nothing. */
        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<ResumeWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork("resume-sends", ExistingPeriodicWorkPolicy.KEEP, request)
        }

        /** Paused (older app versions) and failed batches go back to sending; a send already running is left alone. */
        fun resumeAll(context: Context) {
            val unsent = Store.all(context).filter { it.state != "sent" }
            for (b in unsent) {
                Store.update(context, b.id) { batch ->
                    if (batch.state == "paused" || batch.state == "failed") batch.state = "sending"
                    batch.items.filter { it.state == "failed" }.forEach { it.state = "waiting"; it.error = "" }
                }
            }
            if (unsent.isEmpty()) return
            // The foreground service when Android allows it (the app is on screen); WorkManager otherwise.
            if (!UploadService.start(context)) for (b in unsent) UploadWorker.startIfIdle(context, b.id)
        }
    }
}

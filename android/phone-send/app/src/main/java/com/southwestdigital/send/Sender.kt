package com.southwestdigital.send

import android.app.ActivityManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import java.io.FileInputStream
import java.io.IOException
import java.security.MessageDigest

/**
 * Sends one batch to ripley in 8 MiB pieces, picking up where ripley's copy stops. Used by UploadService (a real
 * foreground service, Tom 2026-12-02) and by UploadWorker (WorkManager fallback); only one of them sends a batch
 * at a time.
 */
class Sender(
    private val context: Context,
    private val id: String,
    private val stopped: () -> Boolean,
    private val progress: (Batch) -> Unit = {},
) {
    enum class Outcome { DONE, RETRY, STOPPED }

    fun run(): Outcome {
        if (!claim(id)) return Outcome.STOPPED
        try {
            val batch = Store.get(context, id) ?: return Outcome.DONE
            if (batch.state == "sent") return Outcome.DONE
            Store.update(context, id) { it.state = "sending"; it.message = "" }
            val count = batch.items.size
            for (item in batch.items) {
                if (item.state == "arrived" || item.state == "reused" || item.state == "failed") continue
                if (UploadWorker.waitingForWifi(context)) return Outcome.RETRY
                try {
                    if (!send(item, count, Ripley.options(batch) + ("blocked" to if (blocked(context)) "1" else "0"))) {
                        return if (Store.get(context, id) == null) Outcome.DONE else Outcome.STOPPED
                    }
                } catch (e: Refused) {
                    mark(item) { it.state = "failed"; it.error = e.message ?: "refused" }
                } catch (e: IOException) {
                    if (stopped()) return Outcome.STOPPED
                    val why = if (UploadWorker.waitingForWifi(context)) "Waiting for Wi-Fi." else "Lost the connection. Trying again by itself."
                    Store.update(context, id) { it.state = "waiting"; it.message = why }
                    return Outcome.RETRY
                } catch (e: SecurityException) {
                    mark(item) { it.state = "failed"; it.error = "The phone no longer lets the app read this file. Choose it again." }
                }
                if (stopped()) return Outcome.STOPPED
            }
            val failed = Store.get(context, id)?.items?.count { it.state == "failed" } ?: 0
            Store.update(context, id) {
                it.state = if (failed > 0) "failed" else "sent"
                it.message = if (failed > 0) "$failed file(s) were not sent." else "All sent. ripley is making the video."
            }
            return Outcome.DONE
        } finally {
            release(id)
        }
    }

    /** False when stopped or cancelled part way; true when the whole file is on ripley. */
    private fun send(item: Item, count: Int, options: Map<String, Any>): Boolean {
        val start = Ripley.status(id, item.name, item.size, count, head(item), options)
        if (start.optBoolean("done")) {
            mark(item) { it.state = if (start.optBoolean("reused")) "reused" else "arrived"; it.sent = item.size }
            return true
        }
        var received = start.optLong("received")
        mark(item) { it.state = "sending"; it.sent = received }
        val buffer = ByteArray(Ripley.CHUNK)
        context.contentResolver.openFileDescriptor(Uri.parse(item.uri), "r").use { fd ->
            FileInputStream(fd!!.fileDescriptor).use { input ->
                val channel = input.channel
                while (received < item.size) {
                    // Stop sending pressed (cancel) removes the batch; a stop request ends the loop.
                    if (stopped() || Store.get(context, id) == null) return false
                    if (UploadWorker.waitingForWifi(context)) throw IOException("waiting for Wi-Fi")
                    channel.position(received)
                    val want = minOf(Ripley.CHUNK.toLong(), item.size - received).toInt()
                    var got = 0
                    while (got < want) {
                        val n = input.read(buffer, got, want - got)
                        if (n < 0) break
                        got += n
                    }
                    if (got != want) throw Refused("The file changed size on the phone.")
                    val began = System.nanoTime()
                    val reply = Ripley.piece(id, item.name, item.size, count, received, buffer, got, options)
                    val seconds = (System.nanoTime() - began) / 1e9
                    received = if (reply.optBoolean("done")) item.size else reply.optLong("received", received)
                    // A smoothed speed, so the time left does not jump with every piece.
                    val now = if (seconds > 0) got / seconds else 0.0
                    mark(item) { it.sent = received; it.rate = if (it.rate > 0) it.rate * 0.7 + now * 0.3 else now }
                    Store.get(context, id)?.let(progress)
                }
            }
        }
        mark(item) { it.state = "arrived"; it.sent = item.size }
        return true
    }

    /** SHA-256 of the first MiB: with the size, enough for ripley to spot a file it already has. */
    private fun head(item: Item): String {
        val digest = MessageDigest.getInstance("SHA-256")
        context.contentResolver.openInputStream(Uri.parse(item.uri)).use { input ->
            val buffer = ByteArray(1024 * 1024)
            var got = 0
            while (got < buffer.size) {
                val n = input!!.read(buffer, got, buffer.size - got)
                if (n < 0) break
                got += n
            }
            digest.update(buffer, 0, got)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun mark(item: Item, change: (Item) -> Unit) {
        change(item)
        Store.update(context, id) { b -> b.items.firstOrNull { it.uri == item.uri }?.let(change) }
    }

    companion object {
        private val active = mutableSetOf<String>()

        private fun claim(id: String) = synchronized(active) { active.add(id) }

        private fun release(id: String) = synchronized(active) { active.remove(id) }

        /**
         * The phone holds this app back in the background: battery "Restricted", or background data off. ripley
         * hears it with every piece, so SWapp can say so on the video (Tom, 2026-12-02: a send sat at 65%).
         */
        fun blocked(context: Context): Boolean {
            val restricted = Build.VERSION.SDK_INT >= 28 &&
                context.getSystemService(ActivityManager::class.java).isBackgroundRestricted
            val noData = context.getSystemService(ConnectivityManager::class.java).restrictBackgroundStatus ==
                ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED
            return restricted || noData
        }
    }
}

package com.southwestdigital.send

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import com.google.androidbrowserhelper.trusted.LauncherActivity
import kotlin.concurrent.thread

/**
 * No screen of its own (Tom, 2026-12-02: status lives only on SWapp's episode page). SWapp opens
 * swappsend://pick (new video, with Full auto, Wi-Fi only and instructions), swappsend://add?batch= (Add clips)
 * or swappsend://cancel?batch= (Stop sending). This opens the system picker, queues the send for the background
 * worker, and goes straight back into SWapp on that video's page.
 */
class MainActivity : Activity() {
    private val pick = 1
    // Add clips (Tom, 2026-11-25): the batch whose video the next pick joins; empty for a new video.
    private var addTarget = ""
    private var auto = true
    private var instructions = ""
    // The playlists picked for the next new video (Tom, 2026-11-25: chosen when the video is created).
    private var nextPlaylists: List<String> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 2)
        ResumeWorker.schedule(this)
        thread { ResumeWorker.resumeAll(applicationContext) }
        if (savedInstanceState != null) {
            // Back from the picker after Android recreated this: the pick lands in onActivityResult.
            addTarget = savedInstanceState.getString("addTarget", "")
            auto = savedInstanceState.getBoolean("auto", true)
            instructions = savedInstanceState.getString("instructions", "")
            nextPlaylists = savedInstanceState.getStringArrayList("playlists") ?: emptyList()
            return
        }
        handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString("addTarget", addTarget)
        outState.putBoolean("auto", auto)
        outState.putString("instructions", instructions)
        outState.putStringArrayList("playlists", ArrayList(nextPlaylists))
    }

    private fun handle(intent: Intent?) {
        val data = intent?.data
        if (data == null || data.scheme != "swappsend") {
            openSwapp(this, "/showrunner/editor")
            finish()
            return
        }
        intent.data = null
        val prefs = getSharedPreferences("send", MODE_PRIVATE)
        data.getQueryParameter("wifi")?.let { wifi ->
            val on = wifi != "0"
            if (on != UploadWorker.wifiOnly(this)) thread { UploadWorker.setWifiOnly(applicationContext, on) }
        }
        val target = data.getQueryParameter("batch").orEmpty()
        val valid = Regex("^[A-Za-z0-9-]{1,40}$").matches(target)
        when {
            data.host == "add" && valid -> {
                addTarget = target
                openPicker()
            }
            data.host == "fix" -> {
                // SWapp's "Phone is blocking background uploads": App battery usage → Unrestricted is on this page.
                startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                finish()
            }
            data.host == "cancel" && valid -> thread {
                val into = Store.get(this, target)?.addTo?.ifEmpty { null }
                ControlReceiver.act(applicationContext, "cancel", target)
                runOnUiThread {
                    openSwapp(this, if (into != null) episodePath(into) else "/showrunner/editor")
                    finish()
                }
            }
            else -> {
                auto = data.getQueryParameter("auto")?.let { it != "0" } ?: prefs.getBoolean("fullAuto", true)
                instructions = data.getQueryParameter("instructions").orEmpty().trim().take(50000)
                prefs.edit().putBoolean("fullAuto", auto).apply()
                choosePlaylists()
            }
        }
    }

    private fun openPicker() {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("video/*", "image/*"))
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        startActivityForResult(i, pick)
    }

    @Deprecated("Activity result API kept simple on purpose")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val target = addTarget
        addTarget = ""
        val uris = mutableListOf<Uri>()
        if (requestCode == pick && resultCode == RESULT_OK && data != null) {
            data.clipData?.let { clip -> for (n in 0 until clip.itemCount) uris.add(clip.getItemAt(n).uri) }
            if (uris.isEmpty()) data.data?.let { uris.add(it) }
        }
        // Picker closed with nothing picked: back to the SWapp page this came from.
        if (uris.isEmpty()) {
            finish()
            return
        }
        val id = java.lang.Long.toString(System.currentTimeMillis(), 36) + "-" + java.util.UUID.randomUUID().toString().take(6)
        val note = if (target.isEmpty()) instructions else ""
        val playlists = if (target.isEmpty()) nextPlaylists else emptyList()
        val fullAuto = auto
        // The send runs as a foreground service, started now while this is on screen (Tom, 2026-12-02).
        val service = UploadService.start(applicationContext)
        // Keep read access now, while the picker's grant is still live: it ends with this screen, and reading
        // a file after that crashed the app on Done (3.13, 2026-12-02).
        for (uri in uris) try {
            contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (e: SecurityException) {}
        // Reading each video's length and date takes a moment; off the screen's thread, and this screen stays
        // open until it is done so a file without a lasting grant can still be read.
        thread {
            val items = uris.mapNotNull { uri -> try { describe(uri) } catch (e: Exception) { null } }
            Store.put(applicationContext, Batch(id, System.currentTimeMillis(), items = items.toMutableList(), addTo = target,
                auto = fullAuto, playlists = playlists, instructions = note))
            if (!service) UploadWorker.start(applicationContext, id)
            runOnUiThread {
                openSwapp(this, episodePath(target.ifEmpty { id }))
                finish()
            }
        }
    }

    /**
     * A new video starts with its playlists (Tom, 2026-11-25): pick any (or none), then the files. The list comes
     * from ripley; the last pick is ticked again.
     */
    private fun choosePlaylists() {
        val prefs = getSharedPreferences("send", MODE_PRIVATE)
        thread {
            val names = (try { Ripley.playlists() } catch (e: Exception) { emptyList() })
                .ifEmpty { prefs.getString("playlistNames", "Lessons|The \$10K Month")!!.split("|").filter { it.isNotBlank() } }
            prefs.edit().putString("playlistNames", names.joinToString("|")).apply()
            val last = prefs.getString("playlists", "")!!.split("|").filter { it.isNotBlank() }.toSet()
            val ticked = BooleanArray(names.size) { names[it] in last }
            runOnUiThread {
                AlertDialog.Builder(this)
                    .setTitle("Which playlists?")
                    .setMultiChoiceItems(names.toTypedArray(), ticked) { _, which, on -> ticked[which] = on }
                    .setPositiveButton("Choose videos") { _, _ ->
                        nextPlaylists = names.filterIndexed { i, _ -> ticked[i] }
                        prefs.edit().putString("playlists", nextPlaylists.joinToString("|")).apply()
                        addTarget = ""
                        openPicker()
                    }
                    .setNegativeButton("Cancel") { _, _ -> finish() }
                    .setOnCancelListener { finish() }
                    .show()
            }
        }
    }

    /** Name, size, video length and recorded date of one picked file. */
    private fun describe(uri: Uri): Item? {
        // Keep read access after the picker closes, so a long upload can carry on.
        try { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (e: SecurityException) {}
        var modified = 0L
        val base = contentResolver.query(uri, null, null, null, null)?.use { c ->
            if (!c.moveToFirst()) return@use null
            val name = c.getString(c.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME)) ?: "file"
            val size = c.getLong(c.getColumnIndexOrThrow(OpenableColumns.SIZE))
            val m = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
            if (m >= 0) modified = c.getLong(m)
            name to size
        } ?: return null
        var duration = -1L
        var taken = 0L
        val type = contentResolver.getType(uri) ?: ""
        if (type.startsWith("video/")) {
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(this, uri)
                duration = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: -1
                taken = recorded(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DATE))
            } catch (e: Exception) {
            } finally {
                retriever.release()
            }
        }
        return Item(uri.toString(), base.first, base.second, duration = duration, taken = if (taken > 0) taken else modified)
    }

    /** The video's own "recorded" stamp, e.g. 20261115T192514.000Z. */
    private fun recorded(stamp: String?): Long {
        if (stamp.isNullOrBlank()) return 0
        for (pattern in listOf("yyyyMMdd'T'HHmmss.SSS'Z'", "yyyyMMdd'T'HHmmss'Z'")) {
            try {
                val format = java.text.SimpleDateFormat(pattern, java.util.Locale.US)
                format.timeZone = java.util.TimeZone.getTimeZone("UTC")
                val time = format.parse(stamp)?.time ?: 0
                // Some phones write 1904 or 1970 when they have no date.
                if (time > 946684800000L) return time
            } catch (e: Exception) {}
        }
        return 0
    }

    companion object {
        const val SWAPP = "https://app.bookkeepingconroe.com"

        /** SWapp's page for one video (the same path as episodeHref in SWapp). */
        fun episodePath(batch: String) = "/showrunner/editor/" + Uri.encode(batch)

        /** SWapp full screen on [path]. */
        fun swappIntent(context: Context, path: String): Intent =
            Intent(Intent.ACTION_VIEW, Uri.parse(SWAPP + path)).setClass(context, LauncherActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        fun openSwapp(context: Context, path: String) = context.startActivity(swappIntent(context, path))
    }
}

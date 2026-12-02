package com.southwestdigital.send

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.media.MediaMetadataRetriever
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.text.format.DateUtils
import android.text.format.Formatter
import android.widget.ProgressBar
import android.view.Gravity
import android.view.View
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import com.google.androidbrowserhelper.trusted.LauncherActivity
import kotlin.concurrent.thread
import org.json.JSONObject

/** One big button to pick, and a list of what is still on its way to ripley. */
class MainActivity : Activity() {
    private val pick = 1
    private val ui = Handler(Looper.getMainLooper())
    private lateinit var list: LinearLayout
    private lateinit var instructionsBox: EditText
    // What ripley reports for each sent video (steps, render bars, YouTube link), by batch id.
    @Volatile private var episodes: Map<String, JSONObject> = emptyMap()
    private var polls = 0
    // Add more clips (Tom, 2026-11-25): the batch whose video the next pick joins; empty for a new video.
    private var addTarget = ""
    // Finish tapped: the batch ids, so the card says what happens next until ripley reports it.
    private val finishing = mutableSetOf<String>()
    // The playlists picked for the next new video (Tom, 2026-11-25: chosen when the video is created).
    private var nextPlaylists: List<String> = emptyList()
    private val tick = object : Runnable {
        override fun run() {
            render()
            if (polls++ % 4 == 0) thread { refreshEpisodes() }
            ui.postDelayed(this, 1000)
        }
    }

    private val ink = Color.parseColor("#0F172A")
    private val muted = Color.parseColor("#64748B")
    private val bad = Color.parseColor("#BE123C")
    private val good = Color.parseColor("#15803D")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val dp = resources.displayMetrics.density
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((20 * dp).toInt(), (16 * dp).toInt(), (20 * dp).toInt(), (24 * dp).toInt())
            setBackgroundColor(Color.parseColor("#F8FAFC"))
        }
        val choose = Button(this).apply {
            text = "+  Choose videos and pictures"
            textSize = 17f
            isAllCaps = false
            setTextColor(Color.WHITE)
            // A full-width button with a plus (Tom, 2026-11-15).
            background = GradientDrawable().apply { setColor(ink); cornerRadius = 999f }
            setPadding((24 * dp).toInt(), (14 * dp).toInt(), (24 * dp).toInt(), (14 * dp).toInt())
            layoutParams = LinearLayout.LayoutParams(-1, -2)
            setOnClickListener { choosePlaylists() }
        }
        root.addView(choose)
        // Full auto (Tom, 2026-11-25): off, ripley preps the talking head and waits for more clips or Finish.
        val prefs = getSharedPreferences("send", MODE_PRIVATE)
        val autoNote = text("", muted, 14f)
        fun describeAuto(on: Boolean) {
            autoNote.text = if (on) "Builds and publishes on its own once everything arrives."
            else "Starts on the talking head, then waits: add more clips, then tap Finish."
        }
        root.addView(Switch(this).apply {
            text = "Full auto"
            textSize = 16f
            setTextColor(ink)
            isChecked = prefs.getBoolean("fullAuto", false)
            setPadding(0, (14 * dp).toInt(), 0, 0)
            setOnCheckedChangeListener { _, on -> prefs.edit().putBoolean("fullAuto", on).apply(); describeAuto(on) }
        })
        describeAuto(prefs.getBoolean("fullAuto", false))
        root.addView(autoNote)
        root.addView(Switch(this).apply {
            text = "Wi-Fi only"
            textSize = 16f
            setTextColor(ink)
            isChecked = UploadWorker.wifiOnly(this@MainActivity)
            setPadding(0, (14 * dp).toInt(), 0, 0)
            setOnCheckedChangeListener { _, on -> thread { UploadWorker.setWifiOnly(this@MainActivity, on) } }
        })
        root.addView(text("Instructions for this video", ink, 16f).apply {
            setPadding(0, (16 * dp).toInt(), 0, (4 * dp).toInt())
            setTypeface(typeface, Typeface.BOLD)
        })
        instructionsBox = EditText(this).apply {
            hint = "Anything to focus on, extra footage on ripley, a YouTube video to include."
            minLines = 3
            maxLines = 8
            gravity = Gravity.TOP
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            setText(prefs.getString("instructions", ""))
            setPadding((12 * dp).toInt(), (10 * dp).toInt(), (12 * dp).toInt(), (10 * dp).toInt())
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                setStroke((1 * dp).toInt(), Color.parseColor("#E2E8F0"))
                cornerRadius = 16f
            }
            layoutParams = LinearLayout.LayoutParams(-1, -2)
        }
        root.addView(instructionsBox)
        root.addView(text("Pick everything you have now. You can leave the app; it keeps sending.", muted, 15f).apply {
            setPadding(0, (12 * dp).toInt(), 0, (8 * dp).toInt())
        })
        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(list)
        // A SWapp header, so the rest of SWapp is one tap away (Tom, 2026-11-15).
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#F8FAFC"))
        }
        page.addView(header(dp))
        page.addView(ScrollView(this).apply { addView(root) }, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(page)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 2)
        if (BuildConfig.RIPLEY_URL.isEmpty()) choose.isEnabled = false
        ResumeWorker.schedule(this)
        handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    /** Navy bar like SWapp's: back to SWapp on the left, what this screen is in the middle. */
    private fun header(dp: Float): View {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(ink)
            setPadding((8 * dp).toInt(), (36 * dp).toInt(), (16 * dp).toInt(), (10 * dp).toInt())
        }
        bar.addView(Button(this).apply {
            text = "‹  SWapp"
            textSize = 17f
            isAllCaps = false
            setTextColor(Color.WHITE)
            background = null
            setOnClickListener { backToSwapp() }
        })
        bar.addView(TextView(this).apply {
            text = "New video"
            textSize = 17f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            gravity = Gravity.END
        }, LinearLayout.LayoutParams(0, -2, 1f))
        return bar
    }

    /** Into SWapp on its YouTube page, where Create new video and the channel numbers are. */
    private fun backToSwapp() {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://app.bookkeepingconroe.com/youtube"))
            .setClass(this, LauncherActivity::class.java))
        finish()
    }

    /**
     * SWapp's My phone button opens swappsend://pick: go straight to the picker. A video's Add clips opens
     * swappsend://add?batch=<id>: the picker, and the files join that video (Tom, 2026-12-02).
     */
    private fun handle(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "swappsend") return
        intent.data = null
        val target = data.getQueryParameter("batch").orEmpty()
        if (data.host == "add" && Regex("^[A-Za-z0-9-]{1,40}$").matches(target)) {
            addTarget = target
            openPicker()
        } else {
            choosePlaylists()
        }
    }

    override fun onResume() {
        super.onResume()
        ui.post(tick)
        thread { ResumeWorker.resumeAll(this); fillMissingDetails() }
    }

    /** Files picked before the app read lengths and dates get them now. */
    private fun fillMissingDetails() {
        for (b in Store.all(this)) for (item in b.items) {
            if (item.duration >= 0 || item.taken > 0) continue
            val found = try { describe(Uri.parse(item.uri)) } catch (e: Exception) { null } ?: continue
            Store.update(this, b.id) { batch ->
                batch.items.firstOrNull { it.uri == item.uri }?.let { it.duration = found.duration; it.taken = found.taken }
            }
        }
    }

    private fun refreshEpisodes() {
        try {
            val videos = Ripley.videos()
            episodes = (0 until videos.length()).map { videos.getJSONObject(it) }.associateBy { it.optString("batch") }
        } catch (e: Exception) {
            // Out of reach for a moment; keep showing the last report.
        }
    }

    override fun onPause() {
        super.onPause()
        ui.removeCallbacks(tick)
    }

    private fun openPicker() {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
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
        if (requestCode != pick || resultCode != RESULT_OK || data == null) return
        val uris = mutableListOf<Uri>()
        data.clipData?.let { clip -> for (n in 0 until clip.itemCount) uris.add(clip.getItemAt(n).uri) }
        if (uris.isEmpty()) data.data?.let { uris.add(it) }
        if (uris.isEmpty()) return
        val instructions = if (target.isEmpty()) instructionsBox.text.toString().trim().take(4000) else ""
        // Reading each video's length and date takes a moment; keep it off the screen's thread.
        thread {
            val items = uris.mapNotNull { uri -> describe(uri) }
            val id = java.lang.Long.toString(System.currentTimeMillis(), 36) + "-" + java.util.UUID.randomUUID().toString().take(6)
            val prefs = getSharedPreferences("send", MODE_PRIVATE)
            val fullAuto = prefs.getBoolean("fullAuto", false)
            val playlists = if (target.isEmpty()) nextPlaylists else emptyList()
            prefs.edit().putString("instructions", instructions).apply()
            Store.put(this, Batch(id, System.currentTimeMillis(), items = items.toMutableList(), addTo = target,
                auto = fullAuto, playlists = playlists, instructions = instructions))
            UploadWorker.start(this, id)
            runOnUiThread { render() }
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

    private fun render() {
        list.removeAllViews()
        val dp = resources.displayMetrics.density
        for (b in Store.all(this).filter { inFlight(it) }) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding((14 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (12 * dp).toInt())
                background = GradientDrawable().apply { setColor(Color.WHITE); cornerRadius = 12 * dp; setStroke(1, Color.parseColor("#E2E8F0")) }
                layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = (10 * dp).toInt() }
            }
            val done = b.items.count { it.state == "arrived" || it.state == "reused" }
            val total = b.items.sumOf { it.size }.coerceAtLeast(1)
            val pct = (100 * b.items.sumOf { it.sent } / total).toInt()
            val head = when {
                b.state != "sent" && UploadWorker.waitingForWifi(this) -> "Waiting for Wi-Fi — $done of ${b.items.size} arrived"
                else -> when (b.state) {
                "paused" -> "Paused — $done of ${b.items.size} arrived"
                "sent" -> "All ${b.items.size} arrived"
                "failed" -> "$done of ${b.items.size} arrived"
                else -> "Sending — $done of ${b.items.size} arrived"
                }
            }
            card.addView(text(head, if (b.state == "failed") bad else ink, 17f, bold = true))
            if (b.addTo.isNotEmpty()) {
                val into = episodes[b.addTo]?.optString("project")?.takeIf { it.isNotEmpty() } ?: "the video you picked"
                card.addView(text("More clips for $into", muted, 14f))
            } else if (b.playlists.isNotEmpty()) {
                card.addView(text("Playlists: " + b.playlists.joinToString(", "), muted, 14f))
            }
            val published = episodes[b.id]?.optString("url")?.startsWith("https://") == true
            if (b.message.isNotEmpty() && !published) card.addView(text(b.message, if (b.state == "failed") bad else muted, 14f))
            if (b.state != "sent") {
                // The whole video first, then the connection it is going over, then each file.
                val overall = if (b.state == "paused") "paused" else batchLeft(b)
                card.addView(barRow(pct, "$pct%  ·  $overall", ink, dp))
                card.addView(text(connection(b), muted, 13f).apply { setPadding(0, (4 * dp).toInt(), 0, 0) })
            }
            if (b.state == "sent") episodes[b.id]?.let { card.addView(episodeRows(it, dp)) }
            if (b.state == "sent" && b.addTo.isEmpty()) episodes[b.id]?.let { goAhead(card, b, it, dp) }
            for (item in b.items) card.addView(fileRows(item, b.state, dp))
            if (b.state != "sent") {
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(0, (8 * dp).toInt(), 0, 0) }
                // No Pause or Resume: unfinished sends start again by themselves (Tom, 2026-11-30).
                row.addView(button("Cancel") {
                    AlertDialog.Builder(this).setMessage("Stop sending this video? What arrived so far is thrown away.")
                        .setPositiveButton("Stop sending") { _, _ -> control("cancel", b.id) }
                        .setNegativeButton("Keep sending", null).show()
                })
                card.addView(row)
            } else {
                card.addView(button("Remove from list") { Store.remove(this, b.id); render() }.apply {
                    layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = (8 * dp).toInt() }
                })
            }
            list.addView(card)
        }
    }

    /**
     * While ripley waits for Tom (Full auto off): Add more clips and Finish (Tom, 2026-11-25). Finish asks one
     * question first, anything to change, and sends the answer to Johnny with the go-ahead.
     */
    private fun goAhead(card: LinearLayout, b: Batch, episode: JSONObject, dp: Float) {
        val steps = episode.optJSONArray("steps") ?: return
        val waiting = (0 until steps.length()).map { steps.getJSONObject(it) }
            .any { it.optString("state") == "now" && it.optString("label").startsWith("Waiting for you") }
        if (!waiting) {
            finishing.remove(b.id)
            return
        }
        if (b.id in finishing) {
            card.addView(text("Finishing. ripley starts building within a minute.", good, 14f, bold = true).apply {
                setPadding(0, (8 * dp).toInt(), 0, 0)
            })
            return
        }
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(0, (10 * dp).toInt(), 0, 0) }
        row.addView(button("+ Add more clips") { addTarget = b.id; openPicker() })
        row.addView(button("Finish") { askFinish(b.id) })
        card.addView(row)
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
                    .setNegativeButton("Cancel", null)
                    .show()
            }
        }
    }

    private fun askFinish(batch: String) {
        val note = EditText(this).apply { hint = "Anything to change? (optional)"; minLines = 2 }
        AlertDialog.Builder(this)
            .setTitle("Build this video?")
            .setMessage("Johnny places the b-roll, renders and uploads it. Anything to change before it starts?")
            .setView(note)
            .setPositiveButton("Finish") { _, _ ->
                finishing.add(batch)
                render()
                val words = note.text.toString().trim()
                thread {
                    try {
                        Ripley.finish(batch, words)
                    } catch (e: Exception) {
                        runOnUiThread {
                            finishing.remove(batch)
                            AlertDialog.Builder(this).setMessage("ripley did not get Finish: " + (e.message ?: "no answer")).setPositiveButton("OK", null).show()
                            render()
                        }
                    }
                }
            }
            .setNegativeButton("Not yet", null)
            .show()
    }

    /**
     * Only the video being made right now (Tom, 2026-11-15: "I'm trying to create a new video").
     * Still sending (at any age), or arrived and ripley still making it.
     * Finished and published videos, and arrived ones older than a day, are not shown.
     */
    private fun inFlight(b: Batch): Boolean {
        if (b.state != "sent") return true
        if (System.currentTimeMillis() - b.created > 24 * 3600 * 1000L) return false
        val episode = episodes[b.id] ?: return false
        return !episode.optString("url").startsWith("https://")
    }

    /** What ripley is doing with the video: every autopilot step, the render bars, then the YouTube link. */
    private fun episodeRows(v: JSONObject, dp: Float): View {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, (8 * dp).toInt(), 0, (4 * dp).toInt()) }
        v.optString("project").takeIf { it.isNotEmpty() }?.let { box.addView(text(it, ink, 15f, bold = true)) }
        val url = v.optString("url")
        if (url.startsWith("https://")) {
            box.addView(text("Published on YouTube", good, 15f, bold = true))
            box.addView(button("Watch on YouTube") { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }.apply {
                layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = (6 * dp).toInt() }
            })
            return box
        }
        val steps = v.optJSONArray("steps")
        if (steps == null || steps.length() == 0) {
            box.addView(text(v.optString("stage", "Making the episode"), muted, 14f))
            return box
        }
        val render = v.optJSONObject("render")
        for (i in 0 until steps.length()) {
            val step = steps.getJSONObject(i)
            val (mark, color, bold) = when (step.optString("state")) {
                "done" -> Triple("✓", good, false)
                "now" -> Triple("●", ink, true)
                "stopped" -> Triple("✕", bad, true)
                else -> Triple("○", muted, false)
            }
            box.addView(text("$mark  " + step.optString("label"), if (mark == "✓") muted else color, 14f, bold = bold))
            if (step.optString("state") == "stopped" && step.optString("message").isNotEmpty()) {
                box.addView(text(step.optString("message"), bad, 13f))
            }
            if (step.optString("state") == "now" && render != null && render.has("total")) {
                if (render.has("piece")) {
                    val share = (100 * render.optDouble("pieceShare")).toInt()
                    box.addView(barRow(share, "Piece ${render.optInt("piece")} of ${render.optInt("pieces")}  ·  $share%", ink, dp))
                }
                val total = (100 * render.optDouble("total")).toInt()
                val left = if (render.has("minutesLeft")) "  ·  about ${render.optInt("minutesLeft")} min left" else ""
                box.addView(barRow(total, "Whole video  ·  $total%$left", ink, dp))
            }
        }
        return box
    }

    /** Three rows per file: its name; size, length and recorded date; a bar with percent and time left. */
    private fun fileRows(item: Item, batchState: String, dp: Float): View {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, (10 * dp).toInt(), 0, 0)
        }
        box.addView(text(item.name, ink, 15f, bold = true))
        val meta = mutableListOf(Formatter.formatShortFileSize(this, item.size))
        if (item.duration >= 0) meta.add(DateUtils.formatElapsedTime(item.duration / 1000))
        if (item.taken > 0) meta.add(DateUtils.formatDateTime(this, item.taken,
            DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_TIME or DateUtils.FORMAT_ABBREV_MONTH))
        box.addView(text(meta.joinToString("  ·  "), muted, 13f))
        val pct = (100 * item.sent / item.size.coerceAtLeast(1)).toInt().coerceIn(0, 100)
        val (label, color) = when (item.state) {
            "arrived" -> "100%  ·  arrived" to good
            "reused" -> "already on ripley" to good
            "failed" -> ("not sent: " + item.error) to bad
            "sending" -> "$pct%  ·  " + (if (batchState == "paused") "paused" else left(item)) to ink
            else -> (if (pct > 0) "$pct%  ·  waiting" else "waiting") to muted
        }
        box.addView(barRow(if (item.state == "arrived" || item.state == "reused") 100 else pct, label, color, dp))
        return box
    }

    /** A progress bar with its words (percent, time left) beside it. */
    private fun barRow(pct: Int, label: String, color: Int, dp: Float): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, (4 * dp).toInt(), 0, 0)
        }
        row.addView(ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = pct
            layoutParams = LinearLayout.LayoutParams(0, (8 * dp).toInt(), 1f)
        })
        row.addView(text(label, color, 13f).apply { setPadding((10 * dp).toInt(), 0, 0, 0) })
        return row
    }

    /** Time left for the whole video at the current speed. */
    private fun batchLeft(b: Batch): String {
        val rate = b.items.firstOrNull { it.state == "sending" }?.rate ?: b.items.maxOfOrNull { it.rate } ?: 0.0
        if (rate <= 0) return "working out time left"
        val remaining = b.items.filter { it.state != "arrived" && it.state != "reused" }.sumOf { it.size - it.sent }
        return duration((remaining / rate).toLong())
    }

    /** Wi-Fi or mobile data, through Tailscale or not, and how fast it is sending right now. */
    private fun connection(b: Batch): String {
        val manager = getSystemService(ConnectivityManager::class.java)
        val caps = manager.getNetworkCapabilities(manager.activeNetwork)
        val parts = mutableListOf<String>()
        when {
            caps == null -> parts.add("No connection")
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> parts.add("Wi-Fi")
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> parts.add("Mobile data")
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> parts.add("Wired")
            else -> parts.add("Connected")
        }
        // Tailscale shows up as a VPN; without it ripley cannot be reached.
        if (caps != null) parts.add(if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) "Tailscale on" else "Tailscale off?")
        val rate = b.items.firstOrNull { it.state == "sending" }?.rate ?: 0.0
        if (rate > 0 && b.state == "sending") {
            parts.add(Formatter.formatShortFileSize(this, rate.toLong()) + "/s (" + "%.0f".format(rate * 8 / 1_000_000) + " Mbps)")
        }
        return parts.joinToString("  ·  ")
    }

    /** Time left for this file at its recent speed. */
    private fun left(item: Item): String {
        if (item.rate <= 0) return "working out time left"
        return duration(((item.size - item.sent) / item.rate).toLong())
    }

    private fun duration(seconds: Long): String {
        return when {
            seconds < 60 -> "under a minute left"
            seconds < 3600 -> "about ${(seconds + 30) / 60} min left"
            else -> "about ${seconds / 3600} h ${(seconds % 3600) / 60} min left"
        }
    }

    private fun control(action: String, batch: String) {
        thread { ControlReceiver.act(this, action, batch); runOnUiThread { render() } }
    }

    private fun text(value: String, color: Int, size: Float, bold: Boolean = false) = TextView(this).apply {
        text = value
        setTextColor(color)
        textSize = size
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun button(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        gravity = Gravity.CENTER
        setOnClickListener { onClick() }
        layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = 8 }
        visibility = View.VISIBLE
    }
}

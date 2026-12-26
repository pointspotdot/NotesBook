// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import os.notesbook.health.log.PcAlert
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/**
 * The home screen widget (4×1, 4×2 or taller, by its height):the last sync as the app's pill, with Open Home and sync buttons; whether the phone's
 * data is on the PC; and what needs attention on the PC (the app's "From the PC" card). Its colours are resources
 * (values and values-night, from Palette.kt), so it's light or dark as the phone is, even between updates.
 */
class SyncWidget : AppWidgetProvider() {

    // NotesBook.json is read from the vault: off the main thread.
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = inBackground { Widget.update(context) }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        inBackground { Widget.update(context) }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            Widget.ACTION_SYNC -> inBackground { Widget.syncInBackground(context) }
            // After an update of the app the launcher shows the widget's initial layout until it's drawn again.
            Intent.ACTION_MY_PACKAGE_REPLACED -> inBackground { Widget.update(context) }
        }
    }

    private fun inBackground(work: () -> Unit) {
        val pending = goAsync()
        Thread { try { work() } finally { pending.finish() } }.start()
    }
}

object Widget {
    const val ACTION_SYNC = "os.notesbook.health.WIDGET_SYNC"
    private const val WORK_NAME = "widget-sync"

    /** From this height (dp) up, the medium layout (one of the PC's items); below it, the single line (4×1). */
    private const val MEDIUM_HEIGHT = 90f

    /** From this height (dp) up, the full layout (three of the PC's items). */
    private const val FULL_HEIGHT = 160f

    /** The rows for the PC's items: at most this many show. */
    private val ITEM_ROWS = listOf(
        Triple(R.id.widget_item1, R.id.widget_item1_dot, R.id.widget_item1_text),
        Triple(R.id.widget_item2, R.id.widget_item2_dot, R.id.widget_item2_text),
        Triple(R.id.widget_item3, R.id.widget_item3_dot, R.id.widget_item3_text),
    )

    /** The two-row layout's "+2" on each of its item rows. */
    private val MEDIUM_MORE = listOf(R.id.widget_item1_more, R.id.widget_item2_more)

    /** The tall layout's card backgrounds, whose opacity the widget's settings set. */
    private val CARD_BACKGROUNDS = listOf(R.id.widget_card0_bg, R.id.widget_card1_bg, R.id.widget_card2_bg, R.id.widget_card3_bg, R.id.widget_card4_bg)

    /** Redraws every NotesBook widget from what the last sync recorded. Never fails: the widget is a convenience. */
    fun update(context: Context) {
        try {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, SyncWidget::class.java))
            if (ids.isEmpty()) return
            val prefs = Prefs(context)
            val now = Instant.now()
            val zone = ZoneId.systemDefault()
            val full = views(context, prefs, now, zone, R.layout.widget)
            val medium = views(context, prefs, now, zone, R.layout.widget_medium)
            val small = views(context, prefs, now, zone, R.layout.widget_small)
            for (id in ids) {
                // Android 12 and later pick the layout that fits as the widget is resized; older ones are told its size.
                val v = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    RemoteViews(mapOf(SizeF(100f, 40f) to small, SizeF(100f, MEDIUM_HEIGHT) to medium, SizeF(100f, FULL_HEIGHT) to full))
                } else {
                    val height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
                    when {
                        height in 1 until MEDIUM_HEIGHT.toInt() -> small
                        height in 1 until FULL_HEIGHT.toInt() -> medium
                        else -> full
                    }
                }
                manager.updateAppWidget(id, v)
            }
        } catch (e: Exception) {
            // Nothing to do: the app shows the same.
        }
    }

    /** Whether a NotesBook widget is on the home screen: its status line then stands in for the sync notifications. */
    fun placed(context: Context): Boolean = runCatching {
        AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, SyncWidget::class.java)).isNotEmpty()
    }.getOrDefault(false)

    /** From the sync button, when Health Connect lets the app read in the background: a sync without opening it. */
    fun syncInBackground(context: Context) {
        Prefs(context).widgetSyncAt = Instant.now().toString()
        update(context)
        WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<SyncWorker>().build())
    }

    private fun views(context: Context, prefs: Prefs, now: Instant, zone: ZoneId, layout: Int): RemoteViews {
        val v = RemoteViews(context.packageName, layout)
        val compact = layout == R.layout.widget_small
        val medium = layout == R.layout.widget_medium
        val full = !compact && !medium
        // Lines are marked with a colour bar, as the calendar widget marks its events.
        val mark = ::bar
        val lastRun = prefs.lastRun?.let { runCatching { Instant.parse(it) }.getOrNull() }
        val level = ScreenText.level(prefs.lastResult, lastRun, now)
        val syncing = WidgetText.syncing(prefs.widgetSyncAt?.let { runCatching { Instant.parse(it) }.getOrNull() }, lastRun, now)

        // Whether the phone's data is on the PC, and what to do when it isn't.
        val vault = prefs.vaultUri?.let { runCatching { VaultWriter(context, it) }.getOrNull() }
        val received = vault?.let { runCatching { it.receivedSync() }.getOrNull() }
        val path = WidgetText.path(received, lastRun, unsentSince(prefs, received, lastRun), now, compact)
        // What needs attention on the PC: each line opens its note, as in the app.
        val items = WidgetText.items(vault?.let { runCatching { it.attention() }.getOrNull() }.orEmpty())
        // Only when there's something to do, or (but in the single line) to say that all is well: when green the pill
        // says it already. The single line then shows the app's name there, instead of an empty space.
        val showPath = WidgetText.showsPath(path, if (compact) 1 else items.size)
        // The single line with nothing to do: no pill and no status, only the app's name and a green bar after it.
        val allGood = compact && WidgetText.allGood(level, syncing, path)

        // One pill per level, each with its colours as resources; only the current one shows.
        val pills = mapOf(SyncLevel.OK to R.id.widget_pill_ok, SyncLevel.WARNING to R.id.widget_pill_warn, SyncLevel.ERROR to R.id.widget_pill_err)
        for ((l, id) in pills) {
            v.setViewVisibility(id, if (l == level && !syncing && !allGood) View.VISIBLE else View.GONE)
            if (l == level) v.setTextViewText(id, prefs.say(ScreenText.pillText(level, lastRun)))
        }
        v.setTextViewText(R.id.widget_pill_syncing, prefs.say("syncing"))
        v.setViewVisibility(R.id.widget_pill_syncing, if (syncing) View.VISIBLE else View.GONE)

        v.setImageViewResource(R.id.widget_path_dot, mark(if (allGood) "green" else path.colour))
        if (compact) {
            // Only something to do (amber) is said in words; otherwise the app's name, with the green bar when all is well.
            val todo = WidgetText.compactTodo(path)
            v.setViewVisibility(R.id.widget_name, if (todo) View.GONE else View.VISIBLE)
            v.setViewVisibility(R.id.widget_ok_bar, if (allGood) View.VISIBLE else View.GONE)
            v.setImageViewResource(R.id.widget_ok_bar, mark("green"))
            v.setContentDescription(R.id.widget_ok_bar, prefs.say("synced, nothing to do"))
            v.setViewVisibility(R.id.widget_path_dot, if (todo) View.VISIBLE else View.GONE)
            v.setTextViewText(R.id.widget_path_text, if (todo) prefs.say(path.text) else "")
        } else {
            v.setTextViewText(R.id.widget_path_text, prefs.say(if (path.colour == "green") WidgetText.ALL_GOOD else path.text))
            v.setViewVisibility(R.id.widget_path_row, if (showPath) View.VISIBLE else View.GONE)
        }
        if (compact) {
            // How many, with the most urgent's colour; the line opens the app, which lists them.
            v.setViewVisibility(R.id.widget_items, if (items.isEmpty()) View.GONE else View.VISIBLE)
            if (items.isNotEmpty()) {
                v.setImageViewResource(R.id.widget_items_dot, bar(WidgetText.mostUrgent(items)))
                v.setTextViewText(R.id.widget_items_text, items.size.toString())
                v.setContentDescription(R.id.widget_items, prefs.say(WidgetText.itemsCount(items.size)))
            }
        }
        if (medium) {
            // The most urgent items, one under the status line or two without it, the last with how many more ("+2"):
            // a line opens its note, or the app when there are more.
            val rows = if (showPath) 1 else 2
            for (i in 0 until 2) {
                val (rowId, dotId, textId) = ITEM_ROWS[i]
                val moreId = MEDIUM_MORE[i]
                val item = if (i < rows) items.getOrNull(i) else null
                v.setViewVisibility(rowId, if (item == null) View.GONE else View.VISIBLE)
                if (item == null) continue
                val more = if (i == rows - 1) items.size - rows else 0
                v.setImageViewResource(dotId, mark(item.level))
                v.setTextViewText(textId, item.text)
                v.setViewVisibility(moreId, if (more > 0) View.VISIBLE else View.GONE)
                v.setTextViewText(moreId, "+$more")
                v.setOnClickPendingIntent(rowId, itemTap(context, prefs, item, i, more > 0))
            }
        }
        for ((i, row) in ITEM_ROWS.withIndex()) {
            if (compact || medium) break
            val (rowId, dotId, textId) = row
            val item = items.getOrNull(i)
            v.setViewVisibility(rowId, if (item == null) View.GONE else View.VISIBLE)
            if (item == null) continue
            val more = i == ITEM_ROWS.size - 1 && items.size > ITEM_ROWS.size
            v.setImageViewResource(dotId, mark(if (more) "grey" else item.level))
            val line = WidgetText.itemText(item, i, items.size, ITEM_ROWS.size)
            v.setTextViewText(textId, if (more) prefs.say(line) else line)
            // With a single item the cards have the room for two lines, so a long one isn't cut short.
            v.setInt(textId, "setMaxLines", if (items.size <= 1) 2 else 1)
            v.setOnClickPendingIntent(rowId, itemTap(context, prefs, item, i, more))
        }
        if (full) {
            v.setTextViewText(R.id.widget_nothing_text, prefs.say("Nothing needs attention on the PC."))
            // "Nothing needs attention" under a status line with something to do; when all is well, the line says so.
            v.setViewVisibility(R.id.widget_nothing, if (items.isEmpty() && path.colour != "green") View.VISIBLE else View.GONE)
            v.setInt(R.id.widget_path_text, "setMaxLines", if (items.size <= 1) 2 else 1)
            for (card in CARD_BACKGROUNDS) v.setInt(card, "setImageAlpha", WidgetText.alpha(prefs.widgetCardOpacity))
        }
        v.setInt(R.id.widget_bg, "setImageAlpha", WidgetText.alpha(prefs.widgetBackgroundOpacity))

        v.setOnClickPendingIntent(android.R.id.background, openApp(context, 1))
        v.setOnClickPendingIntent(R.id.widget_sync, syncTap(context, prefs.backgroundSync))
        v.setOnClickPendingIntent(R.id.widget_open, openHome(context, prefs))
        v.setOnClickPendingIntent(R.id.widget_capture, capture(context))
        v.setContentDescription(R.id.widget_sync, prefs.say(if (prefs.backgroundSync) "Sync now" else "Open the app and sync"))
        v.setContentDescription(R.id.widget_open, prefs.say("Open Home in Obsidian"))
        v.setContentDescription(R.id.widget_capture, prefs.say("New note in the inbox"))
        return v
    }

    /**
     * Since when the phone has a sync the PC doesn't: the first sync the widget saw the PC without, kept until the PC has
     * the latest. The widget is redrawn after each sync, so that's close to the first one that didn't get through.
     */
    fun unsentSince(prefs: Prefs, received: Instant?, lastRun: Instant?): Instant? {
        if (lastRun == null || (received != null && received >= lastRun)) {
            prefs.widgetUnsentSince = null
            return null
        }
        val since = prefs.widgetUnsentSince?.let { runCatching { Instant.parse(it) }.getOrNull() }
        if (since != null && (received == null || since > received)) return since
        prefs.widgetUnsentSince = lastRun.toString()
        return lastRun
    }

    private fun bar(colour: String) = when (colour) {
        "green" -> R.drawable.widget_bar_ok
        "red" -> R.drawable.widget_bar_err
        "blue" -> R.drawable.widget_bar_info
        "grey" -> R.drawable.widget_bar_muted
        else -> R.drawable.widget_bar_warn
    }

    /** Quick capture: the small window for a new inbox note (ShareActivity). */
    private fun capture(context: Context): PendingIntent = PendingIntent.getActivity(
        context, 4,
        Intent(context, ShareActivity::class.java).setAction(ShareActivity.ACTION_CAPTURE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /** The app, which syncs as it opens. */
    private fun openApp(context: Context, request: Int): PendingIntent = PendingIntent.getActivity(
        context, request,
        Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /**
     * With background reading: a sync right there. Without it, Health Connect only lets the app read while it's open,
     * so the button opens the app, which syncs as it opens.
     */
    private fun syncTap(context: Context, background: Boolean): PendingIntent =
        if (background) {
            PendingIntent.getBroadcast(context, 0, Intent(context, SyncWidget::class.java).setAction(ACTION_SYNC), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        } else {
            openApp(context, 2)
        }

    /**
     * Open Home, as the app's button: Obsidian at the Home note, also running the vault sync's command when the phone's
     * Obsidian has Advanced URI (so the app's files go to the PC).
     */
    private fun openHome(context: Context, prefs: Prefs): PendingIntent = PendingIntent.getActivity(
        context, 3,
        Intent(Intent.ACTION_VIEW, Uri.parse(Reminder.obsidianLink(context, prefs).link)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /** An item's line opens its note in Obsidian; the last line, when there are more, opens the app with the whole list. */
    private fun itemTap(context: Context, prefs: Prefs, item: PcAlert, index: Int, more: Boolean): PendingIntent {
        val link = if (more) null else PcAlerts.link(context, prefs, item)
        if (link == null) return openApp(context, 10 + index)
        return PendingIntent.getActivity(
            context, 10 + index,
            Intent(Intent.ACTION_VIEW, Uri.parse(link)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}

/** The widget's texts and states, apart from the views so they can be tested. */
object WidgetText {
    /** How long a tap's "syncing" shows at most, should the sync never come back. */
    val SYNC_TIMEOUT: Duration = Duration.ofMinutes(2)

    /** Whether a tap's sync is still on: asked for after the last sync, and not too long ago. */
    fun syncing(requestedAt: Instant?, lastRun: Instant?, now: Instant): Boolean =
        requestedAt != null && (lastRun == null || requestedAt > lastRun) && Duration.between(requestedAt, now) < SYNC_TIMEOUT

    /** After this long, a sync the PC doesn't have isn't "on its way" any more: the vault sync needs a nudge. */
    val SEND_LATE: Duration = Duration.ofHours(1)

    /** The status line: its text and its dot's colour. */
    data class PathLine(val text: String, val colour: String)

    /**
     * The PC's items the status line says already, with what to do: the phone's files not reaching the PC, and the
     * phone not having synced for a while. With the widget on the home screen the phone doesn't notify for them either.
     */
    val STATUS_KINDS = setOf("phoneFiles", "phoneSync")

    /** In the two-row and tall layouts, the line when all is on the PC and nothing needs attention there. */
    const val ALL_GOOD = "All on the PC · nothing to do"

    /**
     * Whether the two-row and tall layouts show the status line: only when there's something to do (it isn't green),
     * or as the one line saying all is well when the PC has nothing either. When green, the pill says it already.
     */
    fun showsPath(path: PathLine, items: Int): Boolean = path.colour != "green" || items == 0

    /**
     * Whether the phone's data is on the PC, from the last of its syncs the PC has (NotesBook.json's receivedSync):
     * amber, with the sync button (⟳), when the phone itself hasn't synced for a day (ScreenText.STALE); green when the
     * PC has the latest; grey for the first hour after a sync the PC doesn't have (the vault sync carries it); then
     * amber, with what to do: Open Home (↗) reloads Obsidian, and the vault sync sends the files. The app's main screen
     * shows the same line, naming its buttons ([openHome] "Open Home", [syncNow] "Sync now") where the widget has icons.
     */
    fun path(
        received: Instant?, lastRun: Instant?, unsentSince: Instant?, now: Instant, compact: Boolean = false, openHome: String = "↗",
        syncNow: String = "⟳",
    ): PathLine = when {
        lastRun == null -> PathLine("Nothing synced yet", "grey")
        Duration.between(lastRun, now) > ScreenText.STALE ->
            PathLine(if (compact) "Not synced" else "Last synced ${ScreenText.relative(lastRun, now)} · tap $syncNow to sync", "amber")
        received != null && received >= lastRun -> PathLine(if (compact) "On the PC" else "Your data is on the PC", "green")
        Duration.between(unsentSince ?: lastRun, now) < SEND_LATE -> PathLine(if (compact) "On its way" else "On its way to the PC", "grey")
        else -> PathLine(if (compact) "Not on the PC" else "Not on the PC yet · tap $openHome to send it", "amber")
    }

    /** The PC's items the widget shows: all but those the status line already says, with what to do ([STATUS_KINDS]). */
    fun items(all: List<PcAlert>): List<PcAlert> = all.filter { it.kind !in STATUS_KINDS }

    /**
     * The single line with nothing to do: synced, and the data on the PC or on its way there (grey: the vault sync
     * carries it, nothing for you to do). It shows the app's name and a green bar, no pill and no status. Late, failed,
     * syncing, or amber (something to do) keep their pill and line.
     */
    fun allGood(level: SyncLevel, syncing: Boolean, path: PathLine): Boolean = level == SyncLevel.OK && !syncing && !compactTodo(path)

    /** Whether the single line says its status in words: only when there's something to do (amber). */
    fun compactTodo(path: PathLine): Boolean = path.colour == "amber"

    /** The single-line layout's count of the PC's items, read out for its number. */
    fun itemsCount(count: Int) = if (count == 1) "1 thing needs attention on the PC" else "$count things need attention on the PC"

    /** An opacity in percent as an image alpha (0–255). */
    fun alpha(percent: Int): Int = (percent.coerceIn(0, 100) * 255 + 50) / 100

    /** The most urgent item's colour: red, then amber, then blue. */
    fun mostUrgent(items: List<PcAlert>): String = listOf("red", "amber", "blue").firstOrNull { l -> items.any { it.level == l } } ?: "amber"

    /** An item's line; the last row, when there are more items than rows, says how many more (the app lists them). */
    fun itemText(item: PcAlert, index: Int, count: Int, rows: Int): String =
        if (index == rows - 1 && count > rows) "${count - rows + 1} more on the PC: open the app" else item.text
}

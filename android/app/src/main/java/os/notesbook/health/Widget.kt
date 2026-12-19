// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.ExistingWorkPolicy
import androidx.work.WorkManager
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The home screen widget: the last sync as the app's pill, steps today, and a tap to sync. Its colours are resources
 * (values and values-night, from Palette.kt), so it's light or dark as the phone is, even between updates.
 */
class SyncWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = Widget.update(context)

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == Widget.ACTION_SYNC) Widget.syncInBackground(context)
    }
}

object Widget {
    const val ACTION_SYNC = "os.notesbook.health.WIDGET_SYNC"
    private const val WORK_NAME = "widget-sync"

    /** Redraws every NotesBook widget from what the last sync recorded. Never fails: the widget is a convenience. */
    fun update(context: Context) {
        try {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, SyncWidget::class.java))
            if (ids.isEmpty()) return
            manager.updateAppWidget(ids, views(context, Prefs(context), Instant.now(), ZoneId.systemDefault()))
        } catch (e: Exception) {
            // Nothing to do: the app shows the same.
        }
    }

    /** From the widget's tap, when Health Connect lets the app read in the background: a sync without opening it. */
    fun syncInBackground(context: Context) {
        Prefs(context).widgetSyncAt = Instant.now().toString()
        update(context)
        WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<SyncWorker>().build())
    }

    private fun views(context: Context, prefs: Prefs, now: Instant, zone: ZoneId): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget)
        val lastRun = prefs.lastRun?.let { runCatching { Instant.parse(it) }.getOrNull() }
        val level = ScreenText.level(prefs.lastResult, lastRun, now)
        val syncing = WidgetText.syncing(prefs.widgetSyncAt?.let { runCatching { Instant.parse(it) }.getOrNull() }, lastRun, now)

        // One pill per level, each with its colours as resources; only the current one shows.
        val pills = mapOf(SyncLevel.OK to R.id.widget_pill_ok, SyncLevel.WARNING to R.id.widget_pill_warn, SyncLevel.ERROR to R.id.widget_pill_err)
        for ((l, id) in pills) {
            v.setViewVisibility(id, if (l == level && !syncing) View.VISIBLE else View.GONE)
            if (l == level) v.setTextViewText(id, ScreenText.pillText(level, lastRun))
        }
        v.setViewVisibility(R.id.widget_pill_syncing, if (syncing) View.VISIBLE else View.GONE)

        val steps = WidgetText.steps(prefs.stepsToday, LocalDate.now(zone))
        v.setViewVisibility(R.id.widget_steps, if (steps == null) View.GONE else View.VISIBLE)
        v.setViewVisibility(R.id.widget_steps_label, if (steps == null) View.GONE else View.VISIBLE)
        v.setTextViewText(R.id.widget_steps, steps ?: "")
        v.setTextViewText(R.id.widget_when, WidgetText.footer(lastRun, now, zone, syncing, prefs.backgroundSync))

        v.setOnClickPendingIntent(R.id.widget_root, tap(context, prefs.backgroundSync))
        return v
    }

    /**
     * With background reading: a sync right there. Without it, Health Connect only lets the app read while it's open,
     * so the tap opens the app, which syncs as it opens.
     */
    private fun tap(context: Context, background: Boolean): PendingIntent =
        if (background) {
            PendingIntent.getBroadcast(
                context, 0,
                Intent(context, SyncWidget::class.java).setAction(ACTION_SYNC),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        } else {
            PendingIntent.getActivity(
                context, 1,
                Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        }
}

/** The widget's texts, apart from the views so they can be tested. */
object WidgetText {
    /** How long a tap's "syncing" shows at most, should the sync never come back. */
    val SYNC_TIMEOUT: Duration = Duration.ofMinutes(2)

    /**
     * Steps today, from what the last sync stored ("2026-12-19:7421"): "7,421". "0" for a day without steps yet; null
     * when the habits don't use steps, or the last sync was on another day.
     */
    fun steps(stored: String?, today: LocalDate): String? {
        val (day, count) = stored?.split(':', limit = 2)?.takeIf { it.size == 2 } ?: return null
        if (day != today.toString()) return null
        return count.toLongOrNull()?.let { "%,d".format(java.util.Locale.ENGLISH, it) }
    }

    /** Whether a tap's sync is still on: asked for after the last sync, and not too long ago. */
    fun syncing(requestedAt: Instant?, lastRun: Instant?, now: Instant): Boolean =
        requestedAt != null && (lastRun == null || requestedAt > lastRun) && Duration.between(requestedAt, now) < SYNC_TIMEOUT

    /** The line at the bottom: when it last synced, and what a tap does. */
    fun footer(lastRun: Instant?, now: Instant, zone: ZoneId, syncing: Boolean, background: Boolean): String = when {
        syncing -> "Syncing…"
        else -> ScreenText.localTime(lastRun, now, zone) + " · " + if (background) "tap to sync" else "tap to open and sync"
    }
}

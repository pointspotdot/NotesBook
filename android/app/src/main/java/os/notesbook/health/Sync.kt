// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.net.Uri
import androidx.health.connect.client.HealthConnectClient
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import os.notesbook.health.log.mergeDataMonth
import os.notesbook.health.log.mergeMonth
import os.notesbook.health.log.renderStatus
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.concurrent.TimeUnit

/** Settings and last-run status, kept in the app's private preferences. */
class Prefs(context: Context) {
    private val p = context.getSharedPreferences("notesbook", Context.MODE_PRIVATE)

    var vaultUri: Uri?
        get() = p.getString("vaultUri", null)?.let(Uri::parse)
        set(v) = p.edit().putString("vaultUri", v?.toString()).apply()

    /** The notebook's language on the PC, as last read from the vault; null before that. */
    var language: String?
        get() = p.getString("language", null)
        set(v) = p.edit().putString("language", v).apply()

    /** The language the vault's notes are written in, as last read from it; null before that. */
    var written: String?
        get() = p.getString("written", null)
        set(v) = p.edit().putString("written", v).apply()

    /** The parts of Today that are folded: "agenda", "tasks". */
    var folded: Set<String>
        get() = p.getStringSet("folded", null)?.toSet().orEmpty()
        set(v) = p.edit().putStringSet("folded", v).apply()

    /** The pages shown as a list, one line for each thing, instead of cards: a section's folder, "home-now", "media". */
    var lists: Set<String>
        get() = p.getStringSet("lists", null)?.toSet().orEmpty()
        set(v) = p.edit().putStringSet("lists", v).apply()

    /** The note of the list the shopping last went to. */
    var shopping: String?
        get() = p.getString("shopping", null)
        set(v) = p.edit().putString("shopping", v).apply()

    private var filters: Set<String>
        get() = p.getStringSet("filters", null)?.toSet().orEmpty()
        set(v) = p.edit().putStringSet("filters", v).apply()

    /** What was chosen last to find a section's notes by, and their order. */
    fun chosenIn(folder: String): os.notesbook.health.log.Chosen {
        val its = filters.map { it.split('\t') }.filter { it.size == 3 && it[0] == folder }.associate { it[1] to it[2] }
        return os.notesbook.health.log.Chosen(its - "", its[""].orEmpty())
    }
    fun choose(folder: String, c: os.notesbook.health.log.Chosen) {
        filters = filters.filter { it.substringBefore('\t') != folder }.toSet() + (c.by + ("" to c.sort)).filterValues(String::isNotEmpty).map { (k, v) -> "$folder\t$k\t$v" }
    }

    /** The section last opened, which keeps its tab below Home and Today. */
    var lastSection: String?
        get() = p.getString("lastSection", null)
        set(v) = p.edit().putString("lastSection", v).apply()

    var lastRun: String?
        get() = p.getString("lastRun", null)
        set(v) = p.edit().putString("lastRun", v).apply()

    var lastResult: String?
        get() = p.getString("lastResult", null)
        set(v) = p.edit().putString("lastResult", v).apply()

    /** The optional reminder after a background sync that changed files (off by default). */
    var remindAfterBackground: Boolean
        get() = p.getBoolean("remindAfterBackground", false)
        set(v) = p.edit().putBoolean("remindAfterBackground", v).apply()

    /** The sync (ISO instant, whole seconds) the reminder on screen is about; null when there's none. */
    var reminderFor: String?
        get() = p.getString("reminderFor", null)
        set(v) = p.edit().putString("reminderFor", v).apply()

    /** Notifications for what the PC says needs attention (the phone's files, the review); on by default, once allowed. */
    var notifyPc: Boolean
        get() = p.getBoolean("notifyPc", true)
        set(v) = p.edit().putBoolean("notifyPc", v).apply()

    /** The ids of the PC's items already notified (see PcAlert.toNotify). */
    var pcNotified: Set<String>
        get() = p.getStringSet("pcNotified", null)?.toSet() ?: emptySet()
        set(v) = p.edit().putStringSet("pcNotified", v).apply()

    /** Whether Health Connect lets the app read in the background (and it may): the widget's button syncs right there. */
    var backgroundSync: Boolean
        get() = p.getBoolean("backgroundSync", false)
        set(v) = p.edit().putBoolean("backgroundSync", v).apply()

    /** When the widget's sync button asked for a sync (ISO instant): it shows "syncing" until the next sync, for a while. */
    var widgetSyncAt: String?
        get() = p.getString("widgetSyncAt", null)
        set(v) = p.edit().putString("widgetSyncAt", v).apply()

    /** The last successful sync's numbers, for the main screen's tiles (ScreenText.encodeTiles); null before one. */
    var lastTiles: String?
        get() = p.getString("lastTiles", null)
        set(v) = p.edit().putString("lastTiles", v).apply()

    /** Since when the phone has a sync the PC doesn't (ISO instant), for the widget; null when the PC has the latest. */
    var widgetUnsentSince: String?
        get() = p.getString("widgetUnsentSince", null)
        set(v) = p.edit().putString("widgetUnsentSince", v).apply()

    /** How opaque the widget's background is, in percent (its settings window); 100 is solid. */
    var widgetBackgroundOpacity: Int
        get() = p.getInt("widgetBackgroundOpacity", 100)
        set(v) = p.edit().putInt("widgetBackgroundOpacity", v.coerceIn(0, 100)).apply()

    /** How opaque the tall widget's cards are, in percent; 100 is solid. */
    var widgetCardOpacity: Int
        get() = p.getInt("widgetCardOpacity", 100)
        set(v) = p.edit().putInt("widgetCardOpacity", v.coerceIn(0, 100)).apply()

    /** The "install Advanced URI" hint is shown once. */
    var advancedUriHintShown: Boolean
        get() = p.getBoolean("advancedUriHintShown", false)
        set(v) = p.edit().putBoolean("advancedUriHintShown", v).apply()
}

object Sync {
    /** Days rewritten on each run, so late data and corrections are picked up. */
    const val WINDOW_DAYS = 7L
    private const val WORK_NAME = "sync"

    /** Every 3 hours in the background (Android may delay it to save battery). */
    fun schedule(context: Context) {
        val request = PeriodicWorkRequestBuilder<SyncWorker>(3, TimeUnit.HOURS).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /**
     * One run: read the last 7 days and rewrite them in the monthly files that changed. Records the result.
     * From the background (`background`), a run that changed files posts the "send to the PC" reminder, if it's on.
     */
    suspend fun run(context: Context, background: Boolean = false): String {
        val prefs = Prefs(context)
        var changed = false
        val result = try {
            runOrThrow(context, prefs) { changed = true }
        } catch (e: Exception) {
            "Failed: ${e.message ?: e.javaClass.simpleName}"
        }
        val now = Instant.now().truncatedTo(ChronoUnit.SECONDS)
        prefs.lastRun = now.toString()
        prefs.lastResult = result
        writeStatus(context, prefs, now, result)
        try {
            prefs.vaultUri?.let { Reminder.clearIfReceived(context, prefs, VaultWriter(context, it)) }
            if (background && changed) Reminder.post(context, prefs, now)
        } catch (e: Exception) {
            // The reminder is a convenience; it never fails a run.
        }
        try {
            prefs.vaultUri?.let { PcAlerts.update(context, prefs, VaultWriter(context, it)) }
        } catch (e: Exception) {
            // So are the PC's notifications.
        }
        Widget.update(context)
        return result
    }

    /**
     * The status file for the PC's settings page: last run, result, app version, background sync.
     * Written only into a vault that checks out; a failure here never fails the run.
     */
    private suspend fun writeStatus(context: Context, prefs: Prefs, now: Instant, result: String) {
        try {
            val uri = prefs.vaultUri ?: return
            val vault = VaultWriter(context, uri)
            if (vault.checkVault() != null) return
            val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "?"
            var background = false
            if (HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE) {
                val client = HealthConnectClient.getOrCreate(context)
                background = HealthReader(context, client).backgroundReadAvailable() &&
                    HealthReader.BACKGROUND_PERMISSION in client.permissionController.getGrantedPermissions()
            }
            prefs.backgroundSync = background
            vault.writeStatus(renderStatus(now, result, version, background, vault.language()))
        } catch (e: Exception) {
            // The status file is informational only.
        }
    }

    private suspend fun runOrThrow(context: Context, prefs: Prefs, onWrite: () -> Unit): String {
        val uri = prefs.vaultUri ?: return "Failed: choose the vault folder first."
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            return "Failed: Health Connect is not available on this phone."
        }
        val vault = VaultWriter(context, uri)
        vault.checkVault()?.let { return "Failed: $it" }

        // Only the data the habits on the PC use (NotesBook.json). A type whose access isn't given is skipped, not a
        // failure: the others are still read, and the result says which weren't. Its file is left as it was.
        val types = vault.dataTypes()
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        val missing = types.filter { HealthReader.has(client, it) && HealthReader.permissionFor(it) !in granted }
        val readable = types - missing.toSet()

        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val from = today.minusDays(WINDOW_DAYS - 1)
        val read = HealthReader(context, client).read(readable, from, today, zone, vault.language())
        val months = listOf(YearMonth.from(from), YearMonth.from(today)).distinct()

        val written = mutableListOf<String>()
        // The monthly log holds steps and workouts together: the one not read keeps its lines.
        if (vault.usesLog() && readable.any { it.inLog }) {
            for (month in months) {
                val existing = vault.read(month)
                val next = mergeMonth(existing, month, from..today, read.log, vault.language(), kept = missing.filter { it.inLog }.toSet())
                if (next != existing) {
                    vault.write(month, next)
                    written += month.toString()
                    onWrite()
                }
            }
        }
        for (type in vault.fileTypes().filter { it !in missing }) {
            val days = read.data[type].orEmpty()
            for (month in months) {
                val existing = vault.readData(type, month)
                val next = mergeDataMonth(existing, type, month, from..today, days)
                if (next != existing) {
                    vault.writeData(type, month, next)
                    written += "${type.label} $month"
                    onWrite()
                }
            }
        }
        prefs.lastTiles = ScreenText.encodeTiles(ScreenText.syncTiles(readable, read.log, read.data))
        return ScreenText.syncSummary(readable, read.log, read.data, written, missing)
    }
}

class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        LauncherIcon.follow(applicationContext)
        Sync.run(applicationContext, background = true) // the result is shown in the app; no retry loop
        return Result.success()
    }
}

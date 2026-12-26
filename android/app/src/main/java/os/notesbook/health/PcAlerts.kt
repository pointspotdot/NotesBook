// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import os.notesbook.health.log.PcAlert

/**
 * Notifications for what the PC's service says needs attention (NotesBook.json's "attention", written after each of
 * its refreshes): the phone's files not reaching the PC, and this week's review being ready. One per item, once: an
 * item the PC no longer lists is forgotten and its notification goes, so it notifies again if it comes back.
 * Uses the same notification permission as the "send to the PC" reminder.
 */
object PcAlerts {
    private const val CHANNEL = "pc_alerts"
    private const val ID = 2

    /** After each sync and when the app opens: notify for new items, take away the ones the PC no longer lists. */
    fun update(context: Context, prefs: Prefs, vault: VaultWriter) {
        val items = vault.attention()
        val before = prefs.pcNotified
        val (fresh, remember) = PcAlert.toNotify(items, before)
        val manager = NotificationManagerCompat.from(context)
        for (gone in before - remember) manager.cancel(gone, ID)
        prefs.pcNotified = remember
        // With the widget on the home screen, its status line says what the phone's sync needs: no notification for that.
        val notify = if (Widget.placed(context)) fresh.filter { it.kind !in WidgetText.STATUS_KINDS } else fresh
        if (notify.isEmpty() || !prefs.notifyPc || !Reminder.canNotify(context)) return
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, prefs.say("From the PC"), NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = prefs.say("When the PC says the phone's files haven't reached it, or that this week's review is ready.")
            },
        )
        for (item in notify) {
            val open = link(context, prefs, item)?.let { Intent(Intent.ACTION_VIEW, Uri.parse(it)) } ?: Intent(context, SyncActivity::class.java)
            val tap = PendingIntent.getActivity(
                context, item.id.hashCode(), open,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val notification = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_launcher_monochrome)
                .setContentTitle(prefs.say(if (item.kind == "review") "Weekly review" else "NotesBook on the PC"))
                .setContentText(item.text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(item.text))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build()
            try {
                manager.notify(item.id, ID, notification)
            } catch (e: SecurityException) {
                return // notifications were turned off meanwhile
            }
        }
    }

    /**
     * What tapping opens: a download (a new version of the app), the item's note in Obsidian, or Home (running the vault
     * sync's command, when Advanced URI is there). Null for a new version the PC already put in the APK folder: its text says which
     * file to open, and this app opens itself.
     */
    fun link(context: Context, prefs: Prefs, item: PcAlert): String? {
        item.url?.let { return it }
        if (item.kind == "update") return null
        val note = item.note
        if (note != null) return ScreenText.noteLink(ScreenText.vaultName(prefs.vaultUri?.lastPathSegment), note)
        return Reminder.obsidianLink(context, prefs).link
    }
}

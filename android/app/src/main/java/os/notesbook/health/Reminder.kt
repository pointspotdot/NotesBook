// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.time.Instant

/**
 * The optional "send to the PC" reminder. Android doesn't let the app open Obsidian from a background sync, and the
 * vault's sync plugin (Git...) doesn't notice files written from outside Obsidian, so after a background
 * sync that changed files the app posts one silent notification: tapping it opens Obsidian and runs the sync's command.
 *
 * There is only ever one (a new one replaces it). It goes away when tapped, when Open Home opens Obsidian, or once
 * NotesBook.json says the PC received a sync at least as recent as the one it's about. Never with Syncthing, which
 * sends the files by itself, nor with the widget on the home screen, whose status line says the same.
 */
object Reminder {
    private const val CHANNEL = "send_to_pc"
    private const val ID = 1

    fun canNotify(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    /** What Open Home opens, and how it sends this app's files. */
    data class HomeLink(
        val link: String,
        /** The link runs the vault sync's command (Advanced URI is there, and the sync has a command). */
        val sends: Boolean,
        /** The vault sync has a command, but Obsidian on this phone has no Advanced URI to run it. */
        val needsAdvancedUri: Boolean,
    )

    /** The link that opens Obsidian at Home, running the vault sync's command when the phone's Obsidian has Advanced URI. */
    fun obsidianLink(context: Context, prefs: Prefs): HomeLink {
        val vaultUri = prefs.vaultUri
        val vault = vaultUri?.let { VaultWriter(context, it) }
        val advanced = vault?.let { runCatching { it.advancedUriEnabled() }.getOrDefault(false) } ?: false
        val home = vault?.let { runCatching { it.homeNote() }.getOrNull() }
        val command = vault?.let { runCatching { it.syncCommand() }.getOrNull() }
        val link = ScreenText.obsidianLink(ScreenText.vaultName(vaultUri?.lastPathSegment), home, advanced, command)
        return HomeLink(link, sends = advanced && command != null, needsAdvancedUri = !advanced && command != null)
    }

    /** After a background sync that changed files: post (or replace) the reminder, if it's turned on. */
    fun post(context: Context, prefs: Prefs, syncedAt: Instant) {
        if (!prefs.remindAfterBackground || !canNotify(context)) return
        if (Widget.placed(context)) return // the widget's status line says it, with its ↗ to send them
        val vault = prefs.vaultUri?.let { VaultWriter(context, it) }
        if (vault != null && runCatching { vault.syncsByItself() }.getOrDefault(false)) return
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, prefs.say("Send files to the PC"), NotificationManager.IMPORTANCE_LOW).apply {
                description = prefs.say("After a background sync that changed the app's files: tap to open Obsidian and send them.")
            },
        )
        val (link, sends) = obsidianLink(context, prefs)
        val tap = PendingIntent.getActivity(
            context, 0, Intent(Intent.ACTION_VIEW, Uri.parse(link)),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_launcher_monochrome)
            .setContentTitle(prefs.say("New health data for the PC"))
            .setContentText(prefs.say(if (sends) "Tap to open Obsidian and send it." else "Tap to open Obsidian, then sync the vault there."))
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(ID, notification)
            prefs.reminderFor = syncedAt.toString()
        } catch (e: SecurityException) {
            // Notifications were turned off meanwhile: nothing to show.
        }
    }

    /** Clears the reminder once the PC has received the sync it was about (NotesBook.json's receivedSync). */
    fun clearIfReceived(context: Context, prefs: Prefs, vault: VaultWriter) {
        val waiting = prefs.reminderFor?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return
        val received = runCatching { vault.receivedSync() }.getOrNull() ?: return
        if (!received.isBefore(waiting)) cancel(context, prefs)
    }

    fun cancel(context: Context, prefs: Prefs) {
        NotificationManagerCompat.from(context).cancel(ID)
        prefs.reminderFor = null
    }
}

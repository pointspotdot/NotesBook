// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri

// What opens in another app of the phone's.

/** Opens a file of the vault in another app of the phone's. */
internal fun Notebook.view(file: Uri, type: String) = try {
    context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(file, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
} catch (e: Exception) { sayWhy(e) }

internal fun Notebook.openWeb(url: String) = try { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: ActivityNotFoundException) { context.say(url) }

/** A PDF opens in the phone's own app for them; without one, in Obsidian. */
internal fun Notebook.openFile(path: String) = look({ it.file(path) }) {
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(it, "application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    } catch (e: ActivityNotFoundException) { openNote(path) } catch (e: SecurityException) { openNote(path) }
}

internal fun Notebook.vaultName() = ScreenText.vaultName(prefs.vaultUri?.lastPathSegment)
internal fun Notebook.openNote(note: String) = openObsidian(ScreenText.noteLink(vaultName(), note))
internal fun Notebook.openObsidian(link: String) = try {
    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link)))
} catch (e: ActivityNotFoundException) {
    context.say(words.noObsidian)
}

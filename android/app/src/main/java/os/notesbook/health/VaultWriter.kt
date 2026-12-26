// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import os.notesbook.health.log.FileLanguage
import android.content.Context
import android.net.Uri
import androidx.documentfile.provider.DocumentFile
import os.notesbook.health.log.DataType
import os.notesbook.health.log.MoveRequest
import os.notesbook.health.log.Moves
import os.notesbook.health.log.PcAlert
import os.notesbook.health.log.PhoneLayout
import os.notesbook.health.log.SETTINGS_FILE_NAME
import java.text.Normalizer
import java.time.Instant
import java.time.YearMonth

/** The Advanced URI plugin's id in Obsidian. */
const val ADVANCED_URI = "obsidian-advanced-uri"

/**
 * Access to the vault folder chosen with Android's folder picker. It reads `NotesBook.json` at the
 * vault root (written by the NotesBook service on the PC) to know the app's folder and file names.
 * The only files it ever writes are the app's own monthly log, data, status, captures and requests files in that folder; it never
 * creates folders and never touches any other file. (The day's note is DayVault's.)
 */
class VaultWriter(private val context: Context, treeUri: Uri) {

    private val root: DocumentFile? = DocumentFile.fromTreeUri(context, treeUri)

    /** The layout from NotesBook.json, or the default when there is none; null with a message if unreadable. */
    private val loaded: Pair<PhoneLayout?, String?> by lazy { loadLayout() }

    /** Whether the vault has a NotesBook.json (otherwise the default layout is used). */
    private var hasSettingsFile = false

    /** NotesBook.json's text, or null if the vault has none (or it can't be opened). */
    private val settingsText: String? by lazy {
        val file = root?.let { child(it, SETTINGS_FILE_NAME) }?.takeIf { it.isFile }
        file?.let { f -> context.contentResolver.openInputStream(f.uri)?.use { it.readBytes().toString(Charsets.UTF_8) } }
    }

    /**
     * The Home note's path in the vault without ".md" (as an obsidian:// link wants it), if NotesBook.json
     * names one and it's in the vault; otherwise null.
     */
    fun homeNote(): String? {
        val parts = settingsText?.let(PhoneLayout::parseHome) ?: return null
        val file = parts.fold(root) { dir, name -> dir?.let { child(it, name) } } ?: return null
        if (!file.isFile) return null
        return parts.joinToString("/").removeSuffix(".md").removeSuffix(".MD")
    }

    /** The last of the app's syncs the PC has received (NotesBook.json's phone.receivedSync), if it says one. */
    fun receivedSync(): Instant? = settingsText?.let(PhoneLayout::parseReceivedSync)

    /**
     * The command Open Home runs to send this app's files to the PC (NotesBook.json's sync.command); null if the
     * vault's sync has none, or there is no NotesBook.json.
     */
    fun syncCommand(): String? = settingsText?.let(PhoneLayout::parseSyncCommand)

    /** Whether the vault's sync sends this app's files by itself (Syncthing), so the reminder has nothing to do. */
    fun syncsByItself(): Boolean = settingsText?.let(PhoneLayout::parseSyncsByItself) ?: false

    /** What needs attention, as the PC listed it in NotesBook.json (empty when nothing, or no file). */
    fun attention(): List<PcAlert> = settingsText?.let(PhoneLayout::parseAttention).orEmpty()

    /** Whether Obsidian on this phone has the Advanced URI plugin turned on (read-only look at .obsidian). */
    fun advancedUriEnabled(): Boolean {
        val file = root?.let { child(it, ".obsidian") }?.let { child(it, "community-plugins.json") }?.takeIf { it.isFile } ?: return false
        val text = context.contentResolver.openInputStream(file.uri)?.use { it.readBytes().toString(Charsets.UTF_8) } ?: return false
        return PhoneLayout.pluginEnabled(text, ADVANCED_URI)
    }

    private fun loadLayout(): Pair<PhoneLayout?, String?> {
        val root = root ?: return null to null
        val file = child(root, SETTINGS_FILE_NAME)?.takeIf { it.isFile } ?: return PhoneLayout.DEFAULT to null
        hasSettingsFile = true
        return try {
            val text = settingsText ?: return null to "$SETTINGS_FILE_NAME in the vault can't be opened."
            PhoneLayout.parse(text) to null
        } catch (e: IllegalArgumentException) {
            null to "$SETTINGS_FILE_NAME in the vault can't be read: ${e.message}. The NotesBook service on the PC rewrites it on its next refresh."
        }
    }

    private val layout: PhoneLayout get() = loaded.first ?: error(checkVault() ?: "The vault can't be used.")

    /** An error message if the chosen folder doesn't look like the vault, otherwise null. */
    fun checkVault(): String? {
        val root = root ?: return "The chosen folder can't be opened. Choose the vault folder again."
        // NotesBook.json is enough: a notebook made without Obsidian has no .obsidian.
        if (settingsText == null && child(root, ".obsidian") == null) return "The chosen folder has no NotesBook.json: choose the vault itself."
        val layout = loaded.first ?: return loaded.second
        if (appDir() == null) {
            // A new notebook without the health section doesn't have the app's folder yet.
            if (hasSettingsFile && makeAppDir()) return null
            return if (hasSettingsFile) {
                "The vault has no folder ${layout.folderPath}: create it, or change the phone folder under Vault structure in NotesBook's settings on the PC."
            } else {
                "The vault has no $SETTINGS_FILE_NAME yet and no folder ${layout.folderPath}. Start the NotesBook service on the PC, let the vault sync to the phone, and try again."
            }
        }
        return null
    }

    /**
     * The Health Connect data the habits on the PC use (NotesBook.json's phone.dataTypes): the app reads and asks
     * permission for these only. Steps and exercise when the vault can't be read yet, as before.
     */
    fun dataTypes(): List<DataType> = loaded.first?.dataTypes ?: DataType.LOG

    /** Whether the habits use steps or exercise (the monthly log). */
    fun usesLog(): Boolean = layout.usesLog

    /** The language to write the files in (Portuguese without NotesBook.json, as before). */
    fun language(): FileLanguage = loaded.first?.language ?: FileLanguage.PT

    /** The types with a monthly file of their own. */
    fun fileTypes(): List<DataType> = layout.fileTypes

    fun read(month: YearMonth): String? = read(layout.monthFileName(month))

    /** Writes a month's file, creating it if needed. */
    fun write(month: YearMonth, content: String) = write(layout.monthFileName(month), content)

    fun readData(type: DataType, month: YearMonth): String? = read(layout.dataFileName(type, month))

    /** Writes a type's file for a month, creating it if needed. */
    fun writeData(type: DataType, month: YearMonth, content: String) = write(layout.dataFileName(type, month), content)

    /** The app's captures file (what's shared to it, for the PC's inbox), or null if there's none yet. */
    fun readCaptures(): String? = read(layout.capturesFile)

    fun writeCaptures(content: String) = write(layout.capturesFile, content)

    /** Changes what the PC is asked to do with notes' names and places. */
    fun changeMoves(to: (List<MoveRequest>) -> List<MoveRequest>) = synchronized(Moves) {
        val file = layout.movesFile ?: error("The PC's NotesBook doesn't do this yet.")
        val now = Moves.parse(read(file))
        val next = to(now)
        if (next != now) write(file, Moves.file(next))
    }

    /** Writes the app's status file (the settings page on the PC reads it). */
    fun writeStatus(content: String) = write(layout.statusFile, content)

    private fun read(name: String): String? {
        val file = ownedFile(name) ?: return null
        return context.contentResolver.openInputStream(file.uri)?.use { it.readBytes().toString(Charsets.UTF_8) }
    }

    /** Writes one of the app's own files, creating it if needed. Any other name is refused. */
    private fun write(name: String, content: String) {
        check(layout.isOwnedFileName(name)) { "Not one of the app's files: $name" }
        val dir = appDir() ?: error("The vault has no folder ${layout.folderPath}.")
        val file = ownedFile(name) ?: dir.createFile("application/octet-stream", name)?.also {
            // Some providers adjust names when creating; never write to anything but our own name.
            if (!layout.isOwnedFileName(it.name ?: "")) {
                it.delete()
                error("Could not create $name (the folder named it ${it.name}).")
            }
        } ?: error("Could not create $name.")
        // "wt": write and truncate, so a shorter file leaves nothing of the old one behind.
        context.contentResolver.openOutputStream(file.uri, "wt")?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
            ?: error("Could not open $name for writing.")
    }

    private fun ownedFile(name: String): DocumentFile? {
        val file = appDir()?.let { child(it, name) } ?: return null
        return file.takeIf { it.isFile && layout.isOwnedFileName(it.name ?: "") }
    }

    private fun appDir(): DocumentFile? {
        val layout = loaded.first ?: return null
        return layout.folder.fold(root) { dir, name -> dir?.let { child(it, name) } }?.takeIf { it.isDirectory }
    }

    /** Makes the app's folder in the vault, with the ones above it; false when Android refuses. */
    private fun makeAppDir(): Boolean {
        val layout = loaded.first ?: return false
        return try {
            layout.folder.fold(root) { dir, name -> dir?.let { child(it, name) ?: it.createDirectory(name) } }?.isDirectory == true
        } catch (_: Exception) {
            false
        }
    }

    /** A child by name, comparing in NFC (names with accents and emoji may be stored either way). */
    private fun child(dir: DocumentFile, name: String): DocumentFile? {
        val wanted = Normalizer.normalize(name, Normalizer.Form.NFC)
        return dir.listFiles().firstOrNull { Normalizer.normalize(it.name ?: "", Normalizer.Form.NFC) == wanted }
    }
}

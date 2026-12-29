// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import os.notesbook.health.log.DataDay
import os.notesbook.health.log.DataType
import os.notesbook.health.log.Divider
import os.notesbook.health.log.DayLog
import os.notesbook.health.log.PhoneLayout

/** How the last sync looks on the main screen: the dot's colour. */
enum class SyncLevel { OK, WARNING, ERROR }

/** The texts and states the main screen shows, kept apart from the views so they can be tested. */
object ScreenText {
    /** After this long without a sync, the dot turns amber (background sync runs every 3 hours). */
    val STALE: Duration = Duration.ofHours(24)

    private val TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH)
    private val DAY = DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH)

    /** "Today at 22:46", "Yesterday at 08:10" or "28 Nov at 22:46"; "Never" when there's no sync yet. */
    fun localTime(lastRun: Instant?, now: Instant, zone: ZoneId): String {
        if (lastRun == null) return "Never"
        val at = lastRun.atZone(zone)
        val today = now.atZone(zone).toLocalDate()
        val day = when (at.toLocalDate()) {
            today -> "Today"
            today.minusDays(1) -> "Yesterday"
            else -> DAY.format(at)
        }
        return "$day at ${TIME.format(at)}"
    }

    /** "Just now", "49 min ago", "3 h ago", "2 days ago"; empty when there's no sync yet. */
    fun relative(lastRun: Instant?, now: Instant): String {
        if (lastRun == null) return ""
        val minutes = Duration.between(lastRun, now).toMinutes()
        return when {
            minutes < 1 -> "Just now"
            minutes < 60 -> "$minutes min ago"
            minutes < 24 * 60 -> "${minutes / 60} h ago"
            minutes < 2 * 24 * 60 -> "1 day ago"
            else -> "${minutes / (24 * 60)} days ago"
        }
    }

    /** Red when the last sync failed; amber when there's none yet or it's old; green otherwise. */
    fun level(lastResult: String?, lastRun: Instant?, now: Instant): SyncLevel = when {
        lastResult == null || lastRun == null -> SyncLevel.WARNING
        lastResult.startsWith("Failed") -> SyncLevel.ERROR
        Duration.between(lastRun, now) > STALE -> SyncLevel.WARNING
        else -> SyncLevel.OK
    }

    /** The status pill's words, as the settings page's Phone screen says it: synced, late, never synced, failed. */
    fun pillText(level: SyncLevel, lastRun: Instant?): String = when (level) {
        SyncLevel.OK -> "synced"
        SyncLevel.ERROR -> "failed"
        SyncLevel.WARNING -> if (lastRun == null) "never synced" else "late"
    }

    /** The result line without its "OK: " prefix (the dot already says it). */
    fun resultLine(lastResult: String?): String =
        lastResult?.removePrefix("OK: ") ?: "Tap Sync now to bring your health data into the vault."

    /** What an access is called on screen. */
    fun accessLabel(type: DataType): String = if (type == DataType.PERIOD) "Period (cycle)" else type.label

    /** One line of the Health Connect access card: what the access is for, and whether it's given. */
    data class Access(val label: String, val state: AccessState)

    enum class AccessState(val text: String) { ALLOWED("Allowed"), MISSING("Not allowed"), UNAVAILABLE("Not on this phone") }

    /**
     * Each access the app needs: one per data type the PC uses (from NotesBook.json), in that order, and reading in
     * the background where the phone has it. [allowed] are the types whose access is given, [unavailable] those this
     * phone's Health Connect doesn't have.
     */
    fun accessList(types: List<DataType>, allowed: Set<DataType>, unavailable: Set<DataType>, background: Boolean?): List<Access> {
        val rows = types.map { type ->
            Access(accessLabel(type), when (type) {
                in unavailable -> AccessState.UNAVAILABLE
                in allowed -> AccessState.ALLOWED
                else -> AccessState.MISSING
            })
        }
        val bg = when (background) {
            null -> emptyList()
            true -> listOf(Access("Reading in the background", AccessState.ALLOWED))
            false -> listOf(Access("Reading in the background", AccessState.MISSING))
        }
        return rows + bg
    }

    /**
     * A successful run's result: what was read for each type the habits use, and which files changed.
     * "OK: 2 workouts in 7 days, 7421 steps today, sleep on 6 of 7 days. Updated 2026-12, Sleep 2026-12."
     */
    fun syncSummary(types: List<DataType>, log: List<DayLog>, data: Map<DataType, List<DataDay>>, written: List<String>, missing: List<DataType> = emptyList()): String {
        val parts = mutableListOf<String>()
        if (DataType.EXERCISE in types) parts += "${log.sumOf { it.workouts.size }} workouts in ${log.size} days"
        if (DataType.STEPS in types) parts += log.lastOrNull()?.steps?.let { "$it steps today" } ?: "no steps today"
        for (type in types.filter { !it.inLog }) {
            val days = data[type].orEmpty()
            parts += "${type.label.lowercase(Locale.ENGLISH)} on ${days.count { it.values != null }} of ${days.size} days"
        }
        val read = if (parts.isEmpty()) (if (missing.isEmpty()) "No health data in use." else "Nothing read.") else parts.joinToString(", ").replaceFirstChar { it.uppercase() } + "."
        val skipped = if (missing.isEmpty()) "" else " Not allowed, so not read: ${missing.joinToString { accessLabel(it) }}."
        return "OK: $read " + (if (written.isEmpty()) "Nothing changed." else "Updated ${written.joinToString()}.") + skipped
    }

    /** One of the main screen's numbers: "7,421" over "steps today". */
    data class Tile(val value: String, val label: String)

    /** The numbers of a sync, one tile per type the habits use, in the summary's order. */
    fun syncTiles(types: List<DataType>, log: List<DayLog>, data: Map<DataType, List<DataDay>>): List<Tile> {
        val tiles = mutableListOf<Tile>()
        if (DataType.STEPS in types) tiles += Tile(log.lastOrNull()?.steps?.let { "%,d".format(Locale.ENGLISH, it) } ?: "0", "steps today")
        if (DataType.EXERCISE in types) tiles += Tile("${log.sumOf { it.workouts.size }}", "workouts in ${log.size} days")
        for (type in types.filter { !it.inLog }) {
            val days = data[type].orEmpty()
            tiles += Tile("${days.count { it.values != null }}/${days.size}", "days with ${type.label.lowercase(Locale.ENGLISH)}")
        }
        return tiles
    }

    /** Tiles as saved in the preferences: one per line, the value and the label split by a tab. */
    fun encodeTiles(tiles: List<Tile>): String = tiles.joinToString("\n") { "${it.value}\t${it.label}" }

    fun decodeTiles(saved: String?): List<Tile> =
        saved.orEmpty().lines().mapNotNull { line -> line.split('\t').takeIf { it.size == 2 }?.let { Tile(it[0], it[1]) } }

    /** What a successful sync changed, for under the tiles ("Nothing changed.", "Updated 2026-12."); null otherwise. */
    fun changes(lastResult: String?): String? {
        if (lastResult == null || !lastResult.startsWith("OK: ")) return null
        val at = listOf("Nothing changed.", "Updated ").map { lastResult.indexOf(it) }.filter { it >= 0 }.minOrNull() ?: return null
        return lastResult.substring(at)
    }

    /** The main screen's line when setup isn't done, pointing to Settings; null when it is. */
    fun setupHint(vaultChosen: Boolean, healthGranted: Boolean): String? = when {
        !vaultChosen -> "Choose the vault folder, under Connection"
        !healthGranted -> "Allow Health Connect, under Connection"
        else -> null
    }

    /**
     * The vault folder as people know it, from a folder tree URI's last path segment:
     * "primary:Documents/NotesBook" → "Documents/NotesBook".
     */
    fun shortVaultPath(lastPathSegment: String?): String? {
        if (lastPathSegment.isNullOrEmpty()) return null
        val path = lastPathSegment.substringAfter(':').trim('/')
        return path.ifEmpty { if (lastPathSegment.startsWith("primary:")) "Internal storage" else lastPathSegment }
    }

    /** The vault's name in Obsidian: its folder's name ("Documents/NotesBook" → "NotesBook"). */
    fun vaultName(lastPathSegment: String?): String? =
        shortVaultPath(lastPathSegment)?.substringAfterLast('/')

    /**
     * The link that opens Obsidian: the vault (or Obsidian itself, with no vault chosen), at the Home note
     * (path without ".md") if there is one. With the Advanced URI plugin and a sync command (the vault sync's, from
     * NotesBook.json: the Git plugin's "Commit-and-sync"...), the link also runs it, as the sync plugins don't notice
     * the files this app writes.
     */
    fun obsidianLink(vaultName: String?, home: String?, advancedUri: Boolean, syncCommand: String?): String {
        if (vaultName == null) return "obsidian://open"
        val vault = "vault=${encode(vaultName)}"
        if (!advancedUri || syncCommand == null) return "obsidian://open?$vault" + (home?.let { "&file=${encode(it)}" } ?: "")
        return "obsidian://adv-uri?$vault" + (home?.let { "&filepath=${encode(it)}" } ?: "") + "&commandid=${encode(syncCommand)}"
    }

    /** The link that opens a note (its path in the vault, with or without ".md") in Obsidian. */
    fun noteLink(vaultName: String?, note: String): String {
        val file = note.removeSuffix(".md").removeSuffix(".MD")
        return if (vaultName == null) "obsidian://open" else "obsidian://open?vault=${encode(vaultName)}&file=${encode(file)}"
    }

    private val GM = Regex("(^|[\\s_-])gm([\\s_-]|$)|secret|segredo", RegexOption.IGNORE_CASE)

    /** A game master's note, by its name or its folders' (as src/notebookSystems.ts tells them): asked about before it opens. */
    fun gmOnly(path: String): Boolean = path.split("/").any { GM.containsMatchIn(it.replace(Regex("\\.md$", RegexOption.IGNORE_CASE), "")) }

    /** Names in the order people expect: "2" before "10". */
    fun natural(a: String, b: String): Int {
        val parts = Regex("\\d+|\\D+")
        val (x, y) = parts.findAll(a.lowercase()).map { it.value }.toList() to parts.findAll(b.lowercase()).map { it.value }.toList()
        for ((p, q) in x.zip(y)) {
            val n = if (p[0].isDigit() && q[0].isDigit()) p.toBigInteger().compareTo(q.toBigInteger()) else p.compareTo(q)
            if (n != 0) return n
        }
        return x.size - y.size
    }

    /** A folder as the person knows it: its section's name, and the folders in it; [loose]: what a note in none is in. */
    fun place(folder: String, sections: List<Divider>, loose: String): String {
        if (folder.isEmpty()) return loose
        val (first, rest) = folder.split("/").let { it.first() to it.drop(1) }
        return (listOf(sections.find { it.folder == first }?.name?.ifEmpty { loose } ?: first) + rest).joinToString(" / ")
    }

    /** Percent-encodes a URI query value as UTF-8 (letters, digits and -._~ stay; spaces become %20). */
    fun encode(s: String): String = buildString {
        for (b in s.toByteArray(Charsets.UTF_8)) {
            val c = b.toInt() and 0xFF
            if (c in 'a'.code..'z'.code || c in 'A'.code..'Z'.code || c in '0'.code..'9'.code || c.toChar() in "-._~") append(c.toChar())
            else append('%').append("%02X".format(c))
        }
    }
}

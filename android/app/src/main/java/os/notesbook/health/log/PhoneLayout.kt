// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.text.Normalizer
import java.time.Instant
import java.time.YearMonth

// Where the app's files go in the vault. The NotesBook service on the PC writes this into
// `NotesBook.json` at the vault root, from its Vault structure settings; the app only reads it.
// The format is shared with the PC: see test/fixtures/notesbook.json in the repo.

const val SETTINGS_FILE_NAME = "NotesBook.json"
private const val MONTH_TOKEN = "YYYY-MM"

private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)

/**
 * The app's folder (path parts under the vault root; empty is the root itself), the name of its
 * monthly log (with YYYY-MM for the month), the name of its status file, the Health Connect data
 * the habits use, and the monthly file of each type that doesn't go in the log.
 */
data class PhoneLayout(
    val folder: List<String>,
    val logFile: String,
    val statusFile: String,
    val dataTypes: List<DataType> = DataType.LOG,
    val dataFiles: Map<DataType, String> = emptyMap(),
    /** The language the app writes its files in (NotesBook.json's "language"). */
    val language: FileLanguage = FileLanguage.PT,
    /** What's shared to the app, for the PC's inbox (Captures.kt). An older NotesBook.json names none: the default. */
    val capturesFile: String = DEFAULT_CAPTURES_FILE,
    /** What the app asks the PC to do with notes' names and places (Moves.kt); null when the PC does none. */
    val movesFile: String? = null,
) {

    init {
        for (part in folder) require(part.isNotBlank() && !part.startsWith(".") && part.none { it < ' ' || it in "\\:*?\"<>|" }) {
            "the phone folder \"${folder.joinToString("/")}\" is not a folder inside the vault"
        }
        require(isFileName(logFile) && MONTH_TOKEN in logFile) { "the phone log file \"$logFile\" must be a .md name with YYYY-MM in it" }
        require(isFileName(statusFile) && MONTH_TOKEN !in statusFile) { "the phone status file \"$statusFile\" must be a .md name" }
        require(isFileName(capturesFile) && MONTH_TOKEN !in capturesFile && nfc(capturesFile) != nfc(statusFile)) { "the phone captures file \"$capturesFile\" must be a .md name of its own" }
        movesFile?.let { m -> require(isFileName(m) && MONTH_TOKEN !in m && nfc(m) !in listOf(nfc(statusFile), nfc(capturesFile))) { "the phone file \"$m\" must be a .md name of its own" } }
        for ((type, name) in dataFiles) {
            require(!type.inLog && isFileName(name) && MONTH_TOKEN in name) { "the ${type.key} file \"$name\" must be a .md name with YYYY-MM in it" }
        }
        val patterns = listOf(logFile) + dataFiles.values
        require(patterns.map(::nfc).toSet().size == patterns.size) { "two of the phone files have the same name" }
    }

    val folderPath: String get() = folder.joinToString("/")

    /** Whether the habits use steps or exercise, which go in the monthly log. */
    val usesLog: Boolean get() = dataTypes.any { it.inLog }

    /** The types with a file of their own (the ones NotesBook.json names a file for). */
    val fileTypes: List<DataType> get() = dataTypes.filter { it in dataFiles }

    /** The log's file name for a month. With the status and data files, the only names the app ever opens or creates. */
    fun monthFileName(month: YearMonth): String = forMonth(logFile, month)

    /** A data type's file name for a month. */
    fun dataFileName(type: DataType, month: YearMonth): String =
        forMonth(dataFiles[type] ?: error("NotesBook.json names no file for ${type.key}"), month)

    private fun forMonth(pattern: String, month: YearMonth) = pattern.replace(MONTH_TOKEN, "%04d-%02d".format(month.year, month.monthValue))

    private val ownedNames = (listOf(logFile) + dataFiles.values).map { pattern ->
        pattern to Regex(nfc(pattern).split(MONTH_TOKEN).joinToString("""(\d{4})-(\d{2})""") { Regex.escape(it) })
    }

    /** True only for the app's own files (compared in NFC, as file systems may differ). */
    fun isOwnedFileName(name: String): Boolean {
        val n = nfc(name)
        if (n == nfc(statusFile) || n == nfc(capturesFile) || n == movesFile?.let(::nfc)) return true
        return ownedNames.any { (pattern, regex) ->
            val m = regex.matchEntire(n) ?: return@any false
            val month = m.groupValues[2].toInt()
            month in 1..12 && n == nfc(forMonth(pattern, YearMonth.of(m.groupValues[1].toInt(), month)))
        }
    }

    companion object {
        const val DEFAULT_CAPTURES_FILE = "Shared notes (phone).md"

        /** Used when the vault has no NotesBook.json: the service's default Vault structure. */
        val DEFAULT = PhoneLayout(listOf("Health", "Phone"), "YYYY-MM Phone log.md", "Phone app status.md")

        private fun isFileName(s: String) = s.endsWith(".md", ignoreCase = true) && s.length > 3 && !s.startsWith(".") && s.none { it < ' ' || it in "/\\:*?\"<>|" }

        /**
         * The Home note's path in the vault, from NotesBook.json ("home"), as path parts; null if it has none
         * (written by an older service) or it isn't a .md note inside the vault.
         */
        fun parseHome(json: String): List<String>? {
            val home = ((runCatching { Json(json).document() }.getOrNull() as? Map<*, *>)?.get("home") as? String)?.trim('/') ?: return null
            val parts = home.split("/")
            val ok = home.endsWith(".md", ignoreCase = true) &&
                parts.all { it.isNotBlank() && !it.startsWith(".") && it.none { c -> c < ' ' || c in "\\:*?\"<>|" } }
            return parts.takeIf { ok }
        }

        /**
         * The last of the app's syncs that reached the PC, from NotesBook.json ("phone.receivedSync", which the
         * service copies from the status file it read); null if it says none or can't be read.
         */
        fun parseReceivedSync(json: String): Instant? {
            val phone = (runCatching { Json(json).document() }.getOrNull() as? Map<*, *>)?.get("phone") as? Map<*, *>
            val text = phone?.get("receivedSync") as? String ?: return null
            return runCatching { Instant.parse(text) }.getOrNull()
        }

        /**
         * What needs attention, as the PC's service listed it after its last refresh (NotesBook.json's "attention");
         * empty when there's nothing, or it can't be read. Items without an id or text are skipped.
         */
        fun parseAttention(json: String): List<PcAlert> {
            val list = (runCatching { Json(json).document() }.getOrNull() as? Map<*, *>)?.get("attention") as? List<*> ?: return emptyList()
            return list.mapNotNull { item ->
                val m = item as? Map<*, *> ?: return@mapNotNull null
                val id = m["id"] as? String ?: return@mapNotNull null
                val text = m["text"] as? String ?: return@mapNotNull null
                PcAlert(
                    id, m["kind"] as? String ?: "", m["level"] as? String ?: "amber", text,
                    (m["note"] as? String)?.takeIf { it.endsWith(".md", ignoreCase = true) },
                    // A download (a new version of this app): only from GitHub's releases.
                    (m["url"] as? String)?.takeIf { it.startsWith("https://github.com/") },
                )
            }
        }

        /**
         * The command that sends this app's files to the PC (NotesBook.json's "sync.command", "plugin:command", as the
         * PC's Vault sync setting says), which Open Home runs through Advanced URI. Null when the vault's sync has none,
         * or the file says none.
         */
        fun parseSyncCommand(json: String): String? {
            val root = runCatching { Json(json).document() }.getOrNull() as? Map<*, *> ?: return null
            val sync = root["sync"] as? Map<*, *> ?: return null
            return (sync["command"] as? String)?.takeIf { COMMAND_ID.matches(it) }
        }

        /**
         * Whether the vault's sync sends this app's files by itself, with Obsidian closed (NotesBook.json's
         * "sync.method" is Syncthing): then there's nothing to remind about. False when the file says otherwise or nothing.
         */
        fun parseSyncsByItself(json: String): Boolean {
            val root = runCatching { Json(json).document() }.getOrNull() as? Map<*, *> ?: return false
            val sync = root["sync"] as? Map<*, *> ?: return false
            return sync["method"] == SYNCTHING
        }

        /** NotesBook.json's sync.method for Syncthing. */
        const val SYNCTHING = "syncthing"

        private val COMMAND_ID = Regex("^[a-z0-9][a-z0-9._-]*:[A-Za-z0-9][A-Za-z0-9._-]*$")

        /** Whether Obsidian's community-plugins.json (a list of plugin ids) has this plugin turned on. */
        fun pluginEnabled(communityPluginsJson: String, id: String): Boolean =
            (runCatching { Json(communityPluginsJson).document() }.getOrNull() as? List<*>)?.contains(id) == true

        /** Reads NotesBook.json. Throws IllegalArgumentException, with a message for the screen, if it can't. */
        fun parse(json: String): PhoneLayout {
            val root = try {
                Json(json).document()
            } catch (e: IllegalArgumentException) {
                throw IllegalArgumentException("it is not valid JSON (${e.message})")
            }
            val phone = (root as? Map<*, *>)?.get("phone") as? Map<*, *> ?: throw IllegalArgumentException("it has no \"phone\" settings")
            fun text(key: String) = phone[key] as? String ?: throw IllegalArgumentException("its phone settings have no \"$key\"")
            val folder = text("folder").trim('/')
            // Written by an older service: no dataTypes, so steps and exercise, as before. Types this app doesn't
            // know (from a newer service) are skipped.
            val types = (phone["dataTypes"] as? List<*>)?.mapNotNull { (it as? String)?.let(DataType::of) }?.distinct() ?: DataType.LOG
            val files = (phone["dataFiles"] as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) ->
                val type = (k as? String)?.let(DataType::of) ?: return@mapNotNull null
                if (type !in types || type.inLog) return@mapNotNull null
                type to (v as? String ?: throw IllegalArgumentException("its ${type.key} file is not a name"))
            }.toMap()
            val language = FileLanguage.of((root as Map<*, *>)["language"] as? String)
            val captures = phone["capturesFile"] as? String ?: DEFAULT_CAPTURES_FILE
            return PhoneLayout(if (folder.isEmpty()) emptyList() else folder.split("/"), text("logFile"), text("statusFile"), types, files, language, captures, (root["moves"] as? Map<*, *>)?.get("file") as? String)
        }
    }
}

/** Just enough JSON for NotesBook.json: objects, arrays, strings, numbers, true, false, null. */
internal class Json(private val s: String) {
    private var i = 0

    fun document(): Any? = value().also { space(); if (i != s.length) fail("extra text") }

    private fun fail(what: String): Nothing = throw IllegalArgumentException("$what at character ${i + 1}")
    private fun space() { while (i < s.length && s[i] in " \t\r\n\uFEFF") i++ }
    private fun expect(c: Char) { space(); if (i >= s.length || s[i] != c) fail("expected '$c'"); i++ }

    private fun value(): Any? {
        space()
        if (i >= s.length) fail("unexpected end")
        return when (s[i]) {
            '{' -> obj()
            '[' -> array()
            '"' -> string()
            't' -> word("true", true)
            'f' -> word("false", false)
            'n' -> word("null", null)
            else -> number()
        }
    }

    private fun word(w: String, v: Any?): Any? { if (!s.startsWith(w, i)) fail("unexpected text"); i += w.length; return v }

    private fun number(): Double {
        val m = Regex("""-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?""").matchAt(s, i) ?: fail("unexpected text")
        i += m.value.length
        return m.value.toDouble()
    }

    private fun obj(): Map<String, Any?> {
        val out = linkedMapOf<String, Any?>()
        i++
        space()
        if (i < s.length && s[i] == '}') { i++; return out }
        while (true) {
            space()
            if (i >= s.length || s[i] != '"') fail("expected a name")
            val key = string()
            expect(':')
            out[key] = value()
            space()
            if (i < s.length && s[i] == ',') { i++; continue }
            expect('}')
            return out
        }
    }

    private fun array(): List<Any?> {
        val out = mutableListOf<Any?>()
        i++
        space()
        if (i < s.length && s[i] == ']') { i++; return out }
        while (true) {
            out += value()
            space()
            if (i < s.length && s[i] == ',') { i++; continue }
            expect(']')
            return out
        }
    }

    private fun string(): String {
        val out = StringBuilder()
        i++
        while (true) {
            if (i >= s.length) fail("unclosed string")
            val c = s[i++]
            when {
                c == '"' -> return out.toString()
                c < ' ' -> fail("control character in a string")
                c != '\\' -> out.append(c)
                else -> {
                    if (i >= s.length) fail("unclosed string")
                    when (val e = s[i++]) {
                        '"', '\\', '/' -> out.append(e)
                        'b' -> out.append('\b')
                        'f' -> out.append('\u000C')
                        'n' -> out.append('\n')
                        'r' -> out.append('\r')
                        't' -> out.append('\t')
                        'u' -> {
                            val hex = s.substring(i, minOf(i + 4, s.length))
                            if (hex.length != 4 || hex.any { it !in "0123456789abcdefABCDEF" }) fail("bad \\u escape")
                            out.append(hex.toInt(16).toChar())
                            i += 4
                        }
                        else -> fail("bad escape")
                    }
                }
            }
        }
    }
}

/**
 * One thing that needs attention, from the PC (see src/attention.ts there): `kind` says what it is (phoneFiles,
 * review, signIn…), `level` is blue, amber or red, and `note` is a note to open (its path in the vault), if any.
 */
data class PcAlert(val id: String, val kind: String, val level: String, val text: String, val note: String?, val url: String? = null) {
    companion object {
        /** The kinds the phone notifies for: the phone's files not reaching the PC, and the review being ready. */
        val NOTIFIED = setOf("phoneFiles", "review")

        /**
         * Which items to notify for now (of the NOTIFIED kinds, not notified before), and the ids to remember:
         * those still listed (an id that goes away is forgotten, so it notifies again if it comes back).
         */
        fun toNotify(items: List<PcAlert>, notified: Set<String>): Pair<List<PcAlert>, Set<String>> {
            val fresh = items.filter { it.kind in NOTIFIED && it.id !in notified }
            val listed = items.map { it.id }.toSet()
            return fresh to (notified.filter { it in listed } + fresh.map { it.id }).toSet()
        }
    }
}

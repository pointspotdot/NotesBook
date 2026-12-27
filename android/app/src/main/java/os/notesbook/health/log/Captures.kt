// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.Duration
import java.time.Instant

/** Something shared to the app (Android's Share, or the widget's ＋), for the PC to make an inbox note of. */
data class Capture(val id: String, val at: Instant, val title: String, val text: String, /** The recipes' section its link goes to. */ val recipes: String? = null)

/**
 * The app's captures file: a line each, "- " and a JSON object, which the PC reads (src/capture.ts) and makes into
 * inbox notes, once each. The app keeps a month of them, so one shared just before a long gap still reaches the PC;
 * the PC remembers which it made, so a line kept longer never makes a second note.
 */
object Captures {
    const val HEADER = "%% NotesBook: what was shared on the phone, for the PC to put in the inbox. Written by the phone app; don't edit. %%"
    val KEEP: Duration = Duration.ofDays(30)
    /** The most text kept from one share (the PC takes as much). */
    const val MAX_TEXT = 20_000

    /** A capture's line. */
    fun line(c: Capture): String =
        "- {\"id\":${quote(c.id)},\"at\":${quote(c.at.toString())},\"title\":${quote(c.title)},\"text\":${quote(c.text.take(MAX_TEXT))}${c.recipes?.let { ",\"recipes\":${quote(it)}" }.orEmpty()}}"

    /** The file with a new capture at the end; the lines older than a month (or unreadable) are dropped. */
    fun withNew(existing: String?, c: Capture, now: Instant): String {
        val kept = existing.orEmpty().lines().filter { line ->
            val at = atOf(line) ?: return@filter false
            Duration.between(at, now) < KEEP
        }
        return (listOf(HEADER) + kept + line(c)).joinToString("\n") + "\n"
    }

    private fun read(line: String) = if (line.startsWith("- {")) runCatching { Json(line.removePrefix("- ")).document() }.getOrNull() as? Map<*, *> else null

    /** When a line's capture was made, or null when it isn't one. */
    fun atOf(line: String): Instant? = (read(line)?.get("at") as? String)?.let { runCatching { Instant.parse(it) }.getOrNull() }

    /** The links sent to a recipes' section, and when. */
    fun forRecipes(text: String?, folder: String): List<Pair<Instant, String>> = text.orEmpty().lines().filter { "\"recipes\"" in it }.mapNotNull { line ->
        val link = read(line)?.takeIf { it["recipes"] == folder }?.let { it["text"] as? String }?.let(Recipes::address)
        if (link == null) null else atOf(line)?.let { it to link }
    }

    /** A JSON string: quotes, backslashes and control characters escaped. */
    fun quote(s: String): String = buildString {
        append('"')
        for (ch in s) when {
            ch == '"' -> append("\\\"")
            ch == '\\' -> append("\\\\")
            ch == '\n' -> append("\\n")
            ch == '\r' -> append("\\r")
            ch == '\t' -> append("\\t")
            ch < ' ' || ch == '\u2028' || ch == '\u2029' -> append("\\u%04x".format(ch.code))
            else -> append(ch)
        }
        append('"')
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.net.URLDecoder
import java.time.Instant
import os.notesbook.health.ScreenText

/** Deleting a note, to the vault's own trash, as the PC does it (src/notebookTrash.ts), and putting it back later. */
object Trash {
    /** The folder Obsidian can use too. NotesBook never empties it. */
    const val FOLDER = ".trash"

    /** What this app deleted, in the trash itself, for the PC too: only the app writes it. */
    const val KEPT = "notesbook-from-phone.txt"
    /** Every one's, and the copies a sync makes of them. */
    private val KEPTS = Regex("""notesbook-from-.*\.txt""", RegexOption.IGNORE_CASE)
    fun keeps(name: String) = KEPTS.matches(name)

    /** When a note was deleted, its [name] in the trash (with .md), and the [note] it was. */
    data class Was(val at: Instant, val name: String, val note: String) {
        /** The folder it was in; empty for one that was in none. */
        val folder get() = note.substringBeforeLast('/', "")
    }

    /** The lines of such a file: "when, name, note", with tabs between. One that isn't is skipped. */
    fun parse(text: String): List<Was> = text.lines().mapNotNull { line ->
        val (at, name, note) = line.split('\t').takeIf { it.size == 3 } ?: return@mapNotNull null
        if (!inVault(name) || !inVault(note)) return@mapNotNull null
        runCatching { Was(Instant.parse(at), name, note) }.getOrNull()
    }

    fun write(all: List<Was>): String = all.joinToString("") { "${it.at}\t${it.name}\t${it.note}\n" }

    /** A note's path that stays in the vault, and out of its hidden folders. */
    private fun inVault(p: String) = p.endsWith(".md", ignoreCase = true) && p.none { it in "\\:\t\u0000" } && p.split("/").none { it.isEmpty() || it.startsWith(".") }

    /** A note in the trash: its [path] there; [was]: null when NotesBook didn't delete it. */
    data class Gone(val path: String, val was: Was?) {
        val name get() = (was?.note ?: path).substringAfterLast('/').dropLast(3)
    }

    /** The notes there, whoever deleted them: the last ones first, then those of no known day, by name. */
    fun list(paths: List<String>, kept: List<Was>): List<Gone> {
        val last = kept.sortedBy { it.at }.associateBy { DayNote.key(it.name) }
        return paths.map { Gone(it, last[DayNote.key(it)]) }.sortedWith(compareByDescending<Gone> { it.was?.at ?: Instant.MIN }.then { a, b -> ScreenText.natural(a.name, b.name) })
    }

    private val WIKI = Regex("""\[\[([^\[\]|#^\n\\]+)""")
    private val MARKDOWN = Regex("""]\((<[^>\n]+>|[^\s()<>]+)""")

    /** Whether the [text] of the note [from] links to [note], among [all] the notes. */
    fun links(text: String, from: String, note: String, all: List<String>): Boolean {
        fun last(link: String) = DayNote.key(link.substringAfterLast('/').removeSuffix(".md"))
        val name = last(note)
        val links = WIKI.findAll(text).map { it.groupValues[1] } + MARKDOWN.findAll(text).map { it.groupValues[1].trim('<', '>') }.filter { ':' !in it }.map { l ->
            // An address has its spaces and letters as %20; a plus sign in it is a plus sign.
            runCatching { URLDecoder.decode(l.replace("+", "%2B"), "UTF-8") }.getOrDefault(l)
        }
        // Looked up among all the notes only when the name is the same: that takes a while.
        return links.map(Rich::name).filter { last(it) == name }.distinct().any { Rich.find(listOf(it), from, all).single() == note }
    }

    /**
     * The name a file goes under while it changes folder: [title], or with a number after it when that's taken, in the
     * folder it leaves or in the one it goes to ([taken], as [key] gives them).
     */
    fun free(title: String, taken: Set<String>, key: (String) -> String): String =
        (sequenceOf(title) + (2..999).asSequence().map { "$title $it" }).first { key("$it.md") !in taken }
}

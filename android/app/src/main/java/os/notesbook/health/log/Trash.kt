// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.net.URLDecoder

/** Deleting a note, to the vault's own trash, as the PC does it (src/notebookTrash.ts). */
object Trash {
    /** The folder Obsidian can use too. NotesBook never empties it. */
    const val FOLDER = ".trash"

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

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/** One subject of the help, by its heading; the first has none. */
data class Topic(val title: String, val parts: List<Part>) {
    /** All it says, to look something up in. */
    val words: String = Search.fold((listOf(title) + parts.flatMap { listOf(it.title) + it.lines }).joinToString("\n"))
}

/** The app's help: the guide docs/using-the-phone.md, which the app carries in both languages, by its headings. */
object Help {
    /** What the settings ask the notebook for, to open it. */
    const val SHOW = "os.notesbook.health.HELP"

    /** The subjects the app opens by itself, by their place among the headings: the same in both languages. */
    const val ADDING = 3
    const val HABITS = 4
    const val LINEAR = 5
    const val MISSING = 7
    const val PERMISSIONS = 8

    private const val GUIDES = "https://github.com/pointspotdot/NotesBook/blob/main/docs/"
    private val GUIDE = Regex("""\]\(([\w-]+\.md)(#[^)]*)?\)""")
    private val DASHES = Regex("""^\|[\s:|-]+\|$""")
    /** What begins a line of its own; any other goes on from the one before, as in the guide's file. */
    private val OWN = Regex("""^(?:#|[-*+]\s|\d+[.)]\s|\|)""")

    fun read(guide: String, portuguese: Boolean): List<Topic> {
        val text = guide.replace("\r\n", "\n").replace(Regex("^# .*\n"), "")
            // The other guides are on the web.
            .replace(GUIDE) { m -> "](" + GUIDES + (if (portuguese) "pt/" else "") + m.groupValues[1] + m.groupValues[2] + ")" }
        return text.split(Regex("(?m)^## ")).mapIndexed { i, t ->
            val lines = t.split("\n")
            if (i == 0) Topic("", DayNote.written(flow(lines))) else Topic(lines[0].trim(), DayNote.written(flow(lines.drop(1))))
        }
    }

    /** The subjects with every one of the words asked for, by their place. */
    fun found(topics: List<Topic>, asked: String): List<Int> = Search.words(asked).let { all -> topics.indices.filter { i -> i > 0 && all.all { it in topics[i].words } } }

    /** The guide's lines, each paragraph in one; a table's rows one under the other, as a phone has no room for its columns. */
    private fun flow(lines: List<String>): String {
        val out = mutableListOf<String>()
        var heads: List<String>? = null
        for (l in lines.map(String::trim)) {
            if (!l.startsWith("|")) {
                heads = null
                if (l.isEmpty() || out.lastOrNull().isNullOrEmpty() || OWN.containsMatchIn(l)) out += l else out[out.lastIndex] += " $l"
                continue
            }
            if (DASHES.matches(l)) continue
            val cells = l.trim('|').split("|").map(String::trim)
            val named = heads
            if (named == null) { heads = cells; continue }
            out += "### ${cells[0].replace("**", "")}"
            for (i in 1 until cells.size) out += "**${named[i]}:** ${cells[i]}"
        }
        return out.joinToString("\n")
    }
}

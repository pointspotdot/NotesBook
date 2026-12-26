// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/** A heading of a note; [at]: where its line ends in the text. */
data class Heading(val level: Int, val text: String, val at: Int)

/** The headings of a note being written, to go to one of them. */
object Contents {
    private val LINE = Regex("""^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$""", RegexOption.MULTILINE)
    private val UNSEEN = Regex("\\A---\n[\\s\\S]*?\n---[ \t]*(?:\n|\\z)|^(```|~~~)[\\s\\S]*?(?:^\\1[ \t]*$|\\z)|%%[\\s\\S]*?%%", RegexOption.MULTILINE)

    fun of(text: String): List<Heading> {
        // As many letters as before, so that the places stay the same.
        val seen = UNSEEN.replace(text) { m -> m.value.replace(Regex("[^\n]"), " ") }
        return LINE.findAll(seen).mapNotNull { m ->
            val kept = mutableListOf<String>()
            val words = Rich.read(Rich.sign(m.groupValues[2], kept), kept).text.trim()
            if (words.isEmpty()) null else Heading(m.groupValues[1].length, words, m.range.last + 1)
        }.toList()
    }

    /** How far in each one goes, from the highest there is. */
    fun depths(levels: List<Int>): List<Int> = (levels.minOrNull() ?: 0).let { top -> levels.map { it - top } }
}

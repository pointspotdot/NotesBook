// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/**
 * What a person writes in a day's note, apart from its properties and the PC's sections: what's under its Notes heading,
 * above or below the agenda, or else what's below the agenda. The PC's Today page chooses it the same way
 * (dayparts.js); here the heading itself is left out, so there is only what was written.
 */
class DayText private constructor(private val whole: String, private val before: String, val text: String, private val after: String) {
    /** The whole note with [new] in its place. */
    fun with(new: String): String {
        if (new == text) return whole
        val top = if (before.isEmpty() || before.endsWith("\n")) before else before + "\n"
        val words = new.trimEnd()
        val below = after.trimStart('\n')
        // What follows, the agenda's first line, needs a line of its own.
        return top + words + (if (words.isEmpty()) "" else "\n") + (if (below.isEmpty()) "" else "\n") + below
    }

    companion object {
        private val FRONT = Regex("^---\n[\\s\\S]*?\n---[ \t]*(?:\n|$)")
        private val SECTION = Regex("^%% vault-sync:start (.+?) %%[ \t]*\n[\\s\\S]*?^%% vault-sync:end \\1 %%[ \t]*(?:\n|\\z)", RegexOption.MULTILINE)
        private val NOTES = Regex("""^#{1,6}[ \t]+[^\p{L}\p{N}\n]*(?:notes|notas)[ \t]*$""", setOf(RegexOption.MULTILINE, RegexOption.IGNORE_CASE))
        fun isNotes(title: String) = NOTES.matches("# $title")

        private fun written(text: String) = text.replace(Regex("%%[\\s\\S]*?%%"), "").lines().any { it.isNotBlank() && !Regex("""\s*#{1,6}\s.*""").matches(it) && !Regex("""\s*[-*+]\s*""").matches(it) }

        /** [note] with \n line ends. [heading]: the one a note with no text of its own gets, when something is written. */
        fun of(note: String, heading: String): DayText {
            val top = FRONT.find(note)?.value?.length ?: 0
            val sections = SECTION.findAll(note, top).map { it.range.first to it.range.last + 1 }.toList()
            // The places between the PC's sections, and the one after them all.
            val gaps = (listOf(top) + sections.map { it.second }).zip(sections.map { it.first } + note.length)
            val last = gaps.last()
            val notes = gaps.dropLast(1).find { (a, b) -> NOTES.containsMatchIn(note.substring(a, b)) }
            val (from, to) = notes?.takeIf { (a, b) -> written(note.substring(a, b)) || !written(note.substring(last.first)) } ?: last
            val own = note.substring(from, to)
            if (own.isBlank()) return DayText(note, note.substring(0, to).trimEnd('\n') + "\n\n$heading\n", "", note.substring(to))
            val lead = own.length - own.trimStart().length
            val title = NOTES.find(own)?.takeIf { it.range.first == lead }
            var begin = title?.let { it.range.last + 1 } ?: lead
            while (begin < own.length && own[begin] == '\n') begin++
            val end = maxOf(begin, own.trimEnd().length)
            // Under a heading with nothing yet, the words go in the very next line.
            val before = if (title != null && begin >= own.trimEnd().length) own.substring(0, title.range.last + 1) + "\n" else own.substring(0, begin)
            return DayText(note, note.substring(0, from) + before, own.substring(begin, end), own.substring(end) + note.substring(to))
        }
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate

/** A habit's note with a part for each day it's done, and the day its first part is for. */
data class PartsNote(val note: String, val since: LocalDate)

/** A part of a note: its heading as it reads, and what it says in short. */
data class NotePart(val title: String, val says: String?)

/** The parts of a habit's note and which one a day has, as the PC reads and picks them (src/habitNote.ts). Both are tested on test/fixtures/habit-note.json. */
object HabitNote {
    private const val SAYS_MAX = 220
    private val UNREAD = listOf(Regex("\\A---\n[\\s\\S]*?\n---(?:\n|\\z)"), Regex("%%[\\s\\S]*?%%"), Regex("^(```|~~~)[\\s\\S]*?^\\1[^\n]*$", RegexOption.MULTILINE))
    private val HEADING = Regex("""^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$""")
    private val QUOTED = Regex("""^\s*>""")
    private val PICTURE = Regex("""!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)""")
    private val RULE = Regex("""-{3,}|\*{3,}|_{3,}""")
    private val BULLET = Regex("""^(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?""")
    /** "**Today's reminder:** …": the same words every day, before the ones that are the day's. */
    private val LABEL = Regex("""^(\*\*|__)[^*_]{1,60}?(?::\1|\1:)\s*(?=\S)""")

    fun parts(text: String): List<NotePart> {
        val seen = UNREAD.fold(text.replace("\r\n", "\n")) { t, unread -> unread.replace(t) { m -> m.value.replace(Regex("[^\n]"), " ") } }
        val parts = mutableListOf<Pair<String, MutableList<String>>>()
        var open = false
        for (l in seen.split("\n")) {
            val (signs, words) = HEADING.matchEntire(l)?.destructured ?: run { if (open) parts.last().second += l; null } ?: continue
            if (signs.length <= 2) {
                open = signs.length == 2 && words.isNotEmpty()
                if (open) parts += words to mutableListOf()
            } else if (open) parts.last().second += ""
        }
        return parts.map { (heading, lines) -> NotePart(DayNote.plain(heading), short(lines).ifEmpty { null }) }
    }

    /** The first quote of a part, or its first paragraph without one. */
    private fun short(lines: List<String>): String {
        fun first(words: (String) -> String): String = lines.map(words).dropWhile(String::isEmpty).takeWhile(String::isNotEmpty).joinToString(" ")
        fun line(l: String) = l.trim().let { if (PICTURE.matches(it) || RULE.matches(it)) "" else it.replace(BULLET, "") }
        val said = first { l -> if (QUOTED.containsMatchIn(l)) line(l.replace(Regex("""^[\s>]+"""), "").replace(Regex("""^\[![^\]]*\][+-]?"""), "")) else "" }
            .ifEmpty { first { l -> if (QUOTED.containsMatchIn(l)) "" else line(l) } }
        val text = DayNote.plain(said.replace(LABEL, "")).replace(Regex("\\s+"), " ")
        return if (text.length > SAYS_MAX) text.take(SAYS_MAX).replace(Regex("\\s+\\S*$"), "") + "…" else text
    }

    /** Which of [count] parts [date] has: the one after those of the days done before it. [value]: what a day says of the habit, null without its note. */
    fun on(h: DayHabit, since: LocalDate, count: Int, date: LocalDate, target: Double?, value: (LocalDate) -> String?): Int =
        generateSequence(since) { it.plusDays(1) }.takeWhile { it < date }.count { d -> value(d)?.let { DayNote.done(h, it, target) } == true } % count
}

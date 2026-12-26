// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.time.LocalDate
import java.time.YearMonth

/** A day of the calendar: its own note and the first words written in it, and the other notes of that day, as path and name. */
data class CalendarDay(val date: LocalDate, val note: String? = null, val text: String? = null, val others: List<Pair<String, String>> = emptyList())

/**
 * A month of a divider's notes, and the notes of no day at all: the calendar of the notebook on the PC (calendarMonth in
 * src/notebook.ts). Both are tested on test/fixtures/calendar-month.json.
 */
data class CalendarMonth(val month: YearMonth, val days: List<CalendarDay>, val undated: List<String>) {
    companion object {
        private const val MAX_WORDS = 90
        private val DATE = Regex("(?<!\\d)\\d{4}-\\d{2}-\\d{2}(?!\\d)")
        private fun date(s: String) = runCatching { LocalDate.parse(s) }.getOrNull()

        /** `words`: a day's first words, and `said`: the day a note's own property says, both by the note's path. */
        fun of(month: YearMonth, notes: List<String>, layout: DayLayout, words: (String) -> String, said: (String) -> LocalDate?): CalendarMonth {
            val days = sortedMapOf<LocalDate, CalendarDay>()
            val undated = mutableListOf<String>()
            for (note in notes) {
                val name = note.substringAfterLast('/').removeSuffix(".md")
                val daily = layout.dailyOf(note)
                val date = daily ?: DATE.find(name)?.value?.let(::date) ?: said(note)
                if (date == null) { undated += note; continue }
                if (YearMonth.from(date) != month) continue
                val day = days[date] ?: CalendarDay(date)
                days[date] = if (daily != null) day.copy(note = note, text = words(note)) else day.copy(others = day.others + (note to name))
            }
            return CalendarMonth(month, days.values.map { d -> d.copy(others = d.others.sortedWith { a, b -> ScreenText.natural(a.second, b.second) }) }, undated)
        }

        /** The day in a note's own property. */
        fun said(text: String, key: String): LocalDate? = DayNote.property(text, key)?.trim()?.take(10)?.let(::date)

        private val NOT_WORDS = Regex("""^\s*(#{1,6}\s|>|\||!\[|<|-{3,}\s*$)""")
        private val BULLET = Regex("""^\s*(?:[-*+]|\d+[.)])(?:\s+|$)(?:\[.](?:\s+|$))?""")

        /** The first words a person wrote in a day's note: not the properties, the PC's sections, headings or signs. */
        fun words(text: String): String {
            val said = text.replace(Regex("\r\n?"), "\n")
                .replaceFirst(Regex("^---\n[\\s\\S]*?\n---[ \t]*(?:\n|$)"), "")
                .replace(Regex("^%% vault-sync:start (.+?) %%[\\s\\S]*?^%% vault-sync:end \\1 %%[ \t]*$", RegexOption.MULTILINE), "")
                .replace(Regex("^(```|~~~)[\\s\\S]*?^\\1[ \t]*$", RegexOption.MULTILINE), "")
                .replace(Regex("%%[\\s\\S]*?%%"), "")
                .split("\n").filterNot { NOT_WORDS.containsMatchIn(it) }.map { DayNote.plain(BULLET.replaceFirst(it, "")) }.filter(String::isNotEmpty).joinToString(" · ")
            return if (said.codePointCount(0, said.length) > MAX_WORDS) said.substring(0, said.offsetByCodePoints(0, MAX_WORDS)).trimEnd() + "…" else said
        }
    }
}

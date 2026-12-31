// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate
import java.time.YearMonth

/** What a day's note says of the habits, in their order, whether it says the day was one of rest, and the signs of what else it has. */
data class DayMarks(val values: List<String>, val rest: Boolean, val signs: List<String> = emptyList())

/** A habit's days in a row (weeks, with a weekly goal) up to today, which is still under way, and its longest run. */
data class HabitRecord(val name: String, val current: Int, val best: Int, val weeks: Boolean)

/** How many habits were done in a day, of the ones that count: the ones at rest don't. */
data class HabitDay(val done: Int, val of: Int)

/** A day of Home's month: the signs of what it has ([Glance.SIGNS]) and its habits. */
data class HomeDay(val signs: List<String>, val habits: HabitDay)

/**
 * The page of everything at a glance: what's on the go, what each day of the month has, the days in a row, and this day in other
 * years. The habits are counted as the PC counts them (src/habitRecords.ts); both are tested on test/fixtures/home-page.json,
 * and the signs of a day (src/notebookHome.ts) on home-signs.json.
 */
data class Glance(
    val goingOn: List<Title>, val month: YearMonth, val days: Map<LocalDate, HomeDay>, val records: List<HabitRecord>,
    /** This day in other years: its note and its first words, the latest first. */
    val before: List<Triple<LocalDate, String, String>>,
) {
    companion object {
        /** How far back the longest run is looked for, as on the PC. */
        const val DAYS = 1096L

        /** What a day can have, in the order it's shown. */
        val SIGNS = mapOf("wrote" to "✏️", "reading" to "📖", "watching" to "🎬", "playing" to "🎮", "listening" to "🎵", "making" to "🧶", "cooking" to "🍲", "with" to "👥")

        fun signs(text: String): List<String> = SIGNS.keys.filter {
            when (it) {
                "wrote" -> CalendarMonth.words(text).isNotEmpty()
                "with" -> DayNote.with(text).isNotEmpty()
                else -> DayNote.items(text, it).any(String::isNotBlank)
            }
        }

        fun marks(text: String, habits: List<DayHabit>) =
            DayMarks(habits.map { DayNote.value(text, it) }, DayNote.dayOff(text), signs(text))

        /** How a day of a habit is drawn: 2 done, 1 with something but short of it, 0 nothing. */
        fun level(h: DayHabit, value: String, target: Double?): Int = when {
            DayNote.done(h, value, target) -> 2
            h.type == "number" && (DayNote.number(value) ?: 0.0) > 0 -> 1
            else -> 0
        }

        /** The first day drawn of a habit: the first with a note, but at least half a year of them and no further back than the runs are counted. */
        fun firstDrawn(days: Set<LocalDate>, today: LocalDate): LocalDate = maxOf(minOf(days.minOrNull() ?: today, today.minusWeeks(25)), today.minusDays(DAYS))

        fun rests(h: DayHabit, date: LocalDate, m: DayMarks?) = m?.rest == true || date.dayOfWeek.value % 7 in h.restDays

        fun day(date: LocalDate, m: DayMarks, habits: List<DayHabit>, targets: Map<String, Double>): HabitDay {
            val done = habits.indices.map { DayNote.done(habits[it], m.values[it], targets[habits[it].targetProperty] ?: habits[it].targetDefault) }
            return HabitDay(done.count { it }, habits.indices.count { done[it] || !rests(habits[it], date, m) })
        }

        /** The days from [first] to [today]; one without a note counts as not done. */
        fun records(habits: List<DayHabit>, marks: Map<LocalDate, DayMarks>, first: LocalDate, today: LocalDate, targets: Map<String, Double>): List<HabitRecord> {
            val dates = generateSequence(first) { it.plusDays(1) }.takeWhile { it <= today }.toList()
            return habits.mapIndexed { i, h ->
                val target = targets[h.targetProperty] ?: h.targetDefault
                val done = dates.map { d -> marks[d]?.let { DayNote.done(h, it.values[i], target) } == true }
                if (h.perWeek != null) {
                    val weeks = dates.indices.groupBy { dates[it].minusDays(dates[it].dayOfWeek.value - 1L) }.toSortedMap().values.map { w -> w.count { done[it] } >= h.perWeek }
                    return@mapIndexed HabitRecord(h.name, weeks.asReversed().let { w -> w.drop(if (w.firstOrNull() == false) 1 else 0).takeWhile { it }.size }, longest(weeks), true)
                }
                // A day of rest, or one nothing is known of, neither adds to a run nor ends it.
                fun unknown(d: LocalDate) = h.gaps && marks[d]?.values?.get(i)?.isBlank() == true
                val counted = dates.indices.filter { done[it] || it == dates.lastIndex || !(rests(h, dates[it], marks[dates[it]]) || unknown(dates[it])) }.map { done[it] }
                HabitRecord(h.name, counted.asReversed().let { d -> d.drop(if (d.firstOrNull() == false) 1 else 0).takeWhile { it }.size }, longest(counted.dropLastWhile { !it }), false)
            }
        }

        private fun longest(all: List<Boolean>): Int = all.fold(0 to 0) { (best, run), on -> (if (on) run + 1 else 0).let { maxOf(best, it) to it } }.first

        /** This day in the years before, back to the first a note could be from; 29 February only in its own years. */
        fun yearsBefore(today: LocalDate, first: Int) = (1L..(today.year - first).coerceAtLeast(0).toLong()).map(today::minusYears).filter { it.dayOfMonth == today.dayOfMonth }
    }
}

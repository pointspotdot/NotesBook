// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

/** A workout of the plan. [days]: of the week, 0 Sunday to 6 Saturday; none: any day. */
data class PlanWorkout(val days: List<Int>, val name: String, val exercises: List<String>)
/** With the day of this week it was done, and how it went. */
data class PlannedWorkout(val workout: PlanWorkout, val done: LocalDate?, val energy: Int?)

/**
 * The training plan, under "Current" in the routines' note: as src/healthPlan.ts on the PC. Both are tested on
 * test/fixtures/health-plan.json.
 */
object HealthPlan {
    private val CURRENT = Regex("^(current|now|atual|agora)$")
    private val DAYS = mapOf(
        false to listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"),
        true to listOf("Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"),
    )
    private val HEADING = Regex("""^#{3,6}\s+(.*?)\s*#*\s*$""")
    private val ITEM = Regex("""^\s*(?:[-*+]|\d+[.)])\s+""")
    private val EXERCISE = Regex("""^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]]\s+)?(.*\S)\s*$""")

    private fun weekday(word: String): Int {
        val w = HealthNotes.fold(word).trim().replace(Regex("-feiras?$"), "")
        return DAYS.values.firstNotNullOfOrNull { names -> names.indexOfFirst { n -> HealthNotes.fold(n).let { w.length >= 3 && (it.startsWith(w) || w == "${it}s") } }.takeIf { it >= 0 } } ?: -1
    }

    private class At(val workout: PlanWorkout, val from: Int, val to: Int)

    private fun all(text: String): List<At> {
        val part = HealthNotes.part(HealthNotes.withoutAsides(text), CURRENT) ?: return emptyList()
        val starts = (part.from until part.to).filter { HEADING.containsMatchIn(part.lines[it]) }
        return starts.mapIndexed { n, at ->
            val end = starts.getOrNull(n + 1) ?: part.to
            val title = HEADING.find(part.lines[at])!!.groupValues[1]
            val said = title.split(Regex("""\s+[·-]\s+"""))
            val days = said[0].split(Regex("""\s*(?:,|/|\+|\band\b|\be\b)\s*""", RegexOption.IGNORE_CASE)).filter(String::isNotEmpty).map(::weekday)
            val exercises = part.lines.subList(at + 1, end).mapNotNull { EXERCISE.find(it)?.groupValues?.get(1) }
            At(if (days.isEmpty() || -1 in days) PlanWorkout(emptyList(), title, exercises) else PlanWorkout(days.distinct(), said.drop(1).joinToString(" · ").ifEmpty { title }, exercises), at, end)
        }
    }

    fun read(text: String): List<PlanWorkout> = all(text).map { it.workout }

    /** The note with a workout added; or with the one at [at], called [was], changed or, with no [to], taken out. */
    fun with(text: String, to: PlanWorkout?, at: Int?, was: String, pt: Boolean): String {
        val eol = HealthNotes.eol(text)
        val old = at?.let { n -> all(text).getOrNull(n)?.takeIf { it.workout.name == was } ?: throw Refused(Refusal.NOTE_CHANGED) }
        val lines = HealthNotes.lines(text)
        fun swap(from: Int, until: Int, put: List<String>) = (lines.subList(0, from) + put + lines.subList(until, lines.size)).joinToString(eol).trimEnd('\r', '\n') + eol
        if (to == null) return swap(old!!.from, old.to, emptyList())
        val name = HealthNotes.oneLine(to.name, 80).ifEmpty { throw Refused(Refusal.EMPTY) }
        val days = to.days.filter { it in 0..6 }.distinct().sortedBy { (it + 6) % 7 }
        val exercises = to.exercises.take(60).map { HealthNotes.oneLine(it.replace(Regex("""^\s*[-*+]\s+"""), "")) }.filter(String::isNotEmpty).map { "- $it" }
        val title = "### " + (if (days.isEmpty()) "" else days.joinToString(", ") { DAYS.getValue(pt)[it] } + " · ") + name
        // What isn't an exercise (a sentence about the workout) stays, before them.
        if (old != null) return swap(old.from, old.to, listOf(title) + lines.subList(old.from + 1, old.to).filter { it.isNotBlank() && !ITEM.containsMatchIn(it) } + exercises + "")
        val made = listOf(title) + exercises + ""
        val part = HealthNotes.part(text, CURRENT) ?: return text.trimEnd() + eol + eol + (listOf(if (pt) "## Atual" else "## Current") + made).joinToString(eol)
        var end = part.to
        while (end > part.from && lines[end - 1].isBlank()) end--
        return swap(end, part.to, listOf("") + made)
    }

    fun monday(today: LocalDate): LocalDate = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))

    /** The plan with what of it is in the log this week. [log]: the training log's months of this week. */
    fun week(plan: List<PlanWorkout>, log: List<String>, today: LocalDate): List<PlannedWorkout> {
        val said = log.flatMap(Health::logged).filter { it.date in monday(today)..today }
        return plan.map { w ->
            val last = said.filter { HealthNotes.fold(it.routine).trim() == HealthNotes.fold(w.name).trim() }.maxByOrNull { it.date }
            PlannedWorkout(w, last?.date, last?.energy)
        }
    }
}

data class PeriodSpan(val start: LocalDate, val end: LocalDate)
/** Averages; none with fewer than three days to go by. */
data class HowItWent(val sleep: Double?, val energy: Double?)
/** Where the cycle is today. [length]: the average one, in days. [bleeding]: the days of this one's period. [periods]: the last ones, the newest first. */
data class Course(val day: Int?, val periodDay: Int?, val next: LocalDate?, val length: Int?, val bleeding: Int, val periods: List<PeriodSpan>, val during: HowItWent? = null, val others: HowItWent? = null, /** Whether its days can be written. */ val writes: Boolean = false)

/** The cycle, as src/cycle.ts works it out on the PC. */
object Cycle {
    private const val GAP = 2
    private val LENGTHS = 15..60
    private const val LAST = 6
    private const val LEAST = 3
    /** The longest period written at once. */
    const val MOST_DAYS = 15
    private fun between(a: LocalDate, b: LocalDate) = ChronoUnit.DAYS.between(a, b).toInt()

    fun periods(days: Collection<LocalDate>): List<PeriodSpan> {
        val out = mutableListOf<PeriodSpan>()
        for (d in days.toSortedSet()) {
            val last = out.lastOrNull()
            if (last != null && between(last.end, d) <= GAP + 1) out[out.lastIndex] = last.copy(end = d) else out += PeriodSpan(d, d)
        }
        return out
    }

    fun course(days: Collection<LocalDate>, today: LocalDate): Course {
        val all = periods(days)
        val length = all.zipWithNext { a, b -> between(a.start, b.start) }.filter { it in LENGTHS }.takeLast(LAST).takeIf { it.isNotEmpty() }?.average()?.let { Math.round(it).toInt() }
        val period = all.lastOrNull { it.start <= today }
        val day = period?.let { between(it.start, today) + 1 }?.takeIf { it <= LENGTHS.last }
        return Course(
            day, day?.takeIf { today <= period.end || today in days }, if (day == null) null else length?.let { period.start.plusDays(it.toLong()) }, length,
            if (day == null) 0 else between(all.last().start, all.last().end) + 1, all.takeLast(3).reversed(),
        )
    }

    /** The days of the period and the others, from the first period there is: how each went. */
    fun compared(days: Collection<LocalDate>, slept: Map<LocalDate, Double>, energies: List<Pair<LocalDate, Int>>, today: LocalDate): Pair<HowItWent, HowItWent>? {
        val first = days.minOrNull() ?: return null
        fun mean(all: List<Double>) = if (all.size < LEAST) null else Math.round(all.average() * 10) / 10.0
        fun went(within: Boolean): HowItWent {
            fun its(d: LocalDate) = d in first..today && (d in days) == within
            return HowItWent(mean(slept.filterKeys(::its).values.toList()), mean(energies.filter { its(it.first) }.map { it.second.toDouble() }))
        }
        return went(true) to went(false)
    }

    /** The days to write a period in, or to take it from. */
    fun daysOf(from: LocalDate, to: LocalDate, today: LocalDate): List<LocalDate> {
        if (to > today || to < from || between(from, to) >= MOST_DAYS) throw Refused(Refusal.BAD_DAYS)
        return (0L..between(from, to)).map(from::plusDays)
    }
}

/** A health habit that is ticked or not. [days]: the last seven; null: there is no note of that day. */
data class HabitTicks(val name: String, val days: List<Boolean?>, val month: Int)

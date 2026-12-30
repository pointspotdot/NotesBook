// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

/** A workout of the plan. [days]: of the week, 0 Sunday to 6 Saturday; none: any day. [time]: "18:30" or "18:30–19:30", only with days. [links]: its other lines that have a link, as they are written. */
data class PlanWorkout(val days: List<Int>, val name: String, val exercises: List<String>, val time: String? = null, val links: List<String> = emptyList())
/** With the day of this week it was done, and how it went. */
data class PlannedWorkout(val workout: PlanWorkout, val done: LocalDate?, val energy: Int?)

/**
 * The training plan, under "Current" in the routines' note: as src/healthPlan.ts on the PC. Both are tested on
 * test/fixtures/health-plan.json.
 */
object HealthPlan {
    private val CURRENT = Regex("^(current|now|atual|agora)$")
    private val NEXT = Regex("^(next blocks?|blocos? seguintes?|pr[oó]ximos? blocos?)$")
    private val BEFORE = Regex("^(before|previous|past|anterior(es)?|antes)$")
    private val DAYS = mapOf(
        false to listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"),
        true to listOf("Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"),
    )
    private val HEADING = Regex("""^#{3,6}\s+(.*?)\s*#*\s*$""")
    private val ITEM = Regex("""^\s*(?:[-*+]|\d+[.)])\s+""")
    private val LINKED = Regex("""\[\[[^\]]+]]|]\([^)]+\)|https?://\S""")
    private val EXERCISE = Regex("""^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]]\s+)?(.*\S)\s*$""")

    private fun weekday(word: String): Int {
        val w = HealthNotes.fold(word).trim().replace(Regex("-feiras?$"), "")
        return DAYS.values.firstNotNullOfOrNull { names -> names.indexOfFirst { n -> HealthNotes.fold(n).let { w.length >= 3 && (it.startsWith(w) || w == "${it}s") } }.takeIf { it >= 0 } } ?: -1
    }

    private val HOURS = Regex("""\s+(\d{1,2})[:h](\d{2})?(?:[–—-](\d{1,2})[:h](\d{2})?)?$""", RegexOption.IGNORE_CASE)
    /** What was written as an hour, "18h30-19:30" as "18:30–19:30"; null when it isn't one. */
    fun hour(said: String): String? = HOURS.find(" ${said.trim()}")?.takeIf { it.range.first == 0 }?.let(::hours)
    private fun hours(m: MatchResult): String? {
        val (h, min, h2, min2) = m.destructured
        val all = listOf(h to min, h2 to min2).filter { it.first.isNotEmpty() }.map { it.first.toInt() to (it.second.toIntOrNull() ?: 0) }
        return if (all.any { it.first > 23 || it.second > 59 }) null else all.joinToString("–") { "%02d:%02d".format(java.util.Locale.ROOT, it.first, it.second) }
    }

    private class At(val workout: PlanWorkout, val from: Int, val to: Int)

    private fun all(text: String): List<At> {
        val part = HealthNotes.part(HealthNotes.withoutAsides(text), CURRENT) ?: return emptyList()
        val starts = (part.from until part.to).filter { HEADING.containsMatchIn(part.lines[it]) }
        return starts.mapIndexed { n, at ->
            val end = starts.getOrNull(n + 1) ?: part.to
            val title = HEADING.find(part.lines[at])!!.groupValues[1]
            val said = title.split(Regex("""\s+[·-]\s+"""))
            val time = HOURS.find(said[0])?.let(::hours)
            val days = (if (time == null) said[0] else said[0].replace(HOURS, "")).split(Regex("""\s*(?:,|/|\+|\band\b|\be\b)\s*""", RegexOption.IGNORE_CASE)).filter(String::isNotEmpty).map(::weekday)
            val exercises = part.lines.subList(at + 1, end).mapNotNull { EXERCISE.find(it)?.groupValues?.get(1) }
            val links = part.lines.subList(at + 1, end).filter { !ITEM.containsMatchIn(it) && LINKED.containsMatchIn(it) }.map(String::trim)
            At(if (days.isEmpty() || -1 in days) PlanWorkout(emptyList(), title, exercises, links = links) else PlanWorkout(days.distinct(), said.drop(1).joinToString(" · ").ifEmpty { title }, exercises, time, links), at, end)
        }
    }

    fun read(text: String): List<PlanWorkout> = all(text).map { it.workout }

    /**
     * The note with a workout added; or with the one at [at], called [was], changed or, with no [to], taken out. A workout with
     * no time said keeps the hour it had; an empty one takes it out.
     */
    fun with(text: String, to: PlanWorkout?, at: Int?, was: String, pt: Boolean): String {
        val eol = HealthNotes.eol(text)
        val old = at?.let { n -> all(text).getOrNull(n)?.takeIf { it.workout.name == was } ?: throw Refused(Refusal.NOTE_CHANGED) }
        val lines = HealthNotes.lines(text)
        fun swap(from: Int, until: Int, put: List<String>) = (lines.subList(0, from) + put + lines.subList(until, lines.size)).joinToString(eol).trimEnd('\r', '\n') + eol
        if (to == null) return swap(old!!.from, old.to, emptyList())
        val name = HealthNotes.oneLine(to.name, 80).ifEmpty { throw Refused(Refusal.EMPTY) }
        val days = to.days.filter { it in 0..6 }.distinct().sortedBy { (it + 6) % 7 }
        val exercises = to.exercises.take(60).map { HealthNotes.oneLine(it.replace(Regex("""^\s*[-*+]\s+"""), "")) }.filter(String::isNotEmpty).map { "- $it" }
        val hour = if (to.time == null) old?.workout?.time else hour(to.time)
        if (!to.time.isNullOrEmpty()) {
            if (hour == null) throw Refused(Refusal.BAD_HOUR)
            if (days.isEmpty()) throw Refused(Refusal.HOUR_ALONE)
        }
        val time = hour?.let { " $it" }.orEmpty()
        val title = "### " + (if (days.isEmpty()) "" else days.joinToString(", ") { DAYS.getValue(pt)[it] } + time + " · ") + name
        // What isn't an exercise (a sentence about the workout) stays, before them.
        if (old != null) return swap(old.from, old.to, listOf(title) + lines.subList(old.from + 1, old.to).filter { it.isNotBlank() && !ITEM.containsMatchIn(it) } + exercises + "")
        val made = listOf(title) + exercises + ""
        val part = HealthNotes.part(text, CURRENT) ?: return text.trimEnd() + eol + eol + (listOf(if (pt) "## Atual" else "## Current") + made).joinToString(eol)
        var end = part.to
        while (end > part.from && lines[end - 1].isBlank()) end--
        return swap(end, part.to, listOf("") + made)
    }

    // --- A plan in blocks ---

    private val LEVEL = Regex("""^(#{1,6})\s""")
    private val BOLD = Regex("""^\*\*(.+)\*\*$""")
    private fun level(line: String) = LEVEL.find(line)?.groupValues?.get(1)?.length ?: 0
    private fun trimmed(lines: List<String>) = lines.dropWhile(String::isBlank).dropLastWhile(String::isBlank)
    /** The lines with their headings moved, so that the highest is at [to]. */
    private fun moved(lines: List<String>, to: Int): List<String> {
        val by = to - (lines.map(::level).filter { it > 0 }.minOrNull() ?: return lines)
        return lines.map { l -> level(l).let { if (it > 0) "#".repeat(minOf(6, it + by)) + l.drop(it) else l } }
    }

    private class Block(val name: String, val from: Int, val to: Int)

    /** The first block to come that has workouts in it. */
    private fun block(text: String): Block? {
        val seen = HealthNotes.withoutAsides(text)
        val part = HealthNotes.part(seen, NEXT) ?: return null
        // One part inside the other isn't a plan in blocks: moving a block would lose its place.
        val current = HealthNotes.part(seen, CURRENT)
        if (current != null && part.from <= current.to && current.from <= part.to && part.from - 1 != current.to && current.from - 1 != part.to) return null
        var at = part.from
        while (at < part.to) {
            val high = level(part.lines[at])
            if (high == 0) { at++; continue }
            val end = (at + 1 until part.to).firstOrNull { level(part.lines[it]) in 1..high } ?: part.to
            if (part.lines.subList(at + 1, end).any { level(it) > 0 }) return Block(part.lines[at].replace(Regex("""^#+\s+"""), "").replace(Regex("""\s+#*\s*$"""), ""), at, end)
            at = end
        }
        return null
    }

    /** The name of the block to come; null: there is none to start. */
    fun nextBlock(text: String): String? = block(text)?.name

    /** Where the block being done says its name: a line in bold before the workouts of Current. */
    private fun nameAt(lines: List<String>) = lines.takeWhile { level(it) == 0 }.indexOfFirst { BOLD.containsMatchIn(it.trim()) }
    private fun nameIn(line: String) = BOLD.find(line.trim())!!.groupValues[1]
    fun currentBlock(text: String): String? {
        val part = HealthNotes.part(HealthNotes.withoutAsides(text), CURRENT) ?: return null
        val lines = part.lines.subList(part.from, part.to)
        return nameAt(lines).takeIf { it >= 0 }?.let { nameIn(lines[it]) }
    }

    /** The note with the next block, called [was], under Current, and what was there under Before: nothing is thrown away. */
    fun next(text: String, was: String, today: LocalDate): String {
        val block = block(text)?.takeIf { it.name == was } ?: throw Refused(Refusal.NOTE_CHANGED)
        val lines = HealthNotes.lines(text).toMutableList()
        fun find(heading: Regex) = HealthNotes.part(lines.joinToString("\n"), heading)
        val its = lines.subList(block.from + 1, block.to).toList()
        lines.subList(block.from, block.to).clear()

        // In the note's own language, which needn't be the settings'.
        val part = find(CURRENT)
        val pt = Regex("atual|agora|seguinte|pr[óo]ximo", RegexOption.IGNORE_CASE).containsMatchIn(lines[(part ?: find(NEXT)!!).from - 1])
        val high = part?.let { level(lines[it.from - 1]) } ?: 2
        val old = part?.let { p -> trimmed(lines.subList(p.from, p.to).filter { !Regex("""^(since|desde):\s*$""", RegexOption.IGNORE_CASE).containsMatchIn(it.trim()) }) }.orEmpty().toMutableList()
        val first = its.indexOfFirst { level(it) > 0 }
        val said = trimmed(its.take(first))
        val now = listOf("${if (pt) "Desde" else "Since"}: $today", "", "**${block.name}**", "") + (if (said.isEmpty()) said else said + "") + trimmed(moved(its.drop(first), maxOf(3, high + 1))) + ""
        if (part != null) {
            lines.subList(part.from, part.to).clear()
            lines.addAll(part.from, now)
        } else lines.addAll(find(NEXT)!!.from - 1, listOf(if (pt) "## Atual" else "## Current") + now)

        if (old.isNotEmpty()) {
            val at = nameAt(old)
            val title = if (at < 0) "${if (pt) "Até" else "Until"} $today" else nameIn(old[at])
            if (at >= 0) repeat(if (old.getOrNull(at + 1)?.isBlank() == true) 2 else 1) { old.removeAt(at) }
            val before = find(BEFORE)
            val under = before?.let { level(lines[it.from - 1]) } ?: 2
            val kept = listOf("#".repeat(minOf(6, under + 1)) + " $title") + trimmed(moved(old, under + 2)) + ""
            if (before != null) lines.addAll(before.from, kept)
            else {
                while (lines.lastOrNull()?.isBlank() == true) lines.removeAt(lines.lastIndex)
                lines.addAll(listOf("", if (pt) "## Anteriores" else "## Before") + kept)
            }
        }
        if (text.endsWith("\n") && lines.lastOrNull()?.isNotEmpty() == true) lines += ""
        return lines.joinToString(HealthNotes.eol(text))
    }

    fun monday(today: LocalDate): LocalDate = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))

    /**
     * The workout of the plan an entry of the log is, by its title: the workout's name, alone or before what this app recorded
     * ("Legs · Strength training 45 min"). With two that fit, the longer name.
     */
    fun workoutOf(plan: List<PlanWorkout>, title: String): PlanWorkout? {
        val said = HealthNotes.fold(title).trim()
        return plan.filter { w -> HealthNotes.fold(w.name).trim().let { said == it || said.startsWith("$it · ") } }.maxByOrNull { it.name.length }
    }

    /** The plan with what of it is in the log this week. [log]: the training log's months of this week. */
    fun week(plan: List<PlanWorkout>, log: List<String>, today: LocalDate): List<PlannedWorkout> {
        val said = log.flatMap(Health::logged).filter { it.date in monday(today)..today }
        return plan.map { w ->
            val last = said.filter { e -> workoutOf(plan, e.routine)?.let { HealthNotes.fold(it.name).trim() } == HealthNotes.fold(w.name).trim() }.maxByOrNull { it.date }
            PlannedWorkout(w, last?.date, last?.energy)
        }
    }
}

data class PeriodSpan(val start: LocalDate, val end: LocalDate)
/** Averages; none with fewer than three days to go by. */
data class HowItWent(val sleep: Double?, val energy: Double?)
/** Where the cycle is today. [length]: the average one, in days. [bleeding]: the days of this one's period. [periods]: the last ones, the newest first. */
data class Course(val day: Int?, val periodDay: Int?, val next: LocalDate?, val length: Int?, val bleeding: Int, val periods: List<PeriodSpan>, val during: HowItWent? = null, val others: HowItWent? = null, /** How many days a period usually lasts. */ val lasts: Int? = null, /** Whether its days can be written. */ val writes: Boolean = false, /** Health Connect is asked for the period, and there is none anywhere. */ val phoneHasNone: Boolean = false)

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

    /** How many days a period usually lasts, from the last ones over by [date]: one that may still be going on says nothing yet. */
    private fun usualLength(all: List<PeriodSpan>, date: LocalDate): Int? =
        all.filter { between(it.end, date) > GAP + 1 }.takeLast(LAST).map { between(it.start, it.end) + 1 }.takeIf { it.isNotEmpty() }?.average()?.let { Math.round(it).toInt() }

    fun course(days: Collection<LocalDate>, today: LocalDate): Course {
        val all = periods(days)
        val length = all.zipWithNext { a, b -> between(a.start, b.start) }.filter { it in LENGTHS }.takeLast(LAST).takeIf { it.isNotEmpty() }?.average()?.let { Math.round(it).toInt() }
        val period = all.lastOrNull { it.start <= today }
        val day = period?.let { between(it.start, today) + 1 }?.takeIf { it <= LENGTHS.last }
        return Course(
            day, day?.takeIf { today <= period.end || today in days }, if (day == null) null else length?.let { period.start.plusDays(it.toLong()) }, length,
            if (day == null) 0 else between(all.last().start, all.last().end) + 1, all.takeLast(3).reversed(), lasts = usualLength(all, today),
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

    /**
     * The days to write a period in, and those to take it from. With [was], a period there is gets other first and last days: the
     * days it no longer has are taken out, and a day missing in the middle of it stays so.
     */
    fun change(from: LocalDate, to: LocalDate, was: PeriodSpan?, on: Boolean, today: LocalDate): Pair<List<LocalDate>, List<LocalDate>> {
        val days = daysOf(from, to, today)
        if (was == null) return if (on) days to emptyList() else emptyList<LocalDate>() to days
        val had = (0L..between(was.start, was.end)).map(was.start::plusDays)
        return days.filter { it !in had || it == from || it == to } to had.filter { it !in days }
    }

    /** The last day of a period that begins on [first], when they usually last [lasts] days: never after today. */
    fun lastDay(first: LocalDate, lasts: Int, today: LocalDate): LocalDate = minOf(first.plusDays(lasts - 1L), today)
}

/** A health habit that is ticked or not. [days]: the last seven; null: there is no note of that day. */
data class HabitTicks(val name: String, val days: List<Boolean?>, val month: Int)

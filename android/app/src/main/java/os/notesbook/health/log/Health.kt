// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/** Where a habit's level or goal is: a property of the habits note, or the usual number. [rises]: each one is above the one before. */
data class HealthMark(val name: String, val property: String, val default: Double, val rises: Boolean = false)

/** What the health page needs of the PC's settings: its files, with YYYY-MM for the month, and its habits. */
data class HealthWords(
    val training: String, val log: String, val sleep: String, val habits: List<String>,
    val steps: List<HealthMark>, val sleepMarks: List<HealthMark>,
    /** Where the period's days are: a property of the days, a file of this app's. */
    val cycleProperty: String? = null, val cycleFile: String? = null,
    /** The notes made each month, with YYYY-MM for it, and the medication's, when it was chosen. */
    val months: List<String> = emptyList(), val medication: String? = null,
    /** The tasks followed here, without a habit, by their titles. */
    val tasks: List<String> = emptyList(),
) {
    companion object {
        fun of(said: Any?, inside: (String) -> Boolean): HealthWords? {
            val h = said as? Map<*, *> ?: return null
            fun path(m: Map<*, *>, key: String) = (m[key] as? String)?.replace('\\', '/')?.trim('/')?.takeIf { it.isNotEmpty() && inside(it) }
            fun marks(key: String) = ((h["marks"] as? Map<*, *>)?.get(key) as? List<*>).orEmpty().mapNotNull { m ->
                (m as? Map<*, *>)?.let { HealthMark(it["name"] as? String ?: return@let null, it["property"] as? String ?: return@let null, it["default"] as? Double ?: return@let null, it["rises"] == true) }
            }
            val cycle = h["cycle"] as? Map<*, *>
            return HealthWords(
                path(h, "training") ?: return null, path(h, "log") ?: return null, path(h, "sleep") ?: return null, (h["habits"] as? List<*>).orEmpty().filterIsInstance<String>(),
                marks("steps"), marks("sleep"), cycle?.get("property") as? String, cycle?.let { path(it, "file") },
                (h["months"] as? List<*>).orEmpty().filterIsInstance<String>().filter(inside), path(h, "medication"),
                (h["tasks"] as? List<*>).orEmpty().filterIsInstance<String>().filter(String::isNotBlank),
            )
        }
    }
}

data class PhoneSession(val name: String, val minutes: Int)
/** A day as this app wrote it: [other] workouts are the ones whose line couldn't be read. */
data class PhoneDay(val steps: Int? = null, val sessions: List<PhoneSession> = emptyList(), val other: Int = 0)

data class HealthDay(val date: LocalDate, val workouts: List<String>, val steps: Int?, /** Hours. */ val sleep: Double?, /** A day of the period. */ val period: Boolean = false)

/** [n]: which of the day's entries it is in the training log; null while the log has none. */
data class LoggedWorkout(
    val date: LocalDate, val title: String, val minutes: Int?, val n: Int?, val energy: Int?, val words: String,
    /** What this app recorded, when this is its entry; and the workout of the plan joined to it. */
    val record: String? = null, val plan: String? = null,
    /** What this app recorded that day, when no entry says it: a workout of the plan written by itself can get it. */
    val beside: String? = null,
)

data class HealthMonth(
    val month: YearMonth, val sessions: Int, val minutes: Int, val before: Int, val minutesBefore: Int, val workouts: List<LoggedWorkout>,
    /** Whether the month has a training log to write in. */
    val log: Boolean,
    /** Each day up to today. */
    val days: List<HealthDay> = emptyList(), /** Each day's own note, when it's there. */ val notes: Map<LocalDate, String> = emptyMap(),
)

data class HealthPage(
    val week: List<HealthDay>, val steps: List<Pair<String, Double>>, val sleep: List<Pair<String, Double>>, val month: HealthMonth,
    /** The user's own notes: the month's, the medication's, the appointments still to come and the ones gone by. */
    val own: MonthNote? = null, val medication: Medication? = null, val coming: List<Appointment> = emptyList(), val past: List<Appointment> = emptyList(),
    val routine: Routine? = null, val goals: Goals? = null,
    val ticks: List<HabitTicks> = emptyList(), val course: Course? = null, val plan: List<PlannedWorkout> = emptyList(),
    /** The plan's block being done, and the one to come. */
    val block: String? = null, val nextBlock: String? = null,
) {
    /** The notes that have a place of their own on the page. */
    val placed get() = listOfNotNull(medication?.note, routine?.note, goals?.note) + coming.map { it.path } + past.map { it.path }
}

/**
 * The health page of the notebook on the PC (src/notebookHealth.ts): the numbers as they are written, and what is
 * written of each workout in the training log. Both are tested on test/fixtures/health-page.json.
 */
object Health {
    fun file(pattern: String, month: YearMonth) = pattern.replace("YYYY-MM", month.toString())
    private fun lines(text: String) = text.split(Regex("\r?\n"))
    private fun date(s: String) = runCatching { LocalDate.parse(s) }.getOrNull()

    // --- This app's own files -------------------------------------------------------------------------------------------------

    private val DAY = Regex("""^###[ \t]+(\d{4}-\d{2}-\d{2})[ \t]*$""")
    private val STEPS = Regex("""^- (?:Passos|Steps):""")
    private val STEPS_LINE = Regex("""^- (?:Passos|Steps):[ \t]*(\d+)[ \t]*$""")
    private val SESSION = Regex("""^- \d{1,2}:\d{2}[–-]\d{1,2}:\d{2} · (.*) · (.*) · (\d+) min[ \t]*$""")

    fun phoneLog(text: String): Map<LocalDate, PhoneDay> {
        val days = mutableMapOf<LocalDate, PhoneDay>()
        var day: LocalDate? = null
        for (l in lines(text)) {
            val heading = DAY.find(l)
            if (heading != null) { day = date(heading.groupValues[1])?.also { days.getOrPut(it) { PhoneDay() } }; continue }
            if (Regex("^#{1,6}[ \t]").containsMatchIn(l)) day = null
            val now = day ?: continue
            if (!l.startsWith("- ")) continue
            val its = days.getValue(now)
            val steps = STEPS_LINE.find(l)
            val session = SESSION.find(l)
            if (steps != null) days[now] = its.copy(steps = steps.groupValues[1].toIntOrNull())
            else if (!STEPS.containsMatchIn(l)) days[now] = if (session != null) its.copy(sessions = its.sessions + PhoneSession(session.groupValues[1], session.groupValues[3].toInt())) else its.copy(other = its.other + 1)
        }
        return days
    }

    private val DATA = Regex("""^- (\d{4}-\d{2}-\d{2}) · (.*?)[ \t]*$""")
    fun sleep(text: String): Map<LocalDate, Double> = lines(text).mapNotNull { DATA.find(it)?.destructured }.mapNotNull { (day, said) ->
        val hours = said.split(" · ").firstNotNullOfOrNull { Regex("""^duration (-?\d+(?:\.\d+)?)(?: \S+)?$""").find(it.trim()) }?.groupValues?.get(1)?.toDoubleOrNull()
        date(day)?.let { d -> hours?.let { d to it } }
    }.toMap()
    fun periodDays(text: String): List<LocalDate> = lines(text).mapNotNull { DATA.find(it)?.destructured }.mapNotNull { (day, said) -> if (said == "no data") null else date(day) }

    // --- The training log -------------------------------------------------------------------------------------------------------

    private class Entry(val date: LocalDate, val routine: String, val energy: Int?, val words: String, val from: Int, val to: Int, val energyAt: Int)
    private val ENTRY = Regex("""^###[ \t]+(\d{4}-\d{2}-\d{2})(?:[ \t]*[·-][ \t]*(.*?))?[ \t]*$""")
    private val ENERGY = Regex("""^(\s*(?:energy|energia)\s*:\s*)(\d*)(?=\s*/\s*5)""", RegexOption.IGNORE_CASE)
    private val ASIDE = Regex("%%[\\s\\S]*?%%")

    /** The log's entries, each with the lines it takes: an example in an aside isn't one. */
    private fun entries(text: String): List<Entry> {
        val lines = lines(text)
        val seen = lines(ASIDE.replace(text) { m -> m.value.replace(Regex("[^\r\n]"), " ") })
        return seen.indices.mapNotNull { i ->
            val (day, routine) = ENTRY.find(seen[i])?.destructured ?: return@mapNotNull null
            val to = (i + 1 until seen.size).firstOrNull { Regex("""^#{1,6}\s""").containsMatchIn(seen[it]) } ?: lines.size
            val at = (i + 1 until to).firstOrNull { ENERGY.containsMatchIn(seen[it]) } ?: -1
            val energy = if (at < 0) null else ENERGY.find(lines[at])?.groupValues?.get(2)?.toIntOrNull()?.takeIf { it in 1..5 }
            Entry(date(day) ?: return@mapNotNull null, routine.trim(), energy, (i + 1 until to).filter { it != at }.joinToString("\n") { lines[it] }.trim(), i, to, at)
        }
    }

    /** What the log says of a day's workout. */
    data class Logged(val date: LocalDate, val routine: String, val energy: Int?)
    fun logged(text: String): List<Logged> = entries(text).map { Logged(it.date, it.routine, it.energy) }

    /** The log with a workout of the plan in it, with its exercises to correct there; once a day. */
    fun withPlanned(text: String, date: LocalDate, workout: PlanWorkout, pt: Boolean, cycleDay: String?): String {
        if (entries(text).any { it.date == date && HealthPlan.workoutOf(listOf(workout), it.routine) != null }) throw Refused(Refusal.LOGGED)
        val next = withEntry(text, date, workout.name, pt, cycleDay)
        if (workout.exercises.isEmpty()) return next
        return written(next, date, entries(next).filter { it.date == date }.indexOfFirst { it.routine == workout.name }, null, workout.exercises.joinToString("\n") { "- $it" }, "", null, pt, null)
    }

    /**
     * An entry's title split where this app's [sessions] begin, which are all of the rest: what is before them is the workout
     * of the plan the record was joined to ("Legs · Strength training 45 min"), or "". Null without the sessions.
     */
    internal fun recordIn(title: String, sessions: List<String>): String? {
        fun whole(rest: String): Boolean = sessions.any { s -> rest == s || (rest.startsWith("$s · ") && whole(rest.substring(s.length + 3))) }
        var at = 0
        while (true) {
            if (whole(title.substring(at))) return title.substring(0, maxOf(0, at - 3))
            val next = title.indexOf(" · ", at)
            if (next < 0) return null
            at = next + 3
        }
    }

    /**
     * The log with the [n]th entry of a day joined to the plan's workout called [name], or to none: planJoined in
     * src/notebookHealth.ts. [was]: its words, as the page showed them.
     */
    fun joined(text: String, date: LocalDate, n: Int, name: String?, was: String, plan: List<PlanWorkout>, sessions: List<String>, pt: Boolean, cycleDay: String?): String {
        val workout = name?.let { its -> plan.find { it.name == its } ?: throw Refused(Refusal.NOTE_CHANGED) }
        if (sessions.isEmpty()) throw Refused(Refusal.NOTE_CHANGED)
        val record = sessions.joinToString(" · ")
        var log = text
        if (n == 0 && entries(log).none { it.date == date }) log = withEntry(log, date, record, pt, cycleDay)
        val all = entries(log).filter { it.date == date }
        val e = all.getOrNull(n)?.takeIf { it.words == was.trim() } ?: throw Refused(Refusal.NOTE_CHANGED)
        fun same(title: String, w: PlanWorkout?) = w != null && HealthNotes.fold(title).trim() == HealthNotes.fold(w.name).trim()
        val split = recordIn(e.routine, sessions)
        // The record's own entry, or the plan's workout written by itself, which gets the record. No other is touched.
        if (split == null && !same(e.routine, workout)) throw Refused(Refusal.NOTE_CHANGED)
        fun list(w: PlanWorkout?) = w?.exercises.orEmpty().let { x -> if (x.isEmpty()) "" else typed(x.joinToString("\n") { "- $it" }).joinToString("\n") }
        val named = if (pt) "Energia" else "Energy"
        var words = e.words
        var energy = e.energy
        var other: Entry? = null
        if (split != null && !same(split, workout)) {
            // The exercises of the workout it was joined to go with it, unless they were corrected.
            val its = list(plan.find { same(split, it) })
            if (its.isNotEmpty() && "$words\n".startsWith("$its\n")) words = words.substring(its.length).trim()
            // The same workout said to be done, in an entry of its own: the two become one.
            other = all.find { it !== e && same(it.routine, workout) }
            val more = other?.energy?.takeIf { energy != null && it != energy }?.let { "$named: $it/5" }.orEmpty()
            words = listOf(other?.words ?: list(workout), more, words).filter { it.isNotEmpty() }.joinToString("\n")
            energy = energy ?: other?.energy
        }
        val lines = lines(log).toMutableList()
        val said = if (e.energyAt >= 0) listOf(ENERGY.replace(lines[e.energyAt]) { it.groupValues[1] + (energy ?: "") }) else listOfNotNull(energy?.let { "$named: $it/5" })
        val entry = listOf("### $date · ${workout?.let { "${it.name} · " }.orEmpty()}$record") + said + (if (words.isEmpty()) emptyList() else words.split("\n")) + ""
        for ((at, to) in listOfNotNull(e to entry, other?.let { it to emptyList<String>() }).sortedByDescending { it.first.from }) {
            repeat(at.to - at.from) { lines.removeAt(at.from) }
            lines.addAll(at.from, to)
        }
        return lines.joinToString(if ("\r\n" in log) "\r\n" else "\n")
    }

    /** The titles of a day's sessions, those that have a name. */
    fun sessionsOf(day: PhoneDay?): List<String> = day?.sessions.orEmpty().map(::title)

    /** The ticked habits' last seven days and this month's count. [value]: what a day says of one; null without its note. */
    fun ticks(habits: List<DayHabit>, today: LocalDate, value: (LocalDate, DayHabit) -> String?): List<HabitTicks> = habits.map { h ->
        fun done(d: LocalDate) = value(d, h)?.let { DayNote.done(h, it, null) }
        HabitTicks(h.name, (6L downTo 0L).map { done(today.minusDays(it)) }, (1..today.dayOfMonth).count { done(today.withDayOfMonth(it)) == true })
    }

    private fun title(s: PhoneSession) = "${s.name} ${s.minutes} min"
    private const val UNNAMED = "🏋️"

    /** A day's workouts: this app's when it recorded any, the log's otherwise. Each with its minutes, when known. */
    private fun sessions(day: PhoneDay?, own: List<Entry>): List<Pair<String, Int?>> = when {
        day != null && day.sessions.isNotEmpty() -> day.sessions.map { title(it) to it.minutes }
        day != null && day.other > 0 -> List(day.other) { UNNAMED to null }
        else -> own.map { it.routine.ifEmpty { UNNAMED } to null }
    }

    /** The title of the entry made for a day this app recorded. */
    fun title(day: PhoneDay?): String? = sessions(day, emptyList()).takeIf { it.isNotEmpty() }?.joinToString(" · ") { it.first }

    /** Some days, from their months' files. */
    fun days(dates: List<LocalDate>, log: (YearMonth) -> String, sleep: (YearMonth) -> String, training: (YearMonth) -> String): List<HealthDay> =
        dates.groupBy(YearMonth::from).flatMap { (month, days) ->
            val phone = phoneLog(log(month))
            val slept = sleep(sleep(month))
            val own = entries(training(month))
            days.map { d ->
                val said = phone[d]?.sessions.orEmpty().map(::title)
                // An entry made for this app's sessions is those sessions, not one more; a workout of the plan joined to them is said with them.
                val (made, more) = own.filter { it.date == d }.partition { recordIn(it.routine, said) != null }
                val joined = made.firstNotNullOfOrNull { e -> recordIn(e.routine, said)?.takeIf { it.isNotEmpty() } }
                HealthDay(d, more.map { it.routine.ifEmpty { UNNAMED } } + said.mapIndexed { i, s -> if (i == 0 && joined != null) "$joined · $s" else s }, phone[d]?.steps, slept[d])
            }
        }.sortedBy { it.date }

    fun month(
        month: YearMonth, today: LocalDate, log: (YearMonth) -> String, training: (YearMonth) -> String?, sleep: (YearMonth) -> String = { "" },
        period: Set<LocalDate> = emptySet(), notes: Map<LocalDate, String> = emptyMap(),
    ): HealthMonth {
        fun all(m: YearMonth): List<Triple<LocalDate, List<Pair<String, Int?>>, List<Entry>>> {
            val phone = phoneLog(log(m))
            val own = entries(training(m).orEmpty()).groupBy { it.date }
            return (1..m.lengthOfMonth()).map(m::atDay).filter { it <= today }.map { d -> Triple(d, sessions(phone[d], own[d].orEmpty()), own[d].orEmpty()) }
        }
        val phone = phoneLog(log(month))
        val days = all(month)
        val before = all(month.minusMonths(1))
        fun total(s: List<Pair<String, Int?>>) = s.sumOf { it.second ?: 0 }
        val workouts = days.reversed().flatMap { (date, did, own) ->
            val minutes = total(did).takeIf { it > 0 }
            val whole = did.joinToString(" · ") { it.first }
            val record = whole.takeIf { phone[date]?.sessions.orEmpty().isNotEmpty() }
            if (own.isEmpty()) return@flatMap if (did.isEmpty()) emptyList() else listOf(LoggedWorkout(date, whole, minutes, null, null, "", record))
            val splits = own.map { e -> if (record == null) null else recordIn(e.routine, did.map { it.first }) }
            own.mapIndexed { n, e ->
                val split = splits[n]
                val plan = split?.takeIf { it.isNotEmpty() }
                // An entry made from this app's sessions says all of them, also those recorded after it was made.
                val title = if (split != null && own.size == 1) listOfNotNull(plan, record).joinToString(" · ") else e.routine
                LoggedWorkout(date, title, minutes.takeIf { own.size == 1 }, n, e.energy, e.words, record.takeIf { split != null }, plan, record.takeIf { splits.all { it == null } })
            }
        }
        return HealthMonth(month, days.sumOf { it.second.size }, days.sumOf { total(it.second) }, before.sumOf { it.second.size }, before.sumOf { total(it.second) }, workouts, training(month) != null,
            days(days.map { it.first }, log, sleep) { training(it).orEmpty() }.map { it.copy(period = it.date in period) }, notes)
    }

    /** The marks' numbers, as the habits note says them; levels that don't go up are not to be trusted. */
    fun marks(all: List<HealthMark>, habitsNote: String): List<Pair<String, Double>> {
        val said = all.map { m -> DayNote.property(habitsNote, m.property)?.let(DayNote::number)?.takeIf { it > 0 } ?: m.default }
        val rising = all.indices.filter { all[it].rises }
        val wrong = rising.zipWithNext().any { (a, b) -> said[a] >= said[b] }
        return all.mapIndexed { i, m -> m.name to if (wrong && m.rises) m.default else said[i] }
    }

    // --- What is written ----------------------------------------------------------------------------------------------------------

    private const val MOST = 5000
    internal fun typed(s: String) = s.take(MOST).replace(Regex("\r\n?"), "\n").trim().split("\n").map { it.trimEnd().replace(Regex("""^(\s*)#"""), "$1\\\\#").replace("%%", "%") }

    /**
     * The log with the energy (0: none) or the words of a day's entry, the [n]th of that day. A day this app recorded
     * and the log hasn't gets its entry first, called [title]. [was]: the words as the page showed them.
     */
    fun written(text: String, date: LocalDate, n: Int, energy: Int?, words: String?, was: String, title: String?, pt: Boolean, cycleDay: String?): String {
        var log = text
        var e = entries(log).filter { it.date == date }.getOrNull(n)
        if (e == null && n == 0 && title != null) {
            log = withEntry(log, date, title, pt, cycleDay)
            e = entries(log).firstOrNull { it.date == date }
        }
        if (e == null) throw Refused(Refusal.NOTE_CHANGED)
        val lines = lines(log).toMutableList()
        if (energy != null) {
            require(energy in 0..5)
            val says = if (energy == 0) "" else "$energy"
            if (e.energyAt >= 0) lines[e.energyAt] = ENERGY.replace(lines[e.energyAt]) { it.groupValues[1] + says }
            else lines.add(e.from + 1, "${if (pt) "Energia" else "Energy"}: $says/5")
        }
        if (words != null) {
            if (e.words != was.trim()) throw Refused(Refusal.NOTE_CHANGED)
            val its = typed(words)
            val kept = (if (e.energyAt >= 0) listOf(lines[e.energyAt]) else emptyList()) + (if (its.joinToString("").isEmpty()) emptyList() else its) + ""
            repeat(e.to - e.from - 1) { lines.removeAt(e.from + 1) }
            lines.addAll(e.from + 1, kept)
        }
        return lines.joinToString(if ("\r\n" in log) "\r\n" else "\n")
    }

    /** [cycleDay]: null when the cycle isn't read, "" when its day can't be told. With an entry ready to fill in, before the first one of an earlier day, or at the end (addStubs in src/trainingMonth.ts). */
    private fun withEntry(text: String, date: LocalDate, title: String, pt: Boolean, cycleDay: String?): String {
        val eol = if ("\r\n" in text) "\r\n" else "\n"
        val lines = lines(text).toMutableList()
        val entry = listOf("### $date · $title", (if (pt) "Energia: /5" else "Energy: /5") + cycleDay?.let { (if (pt) " · Ciclo: dia " else " · Cycle: day ") + it }.orEmpty(), "")
        var aside = false
        val at = lines.indices.firstOrNull { i ->
            val heading = if (aside) null else Regex("""^###[ \t]+(\d{4}-\d{2}-\d{2})\b""").find(lines[i])
            if (Regex("%%").findAll(lines[i]).count() % 2 == 1) aside = !aside
            heading != null && heading.groupValues[1] < "$date"
        }
        if (at == null) {
            while (lines.isNotEmpty() && lines.last().isEmpty()) lines.removeAt(lines.lastIndex)
            lines += listOf("") + entry
        } else lines.addAll(at, entry)
        return lines.joinToString(eol).trimEnd('\r', '\n') + eol
    }

    /** Whether a day's property says it's one of the period. */
    fun isPeriod(value: String?) = (value ?: "").trim().lowercase().replace(Regex("^[\"']|[\"']$"), "") !in listOf("", "false", "no", "não", "nao", "0", "null", "[]")

    /** A day's note with the period, or without it. What it already says of it (`heavy`) stays. */
    fun withPeriod(text: String, key: String, on: Boolean): String {
        val said = DayNote.property(text, key)
        return if (if (on) isPeriod(said) else said == null) text else DayNote.withProperties(text, mapOf(key to "$on"))
    }

    /** The day of the cycle [date] is, as the PC writes in a new entry (src/cycle.ts); null when it can't be told. */
    fun cycleDay(period: Collection<LocalDate>, date: LocalDate): Int? {
        val starts = mutableListOf<LocalDate>()
        var last: LocalDate? = null
        for (d in period.toSortedSet()) {
            if (last == null || ChronoUnit.DAYS.between(last, d) > 3) starts += d
            last = d
        }
        return starts.lastOrNull { it <= date }?.let { ChronoUnit.DAYS.between(it, date).toInt() + 1 }?.takeIf { it <= 60 }
    }

    /** How far back the days are read for the cycle. */
    const val CYCLE_DAYS = 200L
}

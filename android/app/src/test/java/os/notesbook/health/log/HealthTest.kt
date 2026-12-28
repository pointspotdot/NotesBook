// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.YearMonth

/** The health page: the same the PC makes of the same files (test/notebookHealth.test.ts writes the examples). */
class HealthTest {
    private val said = Json(File("../../test/fixtures/health-page.json").readText()).document() as Map<*, *>
    private val files = (said["files"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val today = LocalDate.parse(said["today"] as String)
    private val words = HealthWords.of(said["health"]) { true }!!
    private fun file(pattern: String): (YearMonth) -> String? = { files[Health.file(pattern, it)] }
    private fun text(pattern: String): (YearMonth) -> String = { files[Health.file(pattern, it)].orEmpty() }
    private fun list(v: Any?) = (v as List<*>).map { it as Map<*, *> }
    /** The cycle's day in a new entry: null when it isn't read, "" when it can't be told. */
    private fun cycle(v: Any?) = (v as? Number)?.toInt()?.toString() ?: v as String?
    /** With every number alike, however it was read. */
    private fun plain(m: Map<*, *>) = m.entries.joinToString(", ") { (k, v) -> "$k=${(v as? Number)?.toDouble() ?: v}" }

    @Test fun `the week and its marks are the PC's`() {
        val week = Health.days((6L downTo 0L).map(today::minusDays), text(words.log), text(words.sleep), text(words.training))
        assertEquals(list(said["week"]).joinToString("\n", transform = ::plain), week.joinToString("\n") { plain(mapOf("date" to it.date, "workouts" to it.workouts, "steps" to it.steps, "sleep" to it.sleep)) })
        val marks = said["marks"] as Map<*, *>
        for ((mine, theirs) in listOf(words.steps to "steps", words.sleepMarks to "sleep"))
            assertEquals(list(marks[theirs]).map { it["name"] to it["at"] }, Health.marks(mine, said["goals"] as String))
    }

    @Test fun `the months are the PC's`() {
        for (m in list(said["months"])) {
            val mine = Health.month(YearMonth.parse(m["month"] as String), today, text(words.log), file(words.training), text(words.sleep), Health.periodDays(text(words.cycleFile!!)(YearMonth.parse(m["month"] as String))).toSet())
            assertEquals(list(m["days"]).joinToString("\n", transform = ::plain), mine.days.joinToString("\n") { plain(mapOf("date" to it.date, "workouts" to it.workouts, "steps" to it.steps, "sleep" to it.sleep, "period" to it.period)) })
            assertEquals(listOf(m["sessions"], m["minutes"], m["before"], m["minutesBefore"]).map { (it as Number).toInt() } to m["log"], listOf(mine.sessions, mine.minutes, mine.before, mine.minutesBefore) to mine.log)
            assertEquals(list(m["workouts"]).joinToString("\n", transform = ::plain), mine.workouts.joinToString("\n") {
                plain(mapOf("date" to it.date, "title" to it.title, "minutes" to it.minutes, "n" to it.n, "energy" to it.energy, "words" to it.words, "record" to it.record, "plan" to it.plan, "beside" to it.beside))
            })
        }
    }

    @Test fun `the energy and the words are written as on the PC`() {
        for (c in list(said["sets"])) {
            fun number(key: String) = (c[key] as? Number)?.toInt()
            val after = runCatching { Health.written(c["text"] as String, LocalDate.parse(c["date"] as String), number("n")!!, number("energy"), c["words"] as String?, c["was"] as? String ?: "", c["title"] as String?, c["language"] == "pt", cycle(c["cycle"])) }
            assertEquals(plain(c), c["after"], after.getOrNull())
            if (c["after"] == null) assertEquals(Refusal.NOTE_CHANGED, (after.exceptionOrNull() as Refused).why)
        }
    }

    @Test fun `a workout of the plan is joined to the record as on the PC`() {
        val plan = list(said["plan"]).map { w -> PlanWorkout(emptyList(), w["name"] as String, (w["exercises"] as List<*>).map { it as String }) }
        for (c in list(said["joins"])) {
            val after = runCatching {
                Health.joined(c["text"] as String, LocalDate.parse(c["date"] as String), (c["n"] as Number).toInt(), (c["name"] as String).ifEmpty { null }, c["was"] as String, plan, (c["sessions"] as List<*>).map { it as String }, c["language"] == "pt", cycle(c["cycle"]))
            }
            assertEquals(plain(c), c["after"], after.getOrNull())
            if (c["after"] == null) assertEquals(Refusal.NOTE_CHANGED, (after.exceptionOrNull() as Refused).why)
        }
    }

    @Test fun `the day of the cycle is the PC's`() {
        val period = (said["period"] as List<*>).map { LocalDate.parse(it as String) }
        for ((day, n) in said["cycle"] as Map<*, *>) assertEquals("$day", (n as Number?)?.toInt(), Health.cycleDay(period, LocalDate.parse(day as String)))
        assertEquals(listOf(true, false, false, true), listOf("true", " No ", null, "light").map(Health::isPeriod))
        assertEquals("period", words.cycleProperty)
        assertEquals(listOf(today), Health.periodDays("- $today · light\n- 2027-03-09 · no data\n"))
        assertNull(HealthWords.of(mapOf("log" to "a")) { true })
    }
}

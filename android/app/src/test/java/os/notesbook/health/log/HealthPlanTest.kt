// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The training plan, the cycle and the followed tasks: as on the PC (test/healthPlan.test.ts writes the examples). */
class HealthPlanTest {
    private val said = Json(File("../../test/fixtures/health-plan.json").readText()).document() as Map<*, *>
    private fun list(v: Any?) = (v as List<*>).map { it as Map<*, *> }
    private fun day(v: Any?) = (v as String?)?.let(LocalDate::parse)
    private fun strings(v: Any?) = (v as List<*>).map { it as String }
    private fun ints(v: Any?) = (v as List<*>).map { (it as Number).toInt() }
    private fun tried(why: List<Refusal>, run: () -> String) = try { run() } catch (e: Refused) { assert(e.why in why) { e.why }; null }

    @Test fun `the plan is read as the PC does`() {
        for (c in list(said["plans"]))
            assertEquals("$c", list(c["plan"]).map { PlanWorkout(ints(it["days"]), it["name"] as String, strings(it["exercises"]), it["time"] as String?, it["links"]?.let(::strings).orEmpty()) }, HealthPlan.read(c["text"] as String))
    }

    @Test fun `it is written as the PC does`() {
        for (c in list(said["sets"])) {
            val to = c["to"] as Map<*, *>
            val workout = if (to["remove"] == true) null else PlanWorkout(ints(to["days"]), to["name"] as String, (to["exercises"] as String).split("\n"), to["time"] as String?)
            assertEquals("$c", c["after"], tried(listOf(Refusal.EMPTY, Refusal.NOTE_CHANGED, Refusal.BAD_HOUR, Refusal.HOUR_ALONE)) { HealthPlan.with(c["text"] as String, workout, (to["at"] as Number?)?.toInt(), to["was"] as String? ?: "", c["language"] == "pt") })
        }
        for (c in list(said["logged"])) {
            val w = c["workout"] as Map<*, *>
            assertEquals("$c", c["after"], tried(listOf(Refusal.LOGGED)) { Health.withPlanned(c["text"] as String, LocalDate.parse("2027-03-10"), PlanWorkout(emptyList(), w["name"] as String, strings(w["exercises"])), c["language"] == "pt", (c["day"] as Number?)?.toInt()?.toString()) })
        }
    }

    @Test fun `the next block is started as the PC does`() {
        for (c in list(said["blocks"])) {
            val text = c["text"] as String
            assertEquals("$c", c["block"] to c["next"], HealthPlan.currentBlock(text) to HealthPlan.nextBlock(text))
            assertEquals("$c", c["after"], tried(listOf(Refusal.NOTE_CHANGED)) { HealthPlan.next(text, c["next"] as String? ?: "Block 2", day(c["today"])!!) })
        }
    }

    @Test fun `what is done this week`() {
        for (c in list(said["weeks"])) {
            val theirs = (c["done"] as List<*>).map { d -> (d as Map<*, *>?)?.let { day(it["date"]) to (it["energy"] as Number?)?.toInt() } ?: (null to null) }
            assertEquals("$c", theirs, HealthPlan.week(HealthPlan.read(c["text"] as String), listOf(c["log"] as String), day(c["today"])!!).map { it.done to it.energy })
        }
    }

    @Test fun `the cycle is the PC's`() {
        for (c in list(said["cycles"])) {
            val o = c["course"] as Map<*, *>
            fun n(key: String) = (o[key] as Number?)?.toInt()
            assertEquals("$c", Course(n("day"), n("periodDay"), day(o["next"]), n("length"), n("bleeding")!!, list(o["periods"]).map { PeriodSpan(day(it["start"])!!, day(it["end"])!!) }, lasts = n("lasts")), Cycle.course(strings(c["days"]).map(LocalDate::parse), day(c["today"])!!))
        }
        for (c in list(said["compared"])) {
            fun went(key: String) = ((c["got"] as Map<*, *>)[key] as Map<*, *>).let { HowItWent((it["sleep"] as Number?)?.toDouble(), (it["energy"] as Number?)?.toDouble()) }
            assertEquals("$c", went("during") to went("others"), Cycle.compared(strings(c["days"]).map(LocalDate::parse).toSet(), list(c["slept"]).associate { day(it["date"])!! to (it["sleep"] as Number).toDouble() },
                list(c["energies"]).map { day(it["date"])!! to (it["energy"] as Number).toInt() }, day(c["today"])!!))
        }
    }

    @Test fun `an hour that can't be read, or without days, isn't written` () {
        fun why(days: List<Int>, time: String) = assertThrows(Refused::class.java) { HealthPlan.with("", PlanWorkout(days, "Legs", emptyList(), time), null, "", false) }.why
        assertEquals(listOf(Refusal.BAD_HOUR, Refusal.BAD_HOUR, Refusal.HOUR_ALONE), listOf(why(listOf(1), "25:00"), why(listOf(1), "at 18:30"), why(emptyList(), "18:30")))
        assertEquals(listOf("18:30–19:30", "07:00", null, null), listOf("18h30-19:30", " 7h ", "soon", "").map(HealthPlan::hour))
    }

    @Test fun `a period is changed as the PC does`() {
        fun days(v: Any?) = strings(v).map(LocalDate::parse)
        for (c in list(said["changes"])) {
            val asked = c["asked"] as Map<*, *>
            val was = (asked["was"] as Map<*, *>?)?.let { PeriodSpan(day(it["from"])!!, day(it["to"])!!) }
            val got = try { Cycle.change(day(asked["from"])!!, day(asked["to"])!!, was, asked["off"] != true, day(c["today"])!!) } catch (e: Refused) { assertEquals(Refusal.BAD_DAYS, e.why); null }
            assertEquals("$c", (c["days"] as Map<*, *>?)?.let { days(it["on"]) to days(it["off"]) }, got)
        }
        for (c in list(said["marks"])) assertEquals("$c", c["after"], Health.withPeriod(c["note"] as String, "period", c["on"] as Boolean))
    }

    @Test fun `how long a period lasts, from the last six that are over`() {
        val today = LocalDate.parse("2027-03-10")
        fun lasts(vararg days: Pair<Long, Long>) = Cycle.course(days.flatMap { (ago, n) -> (0 until n).map { today.minusDays(ago).plusDays(it) } }, today).lasts
        assertEquals(null, lasts(2L to 3L))
        assertEquals("one that ended three days ago may still go on", null, lasts(7L to 5L))
        assertEquals(5, lasts(8L to 5L))
        assertEquals("half a day more is one more", 5, lasts(60L to 4L, 30L to 5L))
        assertEquals("the seventh doesn't count", 4, lasts(190L to 10L, 170L to 4L, 145L to 4L, 120L to 4L, 95L to 4L, 70L to 4L, 45L to 4L))
    }

    @Test fun `the last day is suggested, never after today`() {
        val today = LocalDate.parse("2027-03-10")
        assertEquals(listOf("2027-03-05", "2027-03-10", "2027-03-10"), listOf("2027-03-01", "2027-03-08", "2027-03-10").map { "${Cycle.lastDay(LocalDate.parse(it), 5, today)}" })
    }

    @Test fun `only days up to today, and not too many`() {
        val today = LocalDate.parse("2027-03-10")
        assertEquals(3, Cycle.daysOf(today.minusDays(2), today, today).size)
        assertEquals(15, Cycle.daysOf(today.minusDays(14), today, today).size)
        for ((from, to) in listOf(today to today.plusDays(1), today to today.minusDays(1), today.minusDays(15) to today)) assertThrows(Refused::class.java) { Cycle.daysOf(from, to, today) }
    }

    @Test fun `a habit follows its task`() {
        for (c in list(said["ticks"])) assertEquals("$c", c["ticked"], DayNote.taskTicked(c["note"] as String, c["title"] as String))
        val h = DayHabit("Vitamins", "vitamins", null, "checkbox", "highest", "ticked", tasks = listOf("Vitamins"))
        val ticked = "---\nvitamins: false\n---\n- [x] Vitamins · *Health* %%t1%%\n"
        assertEquals("true", DayNote.value(ticked, h))
        // One followed without a habit has no property in the days.
        assertEquals(listOf(true, false), listOf(ticked, "x").map { DayNote.listed(it, DayHabit("Vitamins", "", null, "checkbox", "any", "ticked", tasks = listOf("Vitamins"))) })
        val file = DayLayout.parse("""{"day":{"folder":"Daily","format":"YYYY-MM-DD","habits":[{"name":"A","property":"a","type":"checkbox","combine":"any","when":"ticked","heatmap":false,"tasks":["T"]},{"name":"B","property":"b","type":"checkbox","combine":"any","when":"ticked","gaps":true}]},"health":{"training":"H/T.md","log":"H/L.md","sleep":"H/S.md","habits":[],"tasks":["Vitamins"]}}""")!!
        assertEquals(listOf(false to listOf("T"), true to emptyList()), file.habits.map { it.heatmap to it.tasks })
        assertEquals(listOf(false, true), file.habits.map { it.gaps })
        assertEquals(listOf("Vitamins"), file.health!!.tasks)
        val today = LocalDate.parse("2027-03-03")
        val notes = mapOf(today to ticked, today.minusDays(1) to "x", today.minusDays(3) to ticked)
        assertEquals(listOf(HabitTicks("Vitamins", listOf(null, null, null, true, null, false, true), 1)), Health.ticks(listOf(h), today) { d, x -> notes[d]?.let { DayNote.value(it, x) } })
    }
}

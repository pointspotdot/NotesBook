// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The parts of a habit's note, read and picked as on the PC (test/habitNote.test.ts writes the examples). */
class HabitNoteTest {
    private val text = File("../../test/fixtures/habit-note.json").readText().replace("\r\n", "\n")
    private val file = Json(text).document() as Map<*, *>
    private val first = LocalDate.parse(file["first"] as String)

    @Test fun `each part and what it says`() {
        for (n in file["notes"] as List<*>) (n as Map<*, *>).let { m ->
            assertEquals((m["parts"] as List<*>).map { p -> (p as Map<*, *>).let { NotePart(it["title"] as String, it["says"] as? String) } }, HabitNote.parts(m["text"] as String))
        }
    }

    @Test fun `which one each day has`() {
        val at = text.indexOf("\"layout\": ") + 10
        val layout = DayLayout.parse(text.substring(at, text.indexOf(",\n \"picks\"", at)))!!
        assertEquals(PartsNote("Notes/Calm.md", first), layout.habits[0].parts)
        val goals = file["goals"] as Map<*, *>
        val days = (file["days"] as List<*>).withIndex().associate { (i, n) -> first.plusDays(i.toLong()) to n as String? }
        assertEquals(file["picks"], layout.habits.map { h ->
            days.keys.map { d -> HabitNote.on(h, first, 3, d, goals[h.targetProperty] as Double? ?: h.targetDefault) { days[it]?.let { n -> DayNote.value(n, h) } }.toDouble() }
        })
    }

    @Test fun `before its first day there is none, and a wrong one is left out`() {
        val h = DayHabit("Pause", "pause", "pause", "checkbox", "any", "ticked")
        assertEquals(0, HabitNote.on(h, first, 3, first.minusDays(5), null) { "true" })
        fun parts(said: String) = DayLayout.parse("""{"day":{"folder":"Daily","format":"YYYY-MM-DD","habits":[{"name":"A","property":"a","type":"checkbox","parts":$said}]}}""")!!.habits.single().parts
        assertEquals(listOf(null, null), listOf("""{"note":"../A.md","since":"2026-12-01"}""", """{"note":"A.md","since":"soon"}""").map(::parts))
    }
}

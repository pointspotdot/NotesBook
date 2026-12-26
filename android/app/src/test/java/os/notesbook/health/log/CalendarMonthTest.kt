// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.YearMonth

/** The calendar: the same the PC makes of the same notes (test/notebook.test.ts writes the examples). */
class CalendarMonthTest {
    private val said = Json(File("../../test/fixtures/calendar-month.json").readText()).document() as Map<*, *>
    private val notes = (said["notes"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }

    @Test fun `the month is the PC's`() {
        val cases = (said["cases"] as List<*>).map { it as Map<*, *> }
        assertEquals(2, cases.size)
        for (c in cases) {
            val layout = DayLayout(said["folder"] as String, c["format"] as String, "", "", emptyList(), emptyList(), dateKey = c["dateKey"] as String)
            val m = CalendarMonth.of(YearMonth.parse(said["month"] as String), notes.keys.toList(), layout, { CalendarMonth.words(notes.getValue(it)) }) { CalendarMonth.said(notes.getValue(it), layout.dateKey!!) }
            assertEquals(c["days"], m.days.map { d -> mapOf("date" to d.date.toString(), "note" to d.note, "text" to d.text, "others" to d.others.map { it.first }) })
            assertEquals(c["undated"], m.undated.sorted())
        }
    }

    @Test fun `NotesBook json says a new day's template and the property with a day`() {
        val file = File("../../test/fixtures/notesbook.json").readText()
        val layout = DayLayout.parse(file)!!
        assertEquals(true, layout.template!!.endsWith(".md"))
        assertEquals(true, layout.dateKey!!.isNotEmpty())
        val old = DayLayout.parse(file.replace("\"template\"", "\"x\"").replace("\"dateKey\"", "\"y\""))!!
        assertNull(old.template)
        assertNull(old.dateKey)
        assertEquals(LocalDate.of(2026, 12, 9), layout.dailyOf(layout.note(LocalDate.of(2026, 12, 9))!!))
    }
}

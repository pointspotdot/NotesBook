// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.ListTask

class TasksPageTest {
    private val today = LocalDate.parse("2026-12-28")
    private fun due(day: String, late: Boolean = false, w: Words = Words.EN) = w.dueSays(LocalDate.parse(day), today, late)

    @Test fun aTaskSaysHowLongAgoItWasDueForAMonth() {
        assertEquals(listOf("yesterday", "30 days ago"), listOf("2026-12-27", "2026-11-28").map { due(it, late = true) })
        assertEquals(Words.EN.shortDay(LocalDate.parse("2026-11-27")), due("2026-11-27", late = true))
    }

    @Test fun oneThatIsNotLateSaysItsDay() = assertEquals(Words.EN.shortDay(LocalDate.parse("2026-12-27")), due("2026-12-27"))

    @Test fun theNextDaysAreSaidByTheirNames() {
        assertEquals(listOf("tomorrow", "amanhã"), listOf(Words.EN, Words.PT).map { due("2026-12-29", w = it) })
        assertEquals("Wed, " + Words.EN.shortDay(LocalDate.parse("2026-12-30")), due("2026-12-30"))
        assertEquals("Sun, " + Words.EN.shortDay(LocalDate.parse("2027-01-10")), due("2027-01-10"))
        assertEquals(Words.EN.shortDay(LocalDate.parse("2027-01-11")), due("2027-01-11"))
    }

    @Test fun onlyAnOpenTaskOfTheDayAloneIsGivenWhoItIsWith() {
        val t = ListTask("t1", "Call", "", "Home", null, false)
        assertEquals(listOf(true, false, false, false, false), listOf(t, t.copy(id = null), t.copy(checked = true), t.copy(list = "Tasks/Home.md"), t.copy(url = "https://example.com")).map { it.givesWho })
    }
}

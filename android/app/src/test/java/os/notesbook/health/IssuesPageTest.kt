// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.Issue

class IssuesPageTest {
    private val day = LocalDate.parse("2026-12-30")
    private val full = Issue("Linear/ENG-1 One.md", "ENG-1", "ENG", "One", "Todo", "Ana", day, "High", null, null)

    @Test fun anIssueSaysWhoseItIsItsDayAndItsPriority() {
        assertEquals("ENG-1 · Ana · ${Words.EN.shortDay(day)} · High", Words.EN.issueSays(full))
        assertEquals("ENG-1 · Ana · ${Words.PT.shortDay(day)} · Alta", Words.PT.issueSays(full))
    }

    @Test fun oneWithNothingSaysOnlyItsNumber() = assertEquals("ENG-1", Words.EN.issueSays(full.copy(assignee = "", due = null, priority = "")))
}

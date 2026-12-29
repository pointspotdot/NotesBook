// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import os.notesbook.health.log.Title

class MediaPageTest {
    private val w = Words.EN
    /** A Wednesday. */
    private val now = LocalDate.of(2020, 3, 18)
    private fun title(shelf: String, used: LocalDate?, day: LocalDate? = null) = Title("Media/Books/Tides.md", "book", shelf, day = day, used = used)

    @Test fun aTitleSaysTheDayItWasLastUsed() {
        assertEquals(w.today, w.usedOn(title("now", now), now))
        assertEquals("Yesterday", w.usedOn(title("now", now.minusDays(1)), now))
        assertEquals("Monday", w.usedOn(title("now", now.minusDays(2)), now))
        assertEquals("Segunda-feira", Words.PT.usedOn(title("now", now.minusDays(2)), now))
        assertNull(w.usedOn(title("want", null), now))
    }

    @Test fun oneFinishedThatDaySaysSo() {
        val monday = now.minusDays(2)
        assertEquals("Finished · Mon", w.usedOn(title("done", monday, day = monday), now))
        // Finished before, and used again since.
        assertEquals("Monday", w.usedOn(title("done", monday, day = LocalDate.of(2019, 1, 1)), now))
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.Projects

class ProjectsPageTest {
    private val w = Words.EN
    private val began = LocalDate.of(2020, 3, 1)
    private val ended = LocalDate.of(2020, 4, 2)
    private fun said(vararg lines: String) = w.about(Projects.read("Projects/Shed.md", lines.joinToString("\n", "---\n", "\n---\n")))

    @Test fun aProjectSaysWhatItIsAndSinceWhen() {
        assertEquals("Garden · ${w.since} ${w.shortDay(began)}", said("status: active", "category: Garden", "started: 2020-03-01"))
        assertEquals("${w.since} ${w.shortDay(began)}", said("status: paused", "started: 2020-03-01"))
        assertEquals("", said("status: active"))
    }

    @Test fun aFinishedOneSaysWhenItEnded() {
        assertEquals("Garden · ${w.finishedOn(w.shortDay(ended))}", said("status: finished", "category: Garden", "started: 2020-03-01", "finished: 2020-04-02"))
        assertEquals("Garden", said("status: finished", "category: Garden", "started: 2020-03-01"))
    }
}

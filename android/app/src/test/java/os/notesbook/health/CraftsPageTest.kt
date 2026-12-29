// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.Crafts

class CraftsPageTest {
    private val w = Words.EN
    private val began = LocalDate.of(2020, 3, 1)
    private val ended = LocalDate.of(2020, 4, 2)
    private fun craft(vararg lines: String) = Crafts.project("Crafts/Mittens.md", lines.joinToString("\n", "---\n", "\n---\n"), null)!!

    @Test fun aCraftSaysWhatItIsWhomItIsForAndSinceWhen() {
        assertEquals("Knitting · Needles 4mm · ${w.forWhom("Mia")} · ${w.since} ${w.shortDay(began)}",
            w.about(craft("status: in progress", "craft: Knitting", "tools: Needles 4mm", "for: Mia", "started: 2020-03-01")))
        assertEquals("", w.about(craft("status: in progress")))
    }

    @Test fun aFinishedOneSaysWhenAndInHowManyDays() {
        val c = craft("status: finished", "craft: Knitting", "started: 2020-03-01", "finished: 2020-04-02")
        assertEquals("Knitting · ${w.finishedOn(w.shortDay(ended))}", w.about(c.copy(days = 1)))
        assertEquals("Knitting · ${w.finishedOn(w.shortDay(ended))} · ${w.daysOn(3)}", w.about(c.copy(days = 3)))
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.Practice
import os.notesbook.health.log.Sabbat

class SpiritualPageTest {
    private val today = LocalDate.parse("2027-01-20")
    private val imbolc = Sabbat("Path/Wheel/Imbolc.md", "Imbolc", LocalDate.parse("2027-02-01"), true, 2027, "around 1 February", null, "")

    @Test fun theNextSabbatSaysHowLongUntilIt() {
        val day = "${Words.EN.spirit.around} ${Words.EN.shortDay(imbolc.next!!)}"
        assertEquals("${Words.EN.spirit.next} · $day · ${Words.EN.inDays(12)}", Words.EN.sabbatSays(imbolc, true, today))
        assertEquals(day, Words.EN.sabbatSays(imbolc, false, today))
        assertEquals(Words.EN.shortDay(imbolc.next!!), Words.EN.sabbatSays(imbolc.copy(around = false), false, today))
    }

    @Test fun aSabbatWithoutADaySaysWhatItsNoteDoes() = assertEquals("when the frogs sing", Words.EN.sabbatSays(imbolc.copy(next = null, said = "when the frogs sing"), false, today))

    @Test fun aPracticeSaysItsDayItsKindAndTheMoon() {
        val walk = Practice("Path/Practices/Walk.md", "Walk", today, "outside", "Full moon", "")
        assertEquals("${Words.PT.shortDay(today)} · outside · 🌙 Full moon", Words.PT.practiceSays(walk))
        assertEquals("", Words.EN.practiceSays(walk.copy(date = null, type = "", moon = "")))
    }
}

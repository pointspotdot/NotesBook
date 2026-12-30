// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.HealthDay

class HealthSaysTest {
    private val day = HealthDay(LocalDate.parse("2026-12-28"), listOf("Legs"), 4000, 6.5, true)

    @Test fun aDaySaysItsStepsItsSleepAndItsWorkouts() =
        assertEquals("${Words.EN.steps} 4,000 · ${Words.EN.sleep} 6.5 h · Legs · ${Words.EN.period}", Words.EN.healthSaid(day))

    @Test fun whatWasntRecordedIsNotZero() {
        val none = "${Words.PT.steps} ${Words.PT.notRecorded} · ${Words.PT.sleep} ${Words.PT.notRecorded}"
        assertEquals(none, Words.PT.healthSaid(HealthDay(day.date, emptyList(), null, null)))
    }

    @Test fun aTimeSaysItsHoursAndItsMinutes() = assertEquals(listOf("45 min", "2 h", "1 h 5 min", ""), listOf(45, 120, 65, 0).map(Words.EN::lasting))

    @Test fun aDayOfTheWeekIsSaidShort() {
        assertEquals(listOf("domingo", "segunda", "sábado"), listOf(0, 1, 6).map(Words.PT::weekday))
        assertEquals("Sunday", Words.EN.weekday(0))
    }
}

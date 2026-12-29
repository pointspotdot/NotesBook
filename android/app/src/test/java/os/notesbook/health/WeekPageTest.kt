// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.WeekDay

class WeekPageTest {
    private val day = LocalDate.parse("2026-12-21")

    @Test fun aDayByItsShortNameAndItsNumber() =
        assertEquals(listOf("Mon 21", "Seg 21"), listOf(Words.EN, Words.PT).map { it.weekDay(day) })

    @Test fun whatADayHadAndNothingForOneWithoutAny() = assertEquals(
        listOf("📅2 ✅3 🧶", "✅1", ""),
        listOf(WeekDay(day, null, 2, 3, true), WeekDay(day, null, 0, 1, false), WeekDay(day, null, 0, 0, false)).map { it.signs() },
    )

    @Test fun aHabitsDaysDoneNotDoneAndAtRest() = assertEquals("●●○●–", dots("✓✓·✓-"))
}

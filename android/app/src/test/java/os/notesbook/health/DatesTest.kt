// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.time.MonthDay
import os.notesbook.health.log.NextBirthday

class DatesTest {
    private val today = LocalDate.of(2026, 12, 28)

    @Test fun aDayInFewLettersHasTheYearOnlyWhenItIsAnother() {
        assertEquals("3 Dec", Words.EN.shortDay(LocalDate.of(2026, 12, 3), today))
        assertEquals("3 Jan 2027", Words.EN.shortDay(LocalDate.of(2027, 1, 3), today))
        assertEquals("31 Dec 2025", Words.EN.shortDay(LocalDate.of(2025, 12, 31), today))
        // Portuguese months are cut with a full stop: it goes.
        assertEquals("3 dez", Words.PT.shortDay(LocalDate.of(2026, 12, 3), today))
        assertEquals("3 fev 2025", Words.PT.shortDay(LocalDate.of(2025, 2, 3), today))
    }

    @Test fun aWholeDay() {
        assertEquals("28 December 2026", Words.EN.longDay(today))
        assertEquals("28 de dezembro de 2026", Words.PT.longDay(today))
    }

    @Test fun aBirthdayIsADayOfEveryYear() {
        assertEquals("29 February", Words.EN.longDay(MonthDay.of(2, 29)))
        assertEquals("3 de dezembro", Words.PT.longDay(MonthDay.of(12, 3)))
    }

    @Test fun aNearBirthdaySaysHowLongIsLeft() {
        val w = Words.EN
        val now = LocalDate.of(2026, 12, 28)
        assertEquals("${w.inDays(0)}, ${w.turns(30)}", w.birthday(NextBirthday(now, 30), now))
        assertEquals(w.inDays(13), w.birthday(NextBirthday(now.plusDays(13), null), now))
        // From two weeks on it is its day, with the year when it's another.
        assertEquals("11 Jan 2027, ${w.turns(8)}", w.birthday(NextBirthday(now.plusDays(14), 8), now))
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import java.time.YearMonth
import org.junit.Assert.assertEquals
import org.junit.Test

class CalendarPageTest {
    private val day = LocalDate.of(2020, 3, 18)

    @Test fun aNoteBesideItsDayIsNamedWithoutIt() {
        assertEquals("Walk", CalendarPage.withoutDay("2020-03-18 Walk", day))
        assertEquals("Walk", CalendarPage.withoutDay("Walk - 2020-03-18", day))
        assertEquals("2020-03-19 Walk", CalendarPage.withoutDay("2020-03-19 Walk", day))
    }

    @Test fun oneWithOnlyItsDayKeepsIt() = assertEquals("2020-03-18", CalendarPage.withoutDay("2020-03-18", day))

    @Test fun aMonthIsSaidInTheScreensLanguage() {
        assertEquals("March 2020", Words.EN.monthName(YearMonth.from(day)))
        assertEquals("Março de 2020", Words.PT.monthName(YearMonth.from(day)))
    }
}

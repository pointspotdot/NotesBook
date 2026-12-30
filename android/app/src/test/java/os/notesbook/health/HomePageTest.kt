// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.Agenda
import os.notesbook.health.log.Event
import os.notesbook.health.log.HabitDay
import os.notesbook.health.log.WeekDates

class HomePageTest {
    private val w = Words.EN
    private fun event(time: String, over: Boolean = false) = Event(time, "Dentist", "personal", over)
    private fun said(vararg events: Event) = w.dayLine(null, Agenda(events.toList(), emptyList()), "12:00", 2)

    @Test fun theDaySaysItsHabitsWhatIsNextAndWhatIsLeft() {
        val day = w.dayLine(HabitDay(2, 4), Agenda(listOf(event("09:00–10:00", over = true), event("18:30–19:00"), event("21:00")), emptyList()), "12:00", 3)
        assertEquals(listOf("✅ " + w.home.habitsDone(2, 4), "🗓️ " + w.home.nextAt("18:30"), "📋 " + w.home.left(3)), day)
    }

    @Test fun anEventOfTheWholeDayOrThatStartedIsNotTheNextOne() =
        assertEquals("🗓️ " + w.home.noMore, said(event(w.allDay.first()), event("since 28 Dec"), event("11:30–13:00")).first())

    @Test fun theNamesOfTheEventsAreNotSaid() = assertEquals(false, said(event("18:30")).any { "Dentist" in it })

    @Test fun aDayWithoutHabitsOrAgendaSaysNothingOfThem() {
        assertEquals(emptyList<String>(), w.dayLine(null, null, "12:00", 0))
        assertEquals(emptyList<String>(), w.dayLine(HabitDay(0, 0), null, "12:00", 0))
    }

    @Test fun aWeekSaysItsMonthOnceAndBothWhenItHasTwo() {
        fun week(y: Int, m: Int, d: Int) = LocalDate.of(y, m, d).let { WeekDates(1, it, it.plusDays(6)) }
        assertEquals("9–15 March 2020", w.weekRange(week(2020, 3, 9)))
        assertEquals("30 March – 5 April 2020", w.weekRange(week(2020, 3, 30)))
        assertEquals("28 December 2020 – 3 January 2021", w.weekRange(week(2020, 12, 28)))
        assertEquals("30 de março – 5 de abril de 2020", Words.PT.weekRange(week(2020, 3, 30)))
        assertEquals("28 de dezembro de 2020 – 3 de janeiro de 2021", Words.PT.weekRange(week(2020, 12, 28)))
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import os.notesbook.health.log.HabitRecord

class HabitsPageTest {
    private val w = Words.EN

    @Test fun aHabitKeptUpSaysForHowLong() {
        val r = HabitRecord("Read", current = 3, best = 9, weeks = false)
        assertEquals("🔥 ${w.home.days(3)}", w.streak(r))
        assertEquals(w.home.best(w.home.days(9)), w.bestStreak(r))
        // With a weekly goal it is counted by the week.
        assertEquals("🔥 ${w.home.weeks(3)}", w.streak(r.copy(weeks = true)))
        assertEquals(w.home.best(w.home.weeks(9)), w.bestStreak(r.copy(weeks = true)))
    }

    @Test fun whatThereIsNotIsNotSaid() {
        assertNull(w.streak(HabitRecord("Read", current = 0, best = 4, weeks = false)))
        // The longest run is the one it is in.
        assertNull(w.bestStreak(HabitRecord("Read", current = 4, best = 4, weeks = false)))
        assertNull(w.bestStreak(HabitRecord("Read", current = 0, best = 0, weeks = false)))
    }
}

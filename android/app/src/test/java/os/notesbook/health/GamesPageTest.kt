// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.DatedGame

class GamesPageTest {
    private val w = Words.EN
    private val game = DatedGame("Games/Night.md", "Night", LocalDate.of(2020, 3, 18), "20:30", "Library", cancelled = false, system = "Moonfall")

    @Test fun aGameSaysWhenAndWhereItIsAndItsSystem() {
        assertEquals(w.shortDay(game.date!!) + " · 20:30 · Library · Moonfall", w.whenGame(game))
        assertEquals(w.shortDay(game.date!!) + " · 20:30 · Library", w.whenGame(game, system = false))
    }

    @Test fun oneCancelledSaysSoFirst() = assertEquals(w.cancelled + " · " + w.shortDay(game.date!!), w.whenGame(game.copy(cancelled = true, time = "", place = "", system = null)))

    @Test fun oneWithNothingSaidSaysNothing() = assertEquals("", w.whenGame(DatedGame("Games/Night.md", "Night", null, "", "", cancelled = false)))
}

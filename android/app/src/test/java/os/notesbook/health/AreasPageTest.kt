// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import os.notesbook.health.log.DatedGame

class AreasPageTest {
    private fun event(place: String = "", cancelled: Boolean = false) = DatedGame("Club/Events/Fair.md", "Fair", null, "", place, cancelled)

    @Test fun whatIsComingSaysWhereItIsAndWhetherItWasCancelled() {
        assertNull(Words.EN.aheadSays(event()))
        assertEquals("The hall", Words.EN.aheadSays(event("The hall")))
        assertEquals("${Words.PT.cancelled} · The hall", Words.PT.aheadSays(event("The hall", cancelled = true)))
    }

    @Test fun whatWentBySaysTheFirstThingWrittenInIt() {
        assertEquals("", Words.EN.pastSays(event(), null))
        assertEquals("It rained", Words.EN.pastSays(event("The hall"), "It rained"))
        assertEquals("${Words.EN.cancelled} · It rained", Words.EN.pastSays(event(cancelled = true), "It rained"))
    }
}

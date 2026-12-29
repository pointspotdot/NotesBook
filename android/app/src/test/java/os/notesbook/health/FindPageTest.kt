// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.Search

class FindPageTest {
    @Test fun whatWasFoundIsSaid() {
        val w = Words.EN
        assertEquals("", w.searched("", null))
        // Nothing asked: what was found before isn't said any more.
        assertEquals("", w.searched("", 3))
        assertEquals(w.reading, w.searched("hat", null))
        assertEquals(w.find.none("hat"), w.searched("hat", 0))
        assertEquals(w.find.found(1), w.searched("hat", 1))
        assertEquals(w.find.found(Search.MOST - 1), w.searched("hat", Search.MOST - 1))
        // As many as are shown: there may be more.
        assertEquals(w.find.first(Search.MOST), w.searched("hat", Search.MOST))
    }
}

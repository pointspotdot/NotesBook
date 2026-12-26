// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The search in all the notes: the same the PC finds (test/notebook.test.ts writes the examples). */
class SearchTest {
    @Test fun `it finds what the PC finds, in the same order`() {
        val all = Json(File("../../test/fixtures/search.json").readText()).document() as Map<*, *>
        val notes = (all["notes"] as List<*>).map { it as Map<*, *> }
        val texts = notes.associate { it["note"] as String to it["text"] as String }
        val changed = notes.associate { it["note"] as String to (it["changed"] as Number).toLong() }
        val cases = (all["cases"] as List<*>).map { it as Map<*, *> }
        assertTrue(cases.size > 10)
        for (c in cases) {
            val words = Search.words(c["q"] as String)
            val found = texts.mapNotNull { (n, t) -> Search.match(words, n, Search.fold(t))?.let { n to (it to changed.getValue(n)) } }.toMap()
            val said = Search.sorted(found).map { n -> n to found.getValue(n).first.let { if (it < 0) "" else Search.around(texts.getValue(n), it) } }
            assertEquals("${c["q"]}", (c["found"] as List<*>).map { it as Map<*, *> }.map { it["note"] to it["around"] }, said)
        }
    }

    @Test fun `what was looked for stands out, with its accents`() {
        assertEquals(listOf(3..5, 11..13), Search.places(Search.words("pao"), "um PÃO e o pão"))
        assertEquals(emptyList<IntRange>(), Search.places(emptyList(), "pão"))
    }

    @Test fun `a folder of no section has a name`() {
        assertEquals(listOf("Inbox", "Garden", "2027"), listOf("00 📥 Inbox", "Garden", "2027").map { Search.apart(it).name })
    }
}

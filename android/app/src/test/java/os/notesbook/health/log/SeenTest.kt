// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** What was watched, read or played, written as on the PC (test/notebookMedia.test.ts writes the examples). */
class SeenTest {
    private val words = MediaWords(
        "covers", listOf("type", "status", "start", "end", "rating").associateWith { it },
        mapOf("now" to listOf("reading", "watching", "playing", "listening"), "done" to listOf("read", "watched", "played", "listened")), emptyMap(),
    )
    private val day = LocalDate.parse("2026-12-23")

    @Test fun `a title's note says what the PC would write`() {
        val all = (Json("{\"all\":" + File("../../test/fixtures/seen.json").readText() + "}").document() as Map<*, *>)["all"] as List<*>
        assertEquals(120, all.size)
        for (x in all.map { it as Map<*, *> }) {
            val before = x["before"] as String
            val set = Seen.states(before, x["kind"] as String, x["finished"] as Boolean, (x["rating"] as Double).toInt(), words, day)
            assertEquals("$x", x["after"], if (set.isEmpty()) before else DayNote.withProperties(before, set))
        }
    }

    @Test fun `a new one doesn't keep the template's status`() = assertEquals(
        "---\ntype: film\nstatus: watched\nstart: 2026-12-23\nend: 2026-12-23\nrating: 4\n---\n",
        Seen.new("---\ntype: film\nstatus: want\nstart: 2020-01-01\nend:\nrating:\n---\n", "film", true, 4, words, day),
    )

    @Test fun `an actual play has the same properties in every language`() = assertEquals(
        "---\ntype: liveplay\nstatus: listening\nstart: 2026-12-23\nend:\n---\n",
        Seen.new("---\ntype: liveplay\nstatus: watching\nstart: 2020-01-01\nend:\n---\n", "liveplayHeard", false, 0, words.copy(keys = mapOf("status" to "estado", "start" to "inicio")), day),
    )

    @Test fun `what is written in a day keeps its breaks, its lists and its boxes`() {
        val note = "---\na: b\n---\n\n%% vault-sync:start agenda %%\nfrom the PC\n%% vault-sync:end agenda %%\n\n## Notes\n\nOne.\nStill one.\n\nTwo.\n\n- a\n  - b\n- [x] c\n\n\n\n\nEnd\n\n"
        assertEquals(listOf(Part("Notes", listOf("One.", "Still one.", "", "Two.", "", "• a", "    • b", "☑ c", "", "", "End"))), DayNote.written(note))
    }

    @Test fun `what was cooked has a list of its own, and a habit of that name is no dish`() {
        assertEquals("cooking", Seen.list("recipe"))
        assertEquals(false, Seen.ends("recipe") || Seen.rated("recipe", true))
        val day = "---\nread: true\n---\nWords\n"
        val cooked = DayNote.withItem(day, DayNote.COOKING, "[[Tomato soup]]")
        assertEquals("---\nread: true\ncooking:\n  - \"[[Tomato soup]]\"\n---\nWords\n", cooked)
        assertEquals(listOf("[[Tomato soup]]"), DayNote.items(cooked, DayNote.COOKING))
        assertEquals(listOf("cooking", "wrote"), Glance.signs(cooked).sorted())
        for (habit in listOf("true", "false", "2", "1,5", "")) assertEquals(habit, emptyList<String>(), DayNote.items("---\ncooking: $habit\n---\n", DayNote.COOKING))
    }

    @Test fun `a link with a folder is of the recipe there`() {
        assertEquals(DayNote.pathKey("Recipes/Soups/Leek.md"), DayNote.pathKey("[[Recipes/Soups/Leek|Leek]]"))
        assertEquals(DayNote.pathKey("Leek"), DayNote.pathKey("[[leek]]"))
        assertEquals(false, DayNote.pathKey("[[Other/Leek]]") == DayNote.pathKey("Leek"))
    }
}

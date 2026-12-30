// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test

/** The same examples as the PC's (test/dayNote.test.ts). */
class DrawnTest {
    @Test fun `what a note says of itself`() {
        assertEquals("ᚬ Ansuz" to "**Traditionally:** the voice, signals. Messages.", Drawn.summary("---\nrune: ᚬ\n---\n# ᚬ Ansuz\n\n**Traditionally:** the voice, signals.\nMessages.\n\n## Mine\nmore\n"))
        assertEquals("ᚬ Ansuz" to "A message. Listen.", Drawn.summary("# ᚬ Ansuz\n\n> [!abstract] Meaning\n> A message.\n> Listen.\n>\n> **Traditionally:** the voice.\n\n## Mine\n"))
        assertEquals("Empty" to null, Drawn.summary("# Empty\n\n%% a comment %%\n\n## Mine\n"))
        assertEquals(true, Drawn.summary("# Long\n${"word ".repeat(80)}").second!!.endsWith("word…"))
    }

    @Test fun `the sign has a place of its own, and the rest is plain words`() {
        for (eol in listOf("\n", "\r\n")) {
            val d = Drawn.of("Paths/Runes/Ansuz.md", "Paths", "---\nrune: ᚬ\n---\n# ᚬ Ansuz\n\n**Traditionally:** the voice.\n".replace("\n", eol), "rune")
            assertEquals(Drawn("Paths/Runes/Ansuz.md", "Paths", "Ansuz", "ᚬ", "Traditionally: the voice."), d)
        }
        assertEquals(Drawn("Tarot/The Fool.md", "Tarot", "The Fool", null, null), Drawn.of("Tarot/The Fool.md", "Tarot", "---\ncard: The Fool of the pack\n---\n", "card"))
    }

    @Test fun `the notes a text habit names`() {
        val rune = DayHabit("Rune", "rune", "rune", "text", "any", "filled")
        fun links(value: String) = DayNote.links("---\nrune: $value\n---\n", rune)
        assertEquals(listOf("Ansuz"), links("\"[[Ansuz]]\""))
        assertEquals(listOf("Runes/Isa", "Ansuz"), links("\"[[Runes/Isa|Isa]], [[Ansuz]]\""))
        assertEquals(emptyList<String>(), links("Ansuz") + links(""))
    }
}

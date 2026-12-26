// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test

/** What is written in a day: the same place as on the PC (test/dayText.test.ts), without its heading. */
class DayTextTest {
    private val top = "---\nread: true\n---\n%% vault-sync:start day %%\n# Notes\n%% vault-sync:end day %%\n"
    private val agenda = "%% vault-sync:start agenda %%\n> x\n%% vault-sync:end agenda %%\n"
    private fun of(note: String) = DayText.of(note, "## Notes")

    @Test fun `the text is under the Notes, above or below the agenda, or below it`() {
        for ((note, text) in listOf(
            "$top\n$agenda\n## Notes\nFine.\n" to "Fine.",
            "$top\n## Notes\n\n$agenda" to "",
            "$top\n## 📝 Notas\nBom dia.\n\n## Mais\nx\n\n$agenda\n## Vazio\n" to "Bom dia.\n\n## Mais\nx",
            "$top\n## Notes\n\n$agenda\nBelow.\n" to "Below.",
            "$top\n## Agenda\n$agenda\n## What I did\n\n## Who with\n" to "## What I did\n\n## Who with",
            "---\na: 1\n---\nNo agenda.\n" to "No agenda.",
            "$top\n$agenda" to "",
        )) {
            assertEquals(note, text, of(note).text)
            assertEquals("unchanged", note, of(note).with(text))
        }
    }

    @Test fun `what is written goes in its place, and the agenda keeps a line of its own`() {
        assertEquals("$top\n## Notes\nHi\n\n$agenda", of("$top\n## Notes\n\n$agenda").with("Hi\n"))
        assertEquals("$top\n## Notes\nHi\n\n$agenda", of("$top\n## Notes\n$agenda").with("Hi"))
        assertEquals("$top\n$agenda\n## Notes\nHi\n", of("$top\n$agenda\n## Notes").with("Hi"))
        assertEquals("$top\n$agenda\n## Notes\nHi\n", of("$top\n$agenda").with("Hi"))
        assertEquals("taken out again", "$top\n## Notes\n\n$agenda", of("$top\n## Notes\nHi\n\n$agenda").with(""))
        val written = of("$top\n## Notes\n\n$agenda").with("Hi\n\n- [ ] a")
        assertEquals("Hi\n\n- [ ] a", of(written).text)
    }
}

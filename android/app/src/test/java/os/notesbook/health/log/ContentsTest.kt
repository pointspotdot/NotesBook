// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test

class ContentsTest {
    @Test
    fun `the headings with their words, and where they are`() {
        val text = "---\n# not: one\n---\n# One **bold**\nwords\n```\n# code\n```\n## [[People/Ana|Ana]] ##\n%% \n# aside\n%%\n#tag\n### \n#### Deep"
        val all = Contents.of(text)
        assertEquals(listOf(1 to "One bold", 2 to "Ana", 4 to "Deep"), all.map { it.level to it.text })
        assertEquals(listOf("# One **bold**", "## [[People/Ana|Ana]] ##", "#### Deep"), all.map { text.substring(0, it.at).substringAfterLast('\n') })
        assertEquals(listOf(0, 1, 3), Contents.depths(all.map { it.level }))
        assertEquals(emptyList<Heading>(), Contents.of("Only words\n```\n# never closed"))
        assertEquals(emptyList<Int>(), Contents.depths(emptyList()))
    }

    @Test
    fun `a page keeps the headings that only have others under them`() {
        val parts = DayNote.page("## Rules\n### Dice\nRoll.\n### Empty\n## Last\n### Under\n#### Deeper\nHi\n## Nothing")
        assertEquals(listOf(2 to "Rules", 3 to "Dice", 2 to "Last", 3 to "Under", 4 to "Deeper"), parts.map { it.level to it.title })
        assertEquals(emptyList<String>(), parts[0].lines)
        // The day shows only what was written.
        assertEquals(listOf("Dice"), DayNote.written("## Rules\n### Dice\nRoll.").map { it.title })
    }
}

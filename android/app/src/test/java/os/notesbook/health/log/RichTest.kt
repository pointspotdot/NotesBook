// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RichTest {
    /** Each look with its words, and where a link goes. */
    private fun looks(s: Said) = s.marks.map { m -> Triple(m.look, s.text.substring(m.from, m.to), m.link) }
    private fun said(line: String) = mutableListOf<String>().let { kept -> Rich.read(Rich.sign(line, kept), kept) }

    @Test
    fun `the signs go and their words keep the look`() {
        val s = said("Some **bold**, *italic*, ~~old~~, ==marked== and `a**b`.")
        assertEquals("Some bold, italic, old, marked and a**b.", s.text)
        assertEquals(
            listOf(Look.BOLD to "bold", Look.ITALIC to "italic", Look.STRIKE to "old", Look.HIGHLIGHT to "marked", Look.CODE to "a**b"),
            looks(s).map { it.first to it.second },
        )
        assertEquals("Both at once", said("***Both*** at once").text)
        assertEquals(setOf(Look.BOLD, Look.ITALIC), said("***Both*** at once").marks.map { it.look }.toSet())
        assertEquals(Said("2 * 3 * 4 and snake_case_name"), said("2 * 3 * 4 and snake_case_name"))
    }

    @Test
    fun `links show their words and know what they open`() {
        val s = said("See **[[Runes/Isa|Isa]]**, [[My _odd_ note#Part]], [the site](https://example.com/a_(b)?x==1) and https://example.com/q==.")
        assertEquals("See Isa, My _odd_ note#Part, the site and https://example.com/q==.", s.text)
        assertEquals(
            listOf("Isa" to "Runes/Isa", "My _odd_ note#Part" to "My _odd_ note#Part", "the site" to "https://example.com/a_(b)?x==1", "https://example.com/q==" to "https://example.com/q=="),
            looks(s).filter { it.first == Look.LINK }.map { it.second to it.third },
        )
        assertEquals(listOf("notes/My note.md"), said("[it](notes/My%20note.md)").marks.map { it.link })
        // Nothing here opens these.
        for (l in listOf("[x](javascript:alert)", "[x](file:///etc/hosts)", "[[#Below]]", "[x](#below)")) assertEquals(l, emptyList<Mark>(), said(l).marks)
        assertTrue(Rich.isWeb("https://example.com"))
        assertFalse(Rich.isWeb("Notes: part one"))
    }

    @Test
    fun `a note's lines, boxes, titles and properties have their links`() {
        val (part) = DayNote.page("---\nsystem: \"[[Moonfall]]\"\n---\n## With [[Ana]]\n- [ ] Ask [[Rui]] **today**\n\n| [[A\\|one]] | two |\n|---|---|\n")
        assertEquals(listOf("With Ana", "☐ Ask Rui today", ""), listOf(part.title) + part.lines)
        assertEquals(listOf("Ana", "Rui", "A"), (listOf(Part.TITLE, 0).map(part::said) + part.tables.getValue(1).head[0]).map { s -> looks(s).first { it.first == Look.LINK }.third })
        assertEquals("Rui", looks(part.said(0).drop(2)).first().second)
        assertEquals(1, part.boxes.size)
        assertEquals(listOf("Moonfall"), DayNote.saidFacts("---\nsystem: \"[[Moonfall]]\"\n---\n").single().second.marks.map { it.link })
        val (day) = DayNote.written("## Notes\n- a\n    - with [[Ana]]\n")
        assertEquals("    • with Ana", day.lines[1])
        assertEquals("Ana", looks(day.said(1)).single().second)
    }

    @Test
    fun `a link finds its note by path, from its folder or by name`() {
        val all = listOf("Games/Moonfall/Moonfall.md", "Games/Notes.md", "People/Ana.md", "Work/Old/Notes.md", "Work/Caf\u00e9.md")
        fun find(link: String, note: String = "Work/Today.md") = Rich.find(listOf(link), note, all).single()
        assertEquals("People/Ana.md", find("ana"))
        assertEquals("People/Ana.md", find("People/Ana#Birthday"))
        assertEquals("Games/Moonfall/Moonfall.md", find("Moonfall/Moonfall"))
        assertEquals("Work/Caf\u00e9.md", find("Cafe\u0301.md"))
        assertEquals("the nearest to the top", "Games/Notes.md", find("Notes"))
        assertEquals("Work/Old/Notes.md", find("Old/Notes.md"))
        assertEquals("People/Ana.md", find("../People/Ana.md"))
        assertEquals(null, find("Nobody"))
        assertEquals(null, find("Elsewhere/Ana"))
        assertTrue(Attached.isFile("Maps/Cave.pdf#page=2"))
        assertFalse(Attached.isFile("Ana.md"))
    }
}

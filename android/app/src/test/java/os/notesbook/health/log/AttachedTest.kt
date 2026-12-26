// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AttachedTest {
    private fun image(name: String) = InNote(name, true)
    private fun file(name: String) = InNote(name, false)

    @Test
    fun `a note's page has its images and files where they are`() {
        val text = """
            ---
            cover: "[[cover.png]]"
            source: "[[Rules.pdf]]"
            ---
            # Trip
            Before
            ![[_files/The beach.JPG|300]]
            After, see [[Budget.xlsx|the numbers]] and [[Other note]].
            - [ ] Read [[Rules.pdf#page=3]]
            - ![[Song.mp3]]
            ![x](my%20map.png) [y](<a list.docx>)
            | ![[in a table.png]] | b |
            %% ![[hidden.png]] %%
            ```
            ![[code.png]]
            ```
            As `![[typed.png]]` is written
            ![web](https://example.com/a.png) [[Notes v1.2]] ![[Note.md]] [[../out.docx]]
        """.trimIndent()
        val (first) = DayNote.page(text)
        assertEquals("Trip", first.title)
        assertEquals(listOf("Before", "", "After, see the numbers and Other note.", "", "☐ Read Rules.pdf#page=3", "", "", "", ""), first.lines.take(9))
        assertEquals(mapOf(1 to image("_files/The beach.JPG"), 3 to file("Budget.xlsx"), 5 to file("Rules.pdf"), 6 to file("Song.mp3"), 7 to image("my map.png"), 8 to file("a list.docx")), first.files)
        // The box still knows its own line.
        assertEquals("- [ ] Read [[Rules.pdf#page=3]]", first.boxes.getValue(4).raw)
    }

    @Test
    fun `a day with only a photo has something to show`() {
        val (part) = DayNote.written("---\nread: true\n---\n## Notes\n![[Walk.jpg]]\n")
        assertEquals(listOf(""), part.lines)
        assertEquals(mapOf(0 to image("Walk.jpg")), part.files)
        assertEquals(emptyMap<Int, InNote>(), DayNote.written("## Notes\nOnly words\n").single().files)
    }

    @Test
    fun `a link goes on a line of its own, at the end or where it's being written`() {
        assertEquals("![[a.jpg]]", Attached.link("a.jpg"))
        assertEquals("![[a.mp4]]", Attached.link("a.mp4"))
        assertEquals("[[a.docx]]", Attached.link("a.docx"))
        assertEquals("One\r\n[[a.docx]]\r\n", Attached.atEnd("One\r\n\r\n", "[[a.docx]]"))
        assertEquals("[[a.docx]]\n", Attached.atEnd("", "[[a.docx]]"))
        assertEquals("L\n", Attached.inserted("One\n", 4, "L"))
        assertEquals("L\n", Attached.inserted("", 0, "L"))
        assertEquals("\nL\n", Attached.inserted("One two", 3, "L"))
        assertEquals("L\n", Attached.inserted("- [ ] ", 6, "L"))
        assertEquals(".docx", Attached.ending("My.File.DOCX"))
        assertNull(Attached.ending("README"))
    }
}

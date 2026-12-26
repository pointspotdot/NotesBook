// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset

/** New notes from the kinds NotesBook.json says: the same the PC makes (test/newNotes.test.ts writes the examples). */
class NewNoteTest {
    private val cases = (Json(File("../../test/fixtures/new-notes.json").readText()).document() as List<*>).map { it as Map<*, *> }

    @Test fun `each kind of note is made as on the PC`() {
        assertTrue(cases.size > 20)
        for (c in cases) {
            val make = Make.of(c["make"]) { true }!!
            val date = (c["date"] as? String)?.let(LocalDate::parse) ?: LocalDate.of(2027, 3, 10)
            val note = c["note"] as String
            val name = make.name(DayNote.noteName("A \"new\" one"), date)
            assertEquals("${make.folder}/$name.md", note)
            val template = c["template"] as? String ?: make.templateText.orEmpty()
            assertEquals(note, c["text"], make.text(template, name, date, LocalTime.of(9, 5), null, null))
        }
    }

    @Test fun `a project started from a pattern is made as on the PC`() {
        val all = (Json(File("../../test/fixtures/craft-from-pattern.json").readText()).document() as List<*>).map { it as Map<*, *> }
        assertEquals(10, all.size)
        for (c in all) {
            val files = (c["files"] as List<*>).map { it as String }
            val pattern = c["pattern"] as String
            val make = Crafts.from(Make.of(c["make"]) { true }!!, Crafts.patternLink(pattern, files, c["title"] as String)!!, c["craft"] as String, c["whom"] as String)
            val text = make.text(c["template"] as? String ?: make.templateText.orEmpty(), c["title"] as String, LocalDate.of(2027, 3, 10), LocalTime.of(9, 5), null, null)
            assertEquals(pattern, c["text"], text)
            // And the project finds its pattern again.
            assertEquals(PatternLink.At(pattern), Crafts.pattern(DayNote.property(text, "pattern")!!, files))
        }
        assertNull(Crafts.patternLink("Crafts/Patterns/Hat #2.md", emptyList(), "Hat"))
    }

    @Test fun `the moon's phases are on the days the almanac gives`() {
        // 2027: new on 8 March, first quarter 15 March, full 22 March, last quarter 30 March (UTC).
        val days = listOf(8, 12, 15, 18, 22, 25, 30).map { Make.moonOn(LocalDate.of(2027, 3, it), ZoneOffset.UTC) }
        assertEquals(listOf(0, 1, 2, 3, 4, 5, 6), days)
    }

    @Test fun `a kind that can't be made is left out, and an older file has none`() {
        val file = """{"day":{"folder":"D","format":"YYYY-MM-DD"},"dividers":[{"folder":"A","makes":[{"kind":"idea","folder":"A/Ideas"},{"kind":"idea","folder":"../x"},{"folder":"A"}]},{"folder":"B"}]}"""
        val dividers = DayLayout.parse(file)!!.dividers
        assertEquals(listOf(Make("idea", "A/Ideas")), dividers[0].makes)
        assertTrue(dividers[1].makes.isEmpty())
        assertNull(Make.of("x") { true })
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime

/** Writing in any note: joined as on the PC (test/noteMerge.test.ts reads the same examples), and only what was changed. */
class NoteTextTest {
    @Test fun `the time goes where the cursor is, with the day in a note that isn't a day's`() {
        val now = java.time.LocalDateTime.of(2027, 3, 5, 9, 7)
        assertEquals("09:07 ", NoteText.stamp("", true, now, null, null))
        assertEquals(" 2027-03-05 09:07 ", NoteText.stamp("Rain.", false, now, null, null))
        assertEquals("05/03/2027 9h07 ", NoteText.stamp("Rain.\n", false, now, "DD/MM/YYYY", "H[h]mm"))
    }

    @Suppress("UNCHECKED_CAST")
    @Test fun `two sides' changes are joined as on the PC`() {
        for (c in Json(File("../../test/fixtures/note-merge.json").readText()).document() as List<Map<String, Any?>>) {
            val pieces = (c["pieces"] as List<*>).map { p ->
                if (p is List<*>) Piece.Same(p as List<String>)
                else (p as Map<String, List<String>>).let { Piece.Both(it.getValue("base"), it.getValue("mine"), it.getValue("theirs")) }
            }
            assertEquals(c["what"] as String, pieces, NoteMerge.merge(c["base"] as String, c["mine"] as String, c["theirs"] as String))
        }
        assertEquals("a!\nb!", NoteMerge.joined(NoteMerge.merge("a\nb", "a!\nb", "a\nb!")))
        assertNull(NoteMerge.joined(NoteMerge.merge("a", "b", "c")))
    }

    @Test fun `untouched lines keep their line ends`() {
        assertEquals("one\r\nnew\r\ntwo!\r\n", NoteText.toFile("one\r\ntwo\r\n", "one\nnew\ntwo!\n"))
        assertEquals("one\ntwo\n", NoteText.toFile("one\n", "one\ntwo\n"))
        assertEquals("a mixed one", "one\r\ntwo\nthree!\n", NoteText.toFile("one\r\ntwo\nthree\n", "one\ntwo\nthree!\n"))
        assertEquals("the last line without one", "one\r\ntwo\r\nthree", NoteText.toFile("one\r\ntwo", "one\ntwo\nthree"))
        assertEquals("\uFEFFone\nmore", NoteText.toFile("\uFEFFone", "one\nmore"))
        assertEquals("one\ntwo", NoteText.toEdit("\uFEFFone\r\ntwo"))
        assertNull(NoteText.toEdit("one\rtwo"))
    }

    private val card = "# Film\n%% vault-sync:start card %%\nthe card\n%% vault-sync:end card %%\nMy words"

    @Test fun `what the PC writes stays as it was`() {
        assertEquals(card.replace("My words", "Mine"), NoteText.withPcSections(card, card.replace("the card", "changed").replace("My words", "Mine")))
        assertEquals(card, NoteText.withPcSections(card, card.replace("the card\n", "")))
        assertEquals("taken out whole", "# Film\nMy words", NoteText.withPcSections(card, "# Film\nMy words"))
        assertEquals("no sections", "b", NoteText.withPcSections("a", "b"))
        for (half in listOf(card.replace("%% vault-sync:end card %%\n", ""), card.replace("%% vault-sync:start card %%", ""), card.replace("%% vault-sync:end card %%", " %% vault-sync:end card %%")))
            assertEquals(Refusal.HALF_SECTION, assertThrows(Refused::class.java) { NoteText.withPcSections(card, half) }.why)
    }

    @Test fun `a box is ticked in its own line, also when the note moved it`() {
        val text = "# Plan\r\n- [ ] one\r\n> 1. [x] two\r\n- [ ] one"
        assertEquals("# Plan\r\n- [x] one\r\n> 1. [x] two\r\n- [ ] one", NoteText.withBox(text, 1, "- [ ] one", true))
        assertEquals("# Plan\r\n- [ ] one\r\n> 1. [ ] two\r\n- [ ] one", NoteText.withBox(text, 0, "> 1. [x] two", false))
        assertEquals("which of the two?", Refusal.NOTE_CHANGED, assertThrows(Refused::class.java) { NoteText.withBox(text, 0, "- [ ] one", true) }.why)
        assertEquals(Refusal.NOTE_CHANGED, assertThrows(Refused::class.java) { NoteText.withBox(text, 1, "- [ ] gone", true) }.why)
    }

    @Test fun `the page knows which line each box is`() {
        val text = "---\nstatus: doing\n---\n```\n- [ ] an example\n```\n## Steps\n- [ ] Cast on\n%% - [ ] hidden %%\n\n> - [x] Buy **yarn**\n- [-] dropped\nwords"
        val part = DayNote.page(text).single()
        assertEquals(listOf("☐ Cast on", "☑ Buy yarn", "☑ dropped", "words"), part.lines)
        assertEquals(mapOf(0 to Box(7, "- [ ] Cast on", false), 1 to Box(10, "> - [x] Buy **yarn**", true)), part.boxes)
        assertEquals(text.replace("[x] Buy", "[ ] Buy"), part.boxes.getValue(1).let { NoteText.withBox(text, it.line, it.raw, false) })
    }

    @Test fun `a template is filled in as on the PC`() {
        val now = LocalDateTime.of(2026, 12, 5, 9, 7, 3)
        fun fill(t: String, date: String? = null) = NoteText.fill(t, "Pay \$1", now, date, null)
        assertEquals("# Pay \$1 2026-12-05 09:07", fill("# {{title}} {{date}} {{time}}"))
        assertEquals("5 December, Saturday the 5th at 9:07 am", fill("{{date:D MMMM, dddd [the] Do [at] h:mm a}}"))
        assertEquals("05/12/2026", fill("{{Date}}", "DD/MM/YYYY"))
        assertEquals("2026 49 49 2026", fill("{{date:gggg ww WW GGGG}}"))
        assertNull("a day has no hour", DayLayout.format(LocalDate.of(2026, 12, 5), "HH"))
    }

    @Test fun `the notes NotesBook fills in by itself aren't written in here`() {
        val layout = DayLayout.parse(
            """{"phone":{"folder":"Health/Phone"},"day":{"folder":"Journal","format":"YYYY/YYYY-MM-DD","lists":[{"name":"Home","note":"Tasks/Home.md"}]},"templates":{"dateFormat":"D/M"},
            "dividers":[{"folder":"Films","name":"Films","kind":"list","template":"Templates/Film.md"},{"folder":"Do","name":"Do","kind":"projects","templateText":"# {{title}}"}]}""",
        )!!
        assertEquals(Closed.DAY, layout.closed("Journal/2026/2026-12-05.md", ""))
        assertEquals(Closed.DAY, layout.closed("Old/5 December.md", "%% vault-sync:start agenda %%\n"))
        assertEquals(LocalDate.of(2026, 12, 5), layout.dayOf("Journal/2026/2026-12-05.md"))
        for (other in listOf("Journal/2026/2026-12-05 Dentist.md", "Old/2026-12-05.md", "Journal/2026/2026-13-05.md")) assertNull(other, layout.dayOf(other))
        val today = LocalDate.of(2026, 12, 24)
        assertEquals(listOf(true, true, false), listOf(0L, 14L, 15L).map { layout.ticks(today.minusDays(it), today) })
        assertEquals(false, layout.copy(tickDays = 3).ticks(today.minusDays(4), today))
        assertEquals(Closed.LIST, layout.closed("Tasks/Home.md", ""))
        assertEquals(Closed.PHONE, layout.closed("Health/Phone/2026-12 Phone log.md", ""))
        assertNull(layout.closed("Journal/2026/2026-12-05 Dentist.md", card))
        assertEquals("Templates/Film.md" to null, layout.dividers[0].let { it.template to it.templateText })
        assertEquals(null to "# {{title}}", layout.dividers[1].let { it.template to it.templateText })
        assertEquals("D/M", layout.dateFormat)
    }
}

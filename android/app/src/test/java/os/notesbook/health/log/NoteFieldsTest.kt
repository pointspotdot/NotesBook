// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File

/** The fields at the top of a note, as the PC reads and writes them (test/noteFields.test.ts reads the same examples). */
class NoteFieldsTest {
    private val examples = Json(File("../../test/fixtures/note-fields.json").readText()).document() as Map<*, *>
    private val notes = (examples["notes"] as List<*>).map { it as Map<*, *> }
    private fun fields(all: Any?) = (all as List<*>).map { it as Map<*, *> }.map { f -> NoteField(f["name"] as String, f["value"] as String, kinds.getValue(f["kind"] as String), (f["options"] as? List<*>).orEmpty().map { it as String }) }
    private val kinds = mapOf("text" to FieldKind.TEXT, "date" to FieldKind.DAY, "check" to FieldKind.CHECK, "choice" to FieldKind.CHOICE, "stars" to FieldKind.STARS)
    private val shelf = MediaWords(
        "covers", listOf("type", "status", "start", "end", "rating", "cover").associateWith { it },
        mapOf("want" to listOf("want"), "now" to listOf("reading", "watching", "playing", "listening"), "done" to listOf("read", "watched", "played", "listened"), "dropped" to listOf("dropped")),
        mapOf("book" to "book", "film" to "film"),
    )

    @Test fun `the fields of a note, with what it says they take`() {
        for (n in notes) assertEquals(fields(n["fields"]), NoteFields.of("Notes/X.md", n["note"] as String))
    }

    @Test fun `only the field's own line changes`() {
        val note = notes[0]["note"] as String
        for (c in (examples["changes"] as List<*>).map { it as Map<*, *> }) for (eol in listOf("\n", "\r\n"))
            assertEquals(note.replaceFirst("status: to try", c["line"] as String).replace("\n", eol), NoteFields.with(note.replace("\n", eol), c["name"] as String, c["value"] as String))
        assertThrows(Refused::class.java) { NoteFields.with(note, "gone", "x") }
        assertThrows(Refused::class.java) { NoteFields.with(note, "tags", "x") }
    }

    @Test fun `what its kind of note has can be added, and nothing twice`() {
        for (o in (examples["offers"] as List<*>).map { it as Map<*, *> }) {
            val (note, template) = o["note"] as String to o["template"] as String
            assertEquals(o["offers"], NoteFields.offers("Notes/X.md", note, template = template, rating = o["rating"] as String).map { f -> listOf(f.name, kinds.entries.first { it.value == f.kind }.key) })
            assertEquals(fields(o["fields"]), NoteFields.of("Notes/X.md", note, template = template))
        }
        for (a in (examples["added"] as List<*>).map { it as Map<*, *> }) {
            val add = { NoteFields.withNew(a["before"] as String, a["name"] as String, a["value"] as String) }
            if (a["after"] == null) assertThrows(Refused::class.java) { add() } else assertEquals(a["after"], add())
        }
        assertEquals(listOf(true, true, false, false), listOf("made on", "ação", "2nd", "a:b").map(NoteFields::isName))
    }

    @Test fun `a title's fields are known without the comment, by its kind`() {
        fun of(front: String) = NoteFields.of("Media/X.md", "---\n$front\n---\n# X\n", shelf).associateBy { it.name }
        val film = of("type: film\nstatus: want\nstart: \nrating: 4")
        assertEquals(listOf("want", "watching", "watched", "dropped"), film.getValue("status").options)
        assertEquals(FieldKind.DAY, film.getValue("start").kind)
        assertEquals(FieldKind.STARS, film.getValue("rating").kind)
        assertEquals(10, of("type: \nstatus: \n").getValue("status").options.size)
        // Half a star, or a word, stays as it was written.
        assertEquals(FieldKind.TEXT, of("type: film\nrating: 4.5").getValue("rating").kind)
    }

    @Test fun `what the PC writes of an event isn't a field to fill in`() {
        val event = EventWords("date", "time", "location", "event_status", "cancelled")
        val note = "---\ndate: 2026-12-05\ntime: 10:00\nevent_id: abc123\nmood: good\n---\n"
        assertEquals(listOf("mood"), NoteFields.of("X.md", note, event = event).map { it.name })
        assertEquals(listOf("date", "mood"), NoteFields.of("X.md", "---\ndate: 2026-12-05\nmood: good\n---\n", event = event).map { it.name })
    }
}

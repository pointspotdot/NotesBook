// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** Finding notes by their fields, as the PC does (test/noteFilters.test.ts reads the same examples). */
class NoteFiltersTest {
    private val x = Json(File("../../test/fixtures/note-filters.json").readText()).document() as Map<*, *>
    private val notes = (x["notes"] as List<*>).map { it as Map<*, *> }.map { it["path"] as String to it["text"] as String }
    private val template = x["template"] as String
    private val kinds = mapOf("date" to FieldKind.DAY, "check" to FieldKind.CHECK, "choice" to FieldKind.CHOICE, "stars" to FieldKind.STARS)
    private fun facts(of: List<Pair<String, String>>) = NoteFilters.facts(NoteFields.of("", template), of.map { (p, t) -> p to NoteFields.of(p, t, template = template) })

    @Test fun `the fields to find notes by, and the notes left`() {
        val facts = facts(notes)
        assertEquals((x["fields"] as List<*>).map { it as Map<*, *> }.map { FilterField(it["name"] as String, kinds.getValue(it["kind"] as String), (it["options"] as? List<*>).orEmpty().map { o -> o as String }) }, facts.fields)
        for (c in (x["cases"] as List<*>).map { it as Map<*, *> }) {
            val chosen = Chosen((c["by"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }, c["sort"] as String)
            assertEquals(c["left"], NoteFilters.left(notes, facts, chosen, { it.first }, { Games.name(it.first) }).map { Games.name(it.first) })
        }
        assertEquals(emptyList<FilterField>(), facts(notes.take(1)).fields)
    }
}

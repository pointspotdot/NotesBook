// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** With the PC's own test (test/phoneMoves.test.ts), over the same file. */
class MovesTest {
    private val said = Json(File("../../test/fixtures/phone-moves.json").readText()).document() as Map<*, *>
    private val lines = (said["lines"] as List<*>).map { it as String }
    private val settings = said["settings"].toJson()

    private fun Any?.toJson(): String = when (this) {
        is Map<*, *> -> entries.joinToString(",", "{", "}") { (k, v) -> "${Captures.quote(k as String)}:${v.toJson()}" }
        is List<*> -> joinToString(",", "[", "]") { it.toJson() }
        is String -> Captures.quote(this)
        else -> toString()
    }

    @Test
    fun `the lines are the ones the PC reads, and are read back`() {
        val all = Moves.parse("${Moves.HEADER}\r\nnot one\r\n- {\"id\":\"x\"}\r\n" + lines.joinToString("\r\n"))
        assertEquals(MoveKind.entries, all.map { it.kind })
        assertEquals(listOf("The \"blue\" one", "Ideas", null, null), all.map { it.to })
        assertEquals(lines, all.map(Moves::line))
        assertEquals(Moves.HEADER, Moves.file(all).lines().first())
        assertEquals(all, Moves.parse(Moves.file(all)))
        assertEquals(emptyList<MoveRequest>(), Moves.parse(null))
        assertEquals(all[0].text, Moves.textKey(said["text"] as String))
    }

    @Test
    fun `what the PC says of them, and what stays where it is`() {
        val layout = DayLayout.parse(settings)!!
        val moves = layout.moves!!
        val all = Moves.parse(lines.joinToString("\n"))
        assertEquals("Ideas/Hat.md", moves.done(all[1])?.note)
        assertTrue(moves.done(all[0])!!.why!!.startsWith("A note"))
        assertNull(moves.done(all[3]))
        for (note in listOf("Habits.md", "Templates/Daily.md", "Reviews/2026-W51.md")) assertTrue(note, moves.stays(note))
        for (note in listOf("Crafts/Scarf.md", "Templates 2/x.md")) assertFalse(note, moves.stays(note))
        assertEquals(listOf("Crafts", "Health", "Ideas"), layout.dividers.filter { !it.archive && moves.takes(it.folder) }.map { it.folder })
        assertFalse(moves.takes("Health/Phone/covers"))
        assertEquals("Ideas/Wool.md", moves.from["Archive/Wool.md"])
        // A NotesBook on the PC that does none, or one that names a place outside the vault.
        assertNull(MoveLayout.of(null) { true })
        assertEquals(emptyList<MoveDone>(), MoveLayout.of(mapOf("file" to "x.md", "done" to listOf(mapOf("id" to "a", "note" to "../x.md")))) { false }!!.done)
    }

    @Test
    fun `the file is the app's own, only when the PC names it`() {
        val layout = PhoneLayout.parse(settings)
        assertEquals("Changes to notes (phone).md", layout.movesFile)
        assertTrue(layout.isOwnedFileName("Changes to notes (phone).md"))
        assertFalse(PhoneLayout.DEFAULT.isOwnedFileName("Changes to notes (phone).md"))
        val same = runCatching { layout.copy(movesFile = layout.capturesFile) }
        assertTrue(same.isFailure)
    }
}

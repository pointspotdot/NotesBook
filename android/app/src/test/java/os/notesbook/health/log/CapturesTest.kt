// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant

class CapturesTest {
    private val now = Instant.parse("2026-12-19T16:44:00Z")

    @Test
    fun `a line is JSON the PC reads, with quotes, new lines and control characters escaped`() {
        val c = Capture("a1", now, "Say \"hi\"", "Line one\nC:\\path\t\u0001")
        assertEquals(
            "- {\"id\":\"a1\",\"at\":\"2026-12-19T16:44:00Z\",\"title\":\"Say \\\"hi\\\"\",\"text\":\"Line one\\nC:\\\\path\\t\\u0001\"}",
            Captures.line(c),
        )
        assertEquals(now, Captures.atOf(Captures.line(c)))
    }

    @Test
    fun `a new capture goes at the end under the header, and lines older than a month and others are dropped`() {
        val old = Captures.line(Capture("old", now.minusSeconds(31L * 86_400), "", "x"))
        val recent = Captures.line(Capture("recent", now.minusSeconds(86_400), "", "y"))
        val text = Captures.withNew("${Captures.HEADER}\n$old\n$recent\nnot a capture\n", Capture("new", now, "T", ""), now)
        val lines = text.trimEnd().lines()
        assertEquals(listOf(Captures.HEADER, recent), lines.take(2))
        assertTrue(lines[2].contains("\"id\":\"new\""))
        assertEquals(3, lines.size)
        assertEquals(2, Captures.withNew(null, Capture("first", now, "", "z"), now).trimEnd().lines().size)
    }

    @Test
    fun `the captures file is the app's own, named by NotesBook json or the default`() {
        val layout = PhoneLayout.parse(File("../../test/fixtures/notesbook.json").readText())
        assertEquals("Notas partilhadas (telemóvel).md", layout.capturesFile)
        assertTrue(layout.isOwnedFileName("Notas partilhadas (telemóvel).md"))
        assertEquals(PhoneLayout.DEFAULT_CAPTURES_FILE, PhoneLayout.parse("""{"phone":{"folder":"P","logFile":"YYYY-MM log.md","statusFile":"s.md"}}""").capturesFile)
        assertNull(Captures.atOf("- {not json"))
    }
}

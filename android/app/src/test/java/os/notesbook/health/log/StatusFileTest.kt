// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant

class StatusFileTest {
    @Test
    fun `writes exactly the shared example the PC's settings page reads`() {
        // Gradle runs unit tests in android/app, so the repo root is two levels up.
        val fixture = File("../../test/fixtures/phone-status.md").readText()
        val text = renderStatus(
            Instant.parse("2026-12-02T09:30:00.812Z"),
            "OK: 2 workouts in 7 days, 7421 steps today. Updated 2026-12.",
            "0.2.0",
            true,
        )
        assertEquals(fixture, text)
    }

    @Test
    fun `in English, writes exactly the shared English example`() {
        val fixture = File("../../test/fixtures/phone-status-en.md").readText()
        val text = renderStatus(
            Instant.parse("2026-12-02T09:30:00.812Z"),
            "OK: 2 workouts in 7 days, 7421 steps today. Updated 2026-12.",
            "0.2.0",
            true,
            FileLanguage.EN,
        )
        assertEquals(fixture, text)
    }

    @Test
    fun `a result with quotes or line breaks stays one valid property`() {
        val text = renderStatus(Instant.EPOCH, "Failed: \"x\"\nsecond line \\ end", "0.2.0", false)
        assertTrue(text.contains("resultado: \"Failed: \\\"x\\\" second line \\\\ end\"\n"))
        assertTrue(text.contains("sincronizacao_em_segundo_plano: false\n"))
    }

    @Test
    fun `the status file is one of the app's own files, and nothing like it is`() {
        val mine = PhoneLayout.parse(File("../../test/fixtures/notesbook.json").readText())
        assertTrue(mine.isOwnedFileName(mine.statusFile))
        assertTrue(mine.isOwnedFileName("Estado da app (telemóvel).md")) // NFD spelling
        for (name in listOf("Estado da app.md", "Estado da app (telemóvel).md.bak", "estado da app (telemóvel).md")) {
            assertFalse(name, mine.isOwnedFileName(name))
        }
    }
}

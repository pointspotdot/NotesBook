// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** What the vault says of a person: the same as on the PC (test/notebookPeople.test.ts writes the example). */
class AboutPersonTest {
    private val said = Json(File("../../test/fixtures/person-page.json").readText()).document() as Map<*, *>

    @Test fun `the days together and the notes that speak of them are the PC's`() {
        val note = said["note"] as String
        for (eol in listOf("\n", "\r\n")) {
            val notes = (said["notes"] as Map<*, *>).map { (k, v) -> k as String to (v as String).replace("\n", eol) }
            val days = notes.filter { it.first.startsWith("Daily/") }.map { (p, t) -> Triple(LocalDate.parse(p.substringAfterLast('/').dropLast(3)), p, DayNote.with(t)) }
            val next = People.person(note, notes.toMap().getValue(note), said["folder"] as String, null, LocalDate.parse(said["today"] as String))!!.next
            val got = People.about(note, next, days, notes.map { (p, t) -> p to People.links(t) })
            assertEquals((said["days"] as List<*>).map { (it as Map<*, *>)["date"] to it["note"] }, got.days.map { (d, p) -> d.toString() to p })
            assertEquals(said["mentions"], got.mentions.sorted())
            assertEquals((said["next"] as Map<*, *>)["date"], got.next!!.date.toString())
        }
    }

    @Test fun `what is written of a person is the PC's, letter by letter`() {
        for (f in (said["facts"] as List<*>).map { it as Map<*, *> }) {
            val after = runCatching { People.withFacts(f["text"] as String, f["birthday"] as String?, f["met"] as String?) }
            assertEquals("$f", f["after"], after.getOrNull())
            if (f["after"] == null) assertEquals(Refusal.NOT_A_BIRTHDAY, (after.exceptionOrNull() as Refused).why)
        }
    }
}

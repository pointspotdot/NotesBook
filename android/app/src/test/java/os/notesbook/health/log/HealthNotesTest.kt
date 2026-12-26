// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.YearMonth

/** The user's own notes on the health page: read and written as on the PC (test/notebookHealth.test.ts writes the examples). */
class HealthNotesTest {
    private val said = Json(File("../../test/fixtures/health-notes.json").readText()).document() as Map<*, *>
    private val files = (said["files"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val today = LocalDate.parse(said["today"] as String)
    private val words = HealthWords.of(said["health"]) { true }!!
    private fun list(v: Any?) = (v as List<*>).map { it as Map<*, *> }

    @Test fun `the medication is the PC's`() {
        val theirs = said["medication"] as Map<*, *>
        assertEquals(theirs["note"], HealthNotes.medicationNote(files.keys.toList(), words.medication))
        assertEquals(theirs["note"], HealthNotes.medicationNote(files.keys.toList(), null))
        val mine = HealthNotes.medication(theirs["note"] as String, files.getValue(theirs["note"] as String))
        assertEquals((theirs["now"] as Map<*, *>).let { it["head"] to it["rows"] }, mine.now?.let { it.head to it.rows })
        assertEquals(list(theirs["changes"]).map { it["date"] to it["text"] }, mine.changes.map { "${it.first}" to it.second })
        assertNull(HealthNotes.medication("a.md", "## Current\n| A | B |\n|---|---|\n|  |  |\n").now)
    }

    @Test fun `the routine and the goals are the PC's`() {
        val (routine, goals) = said["routine"] as Map<*, *> to said["goals"] as Map<*, *>
        val paths = files.keys.sorted()
        val mine = HealthNotes.routineNote(paths)!!.let { HealthNotes.routine(it, files.getValue(it)) }
        assertEquals(routine["note"] to routine["words"], mine.note to mine.words)
        val table = goals["table"] as Map<*, *>
        val its = HealthNotes.goalsNote(paths)!!.let { HealthNotes.goals(it, files.getValue(it)) }
        assertEquals(listOf(goals["note"], table["head"], table["rows"]), listOf(its.note, its.table?.head, its.table?.rows))
        assertNull(HealthNotes.goals("a.md", "# Goals\n").table)
    }

    @Test fun `the months' notes are the PC's`() {
        for (m in list(said["months"])) {
            val mine = words.months.firstNotNullOfOrNull { p -> Health.file(p, YearMonth.parse(m["month"] as String)).let { n -> files[n]?.let { HealthNotes.month(n, it) } } }
            val own = m["own"] as Map<*, *>?
            assertEquals(own?.let { listOf(it["note"], list(it["fields"]).map { f -> f["name"] to f["value"] }, it["felt"]) }, mine?.let { listOf(it.note, it.fields, it.felt) })
        }
    }

    @Test fun `the appointments are the PC's`() {
        val (coming, past) = HealthNotes.sorted(files.filterKeys(HealthNotes::isAppointment).map { (n, text) -> HealthNotes.appointment(n, text) }, today)
        for ((theirs, mine) in listOf("coming" to coming, "past" to past))
            assertEquals(list(said[theirs]).map { a -> listOf("note", "name", "date", "specialty", "questions", "next").map(a::get) }, mine.map { listOf(it.path, it.name, it.date?.toString(), it.specialty, it.questions, it.next) })
    }

    @Test fun `what is written is the PC's`() {
        for (c in list(said["changes"])) {
            val after = runCatching { HealthNotes.withChange(c["text"] as String, (c["what"] as Number).toInt(), c["name"] as String, c["more"] as String, LocalDate.parse(c["date"] as String)) }
            assertEquals("$c", c["after"], after.getOrNull())
            if (c["after"] == null) assertEquals(Refusal.EMPTY, (after.exceptionOrNull() as Refused).why)
        }
        for (c in list(said["written"])) {
            val (text, value, was) = listOf("text", "value", "was").map { c[it] as String }
            val after = runCatching { (c["field"] as String?)?.let { HealthNotes.withField(text, it, value, was) } ?: HealthNotes.withFelt(text, value, was) }
            assertEquals("$c", c["after"], after.getOrNull())
            if (c["after"] == null) assertEquals(Refusal.NOTE_CHANGED, (after.exceptionOrNull() as Refused).why)
        }
    }
}

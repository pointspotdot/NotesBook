// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** The sheets: the same the PC makes of the same notes (test/notebookMisc.test.ts writes the examples). */
class SheetsTest {
    private val said = Json(File("../../test/fixtures/sheets-page.json").readText()).document() as Map<*, *>
    private val divider = said["divider"] as String
    private val files = (said["files"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val changed = (said["changed"] as Map<*, *>).entries.associate { (k, v) -> k as String to (v as Double).toLong() }
    private val read = files.filterKeys { !Sheets.locked(it) }.map { (path, text) -> Sheets.read(path, text) }
    private fun shown(all: List<Sheet>) = all.map { s -> listOf(s.path, s.lines.map { listOf(it.kind, it.text) }, s.cut) }

    @Test fun `the loose sheets are the PC's`() =
        assertEquals(said["loose"], Sheets.loose(divider, read, changed).groups.map { listOf(it.name, shown(it.sheets)) })

    @Test fun `what is looked for is found as on the PC`() {
        val page = Sheets.toLookIn(divider, read, files.keys.filter(Sheets::locked), changed)
        for ((query, theirs) in said["looked"] as Map<*, *>) {
            val t = theirs as Map<*, *>
            assertEquals(t["guides"], page.guides)
            assertEquals(t["all"], page.all.toDouble())
            assertEquals("“$query”", t["groups"], Sheets.found(page, query as String).map { g -> listOf(g.name, shown(g.sheets), g.locked.map { listOf(it, Sheets.lockedName(it)) }) })
        }
    }
}

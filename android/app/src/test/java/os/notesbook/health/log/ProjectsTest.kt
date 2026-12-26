// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The projects' page: the same the PC makes of the same notes (test/notebookProjects.test.ts writes the examples). */
class ProjectsTest {
    private val said = Json(File("../../test/fixtures/projects-page.json").readText()).document() as Map<*, *>
    private val notes = (said["notes"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val today = LocalDate.parse(said["today"] as String)
    private val stale = (said["stale"] as Number).toInt()

    @Test fun `the projects are the PC's`() {
        val changed = (said["changed"] as Map<*, *>).entries.associate { (k, v) -> k as String to LocalDate.parse(v as String) }
        val made = (said["days"] as Map<*, *>).entries.map { (d, m) -> LocalDate.parse(d as String) to (m as List<*>).map { it as String } }.filter { it.first <= today && it.first >= today.minusDays(stale.toLong()) }
        val all = Projects.sorted(notes.mapNotNull { (n, text) -> Projects.project(n, text)?.let { Projects.known(it, made, changed.getValue(n), today, stale) } })
        val groups = (said["groups"] as List<*>).map { it as Map<*, *> }
        assertEquals(all.size, groups.sumOf { (it["items"] as List<*>).size })
        for (g in groups) {
            val mine = all.filter { it.state == g["state"] && (it.state != "other" || it.status.equals(g["status"] as String, ignoreCase = true)) }
            assertEquals((g["items"] as List<*>).joinToString("\n") { plain(it as Map<*, *>) }, mine.joinToString("\n") { p ->
                plain(mapOf(
                    "note" to p.path, "status" to p.status, "category" to p.category, "started" to p.started?.toString(), "finished" to p.finished?.toString(), "leftOff" to p.leftOff,
                    "update" to p.update?.let { listOf(it.first.toString(), it.second) }, "done" to p.done, "tasks" to p.tasks, "next" to p.next?.first, "still" to p.still,
                ))
            })
        }
        assertNull(Projects.project("a.md", "- [ ] no status"))
    }

    /** With every number alike, however it was read. */
    private fun plain(m: Map<*, *>) = m.entries.joinToString(", ") { (k, v) -> "$k=${(v as? Number)?.toDouble() ?: v}" }

    @Test fun `the next task is ticked in its own line`() {
        val text = notes.getValue("Projects/Shelf.md").replace("\n", "\r\n")
        val (_, first) = Projects.project("a.md", text)!!.next!!
        val once = NoteText.withBox(text, first.line, first.raw, true)
        assertEquals(text.replace("[ ] Sand", "[x] Sand"), once)
        val (what, second) = Projects.project("a.md", once)!!.next!!
        assertEquals("Cut the wood", what)
        assertEquals(once.replace("[ ] Cut", "[x] Cut"), NoteText.withBox(once, second.line, second.raw, true))
    }

    @Test fun `an update is written as on the PC`() {
        for (c in (said["updates"] as List<*>).map { it as Map<*, *> }) for (eol in listOf("\n", "\r\n")) {
            val text = (c["text"] as String).replace("\n", eol)
            // One line has no line ends to follow.
            if (eol in text || eol == "\n") assertEquals((c["after"] as String).replace("\n", eol), Crafts.withUpdate(text, c["said"] as String, today, c["language"] == "pt"))
        }
        assertEquals("# A", Crafts.withUpdate("# A", "  ", today, false))
    }
}

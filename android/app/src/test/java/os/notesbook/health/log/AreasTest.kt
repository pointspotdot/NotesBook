// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The page of an association or a job: the same the PC makes of the same notes (test/notebookArea.test.ts writes the examples). */
class AreasTest {
    private val said = Json(File("../../test/fixtures/area-page.json").readText()).document() as Map<*, *>
    private val files = (said["files"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val today = LocalDate.parse(said["today"] as String)
    private val divider = said["divider"] as String
    private val event = EventWords("date", "time", "location", "event_status", "cancelled")
    private val page by lazy {
        val lists = listOf("Community", "Seed Library", "Choir", "Home").map { DayTaskList(it, "Tasks/$it.md") }
        val tasks = TaskPage.of(lists, lists.flatMap { TaskPage.tasks(files.getValue(it.note), it)!! }, null, today)
        Areas.page(
            divider, AreaFolders.of(said["areas"]) { true }, files.filterKeys { it.startsWith("$divider/") }.map { (n, t) -> Areas.read(n, t, event) }, (said["folders"] as List<*>).map { it as String },
            (said["changed"] as Map<*, *>).entries.associate { (k, v) -> k as String to (v as Double).toLong() }, tasks, today,
        )
    }
    private fun dated(all: List<DatedGame>) = all.map { listOf(it.path, it.name, it.date?.toString(), it.time, it.place, it.cancelled) }
    private fun cards(all: List<AreaCard>) = all.map { listOf(it.name, it.note, it.says, it.changed?.toDouble(), it.notes, it.folder, it.toDo.toDouble()) }

    @Test fun `the areas are the PC's`() {
        val theirs = (said["page"] as List<*>).map { it as Map<*, *> }
        assertEquals(theirs.map { it["folder"] }, page.areas.map { it.folder })
        for ((t, a) in theirs.zip(page.areas)) {
            val mine = mapOf(
                "folder" to a.folder, "name" to a.name, "main" to a.main, "notes" to a.notes, "coming" to dated(a.coming), "inbox" to dated(a.inbox), "projects" to cards(a.projects), "roles" to cards(a.roles),
                "says" to a.says,
            ) + a.past.mapValues { dated(it.value) }
            assertEquals(t.keys, mine.keys)
            for (key in t.keys) assertEquals("${a.name}: $key", t[key], mine[key])
        }
    }

    @Test fun `what waits in the inbox is said once`() {
        val a = page.areas.first { it.inbox.isNotEmpty() }
        assertEquals(a.inbox.toSet(), (a.waiting + a.left).toSet())
        assertEquals(emptySet<DatedGame>(), a.left.toSet() intersect a.coming.toSet())
        assertEquals(a.folders.sections["events"]?.first(), a.eventsIn)
    }

    @Test fun `a folder to file in is called without its area and its number`() {
        val a = AreaFolders("Choir", "", emptyMap())
        assertEquals("Events", a.nameOf("Choir/Events"))
        assertEquals("Ideas / Next year", a.nameOf("Choir/02 💡 Ideas/Next year"))
        // Only its own folder is left out, not one that begins the same way.
        assertEquals("Choirs / Events", a.nameOf("Choirs/Events"))
    }

    @Test fun `the tasks to do are the PC's, and no note is lost`() {
        assertEquals(said["tasks"], page.tasks.map { (l, n) -> listOf(l.name, n.toDouble()) })
        assertEquals(said["others"], files.keys.filter { it.startsWith("$divider/") && it !in page.placed }.sorted())
    }
}

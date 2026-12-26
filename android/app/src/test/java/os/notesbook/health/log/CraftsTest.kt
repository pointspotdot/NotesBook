// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The crafts' page: the same the PC makes of the same notes (test/notebookCrafts.test.ts writes the examples). */
class CraftsTest {
    private val said = Json(File("../../test/fixtures/crafts-page.json").readText()).document() as Map<*, *>
    private val notes = (said["notes"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val pdfs = (said["pdfs"] as List<*>).map { it as String }
    private val changed = (said["changed"] as Map<*, *>).entries.associate { (k, v) -> k as String to LocalDate.parse(v as String) }
    private val divider = said["divider"] as String
    private fun all(key: String) = (said[key] as List<*>).map { it as Map<*, *> }

    @Test fun `the projects are the PC's`() {
        val today = LocalDate.parse(said["today"] as String)
        val made = (said["days"] as Map<*, *>).entries.map { (d, m) -> LocalDate.parse(d as String) to (m as List<*>).map { it as String } }.filter { it.first <= today && it.first > today.minusDays(Crafts.DAYS) }
        val folder = Crafts.folder(divider, notes.keys.toList(), Crafts.PROJECTS)!!
        val projects = notes.filterKeys { it.startsWith("$folder/") }.mapNotNull { (n, text) -> Crafts.project(n, text, "cover")?.let { Crafts.known(it, made, notes.keys.toList() + pdfs, changed.getValue(n)) } }
        val shown = Crafts.sorted(projects, changed.mapValues { it.value.toEpochDay() }).map { p ->
            mapOf(
                "note" to p.path, "state" to p.state, "status" to p.status, "craft" to p.craft, "tools" to p.tools, "materials" to p.materials, "for" to p.forWhom, "started" to p.started?.toString(), "finished" to p.finished?.toString(),
                "row" to p.row, "remember" to p.remember, "leftOff" to p.leftOff, "update" to p.update?.let { listOf(it.first.toString(), it.second) },
                "pattern" to when (val x = p.pattern) { is PatternLink.Web -> mapOf("url" to x.url); is PatternLink.At -> mapOf("at" to x.path); is PatternLink.Words -> mapOf("text" to x.text); null -> null },
                "days" to p.days.toDouble(), "used" to p.used.toString(), "photo" to (p.cover != null),
            )
        }
        assertEquals(all("projects").joinToString("\n") { plain(it) }, shown.joinToString("\n") { plain(it) })
    }

    /** With every number alike, however it was read. */
    private fun plain(m: Map<*, *>) = m.entries.joinToString(", ") { (k, v) -> "$k=${(v as? Number)?.toDouble() ?: v}" }

    @Test fun `the patterns are the PC's`() {
        val folder = Crafts.folder(divider, notes.keys.toList(), Crafts.PATTERNS)!!
        val mine = notes.filterKeys { it.startsWith("$folder/") }
        assertEquals(all("patterns"), Crafts.patterns(mine.map { (n, t) -> Crafts.patternNote(n, t) }, mine.values.joinToString("\n"), pdfs).map { mapOf("at" to it.path, "name" to it.name, "craft" to it.craft, "difficulty" to it.difficulty, "designer" to it.designer) })
    }

    @Test fun `the row, what to remember and the status are written as on the PC`() {
        for (c in all("left")) for (eol in listOf("\n", "\r\n")) {
            val text = (c["text"] as String).replace("\n", eol)
            val pt = c["language"] == "pt"
            val by = (c["by"] as? Number)?.toInt()
            // An empty note has no line ends to follow.
            if (eol !in text && eol != "\n") continue
            assertEquals((c["after"] as String).replace("\n", eol), if (by != null) Crafts.withStep(text, by, pt) else (c["row"] as String?)?.let { Crafts.withRow(text, it, pt) } ?: Crafts.withRemember(text, c["remember"] as String, pt))
        }
        for (c in all("photos")) for (eol in listOf("\n", "\r\n")) {
            val text = (c["text"] as String).replace("\n", eol)
            if (eol in text || eol == "\n") assertEquals((c["after"] as String).replace("\n", eol), Crafts.withPhoto(text, "A 1.jpg", c["language"] == "pt"))
        }
        for (c in all("states")) assertEquals(c["after"], Crafts.withState(c["text"] as String, c["state"] as String, LocalDate.parse(said["today"] as String), c["language"] == "pt"))
        assertEquals(listOf("13 of 40", "0", "1", "1 left"), listOf(Crafts.stepped("12 of 40", 1), Crafts.stepped("3", -9), Crafts.stepped("", 1), Crafts.stepped("left", 1)))
        assertNull(Crafts.project("a.md", "no status", null))
    }
}

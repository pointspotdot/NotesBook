// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The page of the runes and cards: the same the PC makes of the same notes (test/notebookSpirit.test.ts writes the examples). */
class SpiritTest {
    private val said = Json(File("../../test/fixtures/spirit-page.json").readText()).document() as Map<*, *>
    private val files = (said["files"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val today = LocalDate.parse(said["today"] as String)
    private val divider = said["divider"] as String
    private val folders = SpiritFolders.of(said["spirit"]) { true }!!
    private fun maps(v: Any?) = (v as List<*>).map { it as Map<*, *> }
    private val days = files.filterKeys { it.startsWith("Daily/") }.map { (n, t) -> LocalDate.parse(n.removePrefix("Daily/").removeSuffix(".md")) to Spirit.drawn(t, folders.keys) }
    private val own = files.filterKeys { it.startsWith("$divider/") }
    private fun page(f: SpiritFolders = folders) = Spirit.page(divider, own.map { (n, t) -> Spirit.read(n, t, "date", "cover") }, emptyMap(), f, days, today)

    @Test fun `the decks, in their order and with their days, are the PC's`() {
        val mine = page().decks.map { d ->
            mapOf("folder" to d.folder, "name" to d.name, "kind" to d.kind, "habit" to d.habit, "all" to d.all.map { listOf(it.path, it.name, it.sign, it.group, it.suit, it.days.toDouble()) }, "drawn" to d.lately.map { listOf("${it.date}", it.note) })
        }
        for ((t, m) in maps(said["decks"]).zip(mine)) assertEquals(t, m)
        assertEquals((said["decks"] as List<*>).size, mine.size)
    }

    @Test fun `a card the PC hasn't seen goes last, and isn't lost`() {
        val less = folders.copy(decks = folders.decks.map { it.copy(notes = it.notes.drop(1)) })
        assertEquals(page().decks[0].all.map { it.name }.let { it.drop(1) + it.first() }, page(less).decks[0].all.map { it.name })
    }

    @Test fun `the wheel, the practices and the study are the PC's`() {
        val p = page()
        assertEquals(said["wheel"], p.wheel!!.map { listOf(it.path, it.name, it.next?.toString(), it.around, it.year.toDouble(), it.last, it.about) })
        assertEquals(said["practices"], p.practices!!.map { listOf(it.path, it.name, it.date?.toString(), it.type, it.moon, it.about) })
        assertEquals(said["study"], p.study)
        assertEquals((said["studying"] as Map<*, *>).let { it["note"] to it["text"] }, p.studying)
        assertEquals("Yule", p.near(today)!!.name)
        assertEquals(p.placed.size, p.placed.toSet().size)
    }

    @Test fun `a card without a sign has its first letter, or its emoji whole`() {
        fun face(name: String, sign: String = "") = DrawnThing("Cards/$name.md", name, sign, "", null, 0).face
        assertEquals(listOf("ᚠ", "T", "🦊", ""), listOf(face("Fehu", "ᚠ"), face("00 The Fool"), face("🦊 Fox"), face("")))
    }

    @Test fun `a note's days are the PC's`() {
        for (d in maps(said["drawn"])) assertEquals("${d["note"]}", d["days"], Spirit.drawnDays(d["note"] as String, own.keys.toList(), folders, days, today)?.map { "$it" })
    }

    @Test fun `what is written is the PC's`() {
        for (c in maps(said["celebrations"])) assertEquals("$c", c["after"], tried { Spirit.withCelebration(c["text"] as String, c["year"] as String, c["did"] as String, c["how"] as String, pt = true) })
        for (c in maps(said["abouts"])) {
            assertEquals("$c", c["has"], HealthNotes.about(c["text"] as String))
            assertEquals("$c", c["after"], HealthNotes.withAbout(c["text"] as String, c["about"] as String))
        }
        for (c in maps(said["written"])) assertEquals("$c", c["after"], tried { Spirit.withStudying(c["text"] as String, c["value"] as String, c["was"] as String) })
    }
    private fun tried(what: () -> String) = try { what() } catch (e: Refused) { null }
}

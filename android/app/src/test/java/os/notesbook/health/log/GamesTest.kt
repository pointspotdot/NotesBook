// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.ZoneId

/** The games' page: the same the PC makes of the same notes (test/notebookSystems.test.ts writes the examples). */
class GamesTest {
    private val said = Json(File("../../test/fixtures/games-page.json").readText()).document() as Map<*, *>
    private val files = (said["files"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val today = LocalDate.parse(said["today"] as String)
    private val divider = said["divider"] as String
    private fun words(key: String) = (said[key] as List<*>).map { it as String }
    private fun maps(v: Any?) = (v as List<*>).map { it as Map<*, *> }

    private val page by lazy {
        val w = (said["event"] as Map<*, *>).let { e -> EventWords(e["date"] as String, e["time"] as String, e["place"] as String, e["status"] as String, e["cancelled"] as String) }
        val days = files.filterKeys { it.startsWith("Daily/") }.map { (n, t) -> LocalDate.parse(n.removePrefix("Daily/").removeSuffix(".md")) to t }
        val changed = (said["changed"] as Map<*, *>).entries.associate { (k, v) -> k as String to LocalDate.parse(v as String).atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() }
        val made = days.map { (d, t) -> d to DayNote.list(t, "making") }
        Games.page(
            divider, files.filterKeys { it.startsWith("$divider/") }.map { (n, t) -> Games.read(n, t, w) }, words("folders").filter { it.startsWith("$divider/") }, words("pdfs").filter { it.startsWith("$divider/") },
            changed, made, Games.played(made + days.map { (d, t) -> d to DayNote.list(t, "playing") }), today, (said["stale"] as Number).toInt(),
        ) { Games.oracle(it, files.keys.toList() + words("pdfs")) }
    }
    private fun dated(d: DatedGame) = mapOf("note" to d.path, "name" to d.name, "date" to d.date?.toString(), "time" to d.time, "place" to d.place, "cancelled" to d.cancelled)

    @Test fun `what is coming, and what is to file, are the PC's`() {
        assertEquals(maps(said["coming"]), page.coming.map(::dated))
        assertEquals(maps(said["toFile"]), page.toFile.map(::dated))
        assertEquals(listOf("Moonfall", null, "Moonfall"), page.coming.map { it.system })
    }

    @Test fun `the systems and their games are the PC's`() {
        val theirs = maps(said["systems"])
        assertEquals(theirs.map { it["name"] }, page.systems.map { it.name })
        for ((t, s) in theirs.zip(page.systems)) {
            val mine = mapOf(
                "name" to s.name, "folder" to s.folder, "note" to s.note, "used" to "${s.used}", "oneShots" to s.oneShots.map(::dated), "characters" to s.characters, "liveplays" to s.liveplays.map { it.toList() },
                "books" to s.books.map { listOf(it, Games.book(it)) }, "notes" to s.notes, "gm" to s.gm,
                "games" to s.games.map { g ->
                    mapOf(
                        "name" to g.name, "folder" to g.folder, "note" to g.project.path, "state" to g.project.state, "status" to g.project.status, "leftOff" to g.project.leftOff,
                        "update" to g.project.update?.let { listOf("${it.first}", it.second) }, "still" to g.project.still?.toDouble(), "used" to "${g.used}", "sessions" to g.sessions.map(::dated),
                        "characters" to g.characters, "notes" to g.notes, "gm" to g.gm, "oracle" to g.oracle, "asks" to g.asks,
                    )
                },
            )
            for (key in t.keys) assertEquals("${s.name}: $key", t[key], mine[key])
        }
        assertEquals(listOf(true, false, false), page.systems.map { it.alone })
    }

    @Test fun `each note is on the page once, or in a list below it`() {
        assertEquals(listOf("Ideas/Lake", "Not a system/Not a system", "🎲 Tabletop").map { "$divider/$it.md" }, files.keys.filter { it.startsWith("$divider/") && it !in page.placed }.sorted())
    }

    @Test fun `a game's new notes are the ones of its folder`() {
        val home = "$divider/Moonfall"
        val games = listOf("$home/Moonfall Solo", "$home/Tidal Court")
        val all = listOf("$home/Characters", home, "${games[0]}/Sessions", "${games[1]}/Characters", "$divider/Moonfall Two").map { Make("x", it) }
        assertEquals(all.take(2), Games.makes(all, home, games))
        assertEquals(listOf(all[2]), Games.makes(all, games[0], games))
        // A system that is a single game.
        assertEquals(all.take(4), Games.makes(all, home, listOf(home)))
    }

    @Test fun `a state is written as on the PC`() {
        for (c in maps(said["states"])) assertEquals("$c", c["after"], Games.withState(c["text"] as String, c["state"] as String, today, pt = false))
    }

    @Test fun `an older NotesBook on the PC only says the day`() {
        val file = File("../../test/fixtures/notesbook.json").readText()
        assertEquals(EventWords("data", "hora", "local", "estado_evento", "cancelado"), DayLayout.parse(file)!!.event)
        assertEquals(EventWords("data", null, null, null, null), DayLayout.parse(file.replace("\"event\"", "\"x\""))!!.event)
    }
}

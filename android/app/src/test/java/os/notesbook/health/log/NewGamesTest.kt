// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDateTime

/** New games: the same the PC makes (test/notebookGames.test.ts writes the examples). */
class NewGamesTest {
    private val cases = ((Json(File("../../test/fixtures/new-games.json").readText()).document() as Map<*, *>)["cases"] as List<*>).map { it as Map<*, *> }
    private val now = LocalDateTime.of(2027, 3, 10, 12, 0)
    private fun strings(v: Any?) = (v as List<*>).map { it as String }

    @Test fun `a game, its folders and its oracle are the PC's`() {
        assertEquals(21, cases.size)
        for (c in cases) {
            val (system, chosen) = c["system"] as String to c["oracle"] as String
            val files = strings(c["files"])
            val divider = system.substringBeforeLast('/')
            val all = NewGames.of(c["makes"]) { true }!!
            assertEquals(c["kit"]?.let { "Templates/Kit.md" }, all.template)
            val g = all.systems.first { it.system == system }
            val types = c["types"] as Map<*, *>
            val notes = files.filter { it.startsWith("$divider/") && it.endsWith(".md") }.map { Games.read(it, "---\ntype: ${types[it] ?: "note"}\n---\n", EventWords(null, null, null, null, null)) }
            assertEquals(strings(c["choices"]), NewGames.nearest(NewGames.oracles(notes, files.filter { it.startsWith("$divider/") && NewGames.isPdf(it) }), system))
            val solo = c["play"] == "solo"
            val oracle = when (chosen) { "new" -> OracleChoice.Simple; "none" -> OracleChoice.None; else -> OracleChoice.At(chosen) }
            val said = if (solo) NewGames.said(oracle, g, files, pt = false) else null
            assertEquals(c["text"], all.text((c["kit"] as String?) ?: all.templateText!!, "The Lake", system, solo, said, now, null, null))
            val home = "$system/The Lake"
            val made = listOf("$home/", c["note"]) + g.folders.map { "$home/$it/" } + if (c["oracleText"] == null) emptyList() else listOf("${g.oracleFolder}/${g.oracleName}.md")
            assertEquals(strings(c["made"]).toSet(), made.toSet())
            assertEquals((c["then"] as List<*>).map { Make.of(it) { true } }, g.makes("The Lake"))
            c["oracleText"]?.let { assertEquals(it, NoteText.fill(all.oracleText, g.oracleName, now, null, null)) }
        }
    }

    @Test fun `another oracle for a game there already is the PC's`() {
        val said = Json(File("../../test/fixtures/new-games.json").readText()).document() as Map<*, *>
        val chosen = (said["chosen"] as List<*>).map { it as Map<*, *> }
        assertEquals(12, chosen.size)
        val systems = NewGames.of(cases[0]["makes"]) { true }!!.systems
        for (c in chosen) {
            val g = Games.systemOf(c["note"] as String, systems)!!
            val oracle = when (val o = c["oracle"] as String) { "new" -> OracleChoice.Simple; "none" -> OracleChoice.None; else -> OracleChoice.At(o) }
            assertEquals(c["after"], NewGames.withOracle(c["before"] as String, NewGames.said(oracle, g, strings(c["files"]), pt = false)))
        }
        val s = systems.last().system
        for (other in listOf("$s/${s.substringAfterLast('/')}.md", "$s/Old/Sessions/Old.md", "$s/Old/Else.md", "$s/Rules/Rules.md", "Old/Old.md")) assertNull(other, Games.systemOf(other, systems))
    }

    @Test fun `an oracle with another's name goes with its folders`() {
        val g = NewGame("G/M", emptyList(), "M oracle", "G/M/Rules/Tools")
        val files = listOf("G/Tools/Cards.md", "Other/cards.md", "G/Book.pdf", "G/Cards.pdf")
        fun said(at: String) = NewGames.said(OracleChoice.At(at), g, files, pt = false)
        assertEquals(listOf("\"[[G/Tools/Cards]]\"", "\"[[Book.pdf]]\"", "\"[[Cards.pdf]]\""), listOf(files[0], files[2], files[3]).map(::said))
        assertEquals(files[0], Games.oracle("[[G/Tools/Cards]]", files))
        assertEquals("nenhum", NewGames.said(OracleChoice.None, g, files, pt = true))
    }

    @Test fun `names of other kinds of folder aren't a game's, and a bad place isn't taken`() {
        assertEquals(listOf(true, true, true, false), listOf("Rules", "Sessions", "GM notes", "The Lake").map(Games::isKept))
        assertNull(NewGames.of(null) { true })
        assertEquals(emptyList<NewGame>(), NewGames.of(cases[0]["makes"]) { ".." in it }!!.systems)
    }
}

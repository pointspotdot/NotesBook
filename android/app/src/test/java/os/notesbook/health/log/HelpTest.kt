// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HelpTest {
    private val en = Help.read(File("../../docs/using-the-phone.md").readText(), false)
    private val pt = Help.read(File("../../docs/pt/using-the-phone.md").readText(), true)
    private fun Topic.lines() = parts.flatMap { it.lines }

    @Test fun `the subjects the app opens are where it looks for them, in both languages`() {
        assertEquals(
            listOf("Adding something", "Habits and tasks", "Linear issues", "When something isn't there", "The permissions, and why"),
            listOf(Help.ADDING, Help.HABITS, Help.LINEAR, Help.MISSING, Help.PERMISSIONS).map { en[it].title },
        )
        assertEquals(
            listOf("Juntar alguma coisa", "Hábitos e tarefas", "Issues do Linear", "Quando falta alguma coisa", "As permissões, e para que são"),
            listOf(Help.ADDING, Help.HABITS, Help.LINEAR, Help.MISSING, Help.PERMISSIONS).map { pt[it].title },
        )
        assertEquals(en.size, pt.size)
        for ((a, b) in en zip pt) assertEquals(a.title, a.lines().size, b.lines().size)
    }

    @Test fun `each permission has its name, its reason and what happens without it`() {
        val its = en[Help.PERMISSIONS].parts.filter { it.title.isNotEmpty() }
        assertEquals(6, its.size)
        assertEquals("Access to a folder", its[1].title)
        assertTrue(its[1].lines[0].startsWith("Why: It's where your notes are."))
        assertEquals("If you say no: There is nothing to show", its[1].lines[1])
        assertTrue(pt[Help.PERMISSIONS].parts.filter { it.title.isNotEmpty() }.all { it.lines[0].startsWith("Para quê: ") && it.lines[1].startsWith("Se disseres que não: ") })
    }

    @Test fun `no sign of the file is left, and its paragraphs are whole`() {
        for (t in en + pt) for (l in t.lines()) assertFalse(l, Regex("""\*\*|\]\(|^#|\|""").containsMatchIn(l))
        assertTrue(en[0].lines().first().endsWith("see Phone app."))
    }

    @Test fun `the other guides open on the web, in the same language`() {
        fun links(all: List<Topic>) = all.flatMap { t -> t.parts.flatMap { p -> p.marks.values.flatten() } }.filter { it.look == Look.LINK }.map { it.link }
        assertTrue("https://github.com/pointspotdot/NotesBook/blob/main/docs/phone-app.md" in links(en))
        assertTrue("https://github.com/pointspotdot/NotesBook/blob/main/docs/pt/phone-app.md" in links(pt))
        assertTrue((links(en) + links(pt)).all(Rich::isWeb))
    }

    @Test fun `looked up without its accents, with every word`() {
        assertTrue(Help.PERMISSIONS in Help.found(pt, "camara"))
        assertEquals(emptyList<Int>(), Help.found(en, "camera xyzzy"))
        assertEquals(en.size - 1, Help.found(en, "").size)
    }
}

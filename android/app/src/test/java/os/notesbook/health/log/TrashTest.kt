// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TrashTest {
    private val all = listOf("Ideas/Wool.md", "Crafts/Scarf.md", "Crafts/Blue wool.md", "Archive/Old/Wool.md")
    private fun links(text: String, from: String = "Crafts/Scarf.md", note: String = "Ideas/Wool.md") = Trash.links(text, from, note, all)

    @Test
    fun `each way of linking to a note counts, and other notes' don't`() {
        for (t in listOf("[[Wool]]", "a ![[wool#Part|x]]", "[[Ideas/Wool]]", "[[Ideas/Wool.md|it]]", "[w](../Ideas/Wool.md)", "[w](<Ideas/Wool.md>)")) assertTrue(t, links(t))
        assertTrue(links("[b](Blue%20wool.md#x)", note = "Crafts/Blue wool.md"))
        for (t in listOf("", "Wool", "[[Blue wool]]", "[[Archive/Old/Wool]]", "[w](https://a.example/Wool.md)", "[w](100%)")) assertFalse(t, links(t))
    }

    @Test
    fun `a name that is taken gets a number`() {
        val key = { s: String -> s.lowercase() }
        assertEquals("Wool", Trash.free("Wool", setOf("hat.md"), key))
        assertEquals("Wool 3", Trash.free("Wool", setOf("wool.md", "wool 2.md"), key))
    }

    @Test
    fun `where each note was is kept as the PC writes it, and a line that leads out of the vault isn't read`() {
        val text = "2026-12-23T12:00:00.000Z\tWool 2.md\tIdeas/Wool.md\n2026-12-24T12:00:00Z\tTop.md\tTop.md\r\nbroken\nx\tA.md\tA.md\n2026-12-24T12:00:00Z\tA.md\t../A.md\n2026-12-24T12:00:00Z\tA.md\t.obsidian/A.md\n"
        val all = Trash.parse(text)
        assertEquals(listOf("Ideas/Wool.md", "Top.md"), all.map { it.note })
        assertEquals(all, Trash.parse(Trash.write(all)))
        assertTrue(Trash.keeps(Trash.KEPT) && Trash.keeps("notesbook-from-pc.txt") && Trash.keeps("notesbook-from-pc.sync-conflict-1.txt"))
        assertFalse(Trash.keeps("Wool.md"))
    }

    @Test
    fun `the last ones deleted come first, and the ones of no known place last`() {
        val kept = Trash.parse("2026-12-20T12:00:00Z\tWool.md\tOld/Wool.md\n2026-12-23T12:00:00Z\tWool.md\tIdeas/Wool.md\n2026-12-24T12:00:00Z\tHat 2.md\tCrafts/Hat.md\n2026-12-25T12:00:00Z\tGone.md\tGone.md\n")
        val all = Trash.list(listOf("Old/B 10.md", "Old/B 2.md", "Wool.md", "Hat 2.md"), kept)
        assertEquals(listOf("Hat", "Wool", "B 2", "B 10"), all.map { it.name })
        assertEquals(listOf("Crafts/Hat.md", "Ideas/Wool.md", null, null), all.map { it.was?.note })
    }
}

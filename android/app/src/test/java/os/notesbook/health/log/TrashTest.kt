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
}

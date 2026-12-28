// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinksHereTest {
    @Test
    fun `the links in a text and what is said around them are the PC's`() {
        val cases = Json(File("../../test/fixtures/links-here.json").readText()).document() as List<*>
        assertEquals(6, cases.size)
        for (c in cases.map { it as Map<*, *> }) assertEquals(c["about"] as String, c["links"], LinksHere.written(c["text"] as String).map { listOf(it.link, it.says) })
    }

    @Test
    fun `a link leads to its own note, not to another with its name`() {
        val all = listOf("Ideas/Wool.md", "Archive/Old/Wool.md", "Crafts/Scarf.md")
        val its = LinksHere.written("- [[wool]]\nIt is [[Ideas/Wool|soft]].")
        assertEquals(LinksHere.From("Crafts/Scarf.md", "It is soft."), LinksHere.to("Ideas/Wool.md", "Crafts/Scarf.md", its, all))
        assertNull(LinksHere.to("Archive/Old/Wool.md", "Crafts/Scarf.md", LinksHere.written("[[Ideas/Wool]] [[Woollen]]"), all))
    }
}

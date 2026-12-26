// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TablesTest {
    private fun page(text: String) = DayNote.page(text)
    private fun Grid.words() = (listOf(head) + rows).map { r -> r.map { it.text } }
    private fun only(text: String) = page(text).flatMap { it.tables.values }.single()

    @Test
    fun `a table has a place of its own among the lines`() {
        val (p) = page("## Rolls\nBefore\n\n| d6 | What |\n|:-:|--:|\n| 1 | **No** |\n| 2 | Yes |\n\nAfter\n- [ ] Roll\n")
        assertEquals(listOf("Before", "", "After", "☐ Roll"), p.lines)
        assertEquals(setOf(1), p.tables.keys)
        assertEquals(listOf(listOf("d6", "What"), listOf("1", "No"), listOf("2", "Yes")), p.tables.getValue(1).words())
        assertEquals(listOf(Side.MIDDLE, Side.END), p.tables.getValue(1).sides)
        assertEquals(listOf(Mark(0, 2, Look.BOLD)), p.tables.getValue(1).rows[0][1].marks)
        // The box still knows its line in the note.
        assertEquals(9, p.boxes.getValue(3).line)
    }

    @Test
    fun `cells keep their links, their bars and their breaks`() {
        val t = only("Who | Where | Notes\n--- | --- | ---\n[[People/Ana\\|Ana]] | [site](https://example.com) | one<br>two <b>big</b>\na \\| b | ![[Pictures/Map.png\\|200]] | [●][○]\n")
        assertEquals(listOf(listOf("Who", "Where", "Notes"), listOf("Ana", "site", "one\ntwo big"), listOf("a | b", "Map.png", "●○")), t.words())
        assertEquals(listOf("People/Ana", "https://example.com", "Pictures/Map.png"), t.marks.map { it.link })
    }

    @Test
    fun `rows may have fewer cells or more`() {
        assertEquals(listOf(listOf("a", "b", ""), listOf("1", "", ""), listOf("1", "2", "3"), listOf("", "2", "")), only("|a|b|\n|-|-|\n|1|\n|1|2|3|\n||2|").words())
        assertEquals(listOf(listOf("One"), listOf("x")), only("| One |\n|---|\n| x |").words())
        assertEquals(listOf(listOf("a", "b")), only("|a|b|\n|-|-|").words())
    }

    @Test
    fun `it ends where something else begins`() {
        for (next in listOf("## More", "- a point", "> a quote", "%% aside %%", "")) {
            val all = page("|a|b|\n|-|-|\n|1|2|\n$next\n|3|4|")
            assertEquals(next, listOf(listOf("a", "b"), listOf("1", "2")), all.flatMap { it.tables.values }.single().words())
        }
        val quoted = page("> [!note] Odds\n> | a | b |\n> |---|---|\n> | 1 | 2 |\n> after").single()
        assertEquals(listOf("Odds", ""), quoted.lines.take(2))
        assertEquals(listOf(listOf("a", "b"), listOf("1", "2"), listOf("after", "")), quoted.tables.getValue(1).words())
    }

    @Test
    fun `what isn't a table stays words`() {
        for (text in listOf("a | b\nc | d", "Title\n---\na | b", "| a | b |\n|---|\n", "- a | b\n|---|---|", "```\n|a|b|\n|-|-|\n```", "---\nx: a|b\n---\nwords"))
            assertTrue(text, page(text).all { it.tables.isEmpty() })
        assertEquals(emptyList<Part>(), page("%%\n|a|b|\n|-|-|\n%%"))
    }

    @Test
    fun `the day's own tables too, not the PC's`() {
        val (p) = DayNote.written("## Notes\nHi\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n%% vault-sync:start x %%\n| c | d |\n|---|---|\n%% vault-sync:end x %%\n")
        assertEquals(listOf("Hi", "", ""), p.lines)
        assertEquals(listOf(listOf("a", "b"), listOf("1", "2")), p.tables.getValue(2).words())
        assertEquals(1, p.tables.size)
    }

    @Test
    fun `columns fill the page, and slide only when the words don't fit`() {
        assertEquals(listOf(100, 200), Tables.widths(listOf(10, 20), listOf(50, 100), 300, 200))
        // The one with more to say gets more of what is left.
        assertEquals(listOf(40, 260), Tables.widths(listOf(40, 60), listOf(40, 900), 300, 200))
        assertEquals(listOf(150, 200, 180), Tables.widths(listOf(150, 150, 150), listOf(150, 900, 180), 300, 200))
        for (n in 1..300) {
            val w = Tables.widths(listOf(20, 30, 40), listOf(20 + n, 30 + 2 * n, 40), 300, 200)
            assertTrue(w.sum() in 295..300)
        }
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.Instant

/** The recipes as the PC reads them (test/recipes.test.ts has the same examples). */
class RecipesTest {
    private val x = Json(File("../../test/fixtures/recipes.json").readText()).document() as Map<*, *>
    private fun all(o: Any?) = (o as List<*>).map { it as Map<*, *> }

    @Test fun `amounts for more or fewer people`() {
        for (a in all(x["amounts"])) assertEquals("${a["line"]} x ${a["times"]}", a["is"], Recipes.scaled(a["line"] as String, (a["times"] as Number).toDouble(), a["comma"] == true))
        for ((said, n) in (x["serves"] as List<*>).map { it as List<*> }) assertEquals(said as String, (n as Number?)?.toInt(), Recipes.servesOf(said))
    }

    @Test fun `a recipe's properties, ingredients and steps, as they are in its note`() {
        fun lines(o: Any?) = all(o).map { RecipeLine((it["text"] ?: it["head"]) as String, head = "head" in it, done = it["done"] == true) }
        for (n in all(x["notes"])) {
            val text = n["text"] as String
            val its = n["is"] as Map<*, *>
            assertEquals(n["facts"], Recipes.facts(text))
            assertEquals(RecipeText(lines(its["ingredients"]), lines(its["steps"])), Recipes.read(text))
            assertEquals(Recipes.read(text), Recipes.read(text.replace("\n", "\r\n")))
        }
    }

    private fun recipe(path: String, front: String = "") = Recipes.of(path, "---\n$front\n---\n")

    @Test fun `the page has the favourites first, then the ones to try, and goes by folder when none has a status`() {
        val page = Recipes.page("Food", listOf(recipe("Food/A.md"), recipe("Food/B.md", "status: made"), recipe("Food/C.md", "estado: a experimentar"), recipe("Food/D.md", "status: favourite\nrating: 4")))
        assertEquals(listOf("favourite" to listOf("D"), "a experimentar" to listOf("C"), "made" to listOf("B"), "" to listOf("A")), page.groups.map { (g, its) -> g to its.map { it.name } })
        assertEquals(4, page.all[0].rating)
        assertEquals(listOf("", "Soups"), Recipes.page("Food", listOf(recipe("Food/Soups/A.md"), recipe("Food/B.md"))).groups.map { it.first })
        assertEquals("soup.jpg", Recipes.of("Food/A.md", "Words\n![[soup.jpg]]\n").cover)
    }

    @Test fun `a link goes to the PC with its section, and is on its way until a recipe has it`() {
        val now = Instant.parse("2026-03-14T18:00:00Z")
        assertEquals("https://example.com/soup?x=1", Recipes.address("Look at this: https://example.com/soup?x=1 yum"))
        assertEquals("https://example.com/soup", Recipes.address("example.com/soup"))
        assertNull(Recipes.address("Carrot soup"))
        assertEquals("example.com", Recipes.site("https://www.example.com/soup"))
        val sent = Capture("a1", now.minusSeconds(60), "Soup", "Try https://example.com/soup", recipes = "Food")
        val file = Captures.withNew(Captures.withNew(null, Capture("a0", now.minusSeconds(4L * 86_400), "", "https://example.com/old", recipes = "Food"), now), sent, now)
        assertEquals("- {\"id\":\"a1\",\"at\":\"2026-03-14T17:59:00Z\",\"title\":\"Soup\",\"text\":\"Try https://example.com/soup\",\"recipes\":\"Food\"}", file.trim().lines().last())
        assertEquals(listOf("https://example.com/soup"), Recipes.coming(file, "Food", emptyList(), now))
        assertEquals(emptyList<String>(), Recipes.coming(file, "Other", emptyList(), now))
        val made = recipe("Food/Soup.md", "source: \"https://www.example.com/soup/\"")
        assertEquals(emptyList<String>(), Recipes.coming(file, "Food", listOf(made), now))
        assertEquals(made, Recipes.from("https://example.com/soup?utm=1", listOf(made)))
        assertNull(Recipes.from("https://example.com/soup?id=2", listOf(made)))
    }

    @Test fun `what is missing goes to the shopping, except what is already open there`() {
        val shop = DayTaskList("Shopping", "Lists/Shopping.md")
        val note = File("../../test/fixtures/task-page.json").readText().let { Json(it).document() as Map<*, *> }.let { all(it["changes"]) }.first()["text"] as String
        val (once, n) = Recipes.withMissing(note, shop, listOf("400 g flour", "2 eggs", "2 eggs"))
        assertEquals(2, n)
        assertEquals(once to 0, Recipes.withMissing(once, shop, listOf("400 G flour", "2 eggs")))
        assertEquals(shop, Recipes.shopping(listOf(DayTaskList("Home", "Lists/Home.md"), shop), null))
        assertEquals("Home", Recipes.shopping(listOf(DayTaskList("Home", "Lists/Home.md"), shop), "Lists/Home.md")?.name)
    }
}

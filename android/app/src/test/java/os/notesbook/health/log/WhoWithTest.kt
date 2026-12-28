// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** Who the tasks and the events are with: read and written as the PC does (test/whoWith.test.ts writes the examples). */
class WhoWithTest {
    private val examples = (Json(File("../../test/fixtures/who-with.json").readText()).document() as List<*>).map { it as Map<*, *> }
    private fun links(o: Any?) = (o as List<*>).map { it as String }
    private val today = LocalDate.of(2026, 12, 1)
    private val home = DayTaskList("Home", "home")

    @Test fun `the lines are the PC's`() {
        for (x in examples) {
            val line = x["line"] as String
            val (text, with) = WhoWith.split(line)
            assertEquals(line, x["text"], text)
            assertEquals(line, links(x["who"]) to x["once"], with?.who.orEmpty() to (with?.once == true))
            (x["key"] as? String)?.takeIf { it.startsWith("**") }.let { assertEquals(line, it, WhoWith.eventKey(line)) }
            for (c in (x["changed"] as List<*>).map { it as Map<*, *> }) {
                val to = With(links(c["who"]), c["once"] == true).takeIf { it.who.isNotEmpty() || it.once }
                assertEquals(c["line"], WhoWith.lineWith(line, to))
                assertEquals(c["line"] as String + "\r", WhoWith.lineWith(line + "\r", to).let { if (it == "$line\r") c["line"] as String + "\r" else it })
            }
        }
    }

    private val list = "%% vault-sync:start tarefas %%\n- [ ] Return the book @[[Ana]] 📅 2026-12-01 %%t1%%\n- [ ] Water the plants 📅 2026-12-01 🔁 %%t2%% @[[Rui]]\n%% vault-sync:end tarefas %%\n" +
        "%% vault-sync:start outras %%\n- [ ] Buy wool @[[Rui]] · [[Projects/Scarf|Scarf]] %%t4%%\n%% vault-sync:end outras %%\n"
    private val day = "%% vault-sync:start agenda %%\n> [!calendar|day] Agenda\n> - ▶ **21:00–22:00** · Book Club @[[Ana]] @[[Rui]] · *personal*\n> - ~~**09:00–10:00** · Dentist · *personal*~~\n" +
        "> - [ ] Return the book · *Home* %%t1%%\n> - [ ] Post a letter @[[Ana]] · *Other* %%t3%%\n%% vault-sync:end agenda %%\n"
    private val tasks = TaskPage.tasks(list, home)!!
    private fun task(id: String) = tasks.first { it.id == id }

    @Test fun `a task's people aren't in its title, and stay when it changes`() {
        assertEquals(listOf("Return the book", "Water the plants", "Buy wool"), tasks.map { it.title })
        assertEquals(listOf("[[Ana]]", "[[Rui]]", "[[Rui]]"), tasks.map { it.with!!.who.single() })
        assertTrue(TaskPage.ticked(list, "t1", "Return the book", true).contains("- [x] Return the book @[[Ana]] 📅 2026-12-01 %%t1%%"))
        assertTrue(TaskPage.ticked(list, "t4", "Buy wool", true).contains("- [x] Buy wool"))
        assertTrue(TaskPage.changed(list, task("t1"), "Give it back @[[Rui]]", today.plusDays(1)).contains("- [ ] Give it back @[[Ana]] @[[Rui]] 📅 2026-12-02 %%t1%%"))
        assertTrue(TaskPage.changed(list, task("t1"), "Return the book", null, null).contains("- [ ] Return the book %%t1%%"))
        assertTrue(TaskPage.withWho(list, task("t2"), With(listOf("[[Ana]]"), true)).contains("- [ ] Water the plants @[[Ana]] @1× 📅 2026-12-01 🔁 %%t2%%"))
        assertThrows(Refused::class.java) { TaskPage.withWho(list, task("t1").copy(raw = "Another"), null) }
    }

    @Test fun `the day's events and tasks`() {
        val a = DayNote.agenda(day, "12:00")!!
        assertEquals(listOf("Book Club", "Dentist"), a.events.map { it.title })
        assertEquals(With(listOf("[[Ana]]", "[[Rui]]")), a.events[0].with)
        assertTrue(DayNote.withWho(day, a.events[0].key, null).contains("> - ▶ **21:00–22:00** · Book Club · *personal*\n"))
        assertTrue(DayNote.withWho(day, a.events[1].key, With(listOf("[[Rui]]"))).contains("Dentist @[[Rui]] · *personal*~~\n"))
        assertTrue(DayNote.withWho(day, "t1", With(listOf("[[Rui]]"))).contains("Return the book @[[Rui]] · *Home* %%t1%%\n"))
        assertTrue(DayNote.withTask(day, "t3", "Post a letter", true).contains("- [x] Post a letter @[[Ana]] · *Other*"))
        assertEquals(false, DayNote.taskTicked(day, "Post a letter"))
        // The list says who, over what the day still has.
        assertEquals(With(listOf("[[Ana]]")), TaskPage.inDay(a.tasks, tasks.associateBy { it.id!! }, today).first { it.first.id == "t1" }.second.with)
        assertEquals(listOf("[[Rui]]"), DayNote.planned("---\nwith:\n  - \"[[Ana]]\"\n---\n$day", a.events))
    }

    @Test fun `a person's tasks and next events`() {
        val a = DayNote.agenda(day, "12:00")
        val ahead = EventsWho.of(Json("""{"repeats":["x"],"ahead":[{"date":"2026-12-01","title":"Book Club","who":["[[Ana]]"]},{"date":"2026-12-08","start":"21:00","title":"Book Club","who":["[[Ana]]","[[Rui]]"]},{"date":"?","title":"x"}]}""").document())
        assertEquals(setOf("x"), ahead.repeats)
        val (toDo, next) = People.plans("People/Ana.md", TaskPage.of(listOf(home), tasks, a!!.tasks, today), a, ahead.ahead, today)
        assertEquals(listOf("Post a letter", "Return the book"), toDo.map { it.title })
        assertEquals(listOf(AheadEvent(today, "21:00", "Book Club", listOf("[[Rui]]")), AheadEvent(LocalDate.of(2026, 12, 8), "21:00", "Book Club", listOf("[[Rui]]"))), next)
        assertEquals(emptySet<String>(), People.linksApart(day))
        assertEquals(EventsWho(), EventsWho.of(null))
        assertNull(WhoWith.minus(With(listOf("[[Ana]]")), "[[ana]]"))
    }
}

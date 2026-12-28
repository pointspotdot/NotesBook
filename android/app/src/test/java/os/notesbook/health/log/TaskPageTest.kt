// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The lists' page: the same the PC makes of the same notes (test/notebookTasks.test.ts writes the examples). */
class TaskPageTest {
    private val said = Json(File("../../test/fixtures/task-page.json").readText()).document() as Map<*, *>
    private val notes = said["notes"] as Map<*, *>
    private val lists = listOf(DayTaskList("Home", "home"), DayTaskList("Work", "work"))
    private val today = LocalDate.parse(said["today"] as String)
    private fun note(list: String) = notes[list] as String
    private fun tasks(eol: String = "\n") = lists.flatMap { TaskPage.tasks(note(it.note).replace("\n", eol), it)!! }
    private val day = DayNote.agenda(said["day"] as String, "")!!.tasks

    private fun page(p: TaskPage) = p.groups.mapValues { (_, all) ->
        all.map { mapOf("id" to it.id, "title" to it.title, "list" to it.list, "due" to it.due, "checked" to it.checked, "details" to it.details, "from" to it.from, "older" to it.older) }
    }

    @Test fun `the page is the PC's`() {
        for (eol in listOf("\n", "\r\n")) {
            assertEquals(said["withDay"], page(TaskPage.of(lists, tasks(eol), day, today)))
            assertEquals(said["withoutDay"], page(TaskPage.of(lists, tasks(eol), null, today)))
        }
    }

    @Test fun `a tick and a new task are written as on the PC`() {
        for (t in (said["ticks"] as List<*>).map { it as Map<*, *> }) for (eol in listOf("\n", "\r\n"))
            assertEquals((t["text"] as String).replace("\n", eol), TaskPage.ticked(note(t["list"] as String).replace("\n", eol), t["id"] as String, t["title"] as String, true))
        assertThrows(Refused::class.java) { TaskPage.ticked(note("home"), "t4", "Another title", true) }
        assertEquals(said["added"], DayNote.withNewTask(note("work"), "Call  the bank", LocalDate.of(2027, 1, 5)))
        assertNull(TaskPage.tasks("No markers.", lists[0]))
    }

    @Test fun `a task's words and day are changed as the sync would`() {
        fun find(id: String) = tasks().first { it.id == id }
        for (c in (said["changes"] as List<*>).map { it as Map<*, *> }) for (eol in listOf("\n", "\r\n"))
            assertEquals((c["text"] as String).replace("\n", eol), TaskPage.changed(note(c["list"] as String).replace("\n", eol), find(c["id"] as String), c["title"] as String, (c["due"] as String?)?.let(LocalDate::parse)))
        fun no(t: ListTask, title: String = t.raw, due: LocalDate? = today) = assertThrows(Refused::class.java) { TaskPage.changed(note(t.list), t, title, due) }.why
        val t1 = find("t1")
        assertEquals(Refusal.EMPTY, no(t1, "  "))
        for (sign in listOf("a 🔁", "a 📅 soon", "a #gtask/work")) assertEquals(sign, Refusal.TASK_SIGNS, no(t1, sign))
        // Changed somewhere else meanwhile, or one that repeats.
        assertEquals(Refusal.TASK_CHANGED, no(t1.copy(raw = "Call Ann")))
        assertEquals(Refusal.TASK_CHANGED, no(t1.copy(due = null)))
        assertEquals(true, find("t4").repeats)
        assertEquals(Refusal.TASK_CHANGED, no(find("t4")))
        assertEquals(listOf(true, false, false), listOf(t1, find("t9"), tasks().first { it.id == null }).map { it.changes })
    }

    @Test fun `today says what the lists say now`() {
        fun day(to: (ListTask) -> ListTask) = TaskPage.inDay(day, tasks().filter { it.id != null }.map(to).associateBy { it.id!! }, today).map { (_, t) -> t.id to t.due }
        val was = day.map { it.id to it.due }
        assertEquals(was, day { it })
        fun t1(due: String?) = day { if (it.id == "t1") it.copy(due = due) else it }
        assertEquals(was.drop(1), t1("2026-12-28"))
        assertEquals(was.drop(1), t1(null))
        assertEquals(listOf("t1" to null) + was.drop(1), t1("2026-12-23"))
        val words = TaskPage.inDay(day, mapOf("t1" to tasks().first().copy(title = "Call Ann")), today)[0]
        assertEquals(day[0], words.first)
        assertEquals("Call Ann", words.second.title)
    }

    @Test fun `a deleted task is marked for the PC and gone from the page, and its details with it`() {
        val home = note("home")
        val now = TaskPage.deleted(home, "t1", "Call Sam")
        assertEquals(home.replaceFirst("- [ ] Call [[Sam|Sam]]", "- [-] Call [[Sam|Sam]]"), now)
        val left = TaskPage.tasks(now, lists[0])!!
        assertEquals(TaskPage.tasks(home, lists[0])!!.filter { it.id != "t1" }, left)
        // The one above it doesn't get its details.
        val second = "%% vault-sync:start tarefas %%\n- [ ] One %%t1%%\n- [-] Two %%t2%%\n    > Of two\n%% vault-sync:end tarefas %%\n"
        assertEquals(listOf("One" to null), TaskPage.tasks(second, lists[0])!!.map { it.title to it.details })
        assertEquals(true, "- [-] Buy wool · " in TaskPage.deleted(home, "t10", "Buy wool"))
        assertEquals(Refusal.TASK_REPEATS, assertThrows(Refused::class.java) { TaskPage.deleted(home, "t4", "🍽️🫧") }.why)
        assertEquals(Refusal.TASK_CHANGED, assertThrows(Refused::class.java) { TaskPage.deleted(home, "t1", "Another") }.why)
    }

    @Test fun `one that is only in the day is marked there, and not when it repeats`() {
        val text = "%% vault-sync:start agenda %%\n> [!calendar] Today\n> - [ ] Water · *Garden* %%t1%%\n> - [ ] Sweep · *Garden* 🔁 %%t2%%\n%% vault-sync:end agenda %%\n"
        val now = DayNote.withoutTask(text, "t1", "Water")
        assertEquals(text.replace("- [ ] Water", "- [-] Water"), now)
        assertEquals(listOf("t2"), DayNote.agenda(now, "")!!.tasks.map { it.id })
        assertEquals(Refusal.TASK_REPEATS, assertThrows(Refused::class.java) { DayNote.withoutTask(text, "t2", "Sweep") }.why)
    }

    @Test fun `a list has its place by its note, or by its name in Google`() {
        assertEquals(1, TaskPage.place(lists, "work", "Another name"))
        assertEquals(0, TaskPage.place(lists, null, "🏠: Home"))
        assertEquals(-1, TaskPage.place(lists, null, "Garden"))
    }

    @Test fun `the near days are today, tomorrow, next Monday and none`() {
        fun d(s: String) = LocalDate.parse(s)
        assertEquals(listOf(d("2026-12-26"), d("2026-12-27"), d("2026-12-28"), null), TaskPage.nearDays(d("2026-12-26")))
        // On a Monday, the next one.
        assertEquals(d("2027-01-04"), TaskPage.nearDays(d("2026-12-28"))[2])
    }

    @Test fun `the ones done are the last of their part`() {
        fun t(id: String, due: String?, done: Boolean) = DayTask(id, id, "Garden", due, done)
        val all = listOf(t("a", "20 Dec", true), t("b", "21 Dec", false), t("c", null, true), t("d", null, false))
        assertEquals(listOf("b", "a", "d", "c"), TaskPage.inDay(all, emptyMap(), today).map { it.first.id })
        assertEquals(listOf("b", "a"), TaskPage.of(emptyList(), emptyList(), all, today, setOf("a")).groups.getValue("overdue").map { it.id })
    }

    @Test fun `what is ticked while the page is open stays in its part`() {
        val home = TaskPage.ticked(note("home"), "t1", "Call Sam", true)
        fun ids(stay: Set<String>) = TaskPage.of(lists, TaskPage.tasks(home, lists[0])!!, day, today, stay).groups.mapValues { (_, all) -> all.map { it.id } }
        assertEquals(listOf("t1"), ids(setOf("t1"))["overdue"])
        assertEquals(emptyList<String>(), ids(emptySet())["overdue"])
        assertEquals(true, "t1" in ids(emptySet()).getValue("done"))
    }

    @Test fun `a task from a list without a note comes from the day`() {
        val p = TaskPage.of(emptyList(), emptyList(), listOf(DayTask("t9", "Water", "Garden", "20 Dec", false), DayTask("t8", "Sweep", "Garden", null, false), DayTask("t7", "Dust", "Garden", "3 dez 2026", false)), today)
        assertEquals(listOf("2026-12-03", "2026-12-20"), p.groups.getValue("overdue").map { it.due })
        assertEquals(listOf("Garden"), p.groups.getValue("today").map { it.listName })
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** Linear's issues: the same the PC reads and writes (test/notebookIssues.test.ts reads the same examples). */
class IssuesTest {
    private val said = Json(File("../../test/fixtures/issues-page.json").readText()).document() as Map<*, *>
    private val today = LocalDate.parse(said["today"] as String)
    private val linear = LinearLayout.of(said["linear"]) { true }!!
    private val notes = (said["notes"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as String }
    private val shown = Issues.shown(notes.mapNotNull { (n, t) -> Issues.read(n, t) }, today)
    private fun list(key: String) = (said[key] as List<*>).map { it as Map<*, *> }

    @Test fun `the issues are the PC's`() {
        assertEquals(list("items"), shown.map { i ->
            listOf("issue" to i.issue, "title" to i.title, "state" to i.state, "states" to Issues.states(linear, i), "assignee" to i.assignee, "due" to i.due?.toString(), "priority" to i.priority, "closed" to i.closed, "url" to i.url)
                .filter { it.second != null && it.second != "" }.toMap()
        })
        assertEquals(listOf("Todo" to 1, "In Progress" to 1, "Done" to 1, "Ideas" to 1, "Triage" to 1), Issues.groups(linear, shown).map { it.first to it.second.size })
        assertNull(LinearLayout.of(null) { true })
    }

    @Test fun `a change is written as the PC writes it`() {
        val one = notes.getValue("Linear/ENG-1 One.md")
        for (c in list("changes")) {
            val (what, value) = c["what"] as String to c["value"] as String
            assertEquals(one.replace(Regex("(?m)^$what:.*$"), "$what: $value".trimEnd()), Issues.with(one, "ENG-1", what, value).replace(Regex("(?m) +$"), ""))
        }
        assertEquals("Zé O'Neil", Issues.read("a.md", Issues.with(one, "ENG-1", "assignee", "Zé O'Neil"))!!.assignee)
        assertEquals(one, Issues.with(one, "ENG-1", "state", "Todo"))
        assertThrows(Refused::class.java) { Issues.with(one, "ENG-2", "state", "Done") }
    }

    @Test fun `a new one is a line the PC reads, in the day's note`() {
        for (l in list("lines")) assertEquals(l["line"], Issues.line(l["title"] as String, l["team"] as String?, l["who"] as String? ?: "", (l["due"] as String?)?.let(LocalDate::parse)))
        for (bad in listOf(" ", "a #linear", "b 📅 2027-01-01", "[ENG-1](https://linear.app/x) c")) assertThrows(Refused::class.java) { Issues.line(bad, null, "", null) }
        val day = "---\ndate: 2027-03-20\n---\n%% vault-sync:start agenda %%\n- [ ] x %%t1%%\n%% vault-sync:end agenda %%\n\n## Notes\nMine.\n".replace("\n", "\r\n")
        val lines = list("lines").map { it["line"] as String }
        val now = lines.fold(day) { t, l -> Issues.withLine(t, "## Notes", l) }
        assertEquals(day + lines.joinToString("") { "$it\r\n" }, now)
        assertEquals(listOf("Fix the menu", "Mail a@b.test", "Plan"), Issues.waiting(now))
        assertEquals(emptyList<String>(), Issues.waiting(day + "- [ ] [ENG-9](https://linear.app/x/issue/ENG-9/y) Made #linear\r\n- [x] Done #linear\r\n- [ ] Other #linearity\r\n"))
        assertEquals("---\na: b\n---\n\n## Notes\n- [ ] A #linear\n", Issues.withLine("---\na: b\n---\n", "## Notes", "- [ ] A #linear"))
    }
}

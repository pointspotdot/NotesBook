// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The weekly reviews as the PC reads them (test/notebookWeek.test.ts has the same examples). */
class WeeksTest {
    private val x = Json(File("../../test/fixtures/week-review.json").readText()).document() as Map<*, *>
    private fun all(o: Any?) = (o as List<*>).map { it as Map<*, *> }
    private fun Map<*, *>.n(key: String) = (this[key] as Number).toInt()
    private fun Map<*, *>.s(key: String) = this[key] as String
    private fun Map<*, *>.has(key: String) = this[key] as String?

    private fun said(o: Any?): Said {
        val out = StringBuilder()
        val marks = mutableListOf<Mark>()
        for (p in all(o)) {
            val from = out.length
            out.append(p.s("text"))
            p.has("note")?.let { marks += Mark(from, out.length, Look.LINK, it) }
        }
        return Said(out.toString(), marks)
    }

    private fun week(w: Map<*, *>) = Week(
        WeekDates(w.n("n"), LocalDate.parse(w.s("from")), LocalDate.parse(w.s("to"))), (w["numbers"] as List<*>).map { it as String },
        all(w["days"]).map { WeekDay(LocalDate.parse(it.s("date")), it.has("note"), it.n("events"), it.n("tasks"), it["making"] == true) }, all(w["issues"]).map { WeekIssue(it.s("issue"), it.s("url"), it.s("title"), it.s("day")) }, w["clears"] == true,
        all(w["inboxes"]).map { it.s("name") to it.n("count") }, all(w["overdue"]).map { WeekTask(it.s("title"), it.s("list"), it.s("due")) }, w.has("unread"),
        w["next"]?.let { n -> all(n).map { WeekNext(it.has("day"), said(it["says"])) } },
        all(w["stalled"]).map { p -> WeekProject(p.has("note"), p.s("name"), p.s("says"), all(p["about"]).map { it.s("name") to it.s("text") }, p.has("did"), p.has("asked")) },
        all(w["habits"]).map { WeekHabit(it.s("name"), it.s("strip"), it.n("done"), it.n("of"), it.s("more")) },
        all(w["cards"]).map { WeekCard(it.s("name"), it.has("note"), it["made"] == true, it.s("says")) },
    )

    @Test fun `a review's parts, in either language, and no page for other notes`() {
        for (w in all(x["weeks"])) {
            assertEquals(week(w["is"] as Map<*, *>), Weeks.read(w.s("text"), w.s("name")))
            assertEquals(Weeks.read(w.s("text"), w.s("name")), Weeks.read(w.s("text").replace("\n", "\r\n"), w.s("name")))
        }
        for (w in all(x["none"])) assertNull(w.s("name"), Weeks.read(w.s("text"), w.s("name")))
        assertEquals(WeekDates(1, LocalDate.of(2025, 12, 29), LocalDate.of(2026, 1, 4)), Weeks.of("2026-W01"))
    }

    @Test fun `asking for a project ticks its own box, or fills in its own field`() {
        val weeks = all(x["weeks"])
        for (a in all(x["asks"])) {
            val text = weeks[a.n("week")].s("text")
            for (t in listOf(text, text.replace("\n", "\r\n"))) {
                val asked = Weeks.ask(t, a.s("project"), a.s("action"), a.has("text").orEmpty())
                if (a["is"] == null) { assertNull(asked); continue }
                val at = t.indexOf(a.s("was"), t.indexOf("[[${a.s("project")}|"))
                assertEquals(t.substring(0, at) + a.s("is") + t.substring(at + a.s("was").length), asked)
            }
        }
    }

    @Test fun `the person's words keep their lines, for a box in them to be ticked`() {
        val text = all(x["weeks"])[0].s("text")
        val rest = Weeks.rest(text)
        assertEquals(text.count { it == '\n' }, rest.count { it == '\n' })
        assertFalse("Stalled" in rest)
        assertTrue("A good week." in rest && "# Week" in rest)
    }

    @Test fun `the PC does what is asked in the last two reviews`() {
        fun acts(n: Int, day: LocalDate) = Weeks.acts(Weeks.of("2026-W$n")!!, day)
        assertEquals(listOf(false, true, true, true), listOf(49, 50, 51, 52).map { acts(it, LocalDate.of(2026, 12, 23)) })
        assertEquals(listOf(false, true, true), listOf(50, 51, 52).map { acts(it, LocalDate.of(2026, 12, 27)) })
    }

    @Test fun `a review is known by its folder and its name`() {
        val l = DayLayout.parse(File("../../test/fixtures/notesbook.json").readText().replaceFirst("\"inbox\"", "\"reviews\": \"Journal/Reviews\", \"inbox\""))!!
        assertEquals(51, l.weekOf("Journal/Reviews/2026-W51 Review.md")?.n)
        assertNull(l.weekOf("Journal/2026-W51 Review.md"))
        assertNull(l.weekOf("Journal/Reviews/2026-12 Review.md"))
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The day's note read and changed as the notebook on the PC does: its own examples (test/phoneDay.test.ts). */
class DayNoteTest {
    private val json = File("../../test/fixtures/phone-day.json").readText()
    private val shared = Json(json).document() as Map<*, *>
    private val layout = DayLayout.parse(written(shared["settings"]))!!
    private val notes = maps(shared["notes"]).associate { it["name"] as String to it["text"] as String }
    private fun maps(list: Any?) = (list as List<*>).map { it as Map<*, *> }
    @Test fun `a divider's colour comes from the PC, and an older one says none`() {
        val json = """{"day":{"folder":"Journal","format":"YYYY-MM-DD"},"dividers":[{"folder":"A","colour":7},{"folder":"B","colour":0},{"folder":"C"},{"folder":"D","colour":-1}]}"""
        assertEquals(listOf(7, 0, null, null), DayLayout.parse(json)!!.dividers.map { it.colour })
    }

    @Test fun `the dividers come from the PC, and a folder outside the vault isn't one`() {
        val json = """{"day":{"folder":"Journal","format":"YYYY-MM-DD"},"dividers":[{"folder":"10 🎨 Crafts","name":"Crafts","icon":"🎨","kind":"crafts"},{"folder":"","name":"","icon":"","kind":"list"},{"folder":"../Out","name":"Out"},{"folder":"90 Archive","name":"Archive","kind":"list","archive":true}]}"""
        assertEquals(
            listOf(Divider("10 🎨 Crafts", "Crafts", "🎨", "crafts"), Divider("", "", "", "list"), Divider("90 Archive", "Archive", "", "list", true)),
            DayLayout.parse(json)!!.dividers,
        )
        assertEquals("an older NotesBook on the PC", emptyList<Divider>(), DayLayout.parse("""{"day":{"folder":"Journal","format":"YYYY-MM-DD"}}""")!!.dividers)
    }

    @Test fun `the pages on media apps, and only the web's`() {
        assertEquals(listOf(AppPage("📚", "StoryGraph", "https://app.example/me")), layout.apps)
        val of = AppPage.of(listOf(mapOf("name" to "A", "url" to "intent://x"), mapOf("name" to "B", "url" to "file:///a"), mapOf("name" to " ", "url" to "https://a.example"), "x", mapOf("name" to "C", "url" to "http://a.example")))
        assertEquals(listOf(AppPage("", "C", "http://a.example")), of)
        assertEquals(emptyList<AppPage>(), AppPage.of(null))
    }

    @Test fun `a birthday the PC wrote is an event of the whole day`() {
        val text = "%% vault-sync:start agenda %%\n> [!calendar|day] 📅 Agenda · 1 evento\n> - **dia todo** · [[People/Ana|🎂 Ana faz 34 anos]] · *Aniversários*\n%% vault-sync:end agenda %%\n"
        val event = DayNote.agenda(text, "12:00")!!.events.single()
        assertEquals(listOf("dia todo", "🎂 Ana faz 34 anos", "Aniversários", false), listOf(event.time, event.title, event.calendar, event.over))
    }

    @Test fun `any note's words, to read`() {
        val text = """
            ---
            status: doing
            materials: ["[[Yarn|Green yarn]]", hook]
            with:
              - "[[Ana]]"
            empty:
            cssclasses: [wide]
            ---
            %% a comment, never shown %%
            Some **bold** words and a [[Folder/Note|link]].
            ## Steps
            - [ ] Cast on
            > - [x] Buy yarn

            | Row | Colour |
            |:-:|---|
            | 1 | <b>Green</b><br>dark |

            %% vault-sync:start review %%
            - from the PC
            %% vault-sync:end review %%
            ```dataview
            LIST
            ```
        """.trimIndent()
        assertEquals(listOf("status" to "doing", "materials" to "Green yarn, hook", "with" to "Ana"), DayNote.facts(text))
        assertEquals(
            listOf(Part("", listOf("Some bold words and a link.")), Part("Steps", listOf("☐ Cast on", "☑ Buy yarn", "", "• from the PC"))),
            DayNote.page(text).map { Part(it.title, it.lines) },
        )
        assertEquals("the day's leaves the PC's section out", false, DayNote.parts(text).any { p -> p.lines.any { "from the PC" in it } })
        assertEquals(emptyList<Pair<String, String>>(), DayNote.facts("no properties"))
    }

    private fun habit(property: String) = layout.habits.first { it.property == property }

    /** Back to JSON: the settings are a part of the shared file. */
    private fun written(v: Any?): String = when (v) {
        is Map<*, *> -> v.entries.joinToString(",", "{", "}") { "${Captures.quote(it.key as String)}:${written(it.value)}" }
        is List<*> -> v.joinToString(",", "[", "]") { written(it) }
        is String -> Captures.quote(v)
        else -> v.toString()
    }

    @Test
    fun `where the day's note is`() {
        for (d in maps(shared["days"])) assertEquals(d["note"], layout.note(LocalDate.parse(d["date"] as String)))
        assertNull("a day has no hour", layout.copy(format = "YYYY-MM-DD HH").note(LocalDate.of(2026, 12, 23)))
        assertEquals("2026-12-23.md", layout.copy(folder = "", format = "YYYY-MM-DD").note(LocalDate.of(2026, 12, 23)))
        assertEquals(listOf(DayTaskList("Home", "Tasks/Home.md")), layout.lists)
    }

    @Test
    fun `an older NotesBook on the PC has no day, and a path never leaves the vault`() {
        assertNull(DayLayout.parse("""{"version":1,"phone":{}}"""))
        assertNull(DayLayout.parse("not json"))
        assertNull(DayLayout.parse("""{"day":{"folder":"../Elsewhere","format":"YYYY-MM-DD"}}"""))
        assertNull(DayLayout.parse("""{"day":{"folder":".obsidian","format":"YYYY-MM-DD"}}"""))
        assertTrue(DayLayout.parse("""{"day":{"folder":"Daily","format":"YYYY-MM-DD","lists":[{"name":"x","note":"../x.md"}]}}""")!!.lists.isEmpty())
    }

    @Test
    fun `reads what the notebook reads`() {
        val targets = mapOf("water_goal" to 2.0, "steps_goal" to 4000.0)
        for (n in maps(shared["notes"])) {
            val name = n["name"] as String
            val text = n["text"] as String
            val reads = n["reads"] as Map<*, *>
            for ((h, want) in layout.habits.zip(maps(reads["habits"]))) {
                val value = DayNote.value(text, h)
                assertEquals("$name: ${h.name}", want["value"], value)
                assertEquals("$name: ${h.name} done", want["done"], DayNote.done(h, value, targets[h.targetProperty] ?: h.targetDefault))
            }
            val agenda = DayNote.agenda(text, "12:00")
            assertEquals(name, reads["events"], agenda?.events?.map { mapOf("title" to it.title, "calendar" to it.calendar, "over" to it.over) })
            assertEquals(name, reads["tasks"], agenda?.tasks?.map { mapOf("id" to it.id, "title" to it.title, "list" to it.list, "checked" to it.checked, "url" to it.url) })
            for (list in listOf("reading", "watching")) assertEquals("$name: $list", reads[list], DayNote.list(text, list))
            assertEquals("$name: with", reads["with"], DayNote.with(text))
        }
    }

    @Test
    fun `writes what the notebook writes, letter by letter`() {
        val changes = maps(shared["changes"])
        assertTrue(changes.size > 100)
        for (c in changes) {
            val text = notes.getValue(c["note"] as String)
            val a = (c["args"] as List<*>).map { it as String }
            val after = try {
                when (c["do"]) {
                    "habit" -> DayNote.withHabit(text, habit(a[0]), a[1])
                    "task" -> DayNote.withTask(text, a[0], a[1], a[2] == "true")
                    "item" -> DayNote.withItem(text, a[0], a[1])
                    "without" -> DayNote.withoutSomeone(text, a[0])
                    else -> DayNote.withSomeone(text, a[0])
                }
            } catch (e: Refused) {
                null
            }
            assertEquals("${c["note"]}: ${c["do"]} $a", c["after"], after)
        }
    }

    @Test
    fun `a title becomes a note's name as on the PC`() {
        for (n in maps(shared["names"])) assertEquals(n["name"], DayNote.noteName(n["title"] as String))
    }

    @Test
    fun `a new task goes at the end of its list`() {
        for (t in maps(shared["tasks"])) {
            val after = try { DayNote.withNewTask(t["text"] as String, t["title"] as String) } catch (e: Refused) { null }
            assertEquals(t["title"] as String, t["after"], after)
        }
    }

    @Test
    fun `the day's own words, by headings, without the PC's part`() {
        assertEquals(
            listOf(Part("📝 Notes", listOf("A good day with Ana.", "• one thing")), Part("Who with", listOf("• Rita")), Part("Later", listOf("Nothing."))),
            DayNote.parts(notes.getValue("full")).map { Part(it.title, it.lines) },
        )
        assertEquals(listOf("Ana", "People/Rita"), DayNote.parts(notes.getValue("full")).flatMap { p -> p.marks.values.flatten() }.filter { it.look == Look.LINK }.map { it.link })
        assertEquals(listOf(Part("", listOf("Um dia."))), DayNote.parts(notes.getValue("windows")))
    }
}

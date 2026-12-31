// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Issues
import os.notesbook.health.log.LinearLayout as Linear
import os.notesbook.health.log.Recipes
import os.notesbook.health.log.WhoWith

/**
 * The page of a note: what it is, what it says, and what the vault says of it.
 * [openFrom] opens another note, to come back to this one; [dayPill]: a button that opens a day, with what it shows and what it says.
 */
internal class ReadingPage(
    notebook: Notebook, private val body: NoteBody, private val top: NoteTop, private val menu: NoteMenu, private val about: AboutNote, private val filing: Filing, private val weekPage: WeekPage, private val craftsPage: CraftsPage,
    private val projectsPage: ProjectsPage, private val recipesPage: RecipesPage, private val issuesPage: IssuesPage, private val tasksPage: TasksPage, private val linear: () -> Linear?, private val openFrom: (String) -> Unit,
    private val dayPill: (LocalDate, String, String) -> View,
) : NotebookPage(notebook) {
    fun show(v: Reading) {
        backTo(title(v.divider))
        val name = v.path.substringAfterLast('/').dropLast(3)
        val week = v.week?.takeIf { !menu.isWhole(v) }
        if (week != null) weekPage.title(week) { go(place.copy(note = it, down = 0)) } else title(name)
        if (v.asked != null) menu.asked(v.asked.first, v.asked.second)
        if (v.parts == null) return if (v.moving) Unit else quiet(words.gone)
        val area = if (v.asked == null) v.divider.areas.find { it.inInbox(v.path) } else null
        if (v.inbox || area != null) page.addView(filing.pill(name) { if (area != null) filing.sort(v.path, area, ::back) else filing.note(v.path, ::back) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(10) })
        // A game of one day, played and still outside its system.
        if (v.game?.date?.let { it < LocalDate.now() } == true && v.path.substringBeforeLast('/', "") == v.divider.folder)
            page.addView(filing.pill(name) { filing.play(v.divider, v.path, ::back) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(10) })
        week?.let { weekPage.show(v.path, it) }
        val craft = v.craft
        if (craft != null) page.addView(craftsPage.card(v.divider, craft.first, craft.second, whole = craft.first.state == "now", onOpen = null), column(10))
        v.project?.let { page.addView(projectsPage.card(it, onOpen = null), column(10)) }
        v.recipe?.let { recipesPage.top(it, name) { go(place.copy(cooking = true)) } }
        linear()?.let { l -> v.issue?.let { issuesPage.top(l, it) } }
        if (v.photos.isNotEmpty() && v.recipe == null) page.addView(craftsPage.photos(v.photos), column(12))
        // What a card says isn't said again.
        val said = if (v.issue != null) Issues.KEYS.toList() else if (v.project != null) listOf("status", "category", "started", "finished") else if (craft != null) CRAFT_SAYS else v.recipe?.let { r ->
            (if (r.photo != null) Recipes.KEYS.getValue("cover") else emptyList()) + if (Recipes.address(r.facts["source"].orEmpty()) != null) Recipes.KEYS.getValue("source") else emptyList()
        }.orEmpty()
        val own = v.fields.map { it.name }
        if (craft == null) for ((name, value) in v.facts) if (name.lowercase() !in said && name !in own) page.addView(top.fact(v, name, value), column(4))
        top.show(v, said, about.person(v)?.who)
        about.person(v)?.next?.let { next -> page.addView(text("🎂 " + words.birthday(next), 14f, soft), column(4)) }
        if (v.parts.isEmpty()) quiet(words.emptyNote)
        // A heading that only says the note's name again is left out.
        // What is above the review is its title, with nothing said under it.
        val mine = week?.rest?.dropWhile { it.level == 1 && it.lines.all(String::isBlank) }
        if (mine?.isNotEmpty() == true) heading(words.week.mine)
        body.show(v.path, (mine ?: v.parts).mapIndexed { i, p -> if (i == 0 && DayNote.key(p.title) == DayNote.key(name)) p.copy(title = "") else p }, images = v.photos.isEmpty() || v.recipe != null, if (v.moving) null else { box, on ->
            change { it.tick(v.path, box, on) }
        })
        // A recipe not cooked yet says nothing of it.
        about.days(v)?.takeIf { v.recipe == null || it.isNotEmpty() }?.let { days ->
            heading((if (v.recipe != null) words.recipe.daysCooked else words.spirit.daysDrawn) + if (days.isEmpty()) "" else " (${days.size})")
            if (days.isEmpty()) quiet(words.spirit.notDrawn)
            some("drawn ${v.path}", days, 12, v) { all -> page.addView(Flow(this, dp(8)).apply { for (d in all) addView(dayPill(d, shortDay(d), longDay(d))) }, column(10)) }
        }
        about.person(v)?.let { p ->
            if (p.tasks.isNotEmpty()) {
                heading("${words.whoWith.toDo} (${p.tasks.size})")
                for (t in p.tasks) tasksPage.line(t, dated = true, late = t.due != null && t.due < LocalDate.now().toString())
            }
            if (p.events.isNotEmpty()) {
                heading(words.whoWith.next)
                for (e in p.events) page.addView(eventRow(listOfNotNull(if (e.date == LocalDate.now()) words.today else e.date.format(DateTimeFormatter.ofPattern("d MMM", words.locale)).trimEnd('.'), e.start).joinToString(" "), e.title, WhoWith.names(e.who)?.let(words.whoWith.and), false), column(8))
            }
            if (p.days.isNotEmpty()) {
                heading("${words.together} (${p.days.size})")
                some("together ${v.path}", p.days, 12, v) { all -> page.addView(Flow(this, dp(8)).apply { for ((d, note) in all) addView(pill(shortDay(d), longDay(d)) { openFrom(note) }) }, column(10)) }
            }
            if (p.mentions.isNotEmpty()) {
                heading(words.speaksOf)
                some("speaks ${v.path}", p.mentions, 8, v) { few -> for (n in few) {
                    val title = n.substringAfterLast('/').dropLast(3)
                    val section = dividers.filter { it.folder.isNotEmpty() && n.startsWith("${it.folder}/") }.maxByOrNull { it.folder.length }?.let(::title)
                    page.addView(if (section == null) row(title) { openFrom(n) } else noteRow(section, title) { openFrom(n) }, column())
                } }
            }
        }
        if (week == null) about.links(v)?.takeIf { it.isNotEmpty() }?.let { all ->
            heading(words.link.linked)
            some("linked ${v.path}", all, 8, v) { few -> for (n in few) page.addView(row(n.substringAfterLast('/').dropLast(3), C.accent) { follow(v.path, n) }, column()) }
        }
        // A person's note says it its own way, and a rune's its days.
        if (week == null && about.person(v) == null) about.here(v)?.let { all ->
            val drawn = about.days(v).orEmpty()
            val here = all.filter { (_, day) -> day == null || day !in drawn }.map { it.first }
            if (here.isEmpty()) return@let
            heading("${words.link.here} (${here.size})")
            some("here ${v.path}", here, 8, v) { few -> for (n in few) {
                val name = n.note.substringAfterLast('/').dropLast(3)
                val section = dividers.filter { it.folder.isNotEmpty() && n.note.startsWith("${it.folder}/") }.maxByOrNull { it.folder.length }?.let(::title)
                page.addView((if (section == null) row(name) { openFrom(n.note) } else noteRow(section, name) { openFrom(n.note) }).also { r ->
                    if (n.says.isNotEmpty()) (r as? LinearLayout)?.addView(text(n.says, 14f, soft).apply { maxLines = 3; ellipsize = android.text.TextUtils.TruncateAt.END })
                }, column())
            } }
        }
        (v.closed?.let(words.closed::getValue) ?: words.oddNote.takeIf { v.odd })?.let { page.addView(text(it, 14f, soft), column(20)) }
    }

    private companion object {
        /** What a craft project's card says of its note's properties. */
        val CRAFT_SAYS = listOf("status", "craft", "tools", "materials", "for", "started", "finished", "pattern")
    }
}

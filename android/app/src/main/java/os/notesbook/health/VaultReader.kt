// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.DayLayout
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.DayTaskList
import os.notesbook.health.log.DayText
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Games
import os.notesbook.health.log.Issues
import os.notesbook.health.log.LinearLayout as Linear
import os.notesbook.health.log.NoteFields
import os.notesbook.health.log.NoteText
import os.notesbook.health.log.Recipes
import os.notesbook.health.log.Search
import os.notesbook.health.log.Shelf

/**
 * What each page shows, read from the vault: off the main thread, as it takes a while. [monthOf]: the month a calendar
 * was left on, by its folder; [ticked]: the tasks done on this page, which stay there while it's open.
 */
internal class VaultReader(notebook: Notebook, private val monthOf: (String?) -> YearMonth, private val ticked: () -> Set<String>) : NotebookPage(notebook) {
    /** The synced lists in the settings' order, which gives each its colour. */
    @Volatile var lists: List<DayTaskList> = emptyList()
        private set
    /** How many notes wait to be filed, in all the inboxes; null when there is none. */
    @Volatile var waits: Int? = null
        private set
    /** Linear's teams and states, as the PC says them; null without it. */
    @Volatile var linear: Linear? = null
        private set

    /** What there is to show at a place, and the dividers (null: not known). */
    fun read(at: Place): Pair<Shown, List<Divider>?> = try {
        val vault = prefs.vaultUri?.let { DayVault(this, it) }
        val layout = vault?.layout
        if (at.folder == HELP.folder && layout == null) Helping(false) to null
        else if (vault == null) NoVault to null
        else if (layout == null) OldPc to null
        else {
            if (prefs.language != layout.language) prefs.language = layout.language
            if (prefs.written != layout.written) prefs.written = layout.written
            lists = layout.lists
            linear = layout.linear
            waits = vault.waiting()
            pageAt(vault, layout, at) to layout.dividers
        }
    } catch (e: Exception) {
        (if (at.folder == HELP.folder) Helping(false) else Problem(e.message ?: e.javaClass.simpleName)) to null
    }

    private fun pageAt(vault: DayVault, layout: DayLayout, at: Place): Shown {
        // The search finds notes that are in no divider too: the inbox's, or in one turned off.
        val divider = at.folder?.let { f -> layout.dividers.find { it.folder == f } ?: if (at.note != null) Search.apart(f) else null }
        return when {
            at.text && at.note != null -> dayText(vault, layout, at.folder, at.note)
            divider != null -> if (at.note == null) section(vault, layout, divider) else note(vault, layout, divider, at.note, at.writing)
            at.folder == FIND.folder -> Finding
            at.folder == TRASH.folder -> Binned(vault.trashed())
            at.folder == HELP.folder -> Helping(layout.linear != null)
            at.folder == INBOX.folder -> Inbox(vault.inbox(), vault.areaInboxes().filter { it.notes.isNotEmpty() })
            at.folder == HABITS.folder -> habits(vault, layout)
            at.folder == HOME.folder -> home(vault, layout)
            else -> today(vault, layout)
        }
    }

    /** What is written in a day, to go on with; without its note, the day says so itself. */
    private fun dayText(vault: DayVault, layout: DayLayout, folder: String?, note: String): Shown {
        val draft = Drafts.read(this)?.takeIf { it.note == note && it.day }
        val base = draft?.base ?: vault.read(note)?.let(NoteText::toEdit) ?: return Problem(words.gone)
        val day = DayText.of(draft?.text ?: base, layout.notesHeading)
        return Writing(folder, note, base, day.text, day)
    }

    /** A section's page: its notes, and what its kind has to show of them. */
    private fun section(vault: DayVault, layout: DayLayout, divider: Divider): Shown {
        val all = vault.notes(divider.folder)
        val today = LocalDate.now()
        return when {
            divider.kind == "tasks" -> Notes(divider, all, today = today, tasks = vault.tasks(today, ticked()))
            divider.kind == "calendar" -> Notes(divider, all, month = vault.month(all, monthOf(divider.folder)), makesDays = layout.template != null)
            divider.kind == "crafts" -> vault.crafts(all, divider.folder, today).let { (crafts, pictures) -> Notes(divider, all, crafts = crafts, pictures = pictures, today = today) }
            divider.kind == "recipes" -> {
                val captures = runCatching { prefs.vaultUri?.let { VaultWriter(this, it).readCaptures() } }.getOrNull()
                vault.recipes(all, divider, captures).let { (recipes, pictures) -> Notes(divider, all, recipes = recipes, pictures = pictures, facts = vault.facts(all, divider)) }
            }
            divider.kind == "projects" -> Notes(divider, all, projects = vault.projects(all, today), today = today)
            divider.kind == "issues" && layout.linear != null -> vault.issues(all, today).let { (issues, coming) -> Notes(divider, all, issues = Issues.shown(issues, today), coming = coming, today = today) }
            divider.kind == "systems" -> Notes(divider, all, games = vault.games(all, divider.folder, today), today = today)
            divider.kind == "health" && layout.health != null -> Notes(divider, all, health = vault.health(all, monthOf(divider.folder), today), day = today(vault, layout) as? Day, today = today)
            divider.kind == "area" && divider.areas.isNotEmpty() -> Notes(divider, all, area = vault.area(all, divider, today), today = today)
            divider.kind == "sheets" || divider.kind == "misc" -> Notes(divider, all, sheets = vault.sheets(all, divider, divider.kind == "misc"), facts = if (divider.kind == "sheets") vault.facts(all, divider) else null)
            divider.kind == "list" && divider.folder.isNotEmpty() && !divider.archive -> Notes(divider, all, facts = vault.facts(all, divider))
            divider.kind == "spirit" && divider.spirit != null -> {
                val day = today(vault, layout) as? Day
                val links = day?.let { d -> layout.habits.flatMap { h -> DayNote.links(d.note, h).map { it to h.property } }.toMap() }.orEmpty()
                vault.spirit(all, divider, today).let { (page, pictures) -> Notes(divider, all, spirit = page, pictures = pictures, day = day, drawn = vault.drawn(links), today = today) }
            }
            layout.media == null -> Notes(divider, all)
            divider.kind == "shelf" -> vault.shelf(all, divider).let { (titles, pictures) -> Notes(divider, all, titles = titles, pictures = pictures) }
            divider.kind == "people" -> vault.people(all, divider.folder, today).let { (people, pictures) -> Notes(divider, all, people = people, pictures = pictures, today = today) }
            else -> Notes(divider, all)
        }
    }

    /** A note of a section, to read or to go on writing in. */
    private fun note(vault: DayVault, layout: DayLayout, divider: Divider, note: String, writing: Boolean): Shown {
        val draft = if (writing) Drafts.read(this)?.takeIf { it.note == note } else null
        if (draft != null) return Writing(divider.folder, note, draft.base, draft.text)
        val now = vault.read(note)
        val last = layout.moves?.let { m -> vault.asked().lastOrNull { it.note == note }?.let { it to m.done(it) } }
        val settled = last != null && vault.settled(last.first)
        if (settled) last?.second?.note?.takeIf { (now == null || it.equals(note, ignoreCase = true)) && vault.has(it) }?.let { return Reading(divider, note, emptyList(), null, movedTo = it) }
        val asked = last?.takeIf { !settled }
        val text = now ?: return Reading(divider, note, emptyList(), null, asked = asked)
        val toEdit = NoteText.toEdit(text)
        val closed = layout.closed(note, text)
        // A day's page is the same one Today has.
        layout.dailyOf(note)?.let { return readDay(vault, layout, it, text, from = title(divider)) }
        if (writing && toEdit != null && closed == null) return Writing(divider.folder, note, toEdit, toEdit)
        val mine = closed == null && toEdit != null && (asked == null || asked.second?.why != null)
        val craft = if (mine) vault.craft(note, text, divider.folder) else null
        val project = if (mine && craft == null && divider.kind == "projects") vault.project(note, text, divider.folder, LocalDate.now()) else null
        val shelf = layout.media?.takeIf { divider.kind == "shelf" || Shelf.play(note, text, it) != null }
        val template = if (mine) vault.templateOf(divider, note, text) else ""
        // Only a project has a kind.
        val types = if (divider.kind == "projects" && Regex("(?m)^status:").containsMatchIn(text)) divider.types.map { it.name } else emptyList()
        return Reading(divider, note, DayNote.saidFacts(text), DayNote.page(text), closed, odd = toEdit == null, craft = craft, photos = if (craft == null) emptyList() else vault.photos(note, text), project = project,
            asked = asked, moves = layout.moves?.takeIf { asked == null && closed == null && layout.dailyOf(note) == null && !it.stays(note) }, inbox = asked == null && layout.inInbox(note),
            game = if (mine && divider.kind == "systems") Games.read(note, text, layout.event) else null,
            issue = if (mine && layout.linear?.folder?.let { note.startsWith("$it/") } == true) Issues.read(note, text) else null,
            fields = if (mine) NoteFields.of(note, text, shelf, layout.event, template, types) else emptyList(),
            offers = if (mine) NoteFields.offers(note, text, shelf, layout.event, template, layout.media?.keys?.get("rating"), types) else null,
            recipe = if (divider.kind == "recipes" && mine) RecipeNote(Recipes.facts(text), Recipes.read(text), Recipes.of(note, text).cover?.let { vault.picture(note, it) }) else null,
            week = if (mine) vault.week(note, text, LocalDate.now(), ticked()) else null)
    }

    private fun habits(vault: DayVault, layout: DayLayout): Shown {
        val now = LocalDate.now()
        val targets = targets(vault, layout)
        val (marks, records) = vault.habits(now, targets)
        return Habits(now, marks, records, targets, layout)
    }

    private fun home(vault: DayVault, layout: DayLayout): Shown {
        val now = LocalDate.now()
        val (home, pictures) = vault.home(monthOf(HOME.folder), now, targets(vault, layout))
        return Home(now, today(vault, layout) as? Day, home, pictures, layout, vault.lastWeek(now))
    }

    private fun today(vault: DayVault, layout: DayLayout): Shown {
        val date = LocalDate.now()
        // Whoever opens first makes it, from the same template: the PC joins the two if it made one meanwhile. With Git they
        // would clash in the vault's sync, so there it is made only when asked.
        val text = vault.day(date) ?: if (layout.template == null || layout.git) null else runCatching { vault.createDay(date); vault.day(date) }.getOrNull()
        return readDay(vault, layout, date, text ?: return NoNote(date, layout.template != null && layout.git))
    }

    /** The habits' goals, as the habits note says them. */
    private fun targets(vault: DayVault, layout: DayLayout): Map<String, Double> {
        val goals = layout.habitsNote.takeIf(String::isNotEmpty)?.let(vault::read).orEmpty()
        return layout.habits.mapNotNull { h ->
            val property = h.targetProperty ?: return@mapNotNull null
            (DayNote.property(goals, property)?.let(DayNote::number) ?: h.targetDefault)?.let { property to it }
        }.toMap()
    }

    private fun readDay(vault: DayVault, layout: DayLayout, date: LocalDate, note: String, from: String? = null): Day {
        // Only today has events that are over: on another day, all of them are, or none.
        val clock = if (date == LocalDate.now()) LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm")) else ""
        return Day(date, note, clock, layout, targets(vault, layout), from, if (from == null && date == LocalDate.now()) vault.waiting() ?: 0 else 0, if (date == LocalDate.now()) vault.listTasks() else emptyMap())
    }
}

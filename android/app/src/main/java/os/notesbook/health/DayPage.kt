// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import java.time.LocalDate
import kotlinx.coroutines.launch
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.DayTask
import os.notesbook.health.log.DayText
import os.notesbook.health.log.Event
import os.notesbook.health.log.ListTask
import os.notesbook.health.log.Refusal
import os.notesbook.health.log.Refused
import os.notesbook.health.log.TaskPage
import os.notesbook.health.log.WhoWith

/** A day: its habits, what is written in it, the agenda, the tasks, the media and who was there. [colour]: Today's; [write]: opens the day to write in. */
internal class DayPage(
    notebook: Notebook, private val habitChips: HabitChips, private val dayMedia: DayMedia, private val noteBody: NoteBody, private val tasksPage: TasksPage,
    private val colour: () -> Int, private val write: () -> Unit,
) : NotebookPage(notebook) {
    fun show(d: Day) {
        habitChips.show(d)

        val parts = DayNote.written(d.note)
        heading(words.page)
        if (parts.isNotEmpty()) noteBody.ofDay(d.layout.note(d.date).orEmpty(), parts.map { if (DayText.isNotes(it.title)) it.copy(title = "") else it }, colour())
        if (parts.isEmpty()) page.addView(text(words.writeHere, 16f, soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(56)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            taps(Color.TRANSPARENT, 8, line) { write() }
        }, column(10))

        val agenda = DayNote.agenda(d.note, d.clock)
        if (agenda == null) {
            // The PC only writes today's: another day made here has none coming.
            if (d.date == LocalDate.now()) {
                heading(words.agenda)
                quiet(words.agendaWaits)
            }
        } else {
            if (folding("agenda", words.agenda, if (d.date < LocalDate.now()) 0 else agenda.events.count { !it.over })) {
                if (agenda.events.isEmpty()) quiet(words.nothingToday)
                for (e in agenda.events) page.addView(event(d, e), column())
            }
            val tasks = d.tasks(agenda.tasks)
            val done = tasks.count { it.first.checked }
            if (folding("tasks", words.tasks, tasks.size - done, says = if (done > 0) words.taskPen.doneOf(done, tasks.size) else null)) {
                if (tasks.isEmpty()) quiet(words.noTasks)
                for ((t, says) in tasks) page.addView(task(d, t, says), column())
            }
        }

        dayMedia.show(d)
        // The ones under "Who with" are read there, in the note's own words above.
        val with = DayNote.list(d.note, "with").distinctBy(DayNote::key)
        val planned = DayNote.planned(d.note, agenda?.events.orEmpty())
        if (with.isNotEmpty() || planned.isNotEmpty()) heading(words.with)
        if (with.isNotEmpty()) page.addView(Flow(this, dp(8)).apply { for (item in with) addView(whoPill(d, item)) }, column(8))
        // Someone in an event was not there until it's said.
        if (planned.isNotEmpty()) {
            quiet(words.whoWith.fromEvents)
            page.addView(Flow(this, dp(8)).apply { for (item in planned) DayNote.name(item).let { name -> addView(pill("+ $name", "${words.withAdd}: $name") { change { it.changeDay(d.date) { t -> DayNote.withSomeone(t, item) } } }) } }, column(4))
        }
        if (d.inbox > 0) page.addView(row("📥 ${words.week.waits(d.inbox)} →", C.accent) { go(INBOX) }, column(18))
    }

    /** Someone who was there; the × takes them out of the day. A name with a note opens it. */
    private fun whoPill(d: Day, item: String) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        background = shape(Color.TRANSPARENT, 24, edge)
        val name = DayNote.name(item)
        addView(text(name, 16f).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(16), dp(6), dp(4), dp(6))
            if (item.trim().startsWith("[[")) taps(Color.TRANSPARENT, 24) { openFromDay(d, item) }
        })
        addView(text("×", 20f, soft).apply {
            gravity = Gravity.CENTER
            minHeight = dp(48)
            minWidth = dp(48)
            contentDescription = words.takeOut(name)
            taps(Color.TRANSPARENT, 24) { change { it.changeDay(d.date) { t -> DayNote.withoutSomeone(t, name) } } }
        })
    }

    /** An event of the day: a tap says who it's with. */
    private fun event(d: Day, e: Event) = eventRow(if (e.time in words.allDay) words.allDay[0] else e.time, e.title, listOfNotNull(e.calendar, WhoWith.names(e.with?.who)?.let(words.whoWith.and)).joinToString(" · "), e.over).apply {
        setPadding(0, dp(6), 0, dp(6))
        minimumHeight = dp(48)
        contentDescription = listOfNotNull(words.whoWith.change(e.title), e.time, e.calendar, WhoWith.names(e.with?.who)?.let(words.whoWith.and)).joinToString(", ")
        taps(Color.TRANSPARENT, 8) { askWho(e.title, null, e.with, e.key in d.layout.eventsWho.repeats) { to -> change { it.changeDay(d.date) { t -> DayNote.withWho(t, e.key, to) } } } }
    }

    private fun task(d: Day, t: DayTask, /** What its list says of it now. */ says: DayTask): View {
        val l = d.listed[t.id]
        val due = says.due?.let { l?.due?.let { day -> runCatching { LocalDate.parse(day) }.getOrNull() } ?: TaskPage.written(it, d.date) }?.takeIf { it < d.date }
        // On another day, how long ago it was due then says nothing now.
        // One whose list has no note here can only be given who it's with, today.
        val its = l ?: ListTask(t.id, DayNote.plain(t.title), "", t.list, null, t.checked, url = t.url, with = t.with).takeIf { d.date == LocalDate.now() && it.givesWho }
        return tasksPage.row(says.title, l?.list, t.list, listOfNotNull(WhoWith.names(says.with?.who)?.let(words.whoWith.and)), l?.repeats == true, due, d.date == LocalDate.now() && !t.checked, t.checked, onEdit = its?.takeIf { (it.changes || l == null) && !t.checked }?.let { { tasksPage.edit(it) } }, url = t.url) { on -> change { if (!d.layout.ticks(d.date, LocalDate.now())) throw Refused(Refusal.OLD_TASK); it.tickTask(t.id, DayNote.plain(t.title), "", on, d.date) } }
    }

    /** Someone who was there, with everyone the vault knows to choose from. */
    fun addWho(d: Day) {
        scope.launch {
            val people = (inVault { it.people() } ?: return@launch).getOrDefault(emptyList())
            val who = field().apply { hint = words.who }
            ask(words.withAdd, null, who, offered(who) { people.map { Offer(it) } }.first) {
                val name = DayNote.noteName(who.text.toString())
                val known = people.find { DayNote.key(it) == DayNote.key(name) }
                if (name.isEmpty()) say(words.who)
                else change { it.changeDay(d.date) { t -> DayNote.withSomeone(t, known?.let { k -> "[[$k]]" } ?: name) } }
            }
        }
    }

    /** The covers and what the habits link to: the day is shown without waiting for them. */
    fun find(d: Day) {
        val names = DayNote.MEDIA.flatMap { DayNote.items(d.note, it) }.map(DayNote::key).toSet()
        val links = d.layout.habits.flatMap { h -> DayNote.links(d.note, h).map { it to h.property } }.toMap()
        val withParts = d.layout.habits.any { it.parts != null }
        if (names.isEmpty() && links.isEmpty() && !withParts) return
        scope.launch {
            val parts = d.date to (if (withParts) inVault { it.parts(d.date, d.targets) }?.getOrNull() ?: habitChips.parts.takeIf { it.first == d.date }?.second.orEmpty() else emptyMap())
            val (covers, drawn, albums) = inVault { vault ->
                Triple(if (names.isEmpty()) dayMedia.covers to dayMedia.kinds else runCatching { vault.covers(names) }.getOrDefault(dayMedia.covers to dayMedia.kinds),
                    if (links.isEmpty()) habitChips.drawn else runCatching { vault.drawn(links) }.getOrDefault(habitChips.drawn),
                    if (names.isEmpty()) dayMedia.albums else runCatching { vault.albums(names) }.getOrDefault(dayMedia.albums))
            }?.getOrNull() ?: return@launch
            if (covers == dayMedia.covers to dayMedia.kinds && drawn == habitChips.drawn && albums == dayMedia.albums && parts == habitChips.parts) return@launch
            dayMedia.albums = albums
            dayMedia.covers = covers.first
            dayMedia.kinds = covers.second
            habitChips.drawn = drawn
            habitChips.parts = parts
            shown?.let { if (it is Day) redraw(it) }
        }
    }
}

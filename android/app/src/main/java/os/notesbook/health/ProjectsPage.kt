// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.widget.LinearLayout
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Project

/** The projects' page: what's on the go, what's waiting and what's finished, by the status in each note. */
internal class ProjectsPage(notebook: Notebook) : NotebookPage(notebook) {
    fun show(d: Divider, all: List<Project>) {
        if (all.isEmpty()) return quiet(words.noProjects)
        fun open(p: Project) = openToRead(d, DayVault.Listed(p.path, 0))
        fun cards(some: List<Project>) { for (p in some) if (asList(d.folder)) page.addView(inLine(p) { open(p) }, column()) else page.addView(card(p) { open(p) }, column(10)) }
        val inOrder = asOpened(all) { it.path }
        val now = inOrder.filter { it.state == "now" }
        heading(words.states.getValue("now"))
        if (now.isEmpty()) quiet(words.nothingOn)
        cards(now)
        val waiting = inOrder.filter { it.state == "paused" || it.state == "other" }
        if (waiting.isNotEmpty() && folding("projects-waiting", words.waiting, waiting.size)) cards(waiting)
        // By the day each finished.
        val finished = all.filter { it.state == "finished" }
        if (finished.isNotEmpty() && folding("projects-finished", words.finishedOnes, finished.size, folds = true)) for (p in finished) page.addView(finishedRow(p) { open(p) }, column())
    }

    private fun inLine(p: Project, onOpen: () -> Unit) =
        line(p.name, listOfNotNull(p.leftOff.firstOrNull(), words.about(p).takeIf(String::isNotEmpty)).joinToString(" · "), null, null, onOpen = onOpen)

    private fun finishedRow(p: Project, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(48)
        setPadding(dp(8), dp(6), dp(8), dp(6))
        taps(Color.TRANSPARENT, 8, onTap = onOpen)
        addView(text(p.name, 16f))
        words.about(p).takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft)) }
    }

    /** [onOpen]: null on the project's own page, which has its name at the top. */
    fun card(p: Project, onOpen: (() -> Unit)?) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        // The name is easy to tap, up to the card's edge.
        setPadding(dp(12), if (onOpen != null) dp(2) else dp(12), dp(12), dp(12))
        // The task's box sits a little out of its row.
        clipToPadding = false
        clipChildren = false
        background = shape(Color.TRANSPARENT, 10, line)
        val about = words.about(p)
        if (onOpen != null || about.isNotEmpty() || p.still != null) addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            if (onOpen != null) addView(text(p.name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
            if (about.isNotEmpty()) addView(text(about, 14f, soft), column(3))
            p.still?.let { addView(text(words.still(it), 14f, C.warn), column(3)) }
            onOpen?.let { minimumHeight = dp(48); taps(Color.TRANSPARENT, 8, onTap = it); setPadding(0, dp(10), 0, 0) }
        }, column())
        if (p.state != "finished") whereItIs(this, p)
        addView(Flow(context, dp(8)).apply {
            val state = words.states[p.state] ?: p.status
            addView(pill("$state ▾", "${words.status}: $state") { pickState(p.name, p.path, p.state) })
            if (p.state != "finished") addView(pill(words.addUpdate, "${words.addUpdate.removePrefix("+ ")}: ${p.name}") { askUpdate(p.path) })
        }, column(10))
    }

    /** Where it was left off, the last update, and its own tasks with the first to do. */
    private fun whereItIs(card: LinearLayout, p: Project) {
        fun part(name: String) = card.addView(text(name, 13f, soft), column(10))
        fun says(what: String) = card.addView(text(what, 15f), column(2))
        if (p.leftOff.isNotEmpty()) { part(words.leftOff); p.leftOff.forEach(::says) }
        p.update?.let { (day, what) -> part("${words.lastUpdate} · ${shortDay(day)}"); says(what) }
        if (p.tasks > 0) part(words.tasksDone(p.done, p.tasks))
        p.next?.let { (what, box) -> card.addView(boxRow(what, null, false, soft) { on -> change { it.tick(p.path, box, on) } }, column()) }
    }
}

/** What a project is and since when, or when it finished. */
internal fun Words.about(p: Project): String = listOfNotNull(
    p.category, if (p.state == "finished") p.finished?.let { finishedOn(shortDay(it)) } else p.started?.let { "$since ${shortDay(it)}" },
).filter(String::isNotEmpty).joinToString(" · ")

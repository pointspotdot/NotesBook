// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** A project, as its note says. */
data class Project(
    val path: String,
    /** "now", "paused", "finished", or "other" for a word of the person's own, which is [status]. */
    val state: String, val status: String,
    val category: String, val started: LocalDate?, val finished: LocalDate?,
    val leftOff: List<String>, val update: Pair<LocalDate, String>?,
    /** Its own tasks: how many are done and how many there are, and the first to do, with its box. */
    val done: Int, val tasks: Int, val next: Pair<String, Box>?,
    /** The last day it moved and, for one in progress that has stood still too long, for how many days. */
    val moved: LocalDate = LocalDate.MIN, val still: Long? = null,
) {
    val name get() = path.substringAfterLast('/').dropLast(3)
}

/** The projects' page of the notebook on the PC (src/notebook.ts, projects). Both are tested on test/fixtures/projects-page.json. */
object Projects {
    private val BOX = Regex("""^(\s*(?:[-*+]|\d+[.)]) \[[ xX]\] +)(?=\S)""")
    private const val MARK = '\uE000'
    private val MARKED = Regex("""^\s*(?:[-*+]|\d+[.)]) \[([ xX])\] +$MARK(\d+)$MARK(.*)$""", RegexOption.MULTILINE)

    /** The boxes a person wrote in the note: not the PC's sections, code or comments. */
    private fun boxes(text: String): List<Pair<String, Box>> {
        val source = text.replace("\r\n", "\n").split("\n")
        // Each box carries the number of its line through all that's taken out.
        return MARKED.findAll(
            source.mapIndexed { i, l -> BOX.replace(l) { "${it.value}$MARK$i$MARK" } }.joinToString("\n")
                .replace(Regex("^---\n[\\s\\S]*?\n---[ \t]*(?:\n|$)"), "")
                .replace(Regex("^%% vault-sync:start (.+?) %%[\\s\\S]*?^%% vault-sync:end \\1 %%[ \t]*$", RegexOption.MULTILINE), "")
                .replace(Regex("^(```|~~~)[\\s\\S]*?^\\1[ \t]*$", RegexOption.MULTILINE), "")
                .replace(Regex("%%[\\s\\S]*?%%"), ""),
        ).map { m -> m.groupValues[2].toInt().let { DayNote.plain(m.groupValues[3]) to Box(it, source[it], m.groupValues[1] != " ") } }.toList()
    }

    /** A project from its note; null for a note without a status. What the days say comes after ([known]). */
    fun project(path: String, text: String): Project? = read(path, text).takeIf { it.status.isNotEmpty() }

    /** What a note says as a project, also without a status. */
    fun read(path: String, text: String): Project {
        fun said(key: String) = DayNote.property(text, key)?.trim().orEmpty()
        val status = said("status")
        val boxes = boxes(text)
        return Project(
            path, Crafts.stateOf(status) ?: "other", status, DayNote.plain(said("category")), Crafts.date(said("started")), Crafts.date(said("finished")),
            Crafts.leftOff(text), Crafts.update(text), boxes.count { it.second.checked }, boxes.size, boxes.firstOrNull { !it.second.checked },
        )
    }

    /** With the days that say it was worked on, the day its note last changed, and how many days are too long to stand still. */
    fun known(p: Project, made: List<Pair<LocalDate, List<String>>>, changed: LocalDate, today: LocalDate, stale: Int): Project {
        val worked = made.filter { (_, items) -> items.any { Crafts.names(it, p.path) } }.maxOfOrNull { it.first }
        val moved = listOfNotNull(worked, p.update?.first ?: changed).max()
        return p.copy(moved = moved, still = ChronoUnit.DAYS.between(moved, today).takeIf { p.state == "now" && it > stale })
    }

    /** The last to move first; a finished one, by the day it finished. */
    fun sorted(all: List<Project>): List<Project> =
        all.sortedWith(compareByDescending<Project> { it.finished ?: it.moved }.thenComparator { a, b -> ScreenText.natural(a.name, b.name) })
}

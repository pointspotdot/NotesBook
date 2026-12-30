// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import os.notesbook.health.log.DayLayout
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.DayTask
import os.notesbook.health.log.ListTask
import os.notesbook.health.log.TaskPage

/** A day as its note says it, with what the lists and the inboxes add to it. */
internal data class Day(val date: LocalDate, val note: String, val clock: String, val layout: DayLayout, val targets: Map<String, Double>, /** The name of its note, to go back to: null in Today. */ val from: String? = null,
    /** How many notes wait in the inboxes, only today. */ val inbox: Int = 0,
    /** What the lists say of the tasks now, only today. */ val listed: Map<String, ListTask> = emptyMap()) : Shown {
    fun tasks(all: List<DayTask>) = TaskPage.inDay(all, listed, date)
}

/** Opens the note of a title or of someone in the day, to come back to the day from. */
internal fun Notebook.openFromDay(d: Day, item: String) = d.layout.note(d.date)?.let { follow(it, DayNote.link(item)) }

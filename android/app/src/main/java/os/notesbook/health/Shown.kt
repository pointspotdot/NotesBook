// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.net.Uri
import java.time.LocalDate
import os.notesbook.health.log.AllCrafts
import os.notesbook.health.log.AllGames
import os.notesbook.health.log.AllRecipes
import os.notesbook.health.log.AreaPage
import os.notesbook.health.log.CalendarMonth
import os.notesbook.health.log.DayLayout
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Drawn
import os.notesbook.health.log.Facts
import os.notesbook.health.log.Glance
import os.notesbook.health.log.HealthPage
import os.notesbook.health.log.Issue
import os.notesbook.health.log.Person
import os.notesbook.health.log.Project
import os.notesbook.health.log.SheetsPage
import os.notesbook.health.log.SpiritPage
import os.notesbook.health.log.TaskPage
import os.notesbook.health.log.Title

/** No vault is chosen yet. */
internal object NoVault : Shown
/** NotesBook on the PC says nothing, or is too old to say what the vault has. */
internal object OldPc : Shown
/** The vault can't be read. */
internal data class Problem(val why: String) : Shown
/** The day has no note; [makes]: whether the day's note can be made here. */
internal data class NoNote(val date: LocalDate, val makes: Boolean) : Shown

/** A section's page. [titles] on a shelf's page, [people] on the people's, with the [pictures] of their notes: null on the others, where the notes are only listed. */
internal data class Notes(
    val divider: Divider, val notes: List<DayVault.Listed>, val titles: List<Title>? = null, val people: List<Person>? = null, val pictures: Map<String, Uri> = emptyMap(),
    /** The birthdays' countdown changes with it. */
    val today: LocalDate = LocalDate.now(),
    /** What its notes can be found by, on the pages that are only a list. */
    val facts: Facts? = null,
    /** On the lists' page. */
    val tasks: TaskPage? = null,
    /** On the calendar's page; [makesDays]: whether a day's note can be made here. */
    val month: CalendarMonth? = null, val makesDays: Boolean = false,
    /** On the crafts' page. */
    val crafts: AllCrafts? = null,
    /** On the recipes' page. */
    val recipes: AllRecipes? = null,
    /** On the projects' page. */
    val projects: List<Project>? = null,
    /** On the games' page. */
    val games: AllGames? = null,
    /** On the Linear issues' page, with the words of those on their way there. */
    val issues: List<Issue>? = null, val coming: List<String> = emptyList(),
    /** On the page of an association or a job. */
    val area: AreaPage? = null,
    /** On the loose sheets' page, and on the one to look things up in. */
    val sheets: SheetsPage? = null,
    /** On the draws' page, with what the day's habits link to. */
    val spirit: SpiritPage? = null, val drawn: Pair<Map<String, Drawn>, Map<String, Uri>>? = null,
    /** On the health page, with today's note for its habits. */
    val health: HealthPage? = null, val day: Day? = null,
) : Shown

/** Everything at a glance; [day]: today, null without its note. */
internal data class Home(val today: LocalDate, val day: Day?, val home: Glance, val pictures: Map<String, Uri>, val layout: DayLayout, val week: DayVault.LastWeek?) : Shown

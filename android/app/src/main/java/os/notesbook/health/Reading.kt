// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.net.Uri
import os.notesbook.health.log.Closed
import os.notesbook.health.log.Craft
import os.notesbook.health.log.Divider
import os.notesbook.health.log.GameNote
import os.notesbook.health.log.Issue
import os.notesbook.health.log.MoveDone
import os.notesbook.health.log.MoveLayout
import os.notesbook.health.log.MoveRequest
import os.notesbook.health.log.NoteField
import os.notesbook.health.log.Part
import os.notesbook.health.log.Project
import os.notesbook.health.log.Said

/** A note being read, with what its page says of it. */
internal data class Reading(val divider: Divider, val path: String, val facts: List<Pair<String, Said>>, val parts: List<Part>?, val closed: Closed? = null, val odd: Boolean = false, /** What a craft project is, and its photo. */ val craft: Pair<Craft, Uri?>? = null, val photos: List<Uri> = emptyList(), val project: Project? = null,
    /** What the PC was asked to do with its name or its place, and how that went; [movedTo]: where it is here by now. */
    /** What its note says as a game's, in a section of games. */ val game: GameNote? = null, val asked: Pair<MoveRequest, MoveDone?>? = null, val movedTo: String? = null, /** It can be asked for. */ val moves: MoveLayout? = null, /** It waits in the vault's inbox. */ val inbox: Boolean = false,
    /** What its note says as a Linear issue's. */ val issue: Issue? = null, /** What can be filled in at its top. */ val fields: List<NoteField> = emptyList(), /** What else could be; null when it isn't written in. */ val offers: List<NoteField>? = null, val recipe: RecipeNote? = null, /** It's a week's review. */ val week: DayVault.WeekNote? = null) : Shown {
    /** Between two names or places: nothing is written in it. */
    val moving get() = asked != null && asked.second?.why == null
    /** A day's go in where it's written, beside its words. */
    val takesFiles get() = parts != null && closed == null && !odd && !moving
}

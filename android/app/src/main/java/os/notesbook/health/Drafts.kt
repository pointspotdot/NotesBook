// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import os.notesbook.health.log.Captures
import os.notesbook.health.log.Json
import java.io.File

/** What is being written in a note and isn't saved yet: the whole of it, [text], begun from the note as it was, [base]. */
data class Draft(val folder: String?, val note: String, val base: String, val text: String, /** Only the day's text was open to write in. */ val day: Boolean = false)

/** Keeps it in the app's own storage, so a call, a turn of the phone or the app being closed doesn't lose it. */
object Drafts {
    private fun file(context: Context) = File(context.filesDir, "draft.json")

    fun read(context: Context): Draft? = runCatching {
        val m = Json(file(context).readText()).document() as Map<*, *>
        Draft(m["folder"] as String?, m["note"] as String, m["base"] as String, m["text"] as String, m["day"] == "true")
    }.getOrNull()

    fun keep(context: Context, d: Draft) {
        val parts = listOfNotNull(d.folder?.let { "folder" to it }, "note" to d.note, "base" to d.base, "text" to d.text, "day" to d.day.toString())
        val next = File(context.filesDir, "draft.json.new")
        next.writeText(parts.joinToString(",", "{", "}") { (k, v) -> "${Captures.quote(k)}:${Captures.quote(v)}" })
        // Swapped in whole: never half a draft.
        next.renameTo(file(context))
    }

    fun clear(context: Context) { file(context).delete() }
}

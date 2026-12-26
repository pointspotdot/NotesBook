// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.security.MessageDigest
import java.time.Instant

/** Another name, another folder, the Archive, or back from it. */
enum class MoveKind(val key: String) { RENAME("rename"), MOVE("move"), ARCHIVE("archive"), BACK("back") }

/** What the PC is asked to do with a note. [to]: its new name, or the folder it goes to; [text]: what it says (Moves.textKey). */
data class MoveRequest(val id: String, val at: Instant, val kind: MoveKind, val note: String, val to: String? = null, val text: String? = null)

/** How the PC did one: where the note is now, or [why] it stayed. */
data class MoveDone(val id: String, val note: String?, val why: String?)

/** What NotesBook.json says for them ("moves"): the PC finds some notes by their names and places, and those can't be asked for. */
data class MoveLayout(
    val file: String, val stayFolders: List<String>, val stayNotes: Set<String>, val notTo: List<String>,
    /** Where each note in the Archive was. */
    val from: Map<String, String>, val done: List<MoveDone>,
) {
    /** The templates' folder: no note leaves it, and none goes there. */
    val templates get() = stayFolders.filter { it in notTo }

    fun stays(note: String) = note in stayNotes || stayFolders.any { note.startsWith("$it/") }

    fun takes(folder: String) = folder.isNotEmpty() && notTo.none { folder == it || folder.startsWith("$it/") }

    fun done(r: MoveRequest) = done.find { it.id == r.id }

    companion object {
        /** Null from an older NotesBook on the PC, or when it does none. */
        fun of(o: Any?, inside: (String) -> Boolean): MoveLayout? {
            val m = o as? Map<*, *> ?: return null
            fun strings(x: Any?) = (x as? List<*>).orEmpty().filterIsInstance<String>()
            val stays = m["stays"] as? Map<*, *>
            return MoveLayout(
                m["file"] as? String ?: return null, strings(stays?.get("folders")), strings(stays?.get("notes")).toSet(), strings(m["notTo"]),
                (m["from"] as? Map<*, *>).orEmpty().entries.mapNotNull { (a, b) -> (a as? String ?: return@mapNotNull null) to (b as? String ?: return@mapNotNull null) }.toMap(),
                (m["done"] as? List<*>).orEmpty().mapNotNull { d ->
                    val x = d as? Map<*, *> ?: return@mapNotNull null
                    MoveDone(x["id"] as? String ?: return@mapNotNull null, (x["note"] as? String)?.takeIf(inside), x["why"] as? String).takeIf { it.note != null || it.why != null }
                },
            )
        }
    }
}

/**
 * The app's file of what it asks the PC to do with notes' names and places: a line each, "- " and a JSON object, which
 * the PC reads (src/phoneMoves.ts) and does once. A line stays until the PC did it and the app saw that, or until it's
 * cancelled here.
 */
object Moves {
    const val HEADER = "%% NotesBook: other names and places for notes, asked for on the phone, for the PC to do. Written by the phone app; don't edit. %%"

    /** A note's text in short, the same here and on the PC, whatever its line ends. */
    fun textKey(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.replace("\r", "").toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    fun line(r: MoveRequest): String {
        val said = listOf("id" to r.id, "at" to r.at.toString(), "do" to r.kind.key, "note" to r.note, (if (r.kind == MoveKind.RENAME) "name" else "folder") to r.to, "text" to r.text)
        return said.filter { it.second != null }.joinToString(",", "- {", "}") { (k, v) -> "\"$k\":${Captures.quote(v!!)}" }
    }

    fun parse(text: String?): List<MoveRequest> = text.orEmpty().lines().mapNotNull { l ->
        if (!l.startsWith("- {")) return@mapNotNull null
        val o = runCatching { Json(l.removePrefix("- ")).document() }.getOrNull() as? Map<*, *> ?: return@mapNotNull null
        MoveRequest(
            o["id"] as? String ?: return@mapNotNull null, (o["at"] as? String)?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return@mapNotNull null,
            MoveKind.entries.find { it.key == o["do"] } ?: return@mapNotNull null, o["note"] as? String ?: return@mapNotNull null,
            o["name"] as? String ?: o["folder"] as? String, o["text"] as? String,
        )
    }

    fun file(all: List<MoveRequest>): String = (listOf(HEADER) + all.map(::line)).joinToString("\n") + "\n"
}

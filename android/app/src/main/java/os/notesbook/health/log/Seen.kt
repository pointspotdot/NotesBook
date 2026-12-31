// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate

/** What was watched, read, played, listened to, made or cooked, written as the notebook on the PC does (src/notebookMedia.ts). Both are tested on test/fixtures/seen.json. */
object Seen {
    /** In the order they're offered. */
    val KINDS = listOf("film", "series", "book", "game", "ttrpg", "liveplay", "liveplayHeard", "music", "podcast", "artist", "project", "recipe")
    /** A tabletop game watched, or listened to: the same note, in one of the day's lists or the other. */
    val PLAYS = listOf("liveplay", "liveplayHeard")
    /** An album is heard in a day, an artist is never finished, a project's end is said in its note, and a recipe is only cooked. */
    fun ends(kind: String) = kind !in listOf("music", "artist", "project", "recipe")
    fun rated(kind: String, finished: Boolean) = kind == "music" || ends(kind) && finished
    /** The day's list it goes in. */
    fun list(kind: String) = if (kind == "project") "making" else if (kind == "recipe") DayNote.COOKING else Shelf.list(kind)

    /** The properties that change in a title's note; none for an artist's. */
    fun states(text: String, kind: String, finished: Boolean, rating: Int, w: MediaWords, day: LocalDate): Map<String, String> {
        val word = DayNote.MEDIA.indexOf(list(kind))
        if (kind == "artist" || word !in 0..3) return emptyMap()
        // An actual play's properties are the same in every language.
        fun key(k: String) = if (kind in PLAYS) k else w.keys[k] ?: k
        fun get(k: String) = DayNote.property(text, key(k))?.trim().orEmpty()
        val (now, done) = w.shelves["now"].orEmpty() to w.shelves["done"].orEmpty()
        val over = finished || kind == "music"
        val stars = if (rating in 1..5 && over) mapOf(key("rating") to "$rating") else emptyMap()
        val status = get("status").lowercase()
        // Again, after finishing it: the day it was finished first stays.
        if (status in done) return stars
        val start = if (get("start").isEmpty()) mapOf(key("start") to "$day") else emptyMap()
        if (over) return done.getOrNull(word)?.let { mapOf(key("status") to it) }.orEmpty() + start + mapOf(key("end") to "$day") + stars
        return (if (status in now) emptyMap() else now.getOrNull(word)?.let { mapOf(key("status") to it) }.orEmpty()) + start
    }

    /** The template's own status and dates are for a title just wanted. */
    fun new(text: String, kind: String, finished: Boolean, rating: Int, w: MediaWords, day: LocalDate): String {
        val blank = DayNote.withProperties(text, listOf("status", "start").associate { (if (kind in PLAYS) it else w.keys[it] ?: it) to "" })
        return states(blank, kind, finished, rating, w, day).let { if (it.isEmpty()) text else DayNote.withProperties(text, it) }
    }
}

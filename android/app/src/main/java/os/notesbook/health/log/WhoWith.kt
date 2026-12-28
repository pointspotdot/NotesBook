// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate

/** Who a task or an event is with. [who]: the links as written, "[[Ana]]". [once]: only this time, for what repeats (then [who] can be empty). */
data class With(val who: List<String>, val once: Boolean = false)

/** One of the next events with someone: NotesBook.json has them (src/whoAhead.ts). */
data class AheadEvent(val date: LocalDate, val start: String?, val title: String, val who: List<String>)

/** What NotesBook.json says of who the events are with ("who"). [repeats]: today's events that repeat, by [WhoWith.eventKey]. */
data class EventsWho(val repeats: Set<String> = emptySet(), val ahead: List<AheadEvent> = emptyList()) {
    companion object {
        fun of(o: Any?): EventsWho = (o as? Map<*, *>)?.let { m ->
            EventsWho((m["repeats"] as? List<*>).orEmpty().filterIsInstance<String>().toSet(), (m["ahead"] as? List<*>).orEmpty().mapNotNull { e ->
                val x = e as? Map<*, *> ?: return@mapNotNull null
                val date = (x["date"] as? String)?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return@mapNotNull null
                AheadEvent(date, x["start"] as? String, x["title"] as? String ?: return@mapNotNull null, (x["who"] as? List<*>).orEmpty().filterIsInstance<String>())
            })
        } ?: EventsWho()
    }
}

/**
 * "@[[Ana]]" in the line of a task or an event, after its words: the same rules as the PC's (src/whoWith.ts). Both are
 * tested on test/fixtures/who-with.json.
 */
object WhoWith {
    private const val TOKEN = """@(?:\[\[[^\[\]%]+\]\]|1[×x](?![\p{L}\p{N}]))"""
    private const val AFTER = """📅\s?\d{4}-\d{2}-\d{2}|🔁|#gtask/[A-Za-z0-9_-]+|%%t\d+%%|~~|· \*(?:\\.|[^*\\])+\*|· \d[^·🔁@%*#]*"""
    private val PEOPLE = Regex("""[ \t]*$TOKEN(?=(?:\s|$TOKEN|$AFTER)*$)""")
    private val REST = Regex("""(?:\s|$AFTER)*$""")
    private val EVENT = Regex("""^(?:> ?)*- (?:▶ )?(~~|)(\*\*[^*]+\*\* · .*?)\1\s*$""")

    private fun key(link: String) = DayNote.key(link)

    /** The line without its people, and them. In the middle of its words, "@[[Ana]]" is only a part of them. */
    fun split(line: String): Pair<String, With?> {
        if ('@' !in line) return line to null
        val said = PEOPLE.findAll(line).map { it.value.trim().drop(1) }.toList()
        if (said.isEmpty()) return line to null
        val links = said.filter { it.startsWith("[[") }
        return PEOPLE.replace(line, "") to With(links.distinctBy(::key), links.size < said.size)
    }

    private fun written(w: With?) = w?.let { it.who.joinToString("") { l -> " @$l" } + if (it.once) " @1×" else "" }.orEmpty()

    /** The line with these people, after its words; as it was when they are the same. */
    fun lineWith(line: String, w: With?): String {
        val (text, now) = split(line)
        if (written(now) == written(w)) return line
        val words = text.removeSuffix("\r")
        val at = REST.find(words)!!.range.first
        return words.substring(0, at) + written(w) + words.substring(at) + text.substring(words.length)
    }

    fun plus(w: With?, link: String): With = if (w == null) With(listOf(link)) else if (w.who.any { key(it) == key(link) }) w else w.copy(who = w.who + link)
    fun minus(w: With?, link: String): With? = w?.copy(who = w.who.filter { key(it) != key(link) })?.takeIf { it.who.isNotEmpty() || it.once }
    /** Only for this time, or for every time. */
    fun once(w: With?, once: Boolean): With? = if (once) With(w?.who.orEmpty(), true) else w?.who?.takeIf { it.isNotEmpty() }?.let { With(it) }

    /** What an event's line is known by: without its people and its state. */
    fun eventKey(line: String): String? = EVENT.find(split(line).first)?.groupValues?.get(2)?.trim()

    /** "Ana, Rui"; null for no one. */
    fun names(who: List<String>?): String? = who?.takeIf { it.isNotEmpty() }?.joinToString(", ") { DayNote.name(it) }
}

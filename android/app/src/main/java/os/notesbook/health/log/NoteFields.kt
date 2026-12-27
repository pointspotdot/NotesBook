// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate

/** A field at the top of a note: a name and a value on one line. [options]: what it can say, for a [FieldKind.CHOICE]. */
data class NoteField(val name: String, val value: String, val kind: FieldKind, val options: List<String> = emptyList())
enum class FieldKind { TEXT, DAY, CHECK, CHOICE, STARS }

/**
 * The fields of a note's properties, as the notebook on the PC shows them (src/settings/static/page/notefields.js), changed
 * one line at a time. A comment in the note says what a field takes: %% status: to try, made · day: YYYY-MM-DD %%
 * Both are tested on test/fixtures/note-fields.json.
 */
object NoteFields {
    private val LINE = Regex("""^([\p{L}_][\p{L}\p{N}_ -]*):[ \t]*(.*?)[ \t]*$""")
    private val GOES_ON = Regex("""^(?:[ \t]+\S|- )""")
    private val DAY = Regex("""^\d{4}-\d{2}-\d{2}$""")
    private val YAML_SIGN = Regex("""^[\[{>|&*!#%@`"']""")
    private val COMMENT = Regex("""^%% (?!vault-sync)(.+?) %%$""", RegexOption.MULTILINE)
    private val SAYS = Regex("""^([^:]+): (.+)$""")
    private val ASIDE = Regex("""\s*\([^)]*\)""")
    private val LAST = Regex(""" (?:or|ou) """)
    private val PLAIN = Regex("""^[\p{L}\p{N}][^:#"]*$""")
    private val WORD = Regex("^(?:yes|no|on|off|null)$", RegexOption.IGNORE_CASE)
    private val ITSELF = Regex("""^(?:true|false|-?\d+(?:\.\d+)?)$""")
    /** The names a field for stars goes by, whatever the note says of it. */
    private val STARS = Regex("^(?:rating|stars|estrelas|avalia[cç][aã]o|classifica[cç][aã]o)$", RegexOption.IGNORE_CASE)
    private val KEY = Regex("""^([^\s:#-][^:]*):""")
    private val NAME = Regex("""^[\p{L}_][\p{L}\p{N}_ -]*$""")
    private val APART = setOf("tags", "aliases", "cssclass", "cssclasses")
    private val EVENT_ID = setOf("event_id", "evento_id")
    private val EVENT = setOf("calendar", "calendario")

    /** A value without its quotes; null for one that is more than a word or a sentence. */
    private fun bare(v: String): String? = when {
        v.length > 1 && v[0] == '"' && v.last() == '"' -> v.substring(1, v.length - 1).let { s ->
            if (Regex("""^(?:[^"\\]|\\["\\/])*$""").matches(s)) s.replace(Regex("""\\(.)"""), "$1") else null
        }
        v.length > 1 && v[0] == '\'' && v.last() == '\'' -> v.substring(1, v.length - 1).replace("''", "'")
        YAML_SIGN.containsMatchIn(v) || Regex("""\s#""").containsMatchIn(v) -> null
        else -> v
    }

    /** Where the properties are, between their two marks; null without them. */
    private fun inside(lines: List<String>): IntRange? {
        if (lines[0].removePrefix("\uFEFF") != "---") return null
        val close = (1 until lines.size).firstOrNull { lines[it] == "---" } ?: return null
        return 1 until close
    }

    /** What the note's comments say of each field, by its name in small letters. */
    private fun said(body: String): Map<String, Pair<FieldKind, List<String>>> {
        val about = mutableMapOf<String, Pair<FieldKind, List<String>>>()
        for (c in COMMENT.findAll(body)) for (piece in c.groupValues[1].split(" · ")) {
            val (names, says) = SAYS.find(piece.trim())?.destructured ?: continue
            // What is in brackets only explains, and some examples ("a, b…") aren't all there is to choose from.
            val what = ASIDE.replace(says, "").trim()
            val parts = what.split(Regex("[,;] "))
            val options = (if (parts.size > 1) parts.dropLast(1) + parts.last().split(LAST) else parts).map(String::trim).filter(String::isNotEmpty)
            val kind = when {
                Regex("^(?:YYYY|AAAA)-MM-DD$").matches(what) -> FieldKind.DAY to emptyList()
                Regex("^1 (?:to|a) 5$").matches(what) -> FieldKind.STARS to emptyList()
                options.size > 1 && '…' !in says && !Regex("(?:YYYY|AAAA)-MM").containsMatchIn(what) -> FieldKind.CHOICE to options
                else -> continue
            }
            for (name in names.split(", ")) about[name.trim().lowercase()] = kind
        }
        return about
    }

    /** What the words of the shelf say of a title's fields, whether or not its note has the comment. */
    private fun ofTitle(path: String, text: String, w: MediaWords): Map<String, Pair<FieldKind, List<String>>> {
        val play = Shelf.play(path, text, w)
        val kind = play?.kind ?: Shelf.title(path, text, w)?.kind
        fun key(k: String) = (if (play != null) k else w.keys[k] ?: k).lowercase()
        // In the order the shelf goes, and only the ones of its kind when it's known.
        val word = DayNote.MEDIA.indexOf(kind?.let(Shelf::list))
        fun of(shelf: String) = w.shelves[shelf].orEmpty().let { all -> if (word in all.indices && all.size > 1) listOf(all[word]) else all }
        val statuses = (of("want") + of("now") + of("done") + of("dropped")).distinct()
        val day = FieldKind.DAY to emptyList<String>()
        return mapOf(key("rating") to (FieldKind.STARS to emptyList<String>()), key("start") to day, key("end") to day) +
            if (statuses.size > 1) mapOf(key("status") to (FieldKind.CHOICE to statuses)) else emptyMap()
    }

    private fun body(text: String) = text.replace("\r\n", "\n").split("\n").let { lines -> lines.drop((inside(lines) ?: return@let text).last + 2).joinToString("\n") }

    /** What each field takes: as the [template] says, the note itself, and what is known of a title's. */
    private fun about(path: String, text: String, shelf: MediaWords?, template: String, types: List<String>) = said(body(template)) + said(body(text)) + shelf?.let { ofTitle(path, text, it) }.orEmpty() +
        if (types.isEmpty()) emptyMap() else mapOf("category" to (FieldKind.CHOICE to types))

    private fun pcs(names: List<String>, event: EventWords?) =
        if (names.any { it in EVENT_ID || it == event?.status }) EVENT_ID + EVENT + listOfNotNull(event?.date, event?.time, event?.place, event?.status) else emptySet()

    /**
     * [shelf]: the words of a title's note, for one on the shelf. [template]: the text its kind of note starts from. What the PC
     * writes itself of an [event] is left out. [types]: in a project, the kinds it can be.
     */
    fun of(path: String, text: String, shelf: MediaWords? = null, event: EventWords? = null, template: String = "", types: List<String> = emptyList()): List<NoteField> {
        val lines = text.replace("\r\n", "\n").split("\n")
        val at = inside(lines) ?: return emptyList()
        val about = about(path, text, shelf, template, types)
        val names = at.mapNotNull { LINE.find(lines[it])?.groupValues?.get(1) }
        val pcs = pcs(names, event)
        return at.mapNotNull { i ->
            val (name, raw) = LINE.find(lines[i])?.destructured ?: return@mapNotNull null
            // What goes on in the next lines, a list for one, isn't a simple field.
            if (GOES_ON.containsMatchIn(lines[i + 1]) || name.lowercase() in APART || name in pcs || names.count { it == name } > 1) return@mapNotNull null
            val value = bare(raw) ?: return@mapNotNull null
            val (kind, options) = about[name.lowercase()] ?: ((if (STARS.matches(name)) FieldKind.STARS else FieldKind.TEXT) to emptyList())
            when {
                kind == FieldKind.CHOICE -> NoteField(name, value, kind, (listOf(value).filter { it.isNotEmpty() && it !in options } + options).distinct())
                raw == "true" || raw == "false" -> NoteField(name, value, FieldKind.CHECK)
                kind == FieldKind.STARS && (value.isEmpty() || value.toIntOrNull() in 1..5) -> NoteField(name, value, kind)
                isDay(value) || kind == FieldKind.DAY && value.isEmpty() -> NoteField(name, value, FieldKind.DAY)
                else -> NoteField(name, value, FieldKind.TEXT)
            }
        }
    }

    /** The fields the note could have and hasn't: its [template]'s, and one for stars, called [rating]. Empty, as they would be added. */
    fun offers(path: String, text: String, shelf: MediaWords? = null, event: EventWords? = null, template: String = "", rating: String? = null, types: List<String> = emptyList()): List<NoteField> {
        val there = keys(text).toMutableSet()
        val about = about(path, text, shelf, template, types)
        val lines = text.replace("\r\n", "\n").split("\n")
        val pcs = pcs(inside(lines)?.mapNotNull { LINE.find(lines[it])?.groupValues?.get(1) }.orEmpty(), event)
        val dated = Regex("(?m)^([^:\n]+):.*\\{\\{date.*$", RegexOption.IGNORE_CASE)
        val days = dated.findAll(template).map { it.groupValues[1] }.toSet()
        val out = of(path, dated.replace(template, "$1: "), shelf, null, template, types).filter { it.name !in pcs && there.add(it.name.lowercase()) }.map {
            it.copy(value = "", kind = if (it.name in days && it.kind == FieldKind.TEXT) FieldKind.DAY else it.kind, options = about[it.name.lowercase()]?.second.orEmpty())
        }
        val more = rating != null && rating.lowercase() !in there && there.none { STARS.matches(it) || about[it]?.first == FieldKind.STARS }
        return if (more) out + NoteField(rating!!, "", FieldKind.STARS) else out
    }

    private fun keys(text: String) = text.replace("\r\n", "\n").split("\n").let { lines -> inside(lines)?.mapNotNull { KEY.find(lines[it])?.groupValues?.get(1)?.trim()?.lowercase() } }.orEmpty()

    /** Whether a field can have this name, as in the templates of the PC. */
    fun isName(name: String) = name.length <= 40 && NAME.matches(name)

    /** The note with one more field, last; refused when it has it already, or can't have one. */
    fun withNew(text: String, name: String, value: String): String {
        if (name.lowercase() in keys(text)) throw Refused(Refusal.FIELD_THERE)
        val next = DayNote.withProperties(text, mapOf(name to ""))
        if (next == text) throw Refused(Refusal.NO_PROPERTIES)
        return with(next, name, value)
    }

    private fun isDay(s: String) = DAY.matches(s) && runCatching { LocalDate.parse(s) }.isSuccess

    /** The note with one field's value changed, on its own line; refused when the field isn't there any more. */
    fun with(text: String, name: String, value: String): String {
        val lines = text.split("\n").toMutableList()
        val bare = lines.map { it.removeSuffix("\r") }
        val at = inside(bare)?.filter { LINE.find(bare[it])?.groupValues?.get(1) == name }?.singleOrNull()?.takeIf { !GOES_ON.containsMatchIn(bare[it + 1]) } ?: throw Refused(Refusal.NOTE_CHANGED)
        val v = value.replace(Regex("\\s+"), " ").trim()
        val written = if (v.isEmpty() || DAY.matches(v) || ITSELF.matches(v) || PLAIN.matches(v) && !WORD.matches(v)) v else Captures.quote(v)
        lines[at] = "$name: $written" + if (lines[at].endsWith("\r")) "\r" else ""
        return lines.joinToString("\n")
    }
}

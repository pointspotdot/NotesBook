// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.text.Normalizer
import java.time.LocalDate
import kotlin.math.abs
import kotlin.math.roundToLong

// The day's note, as the Today screen reads it and writes in it: the very note Obsidian opens. Each change is one
// property's lines, one task's box or one line more; everything else stays as it was, letter by letter. The rules are
// the PC's (src/notebookDay.ts, dailyMedia.ts, notebookPeople.ts, notebookTasks.ts), and both are tested on
// test/fixtures/phone-day.json.

/** Why a change can't be made in this note, for the screen to say. */
enum class Refusal { LINE_SAYS_MORE, NOT_A_BIRTHDAY, NOT_BY_HAND, MOVING, NOT_A_NUMBER, NO_PROPERTIES, TASK_CHANGED, TASK_REPEATS, NO_MARKERS, TASK_SIGNS, EMPTY, NOTE_CHANGED, HALF_SECTION, OLD_TASK, KEPT_NAME, NOT_A_YEAR, NO_PROJECT, TWO_PROJECTS, NO_SYSTEM, TWO_PLAYS, NO_ENDING, IS_A_NOTE, NOT_LINKED, FIELD_THERE, BAD_DAYS, PHONE_DAYS, BAD_HOUR, HOUR_ALONE, LOGGED, NO_LOG, ISSUE_SIGNS, NO_RECIPE, TWO_RECIPES, HABITS_OWN }

class Refused(val why: Refusal) : Exception(why.name)

data class Event(val time: String, val title: String, val calendar: String, val over: Boolean, /** What its line is known by ([WhoWith.eventKey]). */ val key: String = "", val with: With? = null)

/** `due`: as the note writes it, for one that is overdue. */
data class DayTask(val id: String, val title: String, val list: String, val due: String?, val checked: Boolean, /** Its own page, for a Linear issue. */ val url: String? = null, val with: With? = null)

data class Agenda(val events: List<Event>, val tasks: List<DayTask>)

/** What's under one of the day's headings, in plain lines. */
data class Part(val title: String, val lines: List<String>, /** The lines with a box to tick, by their place in [lines]. */ val boxes: Map<Int, Box> = emptyMap(), /** The images and files, each with a line of its own that says nothing. */ val files: Map<Int, InNote> = emptyMap(),
    /** The bold, the links and the rest of each line, by its place in [lines]; the title's at [TITLE]. */ val marks: Map<Int, List<Mark>> = emptyMap(),
    /** The tables, each with a line of its own that says nothing. */ val tables: Map<Int, Grid> = emptyMap(),
    /** How high its heading is, 1 the highest; 0 when it has none or nobody asked. */ val level: Int = 0) {
    /** A line to show, or the title. */
    fun said(at: Int) = Said(if (at == TITLE) title else lines[at], marks[at].orEmpty())

    companion object {
        const val TITLE = -1
    }
}

/** A box in a note: the line it's in, what that line says, and whether it's ticked. */
data class Box(val line: Int, val raw: String, val checked: Boolean)

object DayNote {
    const val COOKING = "cooking"
    /** The day's media lists, by what was done, the projects worked on and what was cooked. */
    val MEDIA = listOf("reading", "watching", "playing", "listening", "making", COOKING)
    /** A habit called `cooking` has a tick or a number there: it isn't something cooked (src/cooking.ts). */
    private val HABITS_OWN = Regex("^(?:true|false|\\d+(?:[.,]\\d+)?)$", RegexOption.IGNORE_CASE)
    private val WHO = Regex("^(who with|com quem)$", RegexOption.IGNORE_CASE)

    private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)
    private fun eol(text: String) = if ("\r\n" in text) "\r\n" else "\n"

    // --- Properties ---------------------------------------------------------------------------------------------

    /** A property and its lines (a list's items included): where they start and end, line ending included. */
    private class Entry(val key: String, val value: String, val start: Int, var end: Int, val firstEnd: Int)
    private class Front(val list: List<Entry>, val close: Int)

    private val OPEN = Regex("^---\r?\n")
    private val PROPERTY = Regex("""^([^\s:#][^:]*):(.*)$""")

    /** Null when the note has no (closed) properties. */
    private fun front(text: String): Front? {
        val open = OPEN.find(text) ?: return null
        val list = mutableListOf<Entry>()
        var pos = open.range.last + 1
        while (pos < text.length) {
            val nl = text.indexOf('\n', pos)
            val next = if (nl < 0) text.length else nl + 1
            val line = text.substring(pos, if (nl < 0) text.length else nl).removeSuffix("\r")
            if (line == "---") return Front(list, pos)
            val m = PROPERTY.find(line)
            if (m != null) list += Entry(m.groupValues[1], m.groupValues[2].trim(), pos, next, pos + line.length)
            else if (list.isNotEmpty() && line.isNotEmpty() && line[0].isWhitespace()) list.last().end = next
            pos = next
        }
        return null
    }

    private fun unquoted(s: String): String {
        val t = s.trim()
        return if (t.length >= 2 && (t[0] == '"' || t[0] == '\'') && t.last() == t[0]) t.substring(1, t.length - 1) else t
    }

    /** A property's value without its quotes; null when the note doesn't have it. */
    fun property(text: String, key: String): String? = front(text)?.list?.find { it.key == key }?.let { unquoted(it.value) }

    /** The note with these properties set, each on its own line; the ones it doesn't have go at the end. */
    private fun set(text: String, values: Map<String, String>): String {
        val front = front(text) ?: throw Refused(Refusal.NO_PROPERTIES)
        val there = front.list.map { it.key }.toSet()
        var out = text.substring(0, front.close) +
            values.filterKeys { it !in there }.map { (k, v) -> "$k: $v${eol(text)}" }.joinToString("") + text.substring(front.close)
        for (e in front.list.asReversed()) {
            val value = values[e.key] ?: continue
            if (e.value != value) out = out.substring(0, e.start) + "${e.key}: $value" + out.substring(e.firstEnd)
        }
        return out
    }

    /** Like it, for a note that may have no properties yet: then they go at its top. */
    fun withProperties(text: String, values: Map<String, String>): String =
        if (front(text) != null) set(text, values)
        // Properties that are never closed are left alone.
        else if (Regex("^---\r?\n").containsMatchIn(text)) text
        else values.entries.joinToString("", "---\n", "---\n") { (k, v) -> "$k: $v\n" } + text

    /** A list property's items: a block list, an inline one, or a single value. */
    fun list(text: String, key: String): List<String> {
        val front = front(text) ?: return emptyList()
        val e = front.list.find { it.key == key } ?: return emptyList()
        if (e.value.startsWith("[") && e.value.endsWith("]") && !e.value.startsWith("[[")) return inline(e.value.substring(1, e.value.length - 1))
        if (e.value.isNotEmpty()) return listOf(unquoted(e.value).trim()).filter { it.isNotEmpty() }
        val item = Regex("""^\s*-\s*(.*)$""")
        return text.substring(e.start, e.end).lines().drop(1).map { item.find(it) }.takeWhile { it != null }
            .map { unquoted(it!!.groupValues[1]).trim() }.filter { it.isNotEmpty() }
    }

    /** What one of the day's [MEDIA] lists has. */
    fun items(text: String, list: String): List<String> = list(text, list).filterNot { list == COOKING && HABITS_OWN.matches(it.trim()) }

    /** "a, "b, c", [[d]]": split on the commas outside quotes and links. */
    private fun inline(s: String): List<String> {
        val items = mutableListOf(StringBuilder())
        var depth = 0
        var quote: Char? = null
        for (c in s) {
            when {
                quote != null -> if (c == quote) quote = null
                c == '"' || c == '\'' -> quote = c
                c == '[' -> depth++
                c == ']' -> depth--
                c == ',' && depth == 0 -> { items += StringBuilder(); continue }
            }
            items.last().append(c)
        }
        return items.map { unquoted(it.toString()).trim() }.filter { it.isNotEmpty() }
    }

    private val TARGET = Regex("""^\[\[([^\]|#^]+)""")
    private fun target(item: String) = TARGET.find(item.trim())?.groupValues?.get(1)?.trim()

    /** A link's or a name's words, as they're shown: [[Folder/Ana|Ana]] is Ana. */
    fun name(item: String): String = target(item)?.replace('\\', '/')?.substringAfterLast('/')?.replace(Regex("\\.md$", RegexOption.IGNORE_CASE), "") ?: item

    /** The note an item opens, as its link says it: [[Folder/Ana|Ana]] is Folder/Ana. */
    fun link(item: String): String = target(item)?.replace('\\', '/') ?: item
    /** A note a link opens or a path says, to compare them: with its folders, when it has them. */
    fun pathKey(item: String): String = nfc(link(item).trim().replace(Regex("\\.md$", RegexOption.IGNORE_CASE), "")).lowercase()
    fun key(item: String): String = nfc(name(item).trim().replace('\\', '/').substringAfterLast('/')).lowercase()

    /** A title as a note's name, as the PC names it (safeName in src/capture.ts): without the signs a file or a link can't have. */
    fun noteName(title: String): String {
        var s = title.replace(Regex("[\\u0000-\\u001f\\u007f]"), " ").replace(Regex("""[\\/:*?"<>|#^\[\]]"""), " ").replace(Regex("\\s+"), " ").trim()
        if (s.length > 80) s = s.take(80).let { cut -> cut.replace(Regex("\\s+\\S*$"), "").ifEmpty { cut } }
        return s.replace(Regex("[\\s.]+$"), "").replace(Regex("^\\.+"), "")
    }

    /** The note with one more item in a list, unless it's there. */
    fun withItem(text: String, list: String, item: String): String {
        val front = front(text) ?: throw Refused(Refusal.NO_PROPERTIES)
        val items = list(text, list)
        if (items.any { key(it) == key(item) }) return text
        val nl = eol(text)
        val lines = "$list:$nl" + (items + item).joinToString("") { "  - ${Captures.quote(it)}$nl" }
        val at = front.list.find { it.key == list }
        return text.substring(0, at?.start ?: front.close) + lines + text.substring(at?.end ?: front.close)
    }

    // --- Habits ---------------------------------------------------------------------------------------------------

    private val NUMBER = Regex("""^-?\d+(\.\d+)?$""")
    fun number(raw: String): Double? = raw.trim().replace(',', '.').takeIf { NUMBER.matches(it) }?.toDouble()

    /** Whole numbers as they are; others with at most 2 decimals. */
    fun written(n: Double): String {
        val r = (n * 100).roundToLong()
        return if (r % 100 == 0L) (r / 100).toString()
        else (if (r < 0) "-" else "") + "${abs(r) / 100}." + "%02d".format(abs(r) % 100).trimEnd('0')
    }

    /** Whether what the day's lists say ticks a habit, whatever was typed: a book read, for one that follows books. */
    fun listed(text: String, h: DayHabit) = h.lists.any { list(text, it).isNotEmpty() } || h.tasks.any { taskTicked(text, it) == true }

    private val TICKED = Regex("""^(?:> ?)*- \[([ xX])] (.+?)\s*%%t\d+%%\s*$""")
    private fun titleKey(s: String) = plainText(nfc(s)).replace(Regex("\\s+"), " ").trim().lowercase()

    /** Whether the day has the task ticked, as src/habitTasks.ts finds it; null when it isn't in the day. In two lists, one tick is enough. */
    fun taskTicked(text: String, title: String): Boolean? {
        val asked = titleKey(title).ifEmpty { return null }
        return text.split(Regex("\r?\n")).mapNotNull { TICKED.find(WhoWith.split(it).first)?.destructured }
            .filter { (_, said) -> titleKey(said).let { it == asked || it.startsWith("$asked · ") } }.takeIf { it.isNotEmpty() }?.any { (box) -> box != " " }
    }

    /** The day's value of a habit, counting what was typed by hand and what its lists say, which the PC only joins at its next refresh. */
    fun value(text: String, h: DayHabit): String {
        if (listed(text, h)) return "true"
        val final = property(text, h.property).orEmpty().trim()
        val typed = h.input?.takeIf { it != h.property }?.let { property(text, it) }.orEmpty().trim()
        if (typed.isEmpty() || (h.combine == "sum" && final.isNotEmpty())) return final
        return when (h.type) {
            "checkbox" -> (final == "true" || typed == "true").toString()
            "number" -> {
                val a = number(final)
                val b = number(typed) ?: return final
                written(if (a == null || h.combine != "highest") a ?: b else maxOf(a, b))
            }
            else -> final.ifEmpty { typed }
        }
    }

    fun typed(text: String, h: DayHabit): String = h.input?.let { property(text, it) }.orEmpty().trim()

    fun done(h: DayHabit, value: String, target: Double?): Boolean {
        if (h.whenDone == "unticked") return value != "true"
        val n = if (h.type == "number") number(value) else null
        return when (h.whenDone) {
            "ticked" -> value == "true"
            "atLeast" -> n != null && target != null && n >= target
            "atMost" -> n != null && target != null && n <= target
            "equals" -> n != null && target != null && n == target
            else -> if (h.type == "number") n != null && n != 0.0 else value.isNotEmpty() && value != "false"
        }
    }

    private val PLAIN = Regex("""^\p{L}[\p{L}\p{N} .,()!?-]*$""")
    private val WORD = Regex("^(true|false|null|yes|no|on|off)$", RegexOption.IGNORE_CASE)
    internal fun yaml(s: String) = when {
        PLAIN.matches(s) && !WORD.matches(s) -> s
        s.any { it == '"' || it == '\\' } -> "'${s.replace('\'', '’')}'"
        else -> "\"$s\""
    }

    /** The note with a habit ticked, or its value typed; an empty value clears it. */
    fun withHabit(text: String, h: DayHabit, given: String): String {
        val key = h.input ?: throw Refused(Refusal.NOT_BY_HAND)
        var said = given.replace(Regex("\\s+"), " ").trim()
        if (h.type == "text") said = h.choices.find { key(it) == key(said) } ?: said
        val value = when {
            said.isEmpty() -> ""
            h.type == "number" -> written(number(said)?.takeIf { it >= 0 } ?: throw Refused(Refusal.NOT_A_NUMBER))
            h.type == "checkbox" -> said.takeIf { it == "true" || it == "false" } ?: throw Refused(Refusal.NOT_A_NUMBER)
            else -> yaml(said)
        }
        if (property(text, key).orEmpty().trim() == (if (h.type == "text") said else value)) return text
        val values = linkedMapOf(key to value)
        if (key != h.property && h.combine != "sum") {
            // The final value is the PC's. When it would hide what was typed, it's emptied, and the PC works it out again.
            val final = property(text, h.property).orEmpty().trim()
            val hides = when {
                final.isEmpty() || (h.type == "number" && number(final) == null) || (h.type == "checkbox" && final != "true" && final != "false") -> false
                value.isEmpty() -> true
                h.type == "checkbox" -> final == "true" && value == "false"
                h.type == "number" -> if (h.combine == "highest") number(final)!! > number(value)!! else number(final) != number(value)
                else -> final != said
            }
            if (hides) values[h.property] = ""
        }
        return set(text, values)
    }

    /** Whether the day is a rest day for every habit, as the PC reads it (REST_PROPERTY, in src/habitStats.ts). */
    fun dayOff(text: String) = property(text, "rest")?.trim()?.lowercase() in listOf("true", "yes")

    fun withDayOff(text: String, on: Boolean) = if (dayOff(text) == on) text else withProperties(text, mapOf("rest" to on.toString())).also { if (dayOff(it) != on) throw Refused(Refusal.NO_PROPERTIES) }

    // --- The agenda and the tasks ------------------------------------------------------------------------------------

    private class Section(val start: Int, val end: Int, val eol: String)

    /** What's between the PC's markers: only with one of each, the end's at the start of a later line. */
    private fun section(text: String, name: String): Section? {
        val open = "%% vault-sync:start $name %%"
        val close = "%% vault-sync:end $name %%"
        val s = text.indexOf(open)
        val e = text.indexOf(close)
        if (s < 0 || e < 0 || text.indexOf(open, s + 1) >= 0 || text.indexOf(close, e + 1) >= 0) return null
        val after = s + open.length
        val nl = if (text.startsWith("\r\n", after)) "\r\n" else if (text.startsWith("\n", after)) "\n" else return null
        val from = after + nl.length
        if (e < from || (e > from && text[e - 1] != '\n')) return null
        return Section(from, e, nl)
    }

    /** The parts of a list's note that the PC keeps: its own tasks, and the ones written in other notes. */
    const val LIST = "tarefas"
    const val OTHERS = "outras"

    fun sectionLines(text: String, name: String): List<String>? = section(text, name)?.let { s -> text.substring(s.start, s.end).removeSuffix(s.eol).split(s.eol) }

    /** The text with the first line of a section that [to] gives another for; null when it gives none. */
    fun withLine(text: String, name: String, to: (String) -> String?): String? {
        val s = section(text, name) ?: return null
        var pos = s.start
        while (pos < s.end) {
            val nl = text.indexOf('\n', pos).let { if (it < 0 || it >= s.end) s.end else it }
            val line = text.substring(pos, nl).removeSuffix("\r")
            to(line)?.let { return text.substring(0, pos) + it + text.substring(pos + line.length) }
            pos = nl + 1
        }
        return null
    }

    private val QUOTE = Regex("^(?:> ?)*")
    private val ESCAPED = Regex("""\\([\\`*_\[\]<>#~=^$|])""")
    private const val ITALIC = """\*((?:\\.|[^*\\])+)\*"""
    private val EVENT = Regex("""^- (?:▶ )?(?:~~)?\*\*([^*]+)\*\* · (.*) · $ITALIC(?:~~)?$""")
    private val TASK = Regex("""^- \[([ xX])\] (.*) · $ITALIC(?: · ([^·🔁]+?))?( 🔁)? %%(t\d+)%%\s*(?:@[^%]*)?$""")
    private val LINK = Regex("""^\[\[([^|\]]+)\|(.*)\]\]$""")
    private val TIMES = Regex("""^(?:.+?–)?(\d\d:\d\d)$""")
    /** A title that begins with a link to its page, as the PC writes a Linear issue (LINKED, in src/agenda.ts). */
    private val LINKED = Regex("""^\[((?:\\.|[^\]\\])+)]\((https://linear\.app/[A-Za-z0-9\-._~/]+)\) """)
    private fun titleText(s: String) = plainText(LINKED.replace(s) { "${it.groupValues[1]} " })
    private fun plainText(s: String) = ESCAPED.replace(s) { it.groupValues[1] }

    /** The events and tasks the PC last wrote in the day; null when it hasn't yet. `clock`: HH:MM. */
    fun agenda(text: String, clock: String): Agenda? {
        val s = section(text, "agenda") ?: return null
        val lines = text.substring(s.start, s.end).lines()
        if (lines.none { it.startsWith("> [!calendar") }) return null
        val events = mutableListOf<Event>()
        val tasks = mutableListOf<DayTask>()
        for (raw in lines) {
            val (line, with) = WhoWith.split(QUOTE.replaceFirst(raw, ""))
            val t = TASK.find(line)
            if (t != null) {
                val (box, title, list, due, _, id) = t.destructured
                tasks += DayTask(id, titleText(title), plainText(list), due.ifEmpty { null }, box != " ", LINKED.find(title)?.groupValues?.get(2), with)
                continue
            }
            val e = EVENT.find(line) ?: continue
            val (time, title, calendar) = e.destructured
            val end = if ('–' in time) TIMES.find(time)?.groupValues?.get(1) else null
            events += Event(time, LINK.find(title)?.groupValues?.get(2) ?: plainText(title), plainText(calendar), end != null && end != "00:00" && end <= clock, WhoWith.eventKey(raw).orEmpty(), with)
        }
        return Agenda(events, tasks)
    }

    /** The note with a task ticked or not: the line with its number and its title, and only its box. */
    fun withTask(text: String, id: String, title: String, checked: Boolean) = marked(text, id, title, if (checked) 'x' else ' ')

    /** The note with a task marked for the PC to delete it in Google, `- [-]`. */
    fun withoutTask(text: String, id: String, title: String) = marked(text, id, title, '-')

    private fun marked(text: String, id: String, title: String, mark: Char): String {
        val s = section(text, "agenda") ?: throw Refused(Refusal.TASK_CHANGED)
        var pos = s.start
        while (pos < s.end) {
            val nl = text.indexOf('\n', pos).let { if (it < 0 || it >= s.end) s.end else it }
            val raw = text.substring(pos, nl).removeSuffix("\r")
            val line = QUOTE.replaceFirst(raw, "")
            val m = TASK.find(WhoWith.split(line).first)
            if (m != null && m.groupValues[6] == id && titleText(m.groupValues[2]).trim() == title.trim()) {
                if (mark == '-' && m.groupValues[5].isNotEmpty()) throw Refused(Refusal.TASK_REPEATS)
                val box = pos + (raw.length - line.length) + "- [".length
                return text.substring(0, box) + mark + text.substring(box + 1)
            }
            pos = nl + 1
        }
        throw Refused(Refusal.TASK_CHANGED)
    }

    /** The note with other people on an event's line, by its key, or on a task's, by its number. */
    fun withWho(text: String, at: String, to: With?): String = withLine(text, "agenda") { raw ->
        val task = TASK.find(QUOTE.replaceFirst(WhoWith.split(raw).first, ""))
        if ((task?.groupValues?.get(6) ?: WhoWith.eventKey(raw)) == at) WhoWith.lineWith(raw, to) else null
    } ?: throw Refused(Refusal.TASK_CHANGED)

    /** Who the day's events are with, and isn't said to have been there. */
    fun planned(text: String, events: List<Event>): List<String> =
        with(text).map(::key).toSet().let { there -> events.flatMap { it.with?.who.orEmpty() }.distinctBy(::key).filter { key(it) !in there } }

    /** A task's words on one line; [had] is what it said before, whose own signs may stay. */
    fun taskWords(title: String, had: String = ""): String {
        val words = title.replace(Regex("\\s+"), " ").replace(Regex("%+"), "%").trim()
        if (words.isEmpty()) throw Refused(Refusal.EMPTY)
        // These mean something to the sync of the tasks: they wouldn't stay in the title.
        if (listOf("📅", "⏳", "🛫", "✅", "➕", "🔁", "#gtask").any { it in words && it !in had }) throw Refused(Refusal.TASK_SIGNS)
        return words
    }

    /** A task list's note with one more task at the end. */
    fun withNewTask(text: String, title: String, due: LocalDate? = null): String {
        val s = section(text, LIST) ?: throw Refused(Refusal.NO_MARKERS)
        val words = taskWords(title)
        return text.substring(0, s.end) + "- [ ] $words${due?.let { " 📅 $it" }.orEmpty()}${s.eol}" + text.substring(s.end)
    }

    // --- Who was there, and what was written ---------------------------------------------------------------------------

    private val ASIDE = Regex("%%[\\s\\S]*?%%")
    private val HEADING = Regex("""^(#{1,6})\s+(.*?)\s*#*\s*$""")
    private val LABEL = Regex("""^[\d\s._-]*[^\p{L}\p{N}]*""")
    private val BULLET = Regex("""^\s*(?:[-*+]|\d+[.)])\s+""")

    /** The lines under the heading `is`, up to the next one as high: where they start and end in `lines`. */
    private fun under(text: String, lines: List<String>, `is`: Regex): IntRange? {
        val seen = ASIDE.replace(text) { m -> m.value.replace(Regex("[^\r\n]"), " ") }.split(Regex("\r?\n"))
        val at = seen.indexOfFirst { l -> HEADING.find(l)?.let { `is`.matches(LABEL.replaceFirst(it.groupValues[2], "").trim()) } == true }
        if (at < 0) return null
        val high = HEADING.find(seen[at])!!.groupValues[1].length
        val end = (at + 1 until seen.size).firstOrNull { (HEADING.find(seen[it])?.groupValues?.get(1)?.length ?: 9) <= high } ?: lines.size
        return at + 1 until end
    }

    /** The lines under a heading, with nothing of what's set aside in %%. */
    fun linesUnder(text: String, `is`: Regex): List<String> {
        val lines = ASIDE.replace(text) { m -> m.value.replace(Regex("[^\r\n]"), " ") }.split(Regex("\r?\n"))
        return under(text, lines, `is`)?.map { lines[it] }.orEmpty()
    }

    /** Everyone the day says was there: the list's, and the ones under "Who with". */
    fun with(text: String): List<String> {
        val blank = ASIDE.replace(text) { m -> m.value.replace(Regex("[^\r\n]"), " ") }
        val lines = blank.split(Regex("\r?\n"))
        val part = under(text, lines, WHO)?.map { lines[it] }.orEmpty().flatMap { l ->
            val words = BULLET.replaceFirst(l, "").trim()
            val links = Regex("""\[\[[^\]]+\]\]""").findAll(words).map { it.value }.toList()
            links.ifEmpty { if (words.startsWith("#")) emptyList() else words.split(",").map { plain(it) }.filter { it.isNotEmpty() } }
        }
        return (list(text, "with") + part).map(::name).distinctBy(::key)
    }

    /** The day with someone more, once: under "Who with" when the note has it, otherwise in its `with` list. */
    fun withSomeone(text: String, item: String): String {
        if (with(text).any { key(it) == key(item) }) return text
        val lines = text.split(Regex("\r?\n")).toMutableList()
        val part = under(text, lines, WHO) ?: return withItem(text, "with", item)
        var to = part.last + 1
        while (to > part.first && lines[to - 1].isBlank()) to--
        val last = to == part.last + 1 && to < lines.size
        lines.addAll(to, if (last) listOf("- $item", "") else listOf("- $item"))
        return lines.joinToString(eol(text))
    }

    /** The day without someone; a line that says more than the name is left for its writer to change. */
    fun withoutSomeone(text: String, name: String): String {
        val key = key(name)
        var next = text
        val at = front(text)?.list?.find { it.key == "with" }
        val items = list(text, "with")
        if (at != null && items.any { key(it) == key }) {
            val nl = eol(text)
            val left = items.filter { key(it) != key }
            next = text.substring(0, at.start) + (if (left.isEmpty()) "with: []$nl" else "with:$nl" + left.joinToString("") { "  - ${Captures.quote(it)}$nl" }) + text.substring(at.end)
        }
        val lines = next.split(Regex("\r?\n")).toMutableList()
        under(next, lines, WHO)?.firstOrNull { key(ONE.replaceFirst(lines[it], "").trim()) == key }?.let {
            lines.removeAt(it)
            next = lines.joinToString(eol(text))
        }
        if (with(next).any { key(it) == key }) throw Refused(Refusal.LINE_SAYS_MORE)
        return next
    }
    private val ONE = Regex("""^\s*[-*+]\s+""")

    /** The notes a text habit's value links to, as the links say them: [[Runes/Isa|Isa]] is Runes/Isa. */
    fun links(text: String, h: DayHabit): List<String> =
        if (h.type != "text") emptyList()
        else Regex("\\[\\[([^\\]|#^\n]+)[^\\]\n]*\\]\\]").findAll(value(text, h)).map { it.groupValues[1].trim().replace('\\', '/') }.toList()

    /** A line's words, without the signs of its links and its bold. */
    fun plain(line: String): String = line
        .replace(Regex("""!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]"""), "$1")
        .replace(Regex("""!?\[([^\]]*)\]\([^)]*\)"""), "$1")
        .replace(Regex("""\*\*|==|~~|`"""), "")
        .replace(Regex("""(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s.,;:!?)])"""), "$1$3")
        .trim()

    /** What a person wrote in the day, by its headings: not the properties, the PC's sections, code or comments. */
    fun parts(text: String): List<Part> = mutableListOf<String>().let { kept ->
        read(words(text.replace("\r\n", "\n").replace(Regex("^%% vault-sync:start (.+?) %%[\\s\\S]*?^%% vault-sync:end \\1 %%[ \t]*$", RegexOption.MULTILINE), ""), kept), kept)
    }

    /** The parts with the signs of [Rich] read. */
    private fun read(parts: List<Part>, kept: List<String>): List<Part> = parts.map { p ->
        val title = Rich.read(p.title, kept)
        val lines = p.lines.map { Rich.read(it, kept) }
        p.copy(title = title.text, lines = lines.map { it.text }, marks = (lines.withIndex().associate { (i, l) -> i to l.marks } + (Part.TITLE to title.marks)).filterValues { it.isNotEmpty() })
    }

    /** What a person wrote in the day, to show as they wrote it: with its empty lines, its lists' steps and its boxes. */
    fun written(text: String): List<Part> = Triple(mutableListOf<InNote>(), mutableListOf<String>(), mutableListOf<Grid>()).let { (found, kept, tables) -> Tables.at(read(Attached.at(words(
        Attached.mark(Tables.mark(text.replace("\r\n", "\n"), tables), found).replace(Regex("^%% vault-sync:start (.+?) %%[\\s\\S]*?^%% vault-sync:end \\1 %%[ \t]*\n?", RegexOption.MULTILINE), "")
            .replace(Regex("^(\\s*)[-*+]\\s+\\[([^\\]])\\]\\s+", RegexOption.MULTILINE)) { m -> m.groupValues[1] + if (m.groupValues[2] == " ") "☐ " else "☑ " },
        kept, breaks = true,
    ), found), kept), tables) }

    /** Any note's words, to read, by its headings: the PC's sections too, and which tasks are done. */
    fun page(text: String): List<Part> {
        val source = text.replace("\r\n", "\n").split("\n")
        // Each box carries the number of its line through all that's taken out below.
        val marked = source.mapIndexed { i, l -> TO_TICK.replace(l) { m -> "${m.value}$MARK$i$MARK" } }.joinToString("\n")
        val found = mutableListOf<InNote>()
        val kept = mutableListOf<String>()
        val tables = mutableListOf<Grid>()
        return Tables.at(read(Attached.at(pageWords(Attached.mark(Tables.mark(marked, tables), found), kept), found).map { p ->
            val boxes = p.lines.mapIndexedNotNull { i, l ->
                MARKED.find(l)?.groupValues?.get(1)?.toInt()?.let { at -> i to Box(at, source[at], l.startsWith("☑")) }
            }.toMap()
            Part(p.title, p.lines.map { it.replace(MARKED, "") }, boxes, p.files, level = p.level)
        }, kept), tables)
    }

    private const val MARK = '\uE000'
    private val MARKED = Regex("$MARK(\\d+)$MARK")
    private val TO_TICK = Regex("""^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+""")

    private fun pageWords(text: String, kept: MutableList<String>): List<Part> = words(text
        .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), " · ")
        .replace(Regex("</?(?!https?:)[a-zA-Z][^<>\n]*>"), "")
        // Rows that make no table: the cells in a line, without the line under the headings.
        .replace(Regex("^(>\\s?)?\\|?[ \t]*:?-+:?[ \t]*(\\|[ \t]*:?-+:?[ \t]*)+\\|?[ \t]*$", RegexOption.MULTILINE), "")
        .replace(Regex("^(>\\s?)?\\|(.*)\\|[ \t]*$", RegexOption.MULTILINE)) { m ->
            m.groupValues[1] + m.groupValues[2].split(Regex("(?<!\\\\)\\|")).map { it.trim().trim('·', ' ') }.filter(String::isNotEmpty).joinToString("  |  ")
        }
        .replace(Regex("^(\\s*(?:>\\s*)*)(?:[-*+]|\\d+[.)])\\s+\\[([^\\]])\\]\\s+", RegexOption.MULTILINE)) { m -> m.groupValues[1] + if (m.groupValues[2] == " ") "☐ " else "☑ " }, kept, levels = true)

    /** A note's properties with something in them, as they're written: the name and the words of its value. */
    fun facts(text: String): List<Pair<String, String>> = saidFacts(text).map { (name, value) -> name to value.text }

    /** The same, with their links. */
    fun saidFacts(text: String): List<Pair<String, Said>> {
        val kept = mutableListOf<String>()
        val lines = text.replace("\r\n", "\n").split("\n")
        val close = if (lines[0] == "---") lines.drop(1).indexOf("---") else -1
        if (close < 0) return emptyList()
        val out = mutableListOf<Pair<String, MutableList<String>>>()
        for (l in lines.subList(1, close + 1)) {
            val key = Regex("^([^\\s:#-][^:]*):(.*)$").find(l)
            if (key != null) out += key.groupValues[1] to mutableListOf(key.groupValues[2])
            else Regex("^\\s*-\\s+(.*)$").find(l)?.let { out.lastOrNull()?.second?.add(it.groupValues[1]) }
        }
        fun words(s: String) = Rich.sign(s.trim().removeSurrounding("\"").removeSurrounding("'"), kept)
        return out.filter { it.first.lowercase() !in listOf("cssclasses", "cssclass", "tags", "aliases") }.map { (k, all) ->
            val first = all[0].trim()
            val inline = if (first.startsWith("[") && !first.startsWith("[[") && first.endsWith("]")) first.drop(1).dropLast(1).split(",") else listOf(first)
            k to (inline + all.drop(1)).map(::words).filter(String::isNotEmpty).joinToString(", ").let { Rich.read(it, kept) }
        }.filter { it.second.text.isNotEmpty() }
    }

    /**
     * The lines keep the signs of [Rich], for [read]. [levels]: says how high each heading is, and keeps one that has only
     * lower ones under it.
     */
    private fun words(text: String, kept: MutableList<String>, breaks: Boolean = false, levels: Boolean = false): List<Part> {
        val own = text
            .replace(Regex("^---\n[\\s\\S]*?\n---[ \t]*(?:\n|$)"), "")
            .replace(Regex("^(```|~~~)[\\s\\S]*?^\\1[ \t]*$", RegexOption.MULTILINE), "")
            .replace(ASIDE, "")
        val out = mutableListOf<Pair<String, MutableList<String>>>("" to mutableListOf())
        val high = mutableListOf(0)
        for (line in own.split("\n")) {
            val h = Regex("""^(#{1,6})\s+(.*)$""").find(line)
            if (h != null) { out += Rich.sign(h.groupValues[2], kept) to mutableListOf(); high += h.groupValues[1].length; continue }
            val words = Rich.sign(line
                .replace(Regex("""!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)"""), "")
                .replace(Regex("""^>\s?(?:\[![^\]]*\][+-]?\s*)?"""), "")
                .replace(Regex("""^\s*[-*+]\s+(?:\[.\]\s+)?"""), "• "), kept)
            if (words.isNotEmpty() && words != "•") {
                val step = if (breaks && Regex("""^[ \t]+(?:[-*+]|☐|☑)\s""").containsMatchIn(line)) line.takeWhile { it == ' ' || it == '\t' }.sumOf { c -> if (c == '\t') 4 else 1.toInt() }.let { (it + 2) / 4 }.coerceIn(1, 4) else 0
                out.last().second += "    ".repeat(step) + words
            // Two empty lines at most: a section of the PC's leaves its own.
            } else if (breaks && line.isBlank() && out.last().second.takeLast(2).let { l -> l.isNotEmpty() && (l.size < 2 || l.any(String::isNotEmpty)) }) out.last().second += ""
        }
        if (breaks) for ((_, lines) in out) while (lines.lastOrNull()?.isEmpty() == true) lines.removeAt(lines.size - 1)
        val parts = mutableListOf<Part>()
        var next = 0
        for (i in out.indices.reversed()) {
            if (out[i].second.isEmpty() && (!levels || high[i] == 0 || next <= high[i])) continue
            parts.add(0, Part(out[i].first, out[i].second, level = if (levels) high[i] else 0))
            next = high[i]
        }
        return parts
    }
}

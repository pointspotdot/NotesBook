// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDateTime

/** Any note's text, to write in here: as an editor has it, and back to the file with only what was changed in it. */
object NoteText {
    private const val BOM = "\uFEFF"

    /** The note with \n line ends, as an editor has it; null when it has line ends an editor would change. */
    fun toEdit(raw: String): String? = raw.removePrefix(BOM).replace("\r\n", "\n").takeIf { '\r' !in it }

    /** [text] as it goes to the file that says [raw]: untouched lines keep their line end, new ones get the note's usual one. */
    fun toFile(raw: String, text: String): String {
        val lines = raw.removePrefix(BOM).split("\n")
        val usual = if (lines.count { it.endsWith("\r") } * 2 > lines.size - 1) "\r" else ""
        // The old last line had no line end; it gets the usual one if it isn't the last any more.
        val old = lines.mapIndexed { i, l -> if (i == lines.lastIndex) l + usual else l }
        val out = mutableListOf<String>()
        var at = 0
        for (c in NoteMerge.changes(toEdit(raw)!!.split("\n"), text.split("\n"))) {
            out += old.subList(at, c.from)
            out += c.lines.map { it + usual }
            at = c.to
        }
        out += old.subList(at, old.size)
        out[out.lastIndex] = out.last().removeSuffix("\r")
        return (if (raw.startsWith(BOM)) BOM else "") + out.joinToString("\n")
    }

    // --- What the PC writes in the note ----------------------------------------------------------------------------

    private val START = Regex("^%% vault-sync:start (.+?) %%$", RegexOption.MULTILINE)
    private fun end(name: String) = "%% vault-sync:end $name %%"

    /** Where the inside of a section is: null unless its two marks are there once each, on lines of their own. */
    private fun inside(text: String, name: String): IntRange? {
        val lines = text.split("\n")
        val s = lines.indices.filter { lines[it] == "%% vault-sync:start $name %%" }
        val e = lines.indices.filter { lines[it] == end(name) }
        return if (s.size == 1 && e.size == 1 && s[0] < e[0]) s[0] + 1 until e[0] else null
    }

    /**
     * [mine] with the PC's sections as they are in [base]: what's written between the marks is the PC's, and it would
     * write it again. A section taken out whole stays out; with only half of its marks left, or moved, it is refused.
     */
    fun withPcSections(base: String, mine: String): String {
        var out = mine
        for (name in START.findAll(base).map { it.groupValues[1] }.distinct()) {
            val was = inside(base, name) ?: continue
            val lines = out.split("\n")
            if (lines.none { it.trim() == "%% vault-sync:start $name %%" || it.trim() == end(name) }) continue
            val now = inside(out, name) ?: throw Refused(Refusal.HALF_SECTION)
            out = (lines.subList(0, now.first) + base.split("\n").slice(was) + lines.subList(now.last + 1, lines.size)).joinToString("\n")
        }
        return out
    }

    // --- Boxes ---------------------------------------------------------------------------------------------------------

    private val BOX = Regex("""^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s.*)$""")

    /** The note with a box ticked or unticked: the line that said [raw], at [line] or, if it moved, wherever it is once. */
    fun withBox(text: String, line: Int, raw: String, checked: Boolean): String {
        val lines = text.split("\n").toMutableList()
        fun says(i: Int) = lines[i].removeSuffix("\r") == raw
        val at = if (line in lines.indices && says(line)) line else lines.indices.filter(::says).singleOrNull() ?: throw Refused(Refusal.NOTE_CHANGED)
        val m = BOX.find(raw) ?: throw Refused(Refusal.NOTE_CHANGED)
        lines[at] = m.groupValues[1] + (if (checked) "x" else " ") + m.groupValues[3] + if (lines[at].endsWith("\r")) "\r" else ""
        return lines.joinToString("\n")
    }

    /** The time, to write where [before] ends: in the vault's own format, with the day too in a note that isn't a day's. */
    fun stamp(before: String, day: Boolean, now: LocalDateTime, dateFormat: String?, timeFormat: String?): String =
        (if (before.isEmpty() || before.last().isWhitespace()) "" else " ") + fill(if (day) "{{time}}" else "{{date}} {{time}}", "", now, dateFormat, timeFormat) + " "

    // --- New notes ----------------------------------------------------------------------------------------------------

    private val FIELD = Regex("""\{\{(date|time)(?::(.*?))?\}\}""", RegexOption.IGNORE_CASE)

    /** A template's {{title}}, {{date}} and {{time}} filled in, as the PC does (src/vault/templates.ts). */
    fun fill(template: String, title: String, now: LocalDateTime, dateFormat: String?, timeFormat: String?): String = template
        .replace(Regex("\\{\\{title\\}\\}", RegexOption.IGNORE_CASE)) { title }
        .replace(FIELD) { m ->
            val usual = if (m.groupValues[1].lowercase() == "date") dateFormat ?: "YYYY-MM-DD" else timeFormat ?: "HH:mm"
            DayLayout.format(now.toLocalDate(), m.groupValues[2].ifEmpty { usual }, now.toLocalTime()).orEmpty()
        }
}

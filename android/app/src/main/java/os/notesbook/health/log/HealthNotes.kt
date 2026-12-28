// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.text.Normalizer
import java.time.LocalDate

/** A table of a note, without its empty rows. */
data class NoteTable(val head: List<String>, val rows: List<List<String>>)
/** [now]: the table under "Current". [changes]: the last ones, the newest first. */
data class Medication(val note: String, val now: NoteTable?, val changes: List<Pair<LocalDate, String>>)
/** The month's note. [fields]: the lines to fill in under Measurements. [felt]: null when the note has no such part. */
data class MonthNote(val note: String, val fields: List<Pair<String, String>>, val felt: String?)
/** The routine's note and what it has under "Current". */
data class Routine(val note: String, val words: List<String>)
/** The goals' note and its table. */
data class Goals(val note: String, val table: NoteTable?)
data class Appointment(val path: String, val name: String, val date: LocalDate?, val specialty: String, val questions: List<String>, val next: List<String>, val time: String = "", val place: String = "", val cancelled: Boolean = false)

/**
 * What the health page shows of the user's own notes, and how it writes in them: as src/notebookHealth.ts on the PC.
 * Both are tested on test/fixtures/health-notes.json.
 */
object HealthNotes {
    private fun any(s: String) = Regex("^($s)$")
    private val MEDICATION = any("medication|medicines|medicacao|medicamentos")
    private val ROUTINES = any("routines?|rotinas?")
    private val GOALS = any("goals|objetivos|metas")
    private val APPOINTMENTS = any("appointments|consultas")
    private val CURRENT = any("current|now|atual|agora")
    private val CHANGES = any("changes|history|evolution|log|evolucao|historico|mudancas")
    private val MEASUREMENTS = any("measurements|medidas|medicoes")
    private val FELT = any("how i felt|como me senti")
    private val QUESTIONS = any("questions( to ask)?|perguntas( a fazer)?")
    private val NEXT = any("next steps|proximos passos")

    internal fun fold(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").lowercase()
    /** A name without the number and the sign before it. */
    internal fun label(s: String) = fold(s.replace(Regex("""^[\d\s._-]*[^\p{L}\p{N}]*"""), "")).trim()
    private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)
    private fun name(path: String) = path.substringAfterLast('/').replace(Regex("\\.md$", RegexOption.IGNORE_CASE), "")

    // --- A note's parts ---------------------------------------------------------------------------------------------------------

    private val ASIDE = Regex("%%[\\s\\S]*?%%")
    private val HEADING = Regex("""^(#{1,6})\s+(.*?)\s*#*\s*$""")
    internal fun lines(text: String) = text.split(Regex("\r?\n"))
    internal fun eol(text: String) = if ("\r\n" in text) "\r\n" else "\n"
    /** The text with its asides blank: an example in one isn't an entry, and the places stay the same. */
    internal fun withoutAsides(text: String) = ASIDE.replace(text) { it.value.replace(Regex("[^\r\n]"), " ") }

    /** Where a note's own text starts: after its properties and its title. */
    private fun bodyFrom(lines: List<String>): Int {
        val end = if (lines[0].trim() == "---") (1 until lines.size).firstOrNull { lines[it].trim() == "---" } ?: -1 else -1
        val first = (end + 1 until lines.size).firstOrNull { lines[it].isNotBlank() }
        return if (first != null && Regex("^#\\s").containsMatchIn(lines[first])) first + 1 else end + 1
    }
    private const val MOST = 300
    private val PART = Regex("""^\s*(#{1,6}\s|```|~~~)""")
    private val NO_PARAGRAPH = Regex("""^\s*([-*+]\s|\d+[.)]\s|>|\||!\[|<|-{3,}\s*$|[\p{L}\w -]+::)""")
    private val MARKS = Regex("""^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|[>|<]+\s*|!(?=\[))+""")

    /** What a note says it is about: its first paragraph, when it comes before any other heading; as on the PC (src/noteParts.ts). */
    fun about(text: String): String {
        val lines = lines(withoutAsides(text))
        val said = mutableListOf<String>()
        for (l in lines.drop(bodyFrom(lines))) {
            if (PART.containsMatchIn(l)) break
            // A list, a quote, a table, a picture or a field isn't a paragraph.
            if (l.isNotBlank() && !NO_PARAGRAPH.containsMatchIn(l)) said += l.trim() else if (said.isNotEmpty()) break
        }
        val whole = DayNote.plain(said.joinToString(" "))
        return if (whole.length > MOST) whole.take(MOST - 1).trimEnd() + "…" else whole
    }

    /** The note with this as its first paragraph; all it had stays below. */
    fun withAbout(text: String, about: String): String {
        // What would make it a heading, a list or a quote goes.
        val says = about.replace(Regex("\\s+"), " ").trim().take(1000).replace("%%", "%").replace(MARKS, "")
        if (says.isEmpty()) return text
        val lines = lines(text)
        val at = bodyFrom(lines)
        val rest = lines.drop(at).dropWhile(String::isBlank)
        val titled = at > 0 && Regex("^#\\s").containsMatchIn(lines[at - 1])
        return (lines.take(at) + (if (titled) listOf("") else emptyList()) + says + (if (rest.isEmpty()) listOf("") else listOf("") + rest)).joinToString(eol(text))
    }

    internal class NotePart(val lines: MutableList<String>, val from: Int, val to: Int)
    internal fun part(text: String, heading: Regex): NotePart? {
        val seen = lines(withoutAsides(text))
        val at = seen.indexOfFirst { l -> HEADING.find(l)?.let { heading.matches(label(it.groupValues[2])) } == true }.takeIf { it >= 0 } ?: return null
        val high = HEADING.find(seen[at])!!.groupValues[1].length
        val end = (at + 1 until seen.size).firstOrNull { i -> (HEADING.find(seen[i])?.groupValues?.get(1)?.length ?: 9) <= high } ?: seen.size
        return NotePart(lines(text).toMutableList(), at + 1, end)
    }
    private fun under(text: String, heading: Regex) = part(withoutAsides(text), heading)?.let { it.lines.subList(it.from, it.to).toList() }.orEmpty()
    private fun MutableList<String>.replace(from: Int, count: Int, with: List<String>) { repeat(count) { removeAt(from) }; addAll(from, with) }

    private val LINK = Regex("""\[\[(?:[^\]|]*\|)?([^\]]+)]]""")
    private fun table(lines: List<String>): NoteTable? {
        val at = lines.indices.firstOrNull { i -> Regex("""^\s*\|""").containsMatchIn(lines[i]) && Regex("""^\s*\|?[\s:|-]+\|[\s:|-]*$""").containsMatchIn(lines.getOrElse(i + 1) { "" }) } ?: return null
        fun cells(l: String) = l.trim().removePrefix("|").removeSuffix("|").split(Regex("""(?<!\\)\|""")).map { LINK.replace(it.trim().replace("\\|", "|"), "$1").replace("**", "") }
        val rows = lines.drop(at + 2).takeWhile { Regex("""^\s*\|""").containsMatchIn(it) }.map(::cells).filter { r -> r.any(String::isNotEmpty) }
        return if (rows.isEmpty()) null else NoteTable(cells(lines[at]), rows)
    }
    private fun words(lines: List<String>) = lines.map { it.replace(Regex("""^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]]\s+)?"""), "").trim() }.filter(String::isNotEmpty)

    internal fun oneLine(s: String, most: Int = 200) = s.replace(Regex("\\s+"), " ").trim().take(most).replace("%%", "%")

    // --- Medication ---------------------------------------------------------------------------------------------------------------

    private val ENTRY = Regex("""^###[ \t]+(\d{4}-\d{2}-\d{2})(?:[ \t]*[·-][ \t]*(.*?))?[ \t]*$""")

    /** The medication's note: the one chosen in the settings, or the one called that. */
    fun medicationNote(paths: List<String>, chosen: String?): String? =
        paths.find { chosen != null && nfc(it) == nfc(chosen) } ?: paths.find { MEDICATION.matches(label(name(it))) }

    fun medication(note: String, text: String) = Medication(
        note, table(under(text, CURRENT)),
        lines(ASIDE.replace(text, "")).mapNotNull { ENTRY.find(it)?.destructured }.mapNotNull { (day, said) -> Crafts.date(day)?.takeIf { said.isNotBlank() }?.let { it to said.trim() } }
            .sortedByDescending { it.first }.take(5),
    )

    // --- The routine and the goals --------------------------------------------------------------------------------------------------

    fun routineNote(paths: List<String>): String? = paths.find { ROUTINES.matches(label(name(it))) }
    fun goalsNote(paths: List<String>): String? = paths.find { GOALS.matches(label(name(it))) }
    fun routine(note: String, text: String) = Routine(note, words(under(text, CURRENT)).filter { !it.endsWith(":") }.take(8))
    fun goals(note: String, text: String) = Goals(note, table(lines(withoutAsides(text))))

    /** What can happen to a medicine, in the order they are offered: started, stopped, a new dose. */
    private val VERBS = listOf("Started" to "Começou", "Stopped" to "Parou", "Changed the dose of" to "Mudou a dose de")

    /** The medication's note with a change, dated, before the older ones. [what]: 0 started, 1 stopped, 2 the dose. */
    fun withChange(text: String, what: Int, medicine: String, more: String, date: LocalDate): String {
        val its = oneLine(medicine, 100).ifEmpty { throw Refused(Refusal.EMPTY) }
        val why = oneLine(more)
        val at = part(text, CHANGES)
        val pt = if (at != null) Regex("evolu|histor|mudan").containsMatchIn(fold(at.lines[at.from - 1])) else "medicacao" in fold(text)
        val entry = "### $date · ${VERBS[what].let { if (pt) it.second else it.first }} $its${if (why.isEmpty()) "" else ": $why"}"
        val eol = eol(text)
        if (at == null) return "${text.trimEnd()}$eol$eol## ${if (pt) "Evolução" else "Changes"}$eol$entry$eol"
        val seen = lines(withoutAsides(text))
        val before = (at.from until at.to).firstOrNull { i -> ENTRY.find(seen[i])?.let { it.groupValues[1] <= "$date" } == true }
        var to = before ?: at.to
        if (before == null) while (to > at.from && at.lines[to - 1].isBlank()) to--
        at.lines.addAll(to, (if (before == null && to > at.from) listOf("") else emptyList()) + entry + (if (before == null && to < at.lines.size) emptyList() else listOf("")))
        return at.lines.joinToString(eol)
    }

    // --- The month's note -----------------------------------------------------------------------------------------------------------

    private val FIELD = Regex("""^(\s*(?:[-*+]\s+)?)([^:|#%]{1,60}?)\s*:(?:[ \t]+(.*)|[ \t]*)$""")
    /** What the template left there to say what goes in: it stays as it is. */
    private val HINTS = Regex("""^(?:\s*%%[\s\S]*?%%[ \t]*(?:\n|\z))*""")
    private fun value(m: MatchResult) = m.groupValues[3].trim()

    /** Null when the note has nothing to fill in. */
    fun month(note: String, text: String): MonthNote? {
        val felt = part(text, FELT)?.let { p -> p.lines.subList(p.from, p.to).joinToString("\n").replaceFirst(HINTS, "").trim() }
        val fields = under(text, MEASUREMENTS).mapNotNull { FIELD.find(it) }.map { it.groupValues[2].trim() to value(it) }
        return MonthNote(note, fields, felt).takeIf { fields.isNotEmpty() || felt != null }
    }

    /** The month's note with one of its fields filled in. [was]: what the page showed there. */
    fun withField(text: String, field: String, value: String, was: String): String {
        val p = part(text, MEASUREMENTS) ?: throw Refused(Refusal.NOTE_CHANGED)
        val at = (p.from until p.to).firstOrNull { FIELD.find(p.lines[it])?.groupValues?.get(2)?.trim() == field } ?: throw Refused(Refusal.NOTE_CHANGED)
        val m = FIELD.find(p.lines[at])!!
        if (value(m) != was.trim()) throw Refused(Refusal.NOTE_CHANGED)
        p.lines[at] = "${m.groupValues[1]}${m.groupValues[2]}: ${oneLine(value)}"
        return p.lines.joinToString(eol(text))
    }

    /** The month's note with how it felt. */
    fun withFelt(text: String, value: String, was: String): String {
        val p = part(text, FELT) ?: throw Refused(Refusal.NOTE_CHANGED)
        val now = p.lines.subList(p.from, p.to).joinToString("\n")
        val hints = HINTS.find(now)?.value.orEmpty()
        if (now.drop(hints.length).trim() != was.trim()) throw Refused(Refusal.NOTE_CHANGED)
        val its = Health.typed(value)
        val words = (if (hints.isBlank()) emptyList() else hints.trimEnd().split("\n")) + its
        p.lines.replace(p.from, p.to - p.from, (if (words.joinToString("").isEmpty()) emptyList() else words) + "")
        return p.lines.joinToString(eol(text))
    }

    // --- Appointments ---------------------------------------------------------------------------------------------------------------

    fun isAppointment(path: String) = path.split('/').dropLast(1).any { APPOINTMENTS.matches(label(it)) }

    fun appointment(path: String, text: String, says: EventWords? = null): Appointment {
        fun its(key: String?) = key?.let { DayNote.property(text, it) }.orEmpty().trim()
        val name = name(path)
        return Appointment(
            path, name.replace(Regex("""^\d{4}-\d{2}-\d{2}[\s._-]*"""), "").ifEmpty { name },
            Crafts.date(DayNote.property(text, "date").orEmpty().trim()) ?: Crafts.date(name), DayNote.property(text, "specialty").orEmpty().trim(),
            words(under(text, QUESTIONS)).take(5), words(under(text, NEXT)).take(5),
            its(says?.time), its(says?.place), its(says?.status).let { it.isNotEmpty() && it == says?.cancelled },
        )
    }

    /** The ones still to come, the nearest first, and the ones gone by, the last first. */
    fun sorted(all: List<Appointment>, today: LocalDate): Pair<List<Appointment>, List<Appointment>> = all.partition { it.date != null && it.date >= today }
        .let { (coming, past) -> coming.sortedWith(compareBy({ it.date }, { it.time })) to past.sortedByDescending { it.date ?: LocalDate.MIN } }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.text.Normalizer
import java.time.LocalDate
import java.time.MonthDay

/** The next birthday, today's included, and the age it brings when the year is known. */
data class NextBirthday(val date: LocalDate, val turns: Int?)

/** What a person's note says, for their card. `birthday`: as written; `next` when it could be read as a day. */
data class Person(
    val path: String, val birthday: String, val next: NextBirthday?, val met: String, val remember: List<String>, val cover: String? = null,
    /** The last day together. */
    val last: LocalDate? = null,
) {
    val name get() = path.substringAfterLast('/').dropLast(3)
    /** The birthday's own day: on 29 February, `next` is another in most years. */
    val on: MonthDay? get() = People.day(birthday)?.first
}

/** What the rest of the vault says of a person: the days together, the newest first, and the other notes that link to theirs, the last changed first. */
data class AboutPerson(val next: NextBirthday?, val days: List<Pair<LocalDate, String>>, val mentions: List<String>, /** What the note itself says. */ val who: Person? = null, /** Still to do with them. */ val tasks: List<ListTask> = emptyList(), /** Today's events with them, and the next ones; [AheadEvent.who] is who else. */ val events: List<AheadEvent> = emptyList())

/** The people's cards of the notebook on the PC (src/notebookPeople.ts): only what was written, nothing worked out about anyone. */
object People {
    private val BIRTHDAY = listOf("birthday", "aniversario", "aniversário")
    private val MET = listOf("how_we_met", "como_nos_conhecemos")
    private val REMEMBER = Regex("^(things to remember|to remember|coisas a lembrar|a lembrar)$", RegexOption.IGNORE_CASE)
    private val MONTHS = listOf(
        listOf("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"),
        listOf("janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"),
    )

    private fun fold(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").lowercase()
    /** A folder's or note's name without its number and its emoji. */
    private fun label(s: String) = fold(s.replace(Regex("""^[\d\s._-]*[^\p{L}\p{N}]*"""), "")).trim()

    private fun date(year: Int, month: Int, day: Int) = runCatching { LocalDate.of(year, month, day) }.getOrNull()

    /** "17/11/2024" (the day first), "17/11", "2024-11-17", "--11-17", "17 November 2024", "17 de novembro". */
    fun day(said: String): Pair<MonthDay, Int?>? {
        val t = said.trim()
        val iso = Regex("""^(?:(\d{4})|-)-(\d{1,2})-(\d{1,2})$""").find(t)?.groupValues
        val short = Regex("""^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$""").find(t)?.groupValues
        val words = Regex("""^(\d{1,2})(?:\.|st|nd|rd|th|º)?(?: de)? (\p{L}{3,})\.?(?:,?(?: de)? (\d{4}))?$""").find(t)?.groupValues
        val (day, month, year) = when {
            iso != null -> Triple(iso[3].toInt(), iso[2].toInt(), iso[1].toIntOrNull())
            short != null -> Triple(short[1].toInt(), short[2].toInt(), short[3].toIntOrNull())
            words != null -> {
                val at = MONTHS.map { all -> all.indexOfFirst { fold(it).startsWith(fold(words[2])) } }.firstOrNull { it >= 0 } ?: return null
                Triple(words[1].toInt(), at + 1, words[3].toIntOrNull())
            }
            else -> return null
        }
        if (date(year ?: 2000, month, day) == null) return null
        return MonthDay.of(month, day) to year
    }

    fun next(said: String, today: LocalDate): NextBirthday? {
        val (born, year) = day(said) ?: return null
        // On 29 February, the 28th in the other years.
        val on = (today.year..today.year + 1).map { born.atYear(it) }.first { it >= today }
        return NextBirthday(on, year?.takeIf { on.year > it }?.let { on.year - it })
    }

    /** Whether it's a person's note: neither the folder's own nor a guide. */
    private fun isPerson(path: String, text: String, folder: String) =
        !Regex("^(guide|guia)$", RegexOption.IGNORE_CASE).matches(DayNote.property(text, "type").orEmpty().trim()) &&
            label(path.substringAfterLast('/').dropLast(3)) != label(folder.substringAfterLast('/'))

    fun person(path: String, text: String, folder: String, coverKey: String?, today: LocalDate): Person? {
        if (!isPerson(path, text, folder)) return null
        fun said(keys: List<String>) = keys.firstNotNullOfOrNull { DayNote.property(text, it) }?.let(DayNote::plain).orEmpty()
        val birthday = said(BIRTHDAY)
        val remember = DayNote.linesUnder(text, REMEMBER).filter { !it.trimStart().startsWith("![") }
            .map { DayNote.plain(it.replace(Regex("""^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?"""), "").replace(Regex("^#+\\s+"), "")) }.filter(String::isNotEmpty)
        val cover = coverKey?.let { DayNote.property(text, it) }?.trim()?.takeIf(String::isNotEmpty) ?: Shelf.firstImage(text)
        return Person(path, birthday, next(birthday, today), said(MET), remember.take(3), cover)
    }

    private val PLAIN = Regex("""^[^\s\-?:,\[\]{}#&*!|>'"%@`][^:#"]*$""")
    private fun yaml(s: String) = if (PLAIN.matches(s)) s else Captures.quote(s)

    /** A person's note with the birthday and how you met, as typed; null for what stays as it is. */
    fun withFacts(text: String, birthday: String?, met: String?): String {
        val values = linkedMapOf<String, String>()
        fun put(keys: List<String>, value: String) {
            val key = keys.firstOrNull { DayNote.property(text, it) != null } ?: keys[0]
            if (value != DayNote.property(text, key)?.let(DayNote::plain).orEmpty()) values[key] = if (value.isEmpty()) "" else yaml(value)
        }
        birthday?.let { said -> HealthNotes.oneLine(said, 40).let { if (it.isNotEmpty() && !isBirthday(it)) throw Refused(Refusal.NOT_A_BIRTHDAY) else put(BIRTHDAY, it) } }
        met?.let { put(MET, HealthNotes.oneLine(it)) }
        return if (values.isEmpty()) text else DayNote.withProperties(text, values)
    }
    fun isFact(key: String) = key in BIRTHDAY || key in MET
    fun isBirthday(said: String) = next(said, LocalDate.of(2000, 1, 1)) != null

    private val LINK = Regex("""\[\[([^\]|#^]+)""")

    /** The names of the notes a text links to; none for a guide, which only explains. */
    fun links(text: String): Set<String> =
        if (Regex("^(guide|guia)$", RegexOption.IGNORE_CASE).matches(DayNote.property(text, "type").orEmpty().trim())) emptySet()
        else LINK.findAll(text).map { DayNote.key(it.groupValues[1]) }.toSet()

    /** The same for a list of tasks or today's note, whose tasks and events with someone are said apart. */
    fun linksApart(text: String): Set<String> = links(text.split("\n").joinToString("\n") { WhoWith.split(it).first })

    /** What is still to do and to come with a person, by the name of their note. */
    fun plans(path: String, page: TaskPage, agenda: Agenda?, ahead: List<AheadEvent>, today: LocalDate): Pair<List<ListTask>, List<AheadEvent>> {
        val key = DayNote.key(path.substringAfterLast('/').dropLast(3))
        fun has(who: List<String>?) = who.orEmpty().any { DayNote.key(it) == key }
        fun others(who: List<String>) = who.filter { DayNote.key(it) != key }
        val tasks = listOf("overdue", "today", "next", "noDate").flatMap { page.groups[it].orEmpty() }.filter { !it.checked && has(it.with?.who) }
        val now = agenda?.events.orEmpty().filter { !it.over && has(it.with?.who) }.map { AheadEvent(today, Regex("""^\d\d:\d\d""").find(it.time)?.value, it.title, others(it.with!!.who)) }
        return tasks to now + ahead.filter { it.date > today && has(it.who) }.map { it.copy(who = others(it.who)) }
    }

    /** [days]: each day, its note and who it says was there; [links]: the vault's notes and the names each links to, the last changed first. */
    fun about(path: String, next: NextBirthday?, days: List<Triple<LocalDate, String, List<String>>>, links: List<Pair<String, Set<String>>>): AboutPerson {
        val key = DayNote.key(path.substringAfterLast('/').dropLast(3))
        val together = days.filter { (_, _, who) -> who.any { DayNote.key(it) == key } }.sortedByDescending { it.first }.map { it.first to it.second }
        val apart = together.map { it.second }.toSet() + path
        return AboutPerson(next, together, links.filter { (note, names) -> note !in apart && key in names }.map { it.first })
    }

    /** The people with the last day each was in: `days`, the latest first, is only read until everyone was found. */
    fun withLast(people: List<Person>, days: Sequence<Pair<LocalDate, List<String>>>): List<Person> {
        val left = people.map { DayNote.key(it.name) }.toMutableSet()
        val found = mutableMapOf<String, LocalDate>()
        if (left.isNotEmpty()) for ((date, names) in days) {
            for (n in names.map(DayNote::key)) if (left.remove(n)) found[n] = date
            if (left.isEmpty()) break
        }
        return people.map { it.copy(last = found[DayNote.key(it.name)]) }
    }

    /** The next birthdays, the nearest first. */
    fun soon(people: List<Person>): List<Person> = people.filter { it.next != null }.sortedBy { it.next!!.date }.take(5)
}

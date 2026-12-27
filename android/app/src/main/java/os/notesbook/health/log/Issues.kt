// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.time.LocalDate

/** A team of Linear's; [states]: those its issues can have, in order, or none while the PC hasn't read them. */
data class LinearTeam(val key: String, val name: String, val states: List<String> = emptyList())

/** What NotesBook.json says of Linear ("linear", from src/notebookIssues.ts). [folder]: the issues' notes; null without them. */
data class LinearLayout(val folder: String?, val columns: List<String>, val teams: List<LinearTeam>) {
    companion object {
        private fun words(o: Any?) = (o as? List<*>).orEmpty().filterIsInstance<String>().filter(String::isNotBlank)

        /** Null without Linear, or from an older NotesBook on the PC. */
        fun of(o: Any?, inside: (String) -> Boolean): LinearLayout? {
            val m = o as? Map<*, *> ?: return null
            val teams = (m["teams"] as? List<*>).orEmpty().mapNotNull { t ->
                val x = t as? Map<*, *> ?: return@mapNotNull null
                val key = (x["key"] as? String)?.takeIf { Regex("[A-Za-z0-9]+").matches(it) } ?: return@mapNotNull null
                LinearTeam(key, (x["name"] as? String)?.ifBlank { null } ?: key, words(x["states"]))
            }
            return LinearLayout((m["folder"] as? String)?.takeIf(inside), words(m["columns"]), teams).takeIf { teams.isNotEmpty() }
        }
    }
}

/** A Linear issue, as its note says. */
data class Issue(
    val path: String,
    /** "ENG-12", and its team's key. */
    val issue: String, val team: String,
    val title: String, val state: String, val assignee: String, val due: LocalDate?,
    /** Linear's word for it, one of [Issues.PRIORITIES]; "" without one. */
    val priority: String,
    /** The day it was closed. */
    val closed: String?, val url: String?,
)

/**
 * The issues' page of the notebook on the PC (src/notebookIssues.ts), what it changes in an issue's note, and the line that
 * asks for a new one (src/linearNew.ts). Both are tested on test/fixtures/issues-page.json.
 */
object Issues {
    val PRIORITIES = listOf("", "Urgent", "High", "Medium", "Low")
    /** The properties the PC keeps in an issue's note. */
    val KEYS = setOf("issue", "title", "state", "team", "assignee", "due", "priority", "closed", "url")
    /** For how many days a closed one still shows. */
    private const val SHOWN = 14L
    private val NAMES = mapOf("no priority" to 0, "sem prioridade" to 0, "urgente" to 1, "alta" to 2, "média" to 3, "media" to 3, "baixa" to 4)
    private val PAGE = Regex("""^https://linear\.app/[A-Za-z0-9\-._~/]+$""")
    private val DAY = Regex("""^\d{4}-\d{2}-\d{2}$""")

    /** A property's value as it is said, whatever quotes it has. */
    private fun said(text: String, key: String) = DayNote.property(text, key).orEmpty().trim().replace(Regex("""\\(["\\])"""), "$1").replace("''", "'")
    private fun day(s: String) = s.takeIf(DAY::matches)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
    private fun priority(s: String): String = PRIORITIES.indexOfFirst { it.equals(s, ignoreCase = true) }.takeIf { it >= 0 }?.let(PRIORITIES::get)
        ?: (s.toIntOrNull() ?: NAMES[s.lowercase()])?.let(PRIORITIES::getOrNull).orEmpty()

    /** The issue a note is of; null for another note. */
    fun read(path: String, text: String): Issue? {
        val issue = said(text, "issue").ifEmpty { return null }
        return Issue(
            path, issue, said(text, "team"), said(text, "title").ifEmpty { path.substringAfterLast('/').dropLast(3) }, said(text, "state"), said(text, "assignee"),
            day(said(text, "due")), priority(said(text, "priority")), said(text, "closed").ifEmpty { null }, said(text, "url").takeIf(PAGE::matches),
        )
    }

    /** The open ones and those closed in the last days: the open first, by day; the ones without a day after them. */
    fun shown(all: List<Issue>, today: LocalDate): List<Issue> = all.filter { it.closed == null || it.closed > today.minusDays(SHOWN).toString() }
        .sortedWith(compareBy<Issue> { it.closed != null }.thenBy { it.due?.toString() ?: "9" }.thenComparator { a, b -> ScreenText.natural(a.issue, b.issue) })

    /** By state, in the order of the columns; one that has no column comes after them. */
    fun groups(l: LinearLayout, some: List<Issue>): List<Pair<String, List<Issue>>> =
        (l.columns + some.map { it.state }).distinct().map { s -> s to some.filter { it.state == s } }.filter { it.second.isNotEmpty() }

    /** The states an issue can be given: its team's. */
    fun states(l: LinearLayout, i: Issue): List<String> =
        (l.teams.find { it.key.equals(i.team.ifEmpty { i.issue.substringBeforeLast('-') }, ignoreCase = true) }?.states?.ifEmpty { null } ?: l.columns)

    /** The issue's note with one of its properties changed; the PC sends it to Linear. */
    fun with(text: String, issue: String, what: String, value: String): String {
        if (said(text, "issue") != issue) throw Refused(Refusal.NOTE_CHANGED)
        if (said(text, what) == value) return text
        return DayNote.withProperties(text, mapOf(what to if (value.isEmpty()) "" else if (DAY.matches(value)) value else DayNote.yaml(value)))
    }

    // --- A new one --------------------------------------------------------------------------------------------------

    private val LINE = Regex("""^\s*[-*+] \[ ] (.*\S)\s*$""")
    private val TAG = Regex("""(^|\s)#linear(?:/[A-Za-z0-9]+)?(?=\s|$)""")
    private val DUE = Regex("""(^|\s)📅\s?\d{4}-\d{2}-\d{2}(?=\s|$)""")
    private val WHO = Regex("""((?:^|\s)#linear(?:/[A-Za-z0-9]+)?)\s+@([^📅#@]+?)(?=\s*(?:📅|#|$))""")
    private val MADE = Regex("""^\[(?:\\.|[^\]\\])+]\(https://linear\.app/""")

    /** The line the PC makes an issue from. [team]: its key, when there are several; [who]: "" for oneself. */
    fun line(title: String, team: String?, who: String, due: LocalDate?): String {
        val words = title.replace(Regex("\\s+"), " ").replace(Regex("%+"), "%").trim()
        if (words.isEmpty()) throw Refused(Refusal.EMPTY)
        if (listOf("📅", "#linear", "#gtask").any { it in words } || MADE.containsMatchIn(words)) throw Refused(Refusal.ISSUE_SIGNS)
        val person = who.replace(Regex("[📅#@\\s]+"), " ").trim()
        return "- [ ] $words #linear${team?.let { "/" + it.lowercase() }.orEmpty()}${if (person.isEmpty()) "" else " @$person"}${due?.let { " 📅 $it" }.orEmpty()}"
    }

    /** A day's note with that line at the end of what is written in it. */
    fun withLine(note: String, heading: String, line: String): String {
        val now = NoteText.toEdit(note) ?: throw Refused(Refusal.NOTE_CHANGED)
        val day = DayText.of(now, heading)
        val before = day.text.trimEnd()
        return NoteText.toFile(note, day.with(if (before.isEmpty()) line else "$before\n$line"))
    }

    /** The words of the lines the PC hasn't made an issue from yet. */
    fun waiting(note: String): List<String> {
        val text = NoteText.toEdit(note) ?: return emptyList()
        return DayText.of(text, "").text.lines().mapNotNull { l ->
            val body = LINE.find(l)?.groupValues?.get(1) ?: return@mapNotNull null
            if (!TAG.containsMatchIn(body) || "#gtask/" in body || MADE.containsMatchIn(body)) null
            else DayNote.plain(DUE.replace(TAG.replace(WHO.replace(body, "$1"), ""), "")).trim().ifEmpty { null }
        }
    }
}

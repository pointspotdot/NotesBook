// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate

/** The week a review is of: its number, its Monday and its Sunday. */
data class WeekDates(val n: Int, val from: LocalDate, val to: LocalDate)

/** What a review says of one day. */
data class WeekDay(val date: LocalDate, val note: String?, val events: Int, val tasks: Int, val making: Boolean)

/** A project that hasn't moved. [did]: what was done to it from here; [asked]: what was asked, and the PC hasn't done yet. */
data class WeekProject(val note: String?, val name: String, val says: String, val about: List<Pair<String, String>> = emptyList(), val did: String? = null, val asked: String? = null)

/** [strip]: a sign a day, as src/habitStats.ts writes it. */
data class WeekHabit(val name: String, val strip: String, val done: Int, val of: Int, val more: String)

data class WeekCard(val name: String, val note: String?, val made: Boolean, val says: String)

/** A day still to come and what it has; [day] is null for what comes on most days. */
data class WeekNext(val day: String?, val says: Said)

data class WeekTask(val title: String, val list: String, val due: String)

/** A Linear issue finished in the week. */
data class WeekIssue(val issue: String, val url: String, val title: String, val day: String)

/** What a week's review says. [clears]: whether it says what is to clear; [next]: null when it was left out. */
data class Week(
    val dates: WeekDates, val numbers: List<String>, val days: List<WeekDay>, val issues: List<WeekIssue>, val clears: Boolean, val inboxes: List<Pair<String, Int>>, val overdue: List<WeekTask>, val unread: String?,
    val next: List<WeekNext>?, val stalled: List<WeekProject>, val habits: List<WeekHabit>, val cards: List<WeekCard>,
)

/**
 * The review of a week, which the PC writes (src/review.ts), read for its page as there (static/page/week.js). Both are
 * tested on test/fixtures/week-review.json.
 */
object Weeks {
    private val NAME = Regex("""^(\d{4})-W(\d{2})(?!\d)""")
    private val SECTION = Regex("""^%% vault-sync:start review %%[ \t]*\n([\s\S]*?)^%% vault-sync:end review %%[ \t]*(?:\n|\z)""", RegexOption.MULTILINE)
    private val PARTS = mapOf("calendar" to "week", "success|issues" to "issues", "todo|clear" to "clear", "calendar|next" to "next", "tip|habits" to "habits", "quote|progress" to "cards")
    private val TOKEN = Regex("""\\(.)|!?\[\[([^\]|\\]+)(?:\\?\|([^\]]*))?\]\]|\[((?:\\.|[^\]\\])*)\]\([^)]*\)|\*\*|\*|==|~~|`|[^\\!\[*=~`]+|[\s\S]""")
    private val SIGN = Regex("""\*\*?|==|~~|`""")

    fun of(name: String): WeekDates? {
        val m = NAME.find(name) ?: return null
        val n = m.groupValues[2].toInt()
        if (n !in 1..53) return null
        // The first week of a year is the one with 4 January.
        val fourth = LocalDate.of(m.groupValues[1].toInt(), 1, 4)
        val monday = fourth.minusDays(fourth.dayOfWeek.value - 1L).plusWeeks(n - 1L)
        return WeekDates(n, monday, monday.plusDays(6))
    }

    private fun plain(s: String) = s.replace(Regex("""\\(.)"""), "$1")

    /** A line's words, with its links and without what Markdown writes around them. */
    private fun said(line: String): Said {
        val out = StringBuilder()
        val marks = mutableListOf<Mark>()
        for (t in TOKEN.findAll(line)) {
            val (escaped, note, name, label) = t.destructured
            when {
                escaped.isNotEmpty() -> out.append(escaped)
                note.isNotEmpty() -> {
                    val from = out.length
                    out.append(plain(if (t.groups[3] != null) name else note.substringAfterLast('/')))
                    if (out.length > from) marks += Mark(from, out.length, Look.LINK, note.trim())
                }
                t.groups[4] != null -> out.append(plain(label))
                !SIGN.matches(t.value) -> out.append(t.value)
            }
        }
        return Said(out.toString(), marks)
    }
    private fun words(line: String) = said(line).text.trim()

    /** A name and the note it leads to. */
    private fun link(line: String): Pair<String, String?> = said(line).let { s -> s.marks.firstOrNull()?.let { s.text.substring(it.from, it.to).trim() to it.link } ?: (s.text.trim() to null) }

    /** A table row's cells: a "|" of a link in it is escaped. */
    private fun cells(row: String) = row.trim().removePrefix("|").removeSuffix("|").split(Regex("""(?<!\\)\|""")).map(String::trim)

    private fun count(marks: List<String>, sign: String) = marks.filter { it.startsWith(sign) }.maxOfOrNull { it.removePrefix(sign).trim().ifEmpty { "1" }.toIntOrNull() ?: 0 } ?: 0

    private fun day(date: LocalDate, cell: String): WeekDay {
        val lines = cell.split("<br>").map(String::trim)
        val marks = lines.drop(1)
        return WeekDay(date, link(lines[0]).second, count(marks, "📅"), count(marks, "✅"), "🔨" in marks)
    }

    private fun card(cell: String): WeekCard {
        val lines = cell.split("<br>").map(String::trim)
        val at = lines.indexOfFirst { it.startsWith("**") }.coerceAtLeast(0)
        val (name, note) = link(lines[at])
        return WeekCard(name, note, at > 0 && lines[0] == "🧶", lines.drop(at + 1).joinToString(" · "))
    }

    private val PAUSE = Regex("pause|pausar", RegexOption.IGNORE_CASE)
    private val FINISH = Regex("finish|terminar", RegexOption.IGNORE_CASE)
    private const val UPDATE = "(?:update|atualiza[çc][ãa]o)"

    private fun projectLine(p: WeekProject, line: String): WeekProject {
        Regex("""^\[(.)\] (.+)$""").find(line)?.let { m ->
            val (tick, what) = m.destructured
            return if (tick == " ") p else if (PAUSE.matches(what)) p.copy(asked = "pause") else if (FINISH.matches(what)) p.copy(asked = "finish") else p.copy(did = words(what))
        }
        Regex("^$UPDATE:\\s*(.*)$", RegexOption.IGNORE_CASE).find(line)?.let { return if (it.groupValues[1].isEmpty()) p else p.copy(asked = "update") }
        val (name, what) = Regex("""^\*([^*]+):\* (.*)$""").find(line)?.destructured ?: return p
        return if (Regex("^(?:updated|atualizado) · ", RegexOption.IGNORE_CASE).containsMatchIn(name)) p.copy(did = "$name: ${words(what)}") else p.copy(about = p.about + (name to words(what)))
    }

    /** The review's parts; null for another note, or for one of the first reviews, which were plain lists. [name]: the note's. */
    fun read(text: String, name: String): Week? {
        val week = of(name) ?: return null
        val section = SECTION.find(text.replace("\r\n", "\n"))?.groupValues?.get(1)?.takeIf(String::isNotBlank) ?: return null
        if (Regex("^### 📥", RegexOption.MULTILINE).containsMatchIn(section)) return null
        var numbers = emptyList<String>()
        var days = emptyList<WeekDay>()
        val issues = mutableListOf<WeekIssue>()
        var clears = false
        val inboxes = mutableListOf<Pair<String, Int>>()
        val overdue = mutableListOf<WeekTask>()
        var unread: String? = null
        var next: MutableList<WeekNext>? = null
        val stalled = mutableListOf<WeekProject>()
        val habits = mutableListOf<WeekHabit>()
        var cards = emptyList<WeekCard>()
        var part = ""
        val rows = mutableListOf<String>()
        fun table() {
            // Under the heading and the line below it.
            val its = rows.getOrNull(2)?.let(::cells).orEmpty()
            if (part == "week" && its.size == 7) days = its.mapIndexed { i, c -> day(week.from.plusDays(i.toLong()), c) }
            if (part == "cards") cards = its.filter(String::isNotEmpty).map(::card)
            rows.clear()
        }
        for (raw in section.split("\n")) {
            val called = Regex("""^> \[!([^\]]+)\]""").find(raw)?.groupValues?.get(1)
            if (called != null || raw.startsWith("### ")) {
                table()
                part = if (called == null) "stalled" else PARTS[called].orEmpty()
                if (part == "clear") clears = true
                if (part == "next") next = mutableListOf()
                continue
            }
            if (part == "stalled") {
                val its = Regex("""^[-*] (\[\[.+?\]\]) · (.*)$""").find(raw)
                if (its != null) link(its.groupValues[1]).let { (n, note) -> stalled += WeekProject(note, n, words(its.groupValues[2])) }
                else if (Regex("""^\s+[-*] """).containsMatchIn(raw) && stalled.isNotEmpty()) stalled[stalled.size - 1] = projectLine(stalled.last(), raw.trim().drop(2).trim())
                continue
            }
            val line = raw.replace(Regex("^> ?"), "").trim()
            if (line.isEmpty() || !raw.startsWith(">")) continue
            if (line.startsWith("|")) { rows += line; continue }
            val item = if (line.startsWith("- ")) line.drop(2) else null
            when {
                part == "week" && !line.startsWith("*") -> numbers = line.split(" · ").map(::words)
                item == null -> {}
                part == "issues" -> Regex("""^\[((?:\\.|[^\]\\])+)\]\((https://linear\.app/[^)\s]+)\) (.*) · (.+)$""").find(item)?.destructured?.let { (issue, url, title, day) -> issues += WeekIssue(plain(issue), url, words(title), day.trim()) }
                part == "clear" -> {
                    val box = Regex("""^\[((?:\\.|[^\]\\])*)\]\(([^)]*)\) · \D*(\d+)""").find(item)
                    val task = Regex("""^⏰ (.*) · \*(.*)\* · (.+)$""").find(item)
                    if (box != null) inboxes += plain(box.groupValues[1]) to box.groupValues[3].toInt()
                    else if (task != null) overdue += WeekTask(words(task.groupValues[1]), words(task.groupValues[2]), task.groupValues[3].trim())
                    else unread = words(item.removePrefix("⏰ "))
                }
                part == "next" -> next?.add(Regex("""^\*\*(.+?)\*\* · (.*)$""").find(item)?.let { WeekNext(it.groupValues[1], said(it.groupValues[2])) } ?: WeekNext(null, said(item)))
                part == "habits" -> Regex("""^(.*?)(?: `([^`]*)`)? (\d+)/(\d+)(?: · (.*))?$""").find(item)?.destructured?.let { (n, strip, done, of, more) -> habits += WeekHabit(words(n), strip, done.toInt(), of.toInt(), more) }
            }
        }
        table()
        return Week(week, numbers, days, issues, clears, inboxes, overdue, unread, next, stalled, habits, cards)
    }

    /** The note without its review, and with as many lines: the person's own words. */
    fun rest(text: String): String = SECTION.replace(text.replace("\r\n", "\n")) { m -> "\n".repeat(m.value.count { it == '\n' }) }

    /** The PC does what is asked in the reviews of the last two Sundays, and in the one of the week under way. */
    fun acts(week: WeekDates, today: LocalDate) = week.to >= today.minusDays(today.dayOfWeek.value % 7 + 7L)

    /**
     * The review with a stalled project's box ticked, or its field filled in with [update]: what one would do by hand,
     * and the PC does the rest. Null when the project's line isn't there.
     */
    fun ask(text: String, project: String, action: String, update: String = ""): String? {
        val lines = text.split("\n").toMutableList()
        val section = SECTION.find(text.replace("\r\n", "\n")) ?: return null
        val first = text.replace("\r\n", "\n").substring(0, section.range.first).count { it == '\n' }
        var own = false
        for (i in first until lines.size) {
            val line = lines[i].removeSuffix("\r")
            if (line.startsWith("%% vault-sync:end review %%")) return null
            val p = Regex("""^[-*] \[\[([^\]|]+)(?:\|[^\]]*)?\]\]""").find(line)
            if (p != null) own = p.groupValues[1] == project
            else if (line.firstOrNull()?.isWhitespace() != true) own = false
            if (!own) continue
            val done = if (action == "update") Regex("^(\\s+[-*] $UPDATE:).*$", RegexOption.IGNORE_CASE).find(line)?.let { "${it.groupValues[1]} ${update.replace(Regex("\\s+"), " ").trim()}" }
            else Regex("""^(\s+[-*] \[)[ xX](\] (\S+))\s*$""").find(line)?.takeIf { (if (action == "pause") PAUSE else FINISH).matches(it.groupValues[3]) }?.let { "${it.groupValues[1]}x${it.groupValues[2]}" }
            if (done == null) continue
            lines[i] = done + if (lines[i].endsWith("\r")) "\r" else ""
            return lines.joinToString("\n")
        }
        return null
    }
}

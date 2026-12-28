// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.text.Collator
import java.time.LocalDate

/** A task of the lists' page. The days are as the notes write them: YYYY-MM-DD. */
data class ListTask(
    /** None until Google has it. */
    val id: String?, val title: String,
    /** The list's note; "" for a task only the day has, from a list without a note. */
    val list: String, val listName: String, val due: String?, val checked: Boolean,
    /** Google's details. */
    val details: String? = null,
    /** The name of the note it was written in, for one that isn't in the list's own. */
    val from: String? = null,
    /** Earlier times it was due and stayed open, the newest first: Google no longer lists them. */
    val older: List<String> = emptyList(),
    /** Its words as the note has them, with links and signs: what is changed. */
    val raw: String = title,
    /** It comes back by itself: only its tick is taken from the vault (src/tasks/merge.ts). */
    val repeats: Boolean = false,
    /** Its own page, for a Linear issue. */
    val url: String? = null,
    /** Who it's with. */
    val with: With? = null,
) {
    /** Whether it has a pencil. One Google doesn't have yet has no number to be found by. */
    val changes get() = id != null && !checked && list.isNotEmpty()
}

/**
 * Every synced list together, by when each task is due: the Tasks page of the notebook on the PC (src/notebookTasks.ts).
 * Both are tested on test/fixtures/task-page.json.
 */
data class TaskPage(val lists: List<DayTaskList>, val groups: Map<String, List<ListTask>>) {
    companion object {
        /** In this order. "old": open, but no longer in Google's lists, with none newer. */
        val GROUPS = listOf("overdue", "today", "next", "noDate", "old", "done")

        private val CHECKBOX = Regex("""^(\s*[-*+] \[)([ xX])(\] ?)(.*)$""")
        private val ID = Regex("""\s*%%(t\d+)%%\s*$""")
        private val TAG = Regex("""(^|\s)#gtask/([A-Za-z0-9_-]+)(?=\s|$)""")
        private val DATE = Regex("(^|\\s)📅\\s?(\\d{4}-\\d{2}-\\d{2})(?=\\s|$)")
        private val RECURRING = Regex("(^|\\s)🔁(?=\\s|$)")
        private val FROM = Regex(""" · \[\[([^|\]]+)\|([^\]]*)\]\]$""")

        private class Line(val id: String?, val title: String, val due: String?, val checked: Boolean, val repeats: Boolean, val with: With?)

        private fun parse(said: String): Line? {
            val (line, with) = WhoWith.split(said)
            val m = CHECKBOX.find(line) ?: return null
            val body = ID.replaceFirst(m.groupValues[4], "")
            val title = RECURRING.replaceFirst(DATE.replaceFirst(TAG.replaceFirst(body, ""), ""), "").trim()
            return Line(ID.find(m.groupValues[4])?.groupValues?.get(1), title, DATE.find(body)?.groupValues?.get(2), m.groupValues[2] != " ", RECURRING.containsMatchIn(body), with)
        }

        /** The tasks in a list's note; null when it has lost its markers. */
        fun tasks(note: String, list: DayTaskList): List<ListTask>? {
            val out = mutableListOf<ListTask>()
            // The details of one marked to be deleted aren't those of the task before it.
            var its = false
            for (line in DayNote.sectionLines(note, DayNote.LIST) ?: return null) {
                val inside = line.firstOrNull()?.isWhitespace() == true
                val t = if (inside) null else parse(line)
                if (!inside) its = t != null && t.title.isNotEmpty()
                if (t != null && t.title.isNotEmpty()) out += ListTask(t.id, DayNote.plain(t.title), list.note, list.name, t.due, t.checked, raw = t.title, repeats = t.repeats, with = t.with)
                else if (Regex("^\\s+>").containsMatchIn(line) && its) {
                    val said = line.replaceFirst(Regex("^\\s+> ?"), "")
                    out += out.removeAt(out.size - 1).let { it.copy(details = it.details?.plus("\n$said") ?: said) }
                }
            }
            for (line in DayNote.sectionLines(note, DayNote.OTHERS).orEmpty()) {
                val t = parse(line) ?: continue
                val from = FROM.find(t.title) ?: continue
                // The name of its note comes after them.
                val (words, with) = WhoWith.split(t.title.substring(0, from.range.first))
                if (t.id != null) out += ListTask(t.id, DayNote.plain(words), list.note, list.name, null, t.checked, from = from.groupValues[2], with = with)
            }
            return out
        }

        /** The list's note with a task ticked or not: only its box changes. */
        fun ticked(note: String, id: String, title: String, checked: Boolean) = marked(note, id, title, if (checked) 'x' else ' ')

        /** The list's note with a task marked for the PC to delete it in Google, `- [-]`: not one that repeats. */
        fun deleted(note: String, id: String, title: String) = marked(note, id, title, '-')

        private fun marked(note: String, id: String, title: String, mark: Char): String =
            listOf(DayNote.LIST, DayNote.OTHERS).firstNotNullOfOrNull { name ->
                DayNote.withLine(note, name) { line ->
                    val t = if (line.firstOrNull()?.isWhitespace() == true) null else parse(line)
                    if (t?.id != id || DayNote.plain(WhoWith.split(FROM.replaceFirst(t.title, "")).first) != title) null
                    else if (mark == '-' && t.repeats) throw Refused(Refusal.TASK_REPEATS)
                    else CHECKBOX.find(line)!!.groupValues.let { (_, open, _, close, rest) -> open + mark + close + rest }
                }
            } ?: throw Refused(Refusal.TASK_CHANGED)

        /**
         * The list's note with a task's words and day changed, when it still says what [t] does: the same line the sync would
         * write (updateTaggedLine, in src/tasks/lines.ts). With the same words, only the day changes in it. Someone typed
         * after the words, "@[[Ana]]", is one more it's with.
         */
        fun changed(note: String, t: ListTask, title: String, due: LocalDate?, with: With? = t.with): String {
            val (its, typed) = WhoWith.split(title)
            val words = DayNote.taskWords(its, t.raw)
            val all = typed?.who.orEmpty().fold(with) { w, l -> WhoWith.plus(w, l) }
            return DayNote.withLine(note, DayNote.LIST) { said ->
                val line = WhoWith.split(said).first
                val now = if (line.firstOrNull()?.isWhitespace() == true) null else parse(line)
                if (t.id == null || now?.id != t.id || now.title != t.raw || now.due != t.due || now.repeats) return@withLine null
                val (_, open, mark, close, rest) = CHECKBOX.find(line)!!.groupValues
                val number = ID.find(rest)!!.value
                val body = rest.removeSuffix(number)
                val day = due?.let { "📅 $it" }
                val new = when {
                    words != t.raw -> listOfNotNull(words, TAG.find(body)?.value?.trim(), day).joinToString(" ") + " " + number.trim()
                    due?.toString() == now.due -> rest
                    now.due == null -> "${body.trimEnd()} $day$number"
                    else -> DATE.find(body)!!.let { d -> body.replaceRange(d.range, day?.let { d.groupValues[1] + it }.orEmpty()) } + number
                }
                WhoWith.lineWith(open + mark + close + new, all).also { l -> parse(l).let { if (it?.title != words || it.due != due?.toString()) throw Refused(Refusal.TASK_SIGNS) } }
            } ?: throw Refused(Refusal.TASK_CHANGED)
        }

        /** The list's note with other people on a task's line. */
        fun withWho(note: String, t: ListTask, to: With?): String = DayNote.withLine(note, DayNote.LIST) { line ->
            val now = if (line.firstOrNull()?.isWhitespace() == true) null else parse(line)
            if (t.id != null && now?.id == t.id && now.title == t.raw) WhoWith.lineWith(line, to) else null
        } ?: throw Refused(Refusal.TASK_CHANGED)

        /**
         * Today's tasks, with what their lists say of them now: the day keeps the old words and day until the PC writes it
         * again. One left for later, or without a day, isn't today's any more. The day's own come first in each pair, for
         * the ticks. Those from before today come first, and in each part the ones done come last.
         */
        fun inDay(agenda: List<DayTask>, listed: Map<String, ListTask>, today: LocalDate): List<Pair<DayTask, DayTask>> = agenda.mapNotNull { t ->
            val l = listed[t.id]?.takeIf { it.from == null } ?: return@mapNotNull t to t
            if (!t.checked && !l.repeats && (l.due == null || l.due > today.toString())) return@mapNotNull null
            t to t.copy(title = if (DayNote.plain(t.title) == l.title) t.title else l.title, due = t.due?.takeIf { l.due != today.toString() }, with = l.with)
        }.sortedWith(compareBy({ it.second.due == null }, { it.first.checked }))

        /** The days a task is most often given: today, tomorrow, next week's Monday, and none. The PC has the same. */
        fun nearDays(today: LocalDate): List<LocalDate?> = listOf(today, today.plusDays(1), today.plusDays(8L - today.dayOfWeek.value), null)

        /** A list's place among the synced ones, for its colour; the day only has its name in Google, with other signs. -1 for one that isn't there. */
        fun place(lists: List<DayTaskList>, note: String?, name: String): Int {
            fun letters(s: String) = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFC).lowercase().filter(Char::isLetterOrDigit)
            return lists.indexOfFirst { it.note == note }.takeIf { it >= 0 } ?: lists.indexOfFirst { letters(it.name) == letters(name) }
        }

        /** "22 Dec", as the day's agenda writes a day before today, in either language. */
        fun written(text: String, today: LocalDate): LocalDate {
            val m = Regex("""^(\d{1,2}) (\p{L}{3})""").find(text) ?: return today
            val month = MONTHS.map { it.indexOf(m.groupValues[2].lowercase()) }.firstOrNull { it >= 0 } ?: return today
            return (today.year downTo today.year - 1).firstNotNullOfOrNull { y -> runCatching { LocalDate.of(y, month + 1, m.groupValues[1].toInt()) }.getOrNull()?.takeIf { it < today } } ?: today
        }
        private val MONTHS = listOf(
            listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"),
            listOf("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"),
        )

        /**
         * The page. The day's agenda has every task Google lists as open and due by now, so an open one from before today that
         * isn't there is an old one. Without the agenda yet, only one with a newer time of its own is. `stay`: ticked while the
         * page is open, by number: they stay in their part, at its end, until it's opened again.
         */
        fun of(lists: List<DayTaskList>, tasks: List<ListTask>, agenda: List<DayTask>?, today: LocalDate, stay: Set<String> = emptySet()): TaskPage {
            val now = today.toString()
            val inDay = agenda?.associate { it.id to it.checked }
            val inLists = tasks.mapNotNull { it.id }.toSet()
            val all = tasks.map { if (it.id != null && inDay?.get(it.id) == true) it.copy(checked = true) else it } +
                agenda.orEmpty().filter { it.id !in inLists }.map { t -> ListTask(t.id, DayNote.plain(t.title), "", t.list, (t.due?.let { written(it, today) } ?: today).toString(), t.checked, url = t.url, with = t.with) }
            fun same(t: ListTask) = Triple(t.list, if (t.list.isEmpty()) t.listName else "", t.title)
            fun open(t: ListTask) = !t.checked || t.id in stay
            val newest = mutableMapOf<Any, String>()
            for (t in all) if (t.due != null && t.due <= now && t.due > newest[same(t)].orEmpty()) newest[same(t)] = t.due
            fun isOld(t: ListTask) = t.id != null && t.due != null && open(t) && t.due < now &&
                (if (inDay != null) t.id !in inDay else t.due < newest[same(t)].orEmpty())

            val groups = GROUPS.associateWith { mutableListOf<ListTask>() }
            // An old one goes under the newest of its title, and a time that is still to do before one that is done.
            val shown = mutableMapOf<Any, Pair<String, Int>>()
            for (t in all.filterNot(::isOld).sortedWith(compareBy<ListTask> { !open(it) }.thenByDescending { it.due.orEmpty() })) {
                val at = if (!open(t) && t.due != now) "done" else if (t.due == null) "noDate" else if (t.due < now) "overdue" else if (t.due == now) "today" else "next"
                groups.getValue(at) += t
                if (t.due != null) shown.getOrPut(same(t)) { at to groups.getValue(at).size - 1 }
            }
            for (t in all.filter(::isOld).sortedByDescending { it.due }) {
                val over = shown[same(t)]
                if (over == null) {
                    groups.getValue("old") += t
                    shown[same(t)] = "old" to groups.getValue("old").size - 1
                } else groups.getValue(over.first).let { it[over.second] = it[over.second].let { x -> x.copy(older = x.older + t.due!!) } }
            }
            val names = Collator.getInstance()
            val byDay = compareBy<ListTask> { it.checked }.thenBy { it.due.orEmpty() }.thenComparator { a, b -> names.compare(a.title, b.title) }
            return TaskPage(lists, groups.mapValues { (at, some) -> if (at == "old" || at == "done") some.toList() else some.sortedWith(byDay) })
        }
    }
}

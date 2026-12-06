// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter

// The app's monthly file in the vault: its folder and name come from NotesBook.json (see PhoneLayout).
// The app owns these files and rewrites them; the PC service and the user only read them.
// The format is shared with the PC service: see test/fixtures/phone-log.md in the repo.

private val DAY_HEADING = Regex("""^### (\d{4}-\d{2}-\d{2})\s*$""")
private val TIME = DateTimeFormatter.ofPattern("HH:mm")

private fun header(month: YearMonth, language: FileLanguage) = listOf(
    "# " + language.logTitle.format(month.year, month.monthValue),
    "",
    "%% ${language.ownedComment} %%",
)

private fun clean(s: String) = s.replace(Regex("\\s+"), " ").replace("%%", "%").trim()

/** The lines of one day's section, after its heading. */
fun renderDay(day: DayLog, language: FileLanguage = FileLanguage.PT): List<String> {
    val lines = mutableListOf<String>()
    if (day.steps != null && day.steps > 0) lines += "- ${language.steps}: ${day.steps}" // 0 is no data, never "Steps: 0"
    for (w in day.workouts) {
        val from = w.start.atOffset(w.offset)
        val to = w.end.atOffset(w.offset)
        val minutes = w.duration.toMinutes()
        lines += "- ${TIME.format(from)}–${TIME.format(to)} · ${clean(w.name)} · ${clean(w.source)} · $minutes min"
    }
    return lines
}

/** The day sections already in a file, by date (lines after each heading, without blank lines at the end). */
fun parseSections(text: String): Map<LocalDate, List<String>> {
    val sections = linkedMapOf<LocalDate, MutableList<String>>()
    var current: MutableList<String>? = null
    for (raw in text.split("\n")) {
        val line = raw.removeSuffix("\r")
        val heading = DAY_HEADING.matchEntire(line)
        if (heading != null) {
            val date = runCatching { LocalDate.parse(heading.groupValues[1]) }.getOrNull()
            current = if (date == null) null else mutableListOf<String>().also { sections[date] = it }
            continue
        }
        if (line.startsWith("#")) {
            current = null
            continue
        }
        current?.add(line)
    }
    return sections.mapValues { (_, lines) -> lines.dropLastWhile { it.isBlank() } }
}

/**
 * The new content of a month's file. Days in [window] are replaced by [days] (days without
 * data are dropped); days outside the window are kept exactly as they were, so late data
 * only ever changes recent days. Newest day first.
 */
fun mergeMonth(existing: String?, month: YearMonth, window: ClosedRange<LocalDate>, days: List<DayLog>, language: FileLanguage = FileLanguage.PT): String {
    val sections = (existing?.let(::parseSections) ?: emptyMap())
        .filterKeys { YearMonth.from(it) == month && it !in window }
        .toMutableMap()
    for (day in days) {
        if (YearMonth.from(day.date) != month || day.date !in window || !day.hasData) continue
        sections[day.date] = renderDay(day, language)
    }
    val out = header(month, language).toMutableList()
    for (date in sections.keys.sortedDescending()) {
        out += ""
        out += "### $date"
        out += sections.getValue(date)
    }
    return out.joinToString("\n") + "\n"
}

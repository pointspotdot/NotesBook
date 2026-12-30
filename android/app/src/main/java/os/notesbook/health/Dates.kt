// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import java.time.MonthDay
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import os.notesbook.health.log.NextBirthday
import os.notesbook.health.log.WeekDates

// How the notebook says a day.

/** "3 Dec", and the year when it's another than [today]'s. */
fun Words.shortDay(d: LocalDate, today: LocalDate = LocalDate.now()): String {
    val year = if (d.year == today.year) "" else " yyyy"
    return d.format(DateTimeFormatter.ofPattern("d MMM$year", locale)).replace(".", "")
}

/** "3 December 2026", or "3 de dezembro de 2026". */
fun Words.longDay(d: LocalDate): String = d.format(DateTimeFormatter.ofPattern(if (locale.language == "pt") "d 'de' MMMM 'de' yyyy" else "d MMMM yyyy", locale))

/** "3 December", or "3 de dezembro": a day of every year. */
fun Words.longDay(d: MonthDay): String = d.format(DateTimeFormatter.ofPattern(if (locale.language == "pt") "d 'de' MMMM" else "d MMMM", locale))

/** "December 2026", or "Dezembro de 2026": a month, over its days. */
fun Words.monthName(m: YearMonth): String = capital(m.format(DateTimeFormatter.ofPattern(if (locale.language == "pt") "MMMM 'de' yyyy" else "MMMM yyyy", locale)))

/** "21–27 December 2026"; with both months when the week has two. */
fun Words.weekRange(d: WeekDates): String {
    val pt = locale.language == "pt"
    val end = longDay(d.to)
    if (d.from.month == d.to.month) return "${d.from.dayOfMonth}–$end"
    val year = if (d.from.year == d.to.year) "" else if (pt) " 'de' yyyy" else " yyyy"
    return d.from.format(DateTimeFormatter.ofPattern((if (pt) "d 'de' MMMM" else "d MMMM") + year, locale)) + " – $end"
}

/** How long until a birthday when it's near, its day when it isn't, and the age it brings. */
fun Words.birthday(next: NextBirthday, today: LocalDate = LocalDate.now()): String {
    val left = ChronoUnit.DAYS.between(today, next.date)
    return listOfNotNull(if (left < 14) inDays(left) else shortDay(next.date, today), next.turns?.let(turns)).joinToString(", ")
}

fun Words.capital(s: String): String = s.replaceFirstChar { it.titlecase(locale) }

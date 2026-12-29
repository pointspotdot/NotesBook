// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import java.time.format.DateTimeFormatter

// How the notebook says a day.

/** "3 Dec", and the year when it's another than [today]'s. */
fun Words.shortDay(d: LocalDate, today: LocalDate = LocalDate.now()): String {
    val year = if (d.year == today.year) "" else " yyyy"
    return d.format(DateTimeFormatter.ofPattern("d MMM$year", locale)).replace(".", "")
}

/** "3 December 2026", or "3 de dezembro de 2026". */
fun Words.longDay(d: LocalDate): String = d.format(DateTimeFormatter.ofPattern(if (locale.language == "pt") "d 'de' MMMM 'de' yyyy" else "d MMMM yyyy", locale))

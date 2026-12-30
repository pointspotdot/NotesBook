// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.text.NumberFormat
import java.time.DayOfWeek
import java.time.format.TextStyle
import os.notesbook.health.log.HealthDay

/** How the numbers of the health are said. */
internal fun Words.whole(n: Double): String = NumberFormat.getIntegerInstance(locale).format(Math.round(n))
internal fun Words.tenths(n: Double) = NumberFormat.getInstance(locale).apply { maximumFractionDigits = 1 }.format(n) + " h"
internal fun Words.lasting(minutes: Int) = listOfNotNull((minutes / 60).takeIf { it > 0 }?.let { "$it h" }, (minutes % 60).takeIf { it > 0 }?.let { "$it min" }).joinToString(" ")

/** All that is known of a day; what wasn't recorded says so, for it isn't zero. */
internal fun Words.healthSaid(d: HealthDay) = listOfNotNull(
    "$steps ${d.steps?.let { whole(it.toDouble()) } ?: notRecorded}", "$sleep ${d.sleep?.let(::tenths) ?: notRecorded}",
).plus(d.workouts).plus(listOfNotNull(period.takeIf { d.period })).joinToString(" · ")

/** A day of the week by its number, 0 Sunday: "segunda", without its "-feira". */
internal fun Words.weekday(n: Int): String = DayOfWeek.of(if (n == 0) 7 else n).getDisplayName(TextStyle.FULL_STANDALONE, locale).removeSuffix("-feira")

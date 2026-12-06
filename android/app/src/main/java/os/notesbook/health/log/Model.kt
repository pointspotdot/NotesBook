// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** One workout session, as read from Health Connect. */
data class Workout(
    val start: Instant,
    val end: Instant,
    /** The offset the workout was recorded in: its times and day are shown in it. */
    val offset: ZoneOffset,
    /** The session title (e.g. Hevy's routine name) or a Portuguese name for its type. */
    val name: String,
    /** The app that wrote it, e.g. "Hevy" or "Samsung Health". */
    val source: String,
    val fromHevy: Boolean,
) {
    val duration: Duration get() = Duration.between(start, end)

    /** A workout belongs to the day it started, in the offset it was recorded in. */
    val day: LocalDate get() = start.atOffset(offset).toLocalDate()
}

/** What the app knows about one day. */
data class DayLog(
    val date: LocalDate,
    /** Total steps from Health Connect (already de-duplicated across phone and watch), or null if none. */
    val steps: Long?,
    val workouts: List<Workout>,
) {
    /** Days with no steps and no workouts are left out of the file. */
    val hasData: Boolean get() = (steps != null && steps > 0) || workouts.isNotEmpty()
}

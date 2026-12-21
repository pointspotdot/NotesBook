// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

// The Health Connect data the habits on the PC use, and the monthly file each type other than steps and
// exercise gets. NotesBook.json lists the types (`phone.dataTypes`) and names the files (`phone.dataFiles`);
// the app asks permission for those types only. The keys and labels match the PC's PHONE_TYPES (src/habits.ts).
// The format is shared with the PC service: see test/fixtures/phone-data-sleep.md in the repo.
//
//   - 2026-12-05 · duration 7.42 h
//   - 2026-12-04 · no data

enum class DataType(val key: String, val label: String, val unit: String) {
    STEPS("steps", "Steps", ""),
    EXERCISE("exercise", "Exercise", "min"),
    SLEEP("sleep", "Sleep", "h"),
    HYDRATION("hydration", "Hydration", "L"),
    WEIGHT("weight", "Weight", "kg"),
    RESTING_HEART_RATE("restingHeartRate", "Resting heart rate", "bpm"),
    DISTANCE("distance", "Distance", "km"),
    ACTIVE_CALORIES("activeCalories", "Active calories", "kcal"),
    /** Minutes of mindfulness sessions (meditation, breathing...): only where Health Connect has them (Android 15 and later). */
    MINDFULNESS("mindfulness", "Mindfulness", "min"),
    HEART_RATE_VARIABILITY("heartRateVariability", "Heart rate variability", "ms"),
    BODY_FAT("bodyFat", "Body fat", "%"),
    FLOORS_CLIMBED("floorsClimbed", "Floors climbed", ""),
    /**
     * The days of the period (`period 1`, with `flow 1`–`3` when the flow is known): for the cycle on the PC, not a habit.
     * Read when NotesBook.json lists it (the vault's cycle settings).
     */
    PERIOD("period", "Period", "");

    /** Steps and exercise go in the monthly log; the others in a file of their own. */
    val inLog: Boolean get() = this == STEPS || this == EXERCISE

    companion object {
        /** What an older NotesBook.json (without dataTypes) means: the log, as before. */
        val LOG = listOf(STEPS, EXERCISE)
        fun of(key: String): DataType? = entries.firstOrNull { it.key == key }
    }
}

/** One day of a data type: its summaries in the order written (e.g. "last" then "average"), or null for "no data". */
data class DataDay(val date: LocalDate, val values: Map<String, Double>?)

/** A number as the files write it: at most 2 decimals, no trailing zeros ("7.42", "61.2", "54"). */
fun formatAmount(v: Double): String =
    BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()

/** One day's line. */
fun renderDataLine(type: DataType, day: DataDay): String {
    val values = day.values?.takeIf { it.isNotEmpty() } ?: return "- ${day.date} · no data"
    val unit = if (type.unit.isEmpty()) "" else " ${type.unit}"
    return "- ${day.date} · " + values.entries.joinToString(" · ") { (k, v) -> "$k ${formatAmount(v)}$unit" }
}

private val DATA_LINE = Regex("""^- (\d{4}-\d{2}-\d{2}) · .*$""")

private fun dataHeader(type: DataType, month: YearMonth) = listOf(
    "# %s %04d-%02d (phone)".format(type.label, month.year, month.monthValue),
    "",
    "%% Written by the NotesBook app on the phone. Don't edit: the app rewrites this file. %%",
    "",
)

/**
 * The new content of a type's file for a month. Days in [window] are replaced by [days] (a day without data reads
 * "no data", never 0); days outside it are kept exactly as they were. Newest day first.
 */
fun mergeDataMonth(existing: String?, type: DataType, month: YearMonth, window: ClosedRange<LocalDate>, days: List<DataDay>): String {
    val lines = sortedMapOf<LocalDate, String>(compareByDescending { it })
    for (raw in existing?.split("\n").orEmpty()) {
        val line = raw.removeSuffix("\r")
        val m = DATA_LINE.matchEntire(line) ?: continue
        val date = runCatching { LocalDate.parse(m.groupValues[1]) }.getOrNull() ?: continue
        if (YearMonth.from(date) == month && date !in window) lines[date] = line
    }
    for (day in days) if (YearMonth.from(day.date) == month && day.date in window) lines[day.date] = renderDataLine(type, day)
    return (dataHeader(type, month) + lines.values).joinToString("\n") + "\n"
}

// --- Summaries per day (pure, so they can be tested without Health Connect) -----------------------------------

/**
 * Hours slept per day: the night, on the day you wake up (the day it ends). Sessions that overlap (the phone and the
 * watch both recording the same night) count once, and sessions less than an hour apart (waking up in the night) are
 * one night. A day's other, shorter sleep (a nap) isn't added to its night.
 */
fun sleepByDay(sessions: List<Pair<Instant, Instant>>, zone: ZoneId): Map<LocalDate, Double> {
    val gap = Duration.ofHours(1)
    // Each night: its end, and the time actually asleep (overlaps counted once, the gaps between sessions not at all).
    data class Night(var end: Instant, var asleep: Duration)
    val nights = mutableListOf<Night>()
    for ((start, end) in sessions.filter { it.second > it.first }.sortedBy { it.first }) {
        val last = nights.lastOrNull()
        when {
            last == null || start > last.end.plus(gap) -> nights += Night(end, Duration.between(start, end))
            end > last.end -> {
                last.asleep += Duration.between(maxOf(start, last.end), end)
                last.end = end
            }
        }
    }
    return nights.groupBy { it.end.atZone(zone).toLocalDate() }
        .mapValues { (_, list) -> list.maxOf { it.asleep.toMinutes() } / 60.0 }
}

/**
 * The last reading and the average of a day's readings (weight, resting heart rate, heart rate variability, body fat),
 * by the day they were taken.
 */
fun lastAndAverage(samples: List<Pair<Instant, Double>>, zone: ZoneId): Map<LocalDate, Map<String, Double>> =
    samples.groupBy { it.first.atZone(zone).toLocalDate() }.mapValues { (_, list) ->
        linkedMapOf("last" to list.maxBy { it.first }.second, "average" to list.sumOf { it.second } / list.size)
    }

/**
 * The days of the period: each day a period covers (from its start to its end, an end at midnight not counting the
 * day after), and each day with a flow reading. A day gets `period 1`, and `flow` with the day's heaviest flow when one
 * is known (Health Connect's 1 light, 2 medium, 3 heavy; 0, unknown, isn't written).
 */
fun periodByDay(periods: List<Pair<Instant, Instant>>, flows: List<Pair<Instant, Int>>, zone: ZoneId): Map<LocalDate, Map<String, Double>> {
    val days = sortedMapOf<LocalDate, LinkedHashMap<String, Double>>()
    for ((start, end) in periods) {
        val first = start.atZone(zone).toLocalDate()
        val last = maxOf(start, end.minusNanos(1)).atZone(zone).toLocalDate()
        var d = first
        while (d <= last) {
            days.getOrPut(d) { linkedMapOf("period" to 1.0) }
            d = d.plusDays(1)
        }
    }
    for ((time, flow) in flows) {
        val day = days.getOrPut(time.atZone(zone).toLocalDate()) { linkedMapOf("period" to 1.0) }
        if (flow > 0 && flow > (day["flow"] ?: 0.0)) day["flow"] = flow.toDouble()
    }
    return days
}
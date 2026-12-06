// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.Duration

/**
 * Two sessions are the same workout when they overlap by at least half of the shorter one.
 * (Any overlap at all would be too loose: a walk starting a minute before the gym session
 * ends is a different workout.)
 */
fun sameWorkout(a: Workout, b: Workout): Boolean {
    val overlap = Duration.between(maxOf(a.start, b.start), minOf(a.end, b.end))
    if (overlap.isNegative || overlap.isZero) return false
    val shorter = minOf(a.duration, b.duration)
    return overlap.multipliedBy(2) >= shorter
}

/**
 * Removes duplicates, e.g. the same session recorded by Hevy and by the watch.
 * Sessions are grouped when they are the same workout, directly or through a chain;
 * from each group the Hevy session is kept whole (name, times, source), otherwise the
 * earliest one. The result is sorted by start time.
 */
fun dedupe(workouts: List<Workout>): List<Workout> {
    val sorted = workouts.sortedWith(compareBy({ it.start }, { it.end }))
    val group = IntArray(sorted.size) { it }
    fun root(i: Int): Int {
        var r = i
        while (group[r] != r) r = group[r]
        return r
    }
    for (i in sorted.indices) {
        for (j in i + 1 until sorted.size) {
            if (sameWorkout(sorted[i], sorted[j])) group[root(j)] = root(i)
        }
    }
    return sorted.indices
        .groupBy { root(it) }
        .values
        .map { members -> members.map { sorted[it] }.let { ws -> ws.firstOrNull { it.fromHevy } ?: ws.first() } }
        .sortedWith(compareBy({ it.start }, { it.end }))
}

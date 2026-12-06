// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset

private val LISBON_WINTER = ZoneOffset.UTC
private val LISBON_SUMMER = ZoneOffset.ofHours(1)

fun workout(date: String, from: String, to: String, name: String, source: String, offset: ZoneOffset = LISBON_WINTER): Workout {
    val start = OffsetDateTime.parse("${date}T$from:00$offset".replace("Z", "+00:00")).toInstant()
    var end = OffsetDateTime.parse("${date}T$to:00$offset".replace("Z", "+00:00")).toInstant()
    if (end < start) end = end.plusSeconds(86_400) // crosses midnight
    return Workout(start, end, offset, name, source, fromHevy = source == "Hevy")
}

class DedupeTest {
    @Test
    fun `the same session from Hevy and the watch appears once, as Hevy's`() {
        val hevy = workout("2026-12-02", "18:05", "19:10", "Treino de força", "Hevy")
        val watch = workout("2026-12-02", "18:03", "19:12", "Treino de força", "Samsung Health")
        assertEquals(listOf(hevy), dedupe(listOf(watch, hevy)))
    }

    @Test
    fun `a short overlap is two different workouts`() {
        val gym = workout("2026-12-02", "18:00", "19:00", "Treino de força", "Hevy")
        val walk = workout("2026-12-02", "18:55", "19:40", "Caminhada", "Samsung Health")
        assertFalse(sameWorkout(gym, walk))
        assertEquals(listOf(gym, walk), dedupe(listOf(walk, gym)))
    }

    @Test
    fun `half of the shorter session is enough`() {
        val a = workout("2026-12-02", "10:00", "11:00", "A", "Samsung Health")
        val b = workout("2026-12-02", "10:30", "12:00", "B", "Samsung Health") // 30 of 60 min
        val c = workout("2026-12-02", "10:31", "12:00", "C", "Samsung Health") // 29 of 60 min
        assertTrue(sameWorkout(a, b))
        assertFalse(sameWorkout(a, c))
    }

    @Test
    fun `sessions that only touch are different`() {
        val a = workout("2026-12-02", "10:00", "11:00", "A", "Samsung Health")
        val b = workout("2026-12-02", "11:00", "12:00", "B", "Samsung Health")
        assertEquals(2, dedupe(listOf(a, b)).size)
    }

    @Test
    fun `three sessions overlapping in a chain become one, keeping Hevy`() {
        val watch = workout("2026-12-02", "17:50", "18:40", "Exercício", "Samsung Health")
        val hevy = workout("2026-12-02", "18:00", "19:00", "Pernas", "Hevy")
        val phone = workout("2026-12-02", "18:30", "19:20", "Exercício", "Samsung Health")
        assertEquals(listOf(hevy), dedupe(listOf(phone, watch, hevy)))
    }

    @Test
    fun `without Hevy, the earliest session is kept`() {
        val a = workout("2026-12-02", "07:00", "07:30", "Corrida", "Samsung Health")
        val b = workout("2026-12-02", "07:01", "07:31", "Corrida", "Google Fit")
        assertEquals(listOf(a), dedupe(listOf(b, a)))
    }

    @Test
    fun `a workout crossing midnight belongs to the day it started`() {
        val late = workout("2026-12-02", "23:30", "00:30", "Caminhada", "Samsung Health")
        assertEquals(LocalDate.parse("2026-12-02"), late.day)
    }

    @Test
    fun `the day is the one in the offset the workout was recorded in`() {
        // 00:30 in summer time (+01:00) is still 23:30 UTC of the day before.
        val w = workout("2026-07-15", "00:30", "01:00", "Corrida", "Samsung Health", LISBON_SUMMER)
        assertEquals(LocalDate.parse("2026-07-15"), w.day)
    }
}

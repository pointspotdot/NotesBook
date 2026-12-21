// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.YearMonth

private fun d(s: String) = LocalDate.parse(s)
private val DEC = YearMonth.of(2026, 12)

/** The data behind test/fixtures/phone-log.md, shared with the PC service's tests. */
private val fixtureDays = listOf(
    DayLog(
        d("2026-12-02"), 7421,
        listOf(
            workout("2026-12-02", "18:05", "19:10", "Treino de força", "Hevy"),
            workout("2026-12-02", "20:30", "21:00", "Caminhada", "Samsung Health"),
        ),
    ),
    DayLog(d("2026-12-01"), 3120, listOf(workout("2026-12-01", "07:30", "08:00", "Corrida", "Samsung Health"))),
)

class MonthFileTest {
    @Test
    fun `writes exactly the shared example the PC service reads`() {
        // Gradle runs unit tests in android/app, so the repo root is two levels up.
        val fixture = File("../../test/fixtures/phone-log.md").readText()
        assertEquals(fixture, mergeMonth(null, DEC, d("2026-11-26")..d("2026-12-02"), fixtureDays))
    }

    @Test
    fun `in English, writes exactly the shared English example (workout names come from the reader, in the same language)`() {
        val fixture = File("../../test/fixtures/phone-log-en.md").readText()
        val names = mapOf("Treino de força" to "Strength training", "Caminhada" to "Walking", "Corrida" to "Running")
        val days = fixtureDays.map { day -> day.copy(workouts = day.workouts.map { it.copy(name = names.getValue(it.name)) }) }
        assertEquals(fixture, mergeMonth(null, DEC, d("2026-11-26")..d("2026-12-02"), days, FileLanguage.EN))
    }

    @Test
    fun `an unchanged day gives exactly the same file, so nothing is written`() {
        val window = d("2026-11-26")..d("2026-12-02")
        val first = mergeMonth(null, DEC, window, fixtureDays)
        assertEquals(first, mergeMonth(first, DEC, window, fixtureDays))
    }

    @Test
    fun `late data replaces only the days in the window`() {
        val old = mergeMonth(null, DEC, d("2026-12-01")..d("2026-12-07"), listOf(
            DayLog(d("2026-12-01"), 1000, emptyList()),
            DayLog(d("2026-12-05"), 2000, emptyList()),
        ))
        // A week later: Dec 1 is outside the window and stays; Dec 5 is corrected; Dec 10 is new.
        val new = mergeMonth(old, DEC, d("2026-12-04")..d("2026-12-10"), listOf(
            DayLog(d("2026-12-05"), 2500, listOf(workout("2026-12-05", "18:00", "19:00", "Pernas", "Hevy"))),
            DayLog(d("2026-12-10"), 800, emptyList()),
        ))
        val sections = parseSections(new)
        assertEquals(listOf(d("2026-12-10"), d("2026-12-05"), d("2026-12-01")), sections.keys.toList().let { k -> k.sortedDescending() })
        assertEquals(listOf("- Passos: 1000"), sections[d("2026-12-01")])
        assertEquals(listOf("- Passos: 2500", "- 18:00–19:00 · Pernas · Hevy · 60 min"), sections[d("2026-12-05")])
        assertTrue("newest first", new.indexOf("### 2026-12-10") < new.indexOf("### 2026-12-05"))
    }

    @Test
    fun `a day whose data disappeared is removed, if it is in the window`() {
        val old = mergeMonth(null, DEC, d("2026-12-01")..d("2026-12-07"), listOf(DayLog(d("2026-12-03"), 500, emptyList())))
        val new = mergeMonth(old, DEC, d("2026-12-01")..d("2026-12-07"), listOf(DayLog(d("2026-12-03"), null, emptyList())))
        assertFalse(new.contains("2026-12-03"))
    }

    @Test
    fun `days with no steps and no workouts are left out`() {
        val text = mergeMonth(null, DEC, d("2026-12-01")..d("2026-12-07"), listOf(
            DayLog(d("2026-12-02"), 0, emptyList()),
            DayLog(d("2026-12-03"), null, emptyList()),
            DayLog(d("2026-12-04"), 0, listOf(workout("2026-12-04", "10:00", "10:30", "Ioga", "Samsung Health"))),
        ))
        assertEquals(setOf(d("2026-12-04")), parseSections(text).keys)
        // A workout day without steps has no steps line (no data), never "Passos: 0".
        assertTrue(text.contains("### 2026-12-04\n- 10:00–10:30 · Ioga"))
        assertFalse(text.contains("Passos: 0"))
    }

    @Test
    fun `a window crossing into a new month only puts each day in its own month's file`() {
        val window = d("2026-11-28")..d("2026-12-04")
        val days = listOf(DayLog(d("2026-11-29"), 4000, emptyList()), DayLog(d("2026-12-02"), 6000, emptyList()))
        val nov = mergeMonth(null, YearMonth.of(2026, 11), window, days)
        val dec = mergeMonth(null, DEC, window, days)
        assertEquals(setOf(d("2026-11-29")), parseSections(nov).keys)
        assertEquals(setOf(d("2026-12-02")), parseSections(dec).keys)
        assertTrue(nov.startsWith("# Treinos 2026-11 (telemóvel)\n"))
    }

    @Test
    fun `titles can't break the format`() {
        val w = workout("2026-12-02", "18:00", "19:00", "Push\nday  %%x%%", "Hevy")
        assertEquals(listOf("- Passos: 10", "- 18:00–19:00 · Push day %x% · Hevy · 60 min"), renderDay(DayLog(d("2026-12-02"), 10, listOf(w))))
    }

    @Test
    fun `only the app's own monthly files are owned`() {
        val mine = PhoneLayout.parse(File("../../test/fixtures/notesbook.json").readText())
        assertEquals("2026-12 Treinos (telemóvel).md", mine.monthFileName(DEC))
        assertTrue(mine.isOwnedFileName("2026-12 Treinos (telemóvel).md"))
        assertTrue(mine.isOwnedFileName("2026-12 Treinos (telemóvel).md")) // NFD spelling of the same name
        for (name in listOf(
            "2026-12 Treinos.md", // my own training log
            "2026-12 Treinos (telemóvel).md.bak",
            "2026-12 Treinos (telemóvel) 1.md",
            "2026-13 Treinos (telemóvel).md",
            "2026-12-02.md",
            "../2026-12 Treinos (telemóvel).md",
            "Hábitos.md",
        )) assertFalse(name, mine.isOwnedFileName(name))
    }

    @Test
    fun `a type not read keeps its lines, so with only the workouts read the steps stay`() {
        val window = d("2026-12-01")..d("2026-12-02")
        val existing = mergeMonth(null, DEC, window, fixtureDays)
        // Steps not allowed: the days read have workouts only (a new one on the 2nd, none on the 1st).
        val read = listOf(
            DayLog(d("2026-12-02"), null, listOf(workout("2026-12-02", "18:05", "19:10", "Treino de força", "Hevy"))),
            DayLog(d("2026-12-01"), null, emptyList()),
        )
        val next = mergeMonth(existing, DEC, window, read, kept = setOf(DataType.STEPS))
        val sections = parseSections(next)
        assertEquals(listOf("- Passos: 7421", "- 18:05–19:10 · Treino de força · Hevy · 65 min"), sections[d("2026-12-02")])
        assertEquals(listOf("- Passos: 3120"), sections[d("2026-12-01")])
        // And workouts not allowed: the workouts stay, the steps are new.
        val steps = listOf(DayLog(d("2026-12-01"), 4000, emptyList()))
        assertEquals(listOf("- Passos: 4000", "- 07:30–08:00 · Corrida · Samsung Health · 30 min"), parseSections(mergeMonth(existing, DEC, window, steps, kept = setOf(DataType.EXERCISE)))[d("2026-12-01")])
    }
}

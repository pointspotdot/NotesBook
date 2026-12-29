// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** The habits counted as on the PC (test/habitRecords.test.ts writes the examples). */
class HomePageTest {
    private val file = Json(File("../../test/fixtures/home-page.json").readText()).document() as Map<*, *>
    private val habits = (file["habits"] as List<*>).map { h ->
        val m = h as Map<*, *>
        val target = m["target"] as? Map<*, *>
        DayHabit(
            m["name"] as String, m["property"] as String, m["property"] as String, m["type"] as String, "any", m["when"] as String, target?.get("property") as? String, target?.get("default") as? Double,
            restDays = (m["restDays"] as List<*>).map { (it as Double).toInt() }, perWeek = (m["perWeek"] as? Double)?.toInt(),
        )
    }
    private val goals = (file["goals"] as Map<*, *>).entries.associate { (k, v) -> k as String to v as Double }
    private val first = LocalDate.parse(file["first"] as String)
    private val marks = (file["notes"] as List<*>).withIndex().mapNotNull { (i, n) -> (n as? String)?.let { first.plusDays(i.toLong()) to HomePage.marks(it, habits) } }.toMap()

    @Test fun `the days in a row and the longest run`() = assertEquals(
        (file["records"] as List<*>).map { r -> (r as Map<*, *>).let { HabitRecord(it["name"] as String, (it["current"] as Double).toInt(), (it["best"] as Double).toInt(), it["weeks"] as Boolean) } },
        HomePage.records(habits, marks, first, first.plusDays((file["notes"] as List<*>).size - 1L), goals),
    )

    @Test fun `how many habits each day had`() = assertEquals(
        (file["days"] as List<*>).withIndex().mapNotNull { (i, d) -> (d as? Map<*, *>)?.let { first.plusDays(i.toLong()) to HabitDay((it["done"] as Double).toInt(), (it["of"] as Double).toInt()) } }.toMap(),
        marks.mapValues { (d, m) -> HomePage.day(d, m, habits, goals) },
    )

    @Test fun `the signs of a day are the PC's`() {
        val said = (Json(File("../../test/fixtures/home-signs.json").readText()).document() as List<*>).map { it as Map<*, *> }
        assertEquals(said.map { it["signs"] }, said.map { HomePage.signs(it["text"] as String) })
        assertEquals(HomePage.SIGNS.keys, said.flatMap { it["signs"] as List<*> }.toSet())
    }

    @Test fun `this day in other years`() {
        assertEquals(listOf(2025, 2024).map { LocalDate.of(it, 12, 25) }, HomePage.yearsBefore(LocalDate.of(2026, 12, 25), 2024))
        assertEquals(listOf(LocalDate.of(2024, 2, 29)), HomePage.yearsBefore(LocalDate.of(2028, 2, 29), 2023))
        assertEquals(emptyList<LocalDate>(), HomePage.yearsBefore(LocalDate.of(2026, 1, 1), 2030))
    }

    @Test fun `a day of a habit is done, short of it, or nothing`() {
        val water = DayHabit("Water", "water", "water", "number", "highest", "atLeast", null, 2.0)
        assertEquals(listOf(0, 0, 1, 2), listOf("", "0", "1.2", "2").map { HomePage.level(water, it, 2.0) })
        val sugar = DayHabit("Sugar", "sugar", "sugar", "checkbox", "any", "unticked", null, null)
        assertEquals(listOf(2, 0), listOf("false", "true").map { HomePage.level(sugar, it, null) })
    }

    @Test fun `a rest day is said in the note, and taken back`() {
        assertEquals("---\nh: 1\nrest: true\n---\n", DayNote.withDayOff("---\nh: 1\n---\n", true))
        assertEquals("---\nrest: false\n---\n", DayNote.withDayOff("---\nrest: true\n---\n", false))
        assertEquals("---\nh: 1\n---\n", DayNote.withDayOff("---\nh: 1\n---\n", false))
        assertEquals("---\nrest: true\n---\nWords", DayNote.withDayOff("Words", true))
        assertEquals(true, HomePage.marks("---\nrest: true\n---\n", emptyList()).rest)
    }

    @Test fun `a habit's squares begin with the first note, within half a year and three`() {
        val today = LocalDate.of(2026, 12, 28)
        val half = today.minusWeeks(25)
        assertEquals(half, HomePage.firstDrawn(emptySet(), today))
        assertEquals(half, HomePage.firstDrawn(setOf(today.minusDays(3), today), today))
        assertEquals(LocalDate.of(2026, 1, 5), HomePage.firstDrawn(setOf(today, LocalDate.of(2026, 1, 5)), today))
        assertEquals(today.minusDays(HomePage.DAYS), HomePage.firstDrawn(setOf(LocalDate.of(2019, 1, 1)), today))
    }
}

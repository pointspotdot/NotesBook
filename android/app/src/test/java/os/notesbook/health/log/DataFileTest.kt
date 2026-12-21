// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

private fun d(s: String) = LocalDate.parse(s)
private val DEC = YearMonth.of(2026, 12)
private val LISBON = ZoneId.of("Europe/Lisbon")
private fun at(s: String) = Instant.parse(s)

class DataFileTest {
    @Test
    fun `writes the shared example of a data file, byte for byte`() {
        // Gradle runs unit tests in android/app, so the repo root is two levels up.
        val fixture = File("../../test/fixtures/phone-data-sleep.md").readText()
        val days = listOf(
            DataDay(d("2026-12-03"), mapOf("duration" to 6.083)),
            DataDay(d("2026-12-04"), null),
            DataDay(d("2026-12-05"), mapOf("duration" to 7.42)),
        )
        assertEquals(fixture, mergeDataMonth(null, DataType.SLEEP, DEC, d("2026-12-03")..d("2026-12-05"), days))
    }

    @Test
    fun `a day without data reads no data, never 0, and days outside the window are kept as they were`() {
        val before = "# Sleep 2026-12 (phone)\n\n%% x %%\n\n- 2026-12-02 · duration 8 h\n- 2026-12-01 · duration 5 h\n"
        val next = mergeDataMonth(before, DataType.SLEEP, DEC, d("2026-12-02")..d("2026-12-03"), listOf(DataDay(d("2026-12-02"), null), DataDay(d("2026-12-03"), emptyMap())))
        assertTrue(next.endsWith("- 2026-12-03 · no data\n- 2026-12-02 · no data\n- 2026-12-01 · duration 5 h\n"))
        // Running again changes nothing; other months' days are left out.
        assertEquals(next, mergeDataMonth(next, DataType.SLEEP, DEC, d("2026-12-02")..d("2026-12-03"), listOf(DataDay(d("2026-12-02"), null), DataDay(d("2026-12-03"), null), DataDay(d("2026-11-30"), null))))
    }

    @Test
    fun `numbers with at most 2 decimals, the summaries in order, with the unit`() {
        assertEquals("- 2026-12-05 · last 61.2 kg · average 61.35 kg", renderDataLine(DataType.WEIGHT, DataDay(d("2026-12-05"), linkedMapOf("last" to 61.2, "average" to 61.35))))
        assertEquals("- 2026-12-05 · total 1.5 L", renderDataLine(DataType.HYDRATION, DataDay(d("2026-12-05"), mapOf("total" to 1.5000001))))
        assertEquals("- 2026-12-05 · last 21.4 % · average 21.45 %", renderDataLine(DataType.BODY_FAT, DataDay(d("2026-12-05"), linkedMapOf("last" to 21.4, "average" to 21.45))))
        assertEquals("- 2026-12-05 · total 12", renderDataLine(DataType.FLOORS_CLIMBED, DataDay(d("2026-12-05"), mapOf("total" to 12.0))))
        assertEquals("- 2026-12-05 · total 15 min", renderDataLine(DataType.MINDFULNESS, DataDay(d("2026-12-05"), mapOf("total" to 15.0))))
        assertEquals("- 2026-12-05 · last 48 ms · average 52.5 ms", renderDataLine(DataType.HEART_RATE_VARIABILITY, DataDay(d("2026-12-05"), linkedMapOf("last" to 48.0, "average" to 52.5))))
        assertEquals("54", formatAmount(54.0))
        assertEquals("0.33", formatAmount(1.0 / 3))
    }

    @Test
    fun `a night belongs to the day you wake up, and the watch and phone recording it count once`() {
        val night = at("2026-12-04T23:30:00Z") to at("2026-12-05T07:00:00Z")
        val watch = at("2026-12-04T23:45:00Z") to at("2026-12-05T06:55:00Z")
        val nap = at("2026-12-05T15:00:00Z") to at("2026-12-05T15:30:00Z")
        assertEquals(mapOf(d("2026-12-05") to 7.5), sleepByDay(listOf(night, watch, nap), LISBON))
        // Awake for 40 minutes in the night: one night of 7 h asleep.
        val first = at("2026-12-04T23:00:00Z") to at("2026-12-05T03:00:00Z")
        val second = at("2026-12-05T03:40:00Z") to at("2026-12-05T06:40:00Z")
        assertEquals(mapOf(d("2026-12-05") to 7.0), sleepByDay(listOf(second, first), LISBON))
        // A night that ends after midnight, local time, counts for that day.
        assertEquals(setOf(d("2026-12-06")), sleepByDay(listOf(at("2026-12-05T23:00:00Z") to at("2026-12-06T00:30:00Z")), LISBON).keys)
        assertEquals(emptyMap<LocalDate, Double>(), sleepByDay(listOf(at("2026-12-05T07:00:00Z") to at("2026-12-05T07:00:00Z")), LISBON))
    }

    @Test
    fun `weight and resting heart rate - the day's last reading and the average`() {
        val r = lastAndAverage(listOf(at("2026-12-05T20:00:00Z") to 61.0, at("2026-12-05T07:00:00Z") to 62.0, at("2026-12-04T07:00:00Z") to 60.0), LISBON)
        assertEquals(mapOf("last" to 61.0, "average" to 61.5), r[d("2026-12-05")])
        assertEquals(listOf("last", "average"), r.getValue(d("2026-12-05")).keys.toList())
        assertEquals(mapOf("last" to 60.0, "average" to 60.0), r[d("2026-12-04")])
    }
}

class DataLayoutTest {
    private val json = """{"version":1,"phone":{"folder":"Health/Phone","logFile":"YYYY-MM Phone log.md","statusFile":"Phone app status.md",
        "dataTypes":["steps","sleep","hydration","bloodPressure"],
        "dataFiles":{"sleep":"YYYY-MM Sleep (phone).md","hydration":"YYYY-MM Hydration (phone).md","weight":"YYYY-MM Weight (phone).md"}},"home":"Home.md"}"""

    @Test
    fun `NotesBook json lists the data types the habits use, and names their files`() {
        val layout = PhoneLayout.parse(json)
        // Types this app doesn't know are skipped; a file for a type not in use is ignored.
        assertEquals(listOf(DataType.STEPS, DataType.SLEEP, DataType.HYDRATION), layout.dataTypes)
        assertEquals(listOf(DataType.SLEEP, DataType.HYDRATION), layout.fileTypes)
        assertTrue(layout.usesLog)
        assertEquals("2026-12 Sleep (phone).md", layout.dataFileName(DataType.SLEEP, DEC))
        assertTrue(layout.isOwnedFileName("2026-12 Sleep (phone).md"))
        assertTrue(layout.isOwnedFileName("2026-12 Phone log.md"))
        assertFalse(layout.isOwnedFileName("2026-12 Weight (phone).md"))
        assertFalse(layout.isOwnedFileName("2026-13 Sleep (phone).md"))
    }

    @Test
    fun `an older NotesBook json without data types means steps and exercise, as before`() {
        val old = PhoneLayout.parse("""{"phone":{"folder":"Health/Phone","logFile":"YYYY-MM Phone log.md","statusFile":"Phone app status.md"}}""")
        assertEquals(DataType.LOG, old.dataTypes)
        assertEquals(emptyList<DataType>(), old.fileTypes)
        // Habits that use no phone data: no log either.
        assertFalse(PhoneLayout.parse(json.replace(""""steps","sleep",""", """"sleep",""")).usesLog)
    }

    @Test
    fun `a data file name must be a md name with the month, and differ from the others`() {
        for (bad in listOf("Sleep.md", "YYYY-MM Sleep", "YYYY-MM Phone log.md", "../YYYY-MM Sleep.md")) {
            assertThrows(IllegalArgumentException::class.java) { PhoneLayout.parse(json.replace("YYYY-MM Sleep (phone).md", bad)) }
        }
    }

    @Test
    fun `a period's days run from its start to its end, with the heaviest flow of each`() {
        // 2 to 4 December, ending at midnight (the 5th doesn't count); a flow reading on the 3rd and one on the 7th alone.
        val days = periodByDay(
            listOf(at("2026-12-02T08:00:00Z") to at("2026-12-05T00:00:00Z")),
            listOf(at("2026-12-03T09:00:00Z") to 1, at("2026-12-03T20:00:00Z") to 3, at("2026-12-04T09:00:00Z") to 0, at("2026-12-07T09:00:00Z") to 2),
            LISBON,
        )
        assertEquals(listOf(d("2026-12-02"), d("2026-12-03"), d("2026-12-04"), d("2026-12-07")), days.keys.toList())
        assertEquals(mapOf("period" to 1.0, "flow" to 3.0), days[d("2026-12-03")])
        assertEquals(mapOf("period" to 1.0), days[d("2026-12-04")])
        assertEquals("- 2026-12-03 · period 1 · flow 3", renderDataLine(DataType.PERIOD, DataDay(d("2026-12-03"), days[d("2026-12-03")])))
    }
}

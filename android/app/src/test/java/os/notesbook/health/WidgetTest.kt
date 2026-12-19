// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import os.notesbook.health.log.PcAlert
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant
import java.time.ZoneId

class WidgetTest {
    private val zone = ZoneId.of("Europe/Lisbon")
    private val now = Instant.parse("2026-12-19T13:30:00Z")

    @Test fun `a tap shows syncing until the next sync, for two minutes at most`() {
        val tap = now.minusSeconds(30)
        assertTrue(WidgetText.syncing(tap, now.minusSeconds(3600), now))
        assertTrue("never synced before", WidgetText.syncing(tap, null, now))
        assertFalse("synced since", WidgetText.syncing(tap, now.minusSeconds(5), now))
        assertFalse("too long ago", WidgetText.syncing(now.minusSeconds(180), now.minusSeconds(3600), now))
        assertFalse(WidgetText.syncing(null, now.minusSeconds(3600), now))
    }

    @Test fun `the PC row shows the latest, an older one while the newer is on its way, or none`() {
        val last = Instant.parse("2026-12-19T13:27:00Z")
        assertEquals(WidgetText.PcLine("Today at 13:27 · the latest", "green"), WidgetText.pc(last, last, now, zone))
        assertEquals(WidgetText.PcLine("Today at 11:02", "grey"), WidgetText.pc(Instant.parse("2026-12-19T11:02:00Z"), last, now, zone))
        assertEquals(WidgetText.PcLine("Nothing received yet", "amber"), WidgetText.pc(null, last, now, zone))
    }

    @Test fun `the third row of the PC items says how many more when they do not fit`() {
        val item = PcAlert("a", "review", "blue", "This week's review is ready", null)
        assertEquals("This week's review is ready", WidgetText.itemText(item, 0, 3, 3))
        assertEquals("This week's review is ready", WidgetText.itemText(item, 2, 3, 3))
        assertEquals("3 more on the PC: open the app", WidgetText.itemText(item, 2, 5, 3))
    }

    @Test fun `the compact layout keeps it short`() {
        val last = Instant.parse("2026-12-19T13:27:00Z")
        assertEquals("13:27", WidgetText.time(last, now, zone, compact = true))
        assertEquals("Yesterday at 13:27", WidgetText.time(last.minusSeconds(86400), now, zone, compact = true))
        assertEquals(WidgetText.PcLine("13:27", "green"), WidgetText.pc(last, last, now, zone, compact = true))
        assertEquals(WidgetText.PcLine("None yet", "amber"), WidgetText.pc(null, last, now, zone, compact = true))
        assertEquals("1 on the PC", WidgetText.itemsCount(1))
        assertEquals("3 on the PC", WidgetText.itemsCount(3))
        val blue = PcAlert("a", "review", "blue", "Review", null)
        val red = PcAlert("b", "failed", "red", "Failed", null)
        assertEquals("red", WidgetText.mostUrgent(listOf(blue, red)))
        assertEquals("blue", WidgetText.mostUrgent(listOf(blue)))
    }

    @Test fun `the phone row's dot is the pill's colour`() {
        assertEquals("green", WidgetText.levelColour(SyncLevel.OK))
        assertEquals("amber", WidgetText.levelColour(SyncLevel.WARNING))
        assertEquals("red", WidgetText.levelColour(SyncLevel.ERROR))
    }

    /** The widget's colour resources are Palette.kt's, light and dark. */
    @Test fun `colours match the palette`() {
        val res = listOf("src/main/res", "app/src/main/res").map(::File).first { it.exists() }
        fun colours(dir: String) = Regex("""<color name="nb_widget_(\w+)">#([0-9A-Fa-f]{6})</color>""")
            .findAll(File(res, "$dir/widget_colors.xml").readText()).associate { it.groupValues[1] to it.groupValues[2].uppercase() }
        fun hex(c: Int) = "%06X".format(c and 0xFFFFFF)
        for ((dir, p) in listOf("values" to Palette.LIGHT, "values-night" to Palette.DARK)) {
            val expected = mapOf(
                "card" to p.card, "line" to p.line, "text" to p.text, "muted" to p.muted,
                "ok" to p.ok, "warn" to p.warn, "err" to p.err, "info" to p.info,
            ).mapValues { hex(it.value) }
            assertEquals(dir, expected, colours(dir))
        }
    }
}

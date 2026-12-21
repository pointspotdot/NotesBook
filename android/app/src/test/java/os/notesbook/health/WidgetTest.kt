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

    @Test fun `the status line says whether the data is on the PC, and what to do when it is not`() {
        val last = Instant.parse("2026-12-19T13:27:00Z")
        val older = Instant.parse("2026-12-19T11:57:00Z")
        assertEquals(WidgetText.PathLine("Your data is on the PC", "green"), WidgetText.path(last, last, null, now, false))
        assertEquals(WidgetText.PathLine("On its way to the PC", "grey"), WidgetText.path(older, last, last, now, false))
        assertEquals("an hour after the first sync it doesn't have",
            WidgetText.PathLine("Not on the PC yet · tap ↗ to send it", "amber"), WidgetText.path(older, last, older.plusSeconds(60), now, false))
        assertEquals(WidgetText.PathLine("Not on the PC", "amber"), WidgetText.path(null, last, older, now, true))
        assertEquals(WidgetText.PathLine("On its way", "grey"), WidgetText.path(older, last, last, now, true))
        assertEquals(WidgetText.PathLine("On the PC", "green"), WidgetText.path(last, last, null, now, true))
        assertEquals(WidgetText.PathLine("Nothing synced yet", "grey"), WidgetText.path(null, null, null, now, false))
        assertEquals("the app names its button",
            WidgetText.PathLine("Not on the PC yet · tap Open Home to send it", "amber"),
            WidgetText.path(older, last, older.plusSeconds(60), now, openHome = "Open Home"))
    }

    @Test fun `the third row of the PC items says how many more when they do not fit`() {
        val item = PcAlert("a", "review", "blue", "This week's review is ready", null)
        assertEquals("This week's review is ready", WidgetText.itemText(item, 0, 3, 3))
        assertEquals("This week's review is ready", WidgetText.itemText(item, 2, 3, 3))
        assertEquals("3 more on the PC: open the app", WidgetText.itemText(item, 2, 5, 3))
    }

    @Test fun `the compact layout counts the PC's items, with the most urgent's colour`() {
        assertEquals("1 thing needs attention on the PC", WidgetText.itemsCount(1))
        assertEquals("3 things need attention on the PC", WidgetText.itemsCount(3))
        val blue = PcAlert("a", "review", "blue", "Review", null)
        val red = PcAlert("b", "failed", "red", "Failed", null)
        assertEquals("red", WidgetText.mostUrgent(listOf(blue, red)))
        assertEquals("blue", WidgetText.mostUrgent(listOf(blue)))
    }

    @Test fun `the PC saying the phone's files are late, or that it hasn't synced, is left to the status line`() {
        val files = PcAlert("phone-files", "phoneFiles", "amber", "The phone's files haven't reached this PC", null)
        val sync = PcAlert("phone-sync", "phoneSync", "amber", "The phone app hasn't synced for over 2 days", null)
        val review = PcAlert("review", "review", "blue", "This week's review is ready", null)
        assertEquals(listOf(review), WidgetText.items(listOf(files, sync, review)))
    }

    @Test fun `the status line says when the phone hasn't synced for a day, before anything else`() {
        val old = Instant.parse("2026-12-17T10:00:00Z")
        assertEquals(WidgetText.PathLine("Last synced 2 days ago · tap ⟳ to sync", "amber"), WidgetText.path(old, old, null, now, false))
        assertEquals(WidgetText.PathLine("Not synced", "amber"), WidgetText.path(null, old, old, now, true))
        assertEquals("the app names its button",
            WidgetText.PathLine("Last synced 2 days ago · tap Sync now to sync", "amber"), WidgetText.path(old, old, null, now, syncNow = "Sync now"))
        val day = now.minus(java.time.Duration.ofHours(23))
        assertEquals("not before a day", "green", WidgetText.path(day, day, null, now).colour)
    }

    @Test fun `the status line shows only with something to do, or to say all is well`() {
        val green = WidgetText.PathLine("Your data is on the PC", "green")
        val amber = WidgetText.PathLine("Not on the PC", "amber")
        assertFalse("the items take its place", WidgetText.showsPath(green, 1))
        assertTrue("all is well, said once", WidgetText.showsPath(green, 0))
        assertTrue(WidgetText.showsPath(amber, 2))
        assertTrue(WidgetText.showsPath(amber, 0))
    }

    @Test fun `the single line shows the app's name when all is well, and what to do otherwise`() {
        val green = WidgetText.PathLine("On the PC", "green")
        val amber = WidgetText.PathLine("Not on the PC", "amber")
        val grey = WidgetText.PathLine("On its way", "grey")
        // Nothing to do: on the PC, or on its way there. The name and a green bar, no pill.
        assertTrue(WidgetText.allGood(SyncLevel.OK, syncing = false, green))
        assertTrue(WidgetText.allGood(SyncLevel.OK, syncing = false, grey))
        // Something to do, late, failed or syncing: the pill and the line stay.
        assertFalse(WidgetText.allGood(SyncLevel.OK, syncing = false, amber))
        assertFalse(WidgetText.allGood(SyncLevel.OK, syncing = true, green))
        assertFalse(WidgetText.allGood(SyncLevel.WARNING, syncing = false, green))
        assertFalse(WidgetText.allGood(SyncLevel.ERROR, syncing = false, grey))
        // Only something to do is said in words: "On its way" never shows, even while syncing.
        assertTrue(WidgetText.compactTodo(amber))
        assertFalse(WidgetText.compactTodo(grey))
        assertFalse(WidgetText.compactTodo(green))
    }

    @Test fun `the settings' opacity in percent becomes an image alpha`() {
        assertEquals(255, WidgetText.alpha(100))
        assertEquals(0, WidgetText.alpha(0))
        assertEquals(128, WidgetText.alpha(50))
        assertEquals("out of range is clamped", 255, WidgetText.alpha(140))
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

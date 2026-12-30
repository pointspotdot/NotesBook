// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import os.notesbook.health.log.DataType
import os.notesbook.health.log.Divider
import java.time.Instant
import java.time.ZoneId

class ScreenTextTest {
    private val lisbon = ZoneId.of("Europe/Lisbon")
    private val now = Instant.parse("2026-12-02T23:35:00Z") // 23:35 in Lisbon (winter, UTC+0)

    @Test fun localTime() {
        assertEquals("Today at 22:46", ScreenText.localTime(Instant.parse("2026-12-02T22:46:00Z"), now, lisbon))
        assertEquals("Yesterday at 08:05", ScreenText.localTime(Instant.parse("2026-12-01T08:05:00Z"), now, lisbon))
        assertEquals("28 Nov at 21:00", ScreenText.localTime(Instant.parse("2026-11-28T21:00:00Z"), now, lisbon))
        assertEquals("Never", ScreenText.localTime(null, now, lisbon))
        // The day is the local one, not UTC's.
        val tokyo = ZoneId.of("Asia/Tokyo")
        assertEquals("Today at 07:46", ScreenText.localTime(Instant.parse("2026-12-02T22:46:00Z"), now, tokyo))
    }

    @Test fun aFolderIsCalledAsItsSection() {
        val sections = listOf(Divider("Making", "Crafts", "", "crafts"), Divider("", "", "", "list"), Divider("Work/Deep", "Not this one", "", "list"))
        fun place(folder: String) = ScreenText.place(folder, sections, "Loose notes")
        assertEquals("Crafts", place("Making"))
        assertEquals("Crafts / Projects / Old", place("Making/Projects/Old"))
        // A folder with no section keeps its own name, and a note in none is loose.
        assertEquals("Work / Deep", place("Work/Deep"))
        assertEquals("Loose notes", place(""))
    }

    @Test fun pillText() {
        assertEquals("synced", ScreenText.pillText(SyncLevel.OK, now))
        assertEquals("late", ScreenText.pillText(SyncLevel.WARNING, now))
        assertEquals("never synced", ScreenText.pillText(SyncLevel.WARNING, null))
        assertEquals("failed", ScreenText.pillText(SyncLevel.ERROR, now))
    }

    @Test fun relative() {
        assertEquals("Just now", ScreenText.relative(now.minusSeconds(20), now))
        assertEquals("49 min ago", ScreenText.relative(now.minusSeconds(49 * 60), now))
        assertEquals("3 h ago", ScreenText.relative(now.minusSeconds(3 * 3600 + 59 * 60), now))
        assertEquals("1 day ago", ScreenText.relative(now.minusSeconds(30 * 3600), now))
        assertEquals("4 days ago", ScreenText.relative(now.minusSeconds(4 * 86_400), now))
        assertEquals("", ScreenText.relative(null, now))
    }

    @Test fun level() {
        assertEquals(SyncLevel.OK, ScreenText.level("OK: 2 workouts", now.minusSeconds(3600), now))
        assertEquals(SyncLevel.WARNING, ScreenText.level("OK: 2 workouts", now.minusSeconds(25 * 3600), now))
        assertEquals(SyncLevel.ERROR, ScreenText.level("Failed: no access", now.minusSeconds(60), now))
        assertEquals(SyncLevel.WARNING, ScreenText.level(null, null, now))
    }

    @Test fun resultLine() {
        assertEquals("2 workouts in 7 days, 4000 steps today. Nothing changed.", ScreenText.resultLine("OK: 2 workouts in 7 days, 4000 steps today. Nothing changed."))
        assertEquals("Failed: no access", ScreenText.resultLine("Failed: no access"))
    }

    @Test fun vaultPath() {
        assertEquals("Documents/NotesBook", ScreenText.shortVaultPath("primary:Documents/NotesBook"))
        assertEquals("NotesBook", ScreenText.vaultName("primary:Documents/NotesBook"))
        assertEquals("NotesBook", ScreenText.shortVaultPath("1A2B-3C4D:NotesBook"))
        assertEquals("Internal storage", ScreenText.shortVaultPath("primary:"))
        assertNull(ScreenText.shortVaultPath(null))
        assertNull(ScreenText.vaultName(null))
    }

    @Test fun `the main screen points to Settings until the vault and Health Connect are set up`() {
        assertEquals("Choose the vault folder, under Connection", ScreenText.setupHint(vaultChosen = false, healthGranted = false))
        assertEquals("Allow Health Connect, under Connection", ScreenText.setupHint(vaultChosen = true, healthGranted = false))
        assertNull(ScreenText.setupHint(vaultChosen = true, healthGranted = true))
    }

    @Test fun `folders go in the order people expect, and a game master's notes are known by their names`() {
        assertEquals(listOf("", "2 Yarn", "10 Hooks", "Patterns"), listOf("Patterns", "10 Hooks", "", "2 Yarn").sortedWith(ScreenText::natural))
        for (gm in listOf("Games/A Game/GM/Plot.md", "Games/A Game/The secret.md", "Jogos/Segredos/A.md", "Games/gm notes.md")) assertEquals(gm, true, ScreenText.gmOnly(gm))
        for (other in listOf("Games/A Game/Session 1.md", "Crafts/Segment.md", "Games/Sigma.md")) assertEquals(other, false, ScreenText.gmOnly(other))
    }

    @Test fun obsidianLinkWithAdvancedUriRunsTheSyncCommand() {
        // Git: the Git plugin's Commit-and-sync.
        assertEquals(
            "obsidian://adv-uri?vault=NotesBook&filepath=%F0%9F%8F%A0%20Home&commandid=obsidian-git%3Apush",
            ScreenText.obsidianLink("NotesBook", "🏠 Home", advancedUri = true, syncCommand = "obsidian-git:push"),
        )
        // No Home note: the vault, and still the command.
        assertEquals("obsidian://adv-uri?vault=My%20Vault&commandid=obsidian-git%3Apush", ScreenText.obsidianLink("My Vault", null, advancedUri = true, syncCommand = "obsidian-git:push"))
    }

    @Test fun obsidianLinkWithoutASyncCommandIsThePlainOne() {
        // Syncthing or another sync, with no command: Advanced URI has nothing to run.
        assertEquals("obsidian://open?vault=NotesBook&file=Home", ScreenText.obsidianLink("NotesBook", "Home", advancedUri = true, syncCommand = null))
    }

    @Test fun noteLinkOpensTheNoteWithoutItsExtension() {
        assertEquals("obsidian://open?vault=NotesBook&file=Reviews%2F2026-W49%20Revis%C3%A3o", ScreenText.noteLink("NotesBook", "Reviews/2026-W49 Revisão.md"))
        assertEquals("obsidian://open", ScreenText.noteLink(null, "R.md"))
    }

    @Test fun obsidianLinkWithoutAdvancedUriIsThePlainOne() {
        assertEquals("obsidian://open?vault=NotesBook&file=00%20%F0%9F%93%A5%20Inbox%2FHome", ScreenText.obsidianLink("NotesBook", "00 📥 Inbox/Home", advancedUri = false, syncCommand = "obsidian-git:push"))
        assertEquals("obsidian://open?vault=NotesBook", ScreenText.obsidianLink("NotesBook", null, advancedUri = false, syncCommand = "obsidian-git:push"))
        // No vault chosen yet: Obsidian itself, whatever the plugin.
        assertEquals("obsidian://open", ScreenText.obsidianLink(null, "Home", advancedUri = true, syncCommand = "obsidian-git:push"))
    }

    @Test fun syncSummaryNamesWhatTheHabitsUse() {
        val day = { s: String, steps: Long? -> os.notesbook.health.log.DayLog(java.time.LocalDate.parse(s), steps, emptyList()) }
        val log = listOf(day("2026-12-04", 5000), day("2026-12-05", null))
        val sleep = listOf(
            os.notesbook.health.log.DataDay(java.time.LocalDate.parse("2026-12-04"), mapOf("duration" to 7.0)),
            os.notesbook.health.log.DataDay(java.time.LocalDate.parse("2026-12-05"), null),
        )
        val types = os.notesbook.health.log.DataType.LOG + os.notesbook.health.log.DataType.SLEEP
        assertEquals(
            "OK: 0 workouts in 2 days, no steps today, sleep on 1 of 2 days. Updated Sleep 2026-12.",
            ScreenText.syncSummary(types, log, mapOf(os.notesbook.health.log.DataType.SLEEP to sleep), listOf("Sleep 2026-12")),
        )
        assertEquals("OK: No health data in use. Nothing changed.", ScreenText.syncSummary(emptyList(), log, emptyMap(), emptyList()))
        assertEquals("OK: Nothing read. Nothing changed. Not allowed, so not read: Steps.", ScreenText.syncSummary(emptyList(), log, emptyMap(), emptyList(), listOf(os.notesbook.health.log.DataType.STEPS)))
        // A type without access: not read, and said so, but the sync still succeeds.
        assertEquals(
            "OK: 0 workouts in 2 days, no steps today. Nothing changed. Not allowed, so not read: Period (cycle).",
            ScreenText.syncSummary(os.notesbook.health.log.DataType.LOG, log, emptyMap(), emptyList(), listOf(os.notesbook.health.log.DataType.PERIOD)),
        )
    }

    @Test fun `a sync's numbers become tiles, saved and read back`() {
        val day = { s: String, steps: Long? -> os.notesbook.health.log.DayLog(java.time.LocalDate.parse(s), steps, emptyList()) }
        val log = listOf(day("2026-12-04", 5000), day("2026-12-05", 7421))
        val sleep = listOf(
            os.notesbook.health.log.DataDay(java.time.LocalDate.parse("2026-12-04"), mapOf("duration" to 7.0)),
            os.notesbook.health.log.DataDay(java.time.LocalDate.parse("2026-12-05"), null),
        )
        val types = os.notesbook.health.log.DataType.LOG + os.notesbook.health.log.DataType.SLEEP
        val tiles = ScreenText.syncTiles(types, log, mapOf(os.notesbook.health.log.DataType.SLEEP to sleep))
        assertEquals(
            listOf(ScreenText.Tile("7,421", "steps today"), ScreenText.Tile("0", "workouts in 2 days"), ScreenText.Tile("1/2", "days with sleep")),
            tiles,
        )
        assertEquals(tiles, ScreenText.decodeTiles(ScreenText.encodeTiles(tiles)))
        assertEquals(emptyList<ScreenText.Tile>(), ScreenText.decodeTiles(null))
    }

    @Test fun `under the tiles, only what the sync changed`() {
        assertEquals("Nothing changed.", ScreenText.changes("OK: 2 workouts in 7 days, 133 steps today. Nothing changed."))
        assertEquals("Updated 2026-12, Sleep 2026-12.", ScreenText.changes("OK: 7421 steps today. Updated 2026-12, Sleep 2026-12."))
        assertNull(ScreenText.changes("Failed: grant Health Connect access first."))
        assertNull(ScreenText.changes(null))
    }

    @Test fun encodeKeepsOnlyUnreservedCharacters() {
        assertEquals("a-b_c.d~e%20%2B%26%3D%3F%23", ScreenText.encode("a-b_c.d~e +&=?#"))
        assertEquals("Sa%C3%BAde", ScreenText.encode("Saúde"))
    }

    @Test fun accessList() {
        val types = listOf(DataType.STEPS, DataType.SLEEP, DataType.MINDFULNESS, DataType.PERIOD)
        val rows = ScreenText.accessList(types, allowed = setOf(DataType.STEPS, DataType.MINDFULNESS), unavailable = setOf(DataType.MINDFULNESS), background = false)
        assertEquals(
            listOf(
                "Steps" to "Allowed", "Sleep" to "Not allowed", "Mindfulness" to "Not on this phone", "Period (cycle)" to "Not allowed",
                "Reading in the background" to "Not allowed",
            ),
            rows.map { it.label to it.state.text },
        )
        // A phone without background reading: no line for it.
        assertEquals(1, ScreenText.accessList(listOf(DataType.STEPS), setOf(DataType.STEPS), emptySet(), null).size)
    }
}

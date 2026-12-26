// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.YearMonth

class PhoneLayoutTest {
    @Test
    fun `reads the shared NotesBook json the PC service writes`() {
        // Gradle runs unit tests in android/app, so the repo root is two levels up.
        val layout = PhoneLayout.parse(File("../../test/fixtures/notesbook.json").readText())
        assertEquals(
            PhoneLayout(listOf("40 💪 Saúde", "Treino", "Diário"), "YYYY-MM Treinos (telemóvel).md", "Estado da app (telemóvel).md", capturesFile = "Notas partilhadas (telemóvel).md"),
            layout,
        )
        assertEquals("40 💪 Saúde/Treino/Diário", layout.folderPath)
    }

    @Test
    fun `the last sync the PC received, from NotesBook json`() {
        val json = """{"version":1,"phone":{"folder":"Health/Phone","logFile":"YYYY-MM Phone log.md","statusFile":"Phone app status.md","receivedSync":"2026-12-03T22:58:00Z"},"home":"Home.md"}"""
        assertEquals(java.time.Instant.parse("2026-12-03T22:58:00Z"), PhoneLayout.parseReceivedSync(json))
        // The layout still reads with the extra field.
        assertEquals("Health/Phone", PhoneLayout.parse(json).folderPath)
        // None yet (an older service, or no status file on the PC), garbled, or not JSON.
        for (other in listOf(File("../../test/fixtures/notesbook.json").readText(), """{"phone":{"receivedSync":"ontem"}}""", "not json")) {
            assertEquals(other, null, PhoneLayout.parseReceivedSync(other))
        }
    }

    @Test
    fun `only Syncthing sends the files by itself`() {
        assertTrue(PhoneLayout.parseSyncsByItself(File("../../test/fixtures/notesbook.json").readText()))
        assertFalse(PhoneLayout.parseSyncsByItself("""{"sync":{"method":"git","command":"obsidian-git:push"}}"""))
        assertFalse(PhoneLayout.parseSyncsByItself("""{"sync":{"method":"other"}}"""))
        assertFalse("written before sync could be chosen", PhoneLayout.parseSyncsByItself("""{"version":1,"phone":{}}"""))
        assertFalse(PhoneLayout.parseSyncsByItself("not json"))
    }

    @Test
    fun `whether a plugin is on, from Obsidian's community-plugins json`() {
        val plugins = """["obsidian-git","homepage","obsidian-advanced-uri"]"""
        assertTrue(PhoneLayout.pluginEnabled(plugins, "obsidian-advanced-uri"))
        assertFalse(PhoneLayout.pluginEnabled("""["obsidian-git"]""", "obsidian-advanced-uri"))
        assertFalse(PhoneLayout.pluginEnabled("{}", "obsidian-advanced-uri"))
        assertFalse(PhoneLayout.pluginEnabled("", "obsidian-advanced-uri"))
    }

    @Test
    fun `the sync command from the shared NotesBook json, none when the sync has none`() {
        assertEquals("Syncthing has none", null, PhoneLayout.parseSyncCommand(File("../../test/fixtures/notesbook.json").readText()))
        assertEquals("obsidian-git:push", PhoneLayout.parseSyncCommand("""{"sync":{"method":"git","command":"obsidian-git:push"}}"""))
        assertEquals(null, PhoneLayout.parseSyncCommand("""{"sync":{"method":"other"}}"""))
        assertEquals("not a command id", null, PhoneLayout.parseSyncCommand("""{"sync":{"command":"rm -rf; x"}}"""))
        assertEquals("written before sync could be chosen", null, PhoneLayout.parseSyncCommand("""{"version":1,"phone":{}}"""))
    }

    @Test
    fun `the Home note from the shared NotesBook json, and none from an older file or a bad path`() {
        assertEquals(listOf("🏠 Home.md"), PhoneLayout.parseHome(File("../../test/fixtures/notesbook.json").readText()))
        assertEquals(listOf("Start", "Home.md"), PhoneLayout.parseHome("""{"home":"Start/Home.md"}"""))
        for (json in listOf("""{"version":1,"phone":{}}""", """{"home":".obsidian/x.md"}""", """{"home":"Home"}""", """{"home":"a//Home.md"}""", "not json")) {
            assertEquals(json, null, PhoneLayout.parseHome(json))
        }
    }

    @Test
    fun `the default layout, for a vault without NotesBook json`() {
        val d = PhoneLayout.DEFAULT
        assertEquals("Health/Phone", d.folderPath)
        assertEquals("2026-12 Phone log.md", d.monthFileName(YearMonth.of(2026, 12)))
        assertTrue(d.isOwnedFileName("2026-01 Phone log.md"))
        assertTrue(d.isOwnedFileName("Phone app status.md"))
        for (name in listOf("2026-00 Phone log.md", "2026-12 Phone log.md.bak", "x2026-12 Phone log.md", "2026-12 Phone logXmd", "Habits.md")) {
            assertFalse(name, d.isOwnedFileName(name))
        }
    }

    @Test
    fun `month anywhere in the name, regex characters taken literally, folder at the vault root`() {
        val l = PhoneLayout.parse("""{"version":1,"phone":{"folder":"","logFile":"Log (YYYY-MM) [phone].md","statusFile":"S.md"},"other":[1,2.5e3,true,null]}""")
        assertEquals(emptyList<String>(), l.folder)
        assertEquals("Log (2026-03) [phone].md", l.monthFileName(YearMonth.of(2026, 3)))
        assertTrue(l.isOwnedFileName("Log (2026-03) [phone].md"))
        assertFalse(l.isOwnedFileName("Log (2026-03) Xphone].md"))
    }

    @Test
    fun `JSON escapes are read`() {
        val l = PhoneLayout.parse("{ \"phone\" : { \"folder\" : \"Sa\\u00fade\\/Phone\", \"logFile\" : \"YYYY-MM l\\u00f3g.md\", \"statusFile\" : \"status.md\" } }")
        assertEquals(listOf("Saúde", "Phone"), l.folder)
        assertEquals("YYYY-MM lóg.md", l.logFile)
    }

    @Test
    fun `anything unusable is refused, with a reason for the screen`() {
        fun bad(json: String) = assertThrows(IllegalArgumentException::class.java) { PhoneLayout.parse(json) }.message!!
        val ok = """"logFile":"YYYY-MM log.md","statusFile":"status.md""""
        assertTrue(bad("""{"phone":""").startsWith("it is not valid JSON"))
        assertTrue(bad("""{"phone":{}} x""").startsWith("it is not valid JSON"))
        assertEquals("it has no \"phone\" settings", bad("""{"version":1}"""))
        assertEquals("its phone settings have no \"folder\"", bad("""{"phone":{$ok}}"""))
        assertTrue(bad("""{"phone":{"folder":".obsidian",$ok}}""").contains("not a folder inside the vault"))
        assertTrue(bad("""{"phone":{"folder":"a//b",$ok}}""").contains("not a folder inside the vault"))
        assertTrue(bad("""{"phone":{"folder":"C:\\x",$ok}}""").contains("not a folder inside the vault"))
        assertTrue(bad("""{"phone":{"folder":"P","logFile":"log.md","statusFile":"s.md"}}""").contains("YYYY-MM"))
        assertTrue(bad("""{"phone":{"folder":"P","logFile":"a/YYYY-MM.md","statusFile":"s.md"}}""").contains("YYYY-MM"))
        assertTrue(bad("""{"phone":{"folder":"P","logFile":"YYYY-MM.md","statusFile":"s.txt"}}""").contains("status file"))
    }

    @Test
    fun `what needs attention, from NotesBook json`() {
        val json = """{"version":1,"phone":{"folder":"P","logFile":"YYYY-MM l.md","statusFile":"s.md"},"home":"Home.md","attention":[""" +
            """{"id":"phone-files","kind":"phoneFiles","level":"amber","text":"The phone's files haven't reached this PC"},""" +
            """{"id":"review:R/2026-W49 Revisão.md","kind":"review","level":"blue","text":"This week's review is ready","note":"R/2026-W49 Revisão.md"},""" +
            """{"kind":"review","text":"no id: skipped"}]}"""
        assertEquals(
            listOf(
                PcAlert("phone-files", "phoneFiles", "amber", "The phone's files haven't reached this PC", null),
                PcAlert("review:R/2026-W49 Revisão.md", "review", "blue", "This week's review is ready", "R/2026-W49 Revisão.md"),
            ),
            PhoneLayout.parseAttention(json),
        )
        // The layout still reads with the extra field; none (an older service, nothing pending) or not JSON: empty.
        assertEquals("P", PhoneLayout.parse(json).folderPath)
        for (other in listOf(File("../../test/fixtures/notesbook.json").readText(), "not json")) assertEquals(emptyList<PcAlert>(), PhoneLayout.parseAttention(other))
    }

    @Test
    fun `each item of a notified kind notifies once, and one that goes away is forgotten`() {
        val files = PcAlert("phone-files", "phoneFiles", "amber", "x", null)
        val review = PcAlert("review:R.md", "review", "blue", "y", "R.md")
        val signIn = PcAlert("account:p=signin", "signIn", "amber", "z", null)
        val (first, kept) = PcAlert.toNotify(listOf(files, review, signIn), emptySet())
        assertEquals(listOf(files, review), first)
        assertEquals(setOf("phone-files", "review:R.md"), kept)
        val (again, still) = PcAlert.toNotify(listOf(files, review, signIn), kept)
        assertEquals(emptyList<PcAlert>(), again)
        assertEquals(kept, still)
        val (_, afterSync) = PcAlert.toNotify(listOf(review), still)
        assertEquals(setOf("review:R.md"), afterSync)
        assertEquals(listOf(files), PcAlert.toNotify(listOf(files, review), afterSync).first)
    }

    @Test
    fun `the language comes from NotesBook json, and is Portuguese when it says none or one the app does not know`() {
        val base = """{"phone":{"folder":"Health/Phone","logFile":"YYYY-MM Phone log.md","statusFile":"Phone app status.md"}}"""
        assertEquals(FileLanguage.PT, PhoneLayout.parse(base).language)
        assertEquals(FileLanguage.EN, PhoneLayout.parse(base.replace("{\"phone\"", "{\"language\":\"en\",\"phone\"")).language)
        assertEquals(FileLanguage.PT, PhoneLayout.parse(base.replace("{\"phone\"", "{\"language\":\"xx\",\"phone\"")).language)
        assertEquals(FileLanguage.PT, PhoneLayout.parse(File("../../test/fixtures/notesbook.json").readText()).language)
    }

    @Test
    fun `an item can carry a download from GitHub, and nothing else`() {
        val json = """{"attention":[
            {"id":"u","kind":"update","level":"blue","text":"x","url":"https://github.com/o/r/releases/download/v1/NotesBook-0.10.0.apk"},
            {"id":"v","kind":"update","level":"blue","text":"y","url":"https://example.test/app.apk"}]}"""
        val items = PhoneLayout.parseAttention(json)
        assertEquals("https://github.com/o/r/releases/download/v1/NotesBook-0.10.0.apk", items[0].url)
        assertEquals(null, items[1].url)
    }

    @Test
    fun `what waits in an inbox, and where it can go`() {
        fun layout(inbox: String) = DayLayout.parse("""{"day":{"folder":"Daily","format":"YYYY-MM-DD"}$inbox}""")!!
        val l = layout(""","inbox":"Notes/Inbox"""")
        assertTrue(l.inInbox("Notes/Inbox/Call.md"))
        for (other in listOf("Notes/Inbox/Old/Call.md", "Notes/Call.md", "Call.md")) assertFalse(other, l.inInbox(other))
        // An older NotesBook on the PC says none, and a folder outside the vault isn't one.
        for (none in listOf("", ""","inbox":"../Inbox"""")) assertFalse(none, layout(none).inInbox("Inbox/Call.md"))
        val a = AreaFolders("Choir", "Choir", mapOf("inbox" to listOf("Choir/Inbox"), "ideas" to listOf("Choir/Ideas"), "meetings" to listOf("Choir/Meetings")))
        assertTrue(a.inInbox("Choir/Inbox/Song.md"))
        assertFalse(a.inInbox("Choir/Ideas/Song.md"))
        assertEquals(listOf("Choir/Ideas", "Choir/Meetings"), a.places)
    }
}

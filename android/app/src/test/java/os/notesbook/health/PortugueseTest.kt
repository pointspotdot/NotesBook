// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.io.File
import java.time.Instant
import java.time.ZoneId
import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import os.notesbook.health.log.DataType

class PortugueseTest {
    private val now = Instant.parse("2026-12-05T12:00:00Z")
    private val utc = ZoneId.of("UTC")

    @Test fun `a sync's result, as it is kept for the PC, is told in Portuguese`() {
        assertEquals(
            "2 treinos em 7 dias, 7421 passos hoje, sono em 6 de 7 dias. Atualizado: 2026-12, Sleep 2026-12.",
            Portuguese.of("OK: 2 workouts in 7 days, 7421 steps today, sleep on 6 of 7 days. Updated 2026-12, Sleep 2026-12."),
        )
        assertEquals("Sono em 1 de 7 dias. Nada mudou. Por permitir, por isso não lidos: passos, período (ciclo).",
            Portuguese.of("OK: Sleep on 1 of 7 days. Nothing changed. Not allowed, so not read: Steps, Period (cycle)."))
        assertEquals("1 treino em 7 dias, sem passos hoje. Nada mudou.", Portuguese.of("OK: 1 workouts in 7 days, no steps today. Nothing changed."))
        assertEquals("Falhou: escolhe primeiro a pasta do vault.", Portuguese.of("Failed: choose the vault folder first."))
        assertEquals("Falhou: java said this", Portuguese.of("Failed: java said this"))
    }

    @Test fun `every kind of data has its name`() {
        for (type in DataType.entries) {
            val name = ScreenText.accessLabel(type)
            assertTrue(name, Portuguese.of(name) != name)
            val days = "days with ${type.label.lowercase()}"
            assertEquals("dias com ${Portuguese.of(type.label).lowercase()}", Portuguese.of(days))
        }
        for (state in ScreenText.AccessState.entries) assertTrue(Portuguese.of(state.text) != state.text)
    }

    @Test fun `when it was`() {
        fun at(s: String) = Portuguese.of(ScreenText.localTime(Instant.parse(s), now, utc)) to Portuguese.of(ScreenText.relative(Instant.parse(s), now))
        assertEquals("Hoje às 11:11" to "há 49 min", at("2026-12-05T11:11:00Z"))
        assertEquals("Ontem às 08:10" to "há 1 dia", at("2026-12-04T08:10:00Z"))
        assertEquals("28 nov às 22:46" to "há 6 dias", at("2026-11-28T22:46:00Z"))
        for (m in 1..12) assertTrue(Regex("5 [a-z]{3} às 10:00").matches(at("2025-%02d-05T10:00:00Z".format(m)).first))
        assertEquals("Nunca", Portuguese.of(ScreenText.localTime(null, now, utc)))
    }

    @Test fun `the widget's line, with its signs or the app's buttons`() {
        val old = now.minusSeconds(2 * 86400)
        assertEquals("Sincronizou há 2 dias · toca em ⟳ para sincronizar", Portuguese.of(WidgetText.path(null, old, null, now).text))
        assertEquals("Sincronizou há 2 dias · toca em Sincronizar agora", Portuguese.of(WidgetText.path(null, old, null, now, syncNow = "Sync now").text))
        val hours = now.minusSeconds(3 * 3600)
        assertEquals("Ainda não está no PC · toca em ↗ para enviar", Portuguese.of(WidgetText.path(null, hours, null, now).text))
        assertEquals("Ainda não está no PC · toca em Abrir a Home para enviar", Portuguese.of(WidgetText.path(null, hours, null, now, openHome = "Open Home").text))
        for (compact in listOf(true, false)) for (last in listOf(null, old, hours, now)) for (got in listOf(null, last)) {
            val line = WidgetText.path(got, last, null, now, compact).text
            assertTrue(line, Portuguese.of(line) != line)
        }
        assertEquals("3 coisas precisam de atenção no PC", Portuguese.of(WidgetText.itemsCount(3)))
    }

    @Test fun `what is wrong with the vault's folder`() {
        assertEquals("⚠ O vault não tem a pasta Health/Phone: cria-a, ou muda a pasta do telemóvel em Pastas e notas, nas definições do NotesBook no PC.",
            Portuguese.of("⚠ The vault has no folder Health/Phone: create it, or change the phone folder under Vault structure in NotesBook's settings on the PC."))
        assertTrue(Portuguese.of("The vault has no NotesBook.json yet and no folder Health/Phone. Start the NotesBook service on the PC, let the vault sync to the phone, and try again.").startsWith("O vault ainda"))
    }

    @Test fun `a number's thousands, and what isn't the app's stays as it came`() {
        assertEquals("7\u00A0421", Portuguese.number("7,421"))
        assertEquals("6/7", Portuguese.number("6/7"))
        for (own in listOf("Buy bread, milk.", "The kettle is on.", "")) assertEquals(own, Portuguese.of(own))
    }

    /** A text added to these screens without its Portuguese shows here. */
    @Test fun `no text of these screens is left in English`() {
        val same = setOf("Widget", "Health Connect", "NotesBook")
        val code = File("src/main/java/os/notesbook/health")
        for (name in listOf("SyncActivity", "WidgetSettingsActivity", "Reminder", "PcAlerts", "VaultWriter")) {
            val source = File(code, "$name.kt").readLines().map { it.trim() }.filter { !it.startsWith("*") && !it.startsWith("/**") && !it.startsWith("//") }.joinToString("\n") { it.substringBefore(" // ") }
            for (text in Regex("\"((?:[A-Z]|0%)[^\"$]* [^\"$]*|[A-Z][a-z]+)\"").findAll(source).map { it.groupValues[1] }.filter { it !in same && "Not one of" !in it })
                assertTrue("$name: $text", Portuguese.of(text) != text)
        }
    }
}

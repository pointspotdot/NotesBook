// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.time.LocalDateTime

/** A system a new game can be made in, the names of that game's folders, and where the system's simple oracle goes. */
data class NewGame(val system: String, val folders: List<String>, val oracleName: String, val oracleFolder: String, private val makes: List<Make> = emptyList()) {
    /** What a game makes that the PC hasn't seen yet. */
    fun makes(name: String): List<Make> = makes.map { m ->
        fun String.named(as_: String) = replace("{{game}}", as_)
        m.copy(folder = m.folder.named(name), group = m.group?.named(Games.label(name)), title = m.title?.named(Games.label(name)), fill = m.fill.mapValues { it.value.named(name) })
    }
}

/** What answers in the game master's place: NotesBook's simple one, a note or a PDF of the vault, or nothing. */
sealed interface OracleChoice {
    data object Simple : OracleChoice
    data class At(val path: String) : OracleChoice
    data object None : OracleChoice
}

/**
 * How the PC makes a game (src/notebookGames.ts): NotesBook.json's "newGames" of a divider. Both are tested on
 * test/fixtures/new-games.json.
 */
data class NewGames(val oracleText: String, val template: String?, val templateText: String?, val systems: List<NewGame>) {
    /** A new game's note, from its template's text. [oracle]: what the property says. */
    fun text(template: String, name: String, system: String, solo: Boolean, oracle: String?, now: LocalDateTime, dateFormat: String?, timeFormat: String?): String {
        val text = NoteText.fill(template.replace("\r\n", "\n"), name, now, dateFormat, timeFormat)
        val values = linkedMapOf("play" to if (solo) "solo" else "campaign")
        if (DayNote.property(text, "system").isNullOrBlank()) values["system"] = DayNote.yaml(system.substringAfterLast('/'))
        if (oracle != null) values["oracle"] = oracle
        return DayNote.withProperties(text, values)
    }

    companion object {
        private val TOOLS = Regex("^(tools|ferramentas)$", RegexOption.IGNORE_CASE)
        private val ORACLE = Regex("^(oracle|or[áa]culo)$", RegexOption.IGNORE_CASE)

        /** What can be an oracle in a divider: the notes that are one or are in a Tools folder, then the PDFs a link can name. */
        fun oracles(notes: List<GameNote>, pdfs: List<String>): List<String> =
            notes.filter { n -> ORACLE.matches(n.type) || n.path.split("/").dropLast(1).any { TOOLS.matches(Games.label(it)) } }.map { it.path } + pdfs.filter { p -> p.none { it in "[]|#^\"\\" } }

        /** The notes before the PDFs, and the system's own before the others'. */
        fun nearest(all: List<String>, system: String): List<String> =
            all.sortedWith(compareBy<String>({ isPdf(it) }, { !it.startsWith("$system/") }).thenComparator { a, b -> ScreenText.natural(name(a), name(b)) })

        fun isPdf(path: String) = path.endsWith(".pdf", ignoreCase = true)
        fun name(path: String) = if (isPdf(path)) path.substringAfterLast('/').dropLast(4) else Games.name(path)

        /** A game's note with another oracle. */
        fun withOracle(text: String, said: String): String = DayNote.withProperties(text, mapOf("oracle" to said))

        /** What the `oracle` property says; [files]: the vault's. A name that isn't the only one goes with its folders. */
        fun said(choice: OracleChoice, game: NewGame, files: List<String>, pt: Boolean): String = when (choice) {
            OracleChoice.None -> if (pt) "nenhum" else "none"
            OracleChoice.Simple -> "\"[[${game.oracleName}]]\""
            is OracleChoice.At -> {
                val own = choice.path.substringAfterLast('/')
                val at = if (files.count { DayNote.key(it.substringAfterLast('/')) == DayNote.key(own) } > 1) choice.path else own
                "\"[[${if (isPdf(at)) at else at.dropLast(3)}]]\""
            }
        }

        fun of(o: Any?, inside: (String) -> Boolean): NewGames? {
            val m = o as? Map<*, *> ?: return null
            val systems = (m["systems"] as? List<*>).orEmpty().mapNotNull { s ->
                val x = s as? Map<*, *> ?: return@mapNotNull null
                val oracle = x["oracle"] as? Map<*, *> ?: return@mapNotNull null
                val folders = (x["folders"] as? List<*>).orEmpty().filterIsInstance<String>().filter { inside(it) && '/' !in it }
                NewGame(
                    (x["folder"] as? String)?.takeIf(inside) ?: return@mapNotNull null, folders,
                    (oracle["name"] as? String)?.takeIf { inside(it) && '/' !in it } ?: return@mapNotNull null, (oracle["folder"] as? String)?.takeIf(inside) ?: return@mapNotNull null,
                    (x["makes"] as? List<*>).orEmpty().mapNotNull { Make.of(it, inside) },
                )
            }
            return NewGames(m["oracleText"] as? String ?: return null, m["template"] as? String, m["templateText"] as? String, systems)
        }
    }
}

// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/**
 * What a day's habit links to, for its card in Today: the rune drawn, with its sign and what its note says of it. The
 * rules are the PC's (noteSummary in src/dayNote.ts, signOf in src/notebookDecks.ts).
 */
data class Drawn(val path: String, /** The divider its note is in. */ val folder: String, val title: String, val sign: String?, val says: String?) {
    companion object {
        private val SIGNS = listOf("rune", "runa", "sign", "symbol", "simbolo", "símbolo")
        private const val SAYS_MAX = 220

        fun of(path: String, folder: String, text: String, property: String): Drawn {
            val sign = (listOf(property) + SIGNS).firstNotNullOfOrNull { k -> DayNote.property(text, k)?.trim()?.takeIf { it.isNotEmpty() && it.codePointCount(0, it.length) <= 4 } }
            val (title, says) = summary(text)
            val name = DayNote.plain(title ?: path.substringAfterLast('/').removeSuffix(".md"))
            return Drawn(path, folder, if (sign != null) name.removePrefix(sign).trim().ifEmpty { name } else name, sign, says?.let(DayNote::plain)?.ifEmpty { null })
        }

        /** What a note says of itself: its "# " title, and its first paragraph under it (before any "##"), out of the callout or the quote it can be in. */
        fun summary(text: String): Pair<String?, String?> {
            val lines = text.replace("\r\n", "\n").replace(Regex("^---\n[\\s\\S]*?\n---\n"), "").split("\n")
            val h1 = lines.indexOfFirst { Regex("^# \\S").containsMatchIn(it) }
            val para = mutableListOf<String>()
            for (l in lines.drop(h1 + 1)) {
                if (Regex("^#{1,6} ").containsMatchIn(l)) break
                val line = l.trim().replace(Regex("""^(?:>\s*)+"""), "").replace(Regex("""^\[![^\]]*\].*$"""), "")
                if (line.isEmpty() || line.startsWith("%%") || line.startsWith("![[") || Regex("""^!\[[^\]]*\]\(\S+\)$""").matches(line) || line.startsWith("```")) {
                    if (para.isNotEmpty()) break
                    continue
                }
                para += line
            }
            val said = para.joinToString(" ").trim()
            return (if (h1 >= 0) lines[h1].drop(2).trim() else null) to
                (if (said.length > SAYS_MAX) said.take(SAYS_MAX).replace(Regex("\\s+\\S*$"), "") + "…" else said).ifEmpty { null }
        }
    }
}

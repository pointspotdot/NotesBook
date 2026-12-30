// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.text.Normalizer

/** How some words of a note look. */
enum class Look { BOLD, ITALIC, STRIKE, HIGHLIGHT, CODE, LINK }

/** The words from [from] up to [to], and what they open when they're a link: a web address, or a note or file as the note names it. */
data class Mark(val from: Int, val to: Int, val look: Look, val link: String = "")

/** Words to show, without their signs, and how they look. */
data class Said(val text: String, val marks: List<Mark> = emptyList()) {
    /** Without the first [n] letters. */
    fun drop(n: Int) = Said(text.drop(n), marks.filter { it.to > n }.map { it.copy(from = (it.from - n).coerceAtLeast(0), to = it.to - n) })
}

/**
 * A line of a note with its bold, its links and the rest. [sign] puts a sign of its own in place of each, which stays
 * there while the line is cut and joined; [read] takes them out in the end and says where they were.
 */
object Rich {
    private const val LITERAL = '\uE01B'
    private const val LINK = '\uE018'
    private const val IS = '\uE01A'
    private const val END = '\uE01C'
    private val SIGNS = mapOf(
        '\uE010' to (Look.BOLD to true), '\uE011' to (Look.BOLD to false), '\uE012' to (Look.ITALIC to true), '\uE013' to (Look.ITALIC to false),
        '\uE014' to (Look.STRIKE to true), '\uE015' to (Look.STRIKE to false), '\uE016' to (Look.HIGHLIGHT to true), '\uE017' to (Look.HIGHLIGHT to false),
        '\uE019' to (Look.LINK to false), '\uE01D' to (Look.CODE to true), '\uE01E' to (Look.CODE to false),
    )
    private val OURS = Regex("[\uE010-\uE01F]")
    internal val PIECE = Regex(
        """(`+)(.+?)\1""" + // 2: code
            """|!?\[\[([^\]|]*)(?:\|([^\]]+))?\]\]""" + // 3, 4: a note, and the words for it
            """|!?\[([^\]]*)\]\((?:<([^>]+)>|((?:[^\s()]|\([^\s()]*\))*))[^)]*\)""" + // 5: the words, 6 or 7: the address
            """|<(https?://[^\s<>]+)>""" + // 8
            """|(?<![\w/])(https?://[^\s<>\])*]+)""", // 9
    )
    private val BOLD = Regex("""(\*\*|__)(?=\S)(.+?)(?<=\S)\1""")
    private val STRIKE = Regex("""~~(?=\S)(.+?)(?<=\S)~~""")
    private val HIGHLIGHT = Regex("""==(?=\S)(.+?)(?<=\S)==""")
    private val ITALIC = Regex("(^|[\\s(\uE000\uE010-\uE01F])([*_])(\\S(?:.*?\\S)?)\\2(?=$|[\\s.,;:!?)\uE010-\uE01F])")
    private val LEFT_OVER = Regex("""\*\*|==|~~|`""")
    private val WEB = Regex("^(?:https?|mailto|tel|obsidian):", RegexOption.IGNORE_CASE)
    private val SCHEME = Regex("""^[a-z][a-z\d+.-]+:""", RegexOption.IGNORE_CASE)

    /** Whether a link leaves the vault. */
    fun isWeb(link: String) = WEB.containsMatchIn(link)

    /** The line with signs of ours; [kept] is what they stand for, by its place. */
    fun sign(line: String, kept: MutableList<String>): String {
        fun keep(s: String): String { kept += s; return "${kept.lastIndex}" }
        fun literal(s: String) = "$LITERAL${keep(s)}$END"
        fun link(to: String, words: String) = if (to.isEmpty() || words.isBlank()) words else "$LINK${keep(to)}$IS$words\uE019"
        return PIECE.replace(line.replace(OURS, "")) { m ->
            val g = m.groupValues
            when {
                g[1].isNotEmpty() -> "\uE01D${literal(g[2])}\uE01E"
                g[8].isNotEmpty() -> link(g[8], literal(g[8]))
                g[9].isNotEmpty() -> g[9].trimEnd('.', ',', ';', ':', '!', '?', '"', '\'').let { link(it, literal(it)) + g[9].drop(it.length) }
                m.groups[3] != null -> g[3].trim().removeSuffix("\\").let { to ->
                    // A link to a place in this same note opens nothing else.
                    link(if (to.startsWith("#") || to.startsWith("^")) "" else to, g[4].ifEmpty { if (to.isEmpty()) "" else literal(to) })
                }
                else -> link(address(g[6].ifEmpty { g[7] }), g[5])
            }
        }
            .replace(BOLD, "\uE010$2\uE011").replace(STRIKE, "\uE014$1\uE015").replace(HIGHLIGHT, "\uE016$1\uE017")
            .replace(LEFT_OVER, "")
            .replace(ITALIC, "$1\uE012$3\uE013")
            .trim()
    }

    /** Where a [words](address) goes: nothing for what this app doesn't open. */
    private fun address(s: String): String = when {
        isWeb(s) -> s
        SCHEME.containsMatchIn(s) || s.startsWith("#") -> ""
        else -> runCatching { java.net.URLDecoder.decode(s.replace("+", "%2B"), "UTF-8") }.getOrDefault(s)
    }

    /** One line, with its links and the rest. */
    fun line(s: String): Said = mutableListOf<String>().let { kept -> read(sign(s, kept), kept) }

    /** The words a signed line shows. */
    fun read(signed: String, kept: List<String>): Said {
        if (!OURS.containsMatchIn(signed)) return Said(signed)
        val out = StringBuilder()
        val marks = mutableListOf<Mark>()
        val open = mutableListOf<Triple<Look, Int, String>>()
        var i = 0
        fun number(end: Char): String {
            val to = signed.indexOf(end, i)
            return kept[signed.substring(i + 1, to).toInt()].also { i = to }
        }
        while (i < signed.length) {
            val c = signed[i]
            val sign = SIGNS[c]
            if (c == LITERAL) out.append(number(END))
            else if (c == LINK) open += Triple(Look.LINK, out.length, number(IS))
            else if (sign == null) out.append(c)
            else if (sign.second) open += Triple(sign.first, out.length, "")
            else {
                val at = open.indexOfLast { it.first == sign.first }
                if (at >= 0) open.removeAt(at).let { (look, from, to) -> if (from < out.length) marks += Mark(from, out.length, look, to) }
            }
            i++
        }
        return Said(out.toString(), marks.sortedBy { it.from })
    }

    // --- Which note a link opens -----------------------------------------------------------------------------------------

    private fun key(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC).lowercase().removeSuffix(".md")

    /** The note a link names, without the place in it. */
    fun name(link: String) = link.replace('\\', '/').substringBefore('#').substringBefore('^').trim().trimStart('/')

    /**
     * The notes the [links] of [note] open among [all], null for one that isn't there: by the whole path, as seen from the
     * note's own folder, by the end of the path, or by the name. Of more than one, the nearest to the vault's top.
     */
    fun find(links: List<String>, note: String, all: List<String>): List<String?> {
        val byPath = all.associateBy(::key)
        val byName = all.groupBy { key(it).substringAfterLast('/') }
        val top = compareBy<String> { p -> p.count { it == '/' } }.thenBy { it }
        return links.map { l ->
            val k = key(name(l))
            if (k.isEmpty()) return@map null
            val from = note.split("/").dropLast(1).toMutableList()
            for (part in k.split("/")) if (part == "..") from.removeLastOrNull() else if (part != ".") from += part
            byPath[k] ?: (if ('/' in k) byPath[key(from.joinToString("/"))] else null)
                ?: byName[k.substringAfterLast('/')]?.filter { '/' !in k || key(it).endsWith("/$k") }?.minWithOrNull(top)
        }
    }
}

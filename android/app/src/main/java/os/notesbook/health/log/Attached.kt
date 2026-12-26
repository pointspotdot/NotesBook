// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/** A file of the vault that a note's text names: an image to show, or a file to open. */
data class InNote(val name: String, val image: Boolean)

/** The images and files in a note's text, and the links of new ones, as the PC writes them (page/notebook.js, keepFile). */
object Attached {
    private val LINK = Regex("""(!?)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]|(!?)\[[^\]]*\]\((?:<([^>]+)>|([^\s)]+))[^)]*\)""")
    private val PLAYS = Regex("\\.(mp3|m4a|wav|ogg|oga|opus|flac|mp4|m4v|mov|mkv|webm|3gp)$", RegexOption.IGNORE_CASE)
    private val FILE = Regex("\\.(?=\\w*[a-z])[a-z\\d]{2,12}$", RegexOption.IGNORE_CASE)
    private val ALONE = Regex("""^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s*)?$""")
    private val TABLE = Regex("""^\s*(?:>\s*)*\|""")
    private val UNSEEN = Regex("%%.*?%%|`[^`]+`")
    private const val MARK = '\uE001'
    private val MARKED = Regex("^$MARK(\\d+)$MARK$")

    /** Whether a link names a file, and not a note. */
    fun isFile(link: String) = Rich.name(link).let { !it.endsWith(".md", ignoreCase = true) && FILE.containsMatchIn(it) }

    /** What a link names, when that's a file and not a note, a web address or something outside the vault. */
    private fun named(m: MatchResult): InNote? {
        val (embeds, wiki, shows, spaced, plain) = m.destructured
        val name = wiki.ifEmpty { spaced.ifEmpty { plain }.substringBefore('#').let { n -> runCatching { java.net.URLDecoder.decode(n.replace("+", "%2B"), "UTF-8") }.getOrDefault(n) } }
            .trim().replace('\\', '/').trimStart('/')
        if (":" in name || name.endsWith(".md", ignoreCase = true) || !FILE.containsMatchIn(name) || name.split("/").any { it.startsWith(".") }) return null
        return InNote(name, (embeds + shows).isNotEmpty() && Shelf.image(name) != null)
    }

    /**
     * The text with a line of its own, which [at] reads back, for each file: after the line that names it, or in its
     * place when that says nothing else. A table's stay in it.
     */
    fun mark(text: String, found: MutableList<InNote>): String = text.split("\n").joinToString("\n") { line ->
        val its = if (TABLE.containsMatchIn(line)) emptyList() else LINK.findAll(line).filter { m -> UNSEEN.findAll(line).none { m.range.first in it.range } }.mapNotNull { m -> named(m)?.let { m to it } }.toList()
        if (its.isEmpty()) return@joinToString line
        var rest = line
        for ((m, _) in its.asReversed()) rest = rest.removeRange(m.range)
        (if (ALONE.matches(rest)) emptyList() else listOf(line)).plus(its.map { (_, f) -> found += f; "$MARK${found.lastIndex}$MARK" }).joinToString("\n")
    }

    /** The parts with their files, by the place of their line; that line has no words. */
    fun at(parts: List<Part>, found: List<InNote>): List<Part> = if (found.isEmpty()) parts else parts.map { p ->
        val files = p.lines.mapIndexedNotNull { i, l -> MARKED.find(l.trim())?.let { i to found[it.groupValues[1].toInt()] } }.toMap()
        if (files.isEmpty()) p else p.copy(lines = p.lines.mapIndexed { i, l -> if (i in files) "" else l }, files = files)
    }

    /** A link for a file: an image shows in the text, and Obsidian plays there what sounds or moves. */
    fun link(name: String): String = "${if (Shelf.image(name) != null || PLAYS.containsMatchIn(name)) "!" else ""}[[$name]]"

    /** The ending of a file's name, small, with its dot; null without one a link can use. */
    fun ending(name: String): String? = Regex("\\.[a-z\\d]{1,12}$", RegexOption.IGNORE_CASE).find(name)?.value?.lowercase()

    /** The note with a link at its end, on a line of its own. */
    fun atEnd(text: String, link: String): String {
        val eol = if ("\r\n" in text) "\r\n" else "\n"
        val before = text.trimEnd('\r', '\n', ' ', '\t')
        return (if (before.isEmpty()) "" else before + eol) + link + eol
    }

    /** What to put at [at] of a text being written, for a link to have a line of its own there. */
    fun inserted(text: String, at: Int, link: String): String {
        val before = text.substring(text.lastIndexOf('\n', at - 1) + 1, at)
        return "${if (Regex("""^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+(?:\[.\][ \t]+)?)?$""").matches(before)) "" else "\n"}$link\n"
    }
}

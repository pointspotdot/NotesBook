// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

enum class Side { START, MIDDLE, END }

/** A table of a note. Every row has as many cells as there are columns; [sides]: where each column's words go. */
data class Grid(val head: List<Said>, val rows: List<List<Said>>, val sides: List<Side>) {
    val marks: List<Mark> get() = (head + rows.flatten()).flatMap { it.marks }
}

/** The tables in a note's text, to show as tables. What is one is decided as the PC's editor and Obsidian do. */
object Tables {
    private const val MARK = '\uE002'
    private val MARKED = Regex("^$MARK(\\d+)$MARK$")
    private val BEFORE = Regex("""^\s*(?:>\s*)*""")
    private val BAR = Regex("""(?<!\\)\|""")
    private val DASHES = Regex("""^:?-+:?$""")
    /** What begins something else: no table starts there, and one that was going on ends. */
    private val OTHER = Regex("""^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|```|~~~|%%)""")
    private val IMAGE = Regex("""!\[\[([^\]|#\\]+)[^\]]*\]\]""")
    private val DRAWN = Regex("""!(\[[^\]]*\]\()""")
    private val BREAK = Regex("""\s*<br\s*/?>\s*""", RegexOption.IGNORE_CASE)
    private val TAG = Regex("""</?(?!https?:)[a-zA-Z][^<>\n]*>""")
    private val PIP = Regex("""\[([○●])\](?!\()""")

    private fun cells(line: String): List<String> {
        val s = line.trim().removePrefix("|")
        return s.split(BAR).let { if (it.size > 1 && it.last().isBlank()) it.dropLast(1) else it }.map(String::trim)
    }

    private fun said(cell: String): Said {
        val kept = mutableListOf<String>()
        val words = cell.replace("\\|", "|")
            // A cell has no room for an image: its name opens it.
            .replace(IMAGE) { m -> m.groupValues[1].trim().let { "[[$it|${it.substringAfterLast('/')}]]" } }.replace(DRAWN, "$1")
            .replace(BREAK, "\n").replace(TAG, "").replace(PIP, "$1")
        return Rich.read(Rich.sign(words, kept), kept)
    }

    /** The text with one line, which [at] reads back, in the place of each table. */
    fun mark(text: String, found: MutableList<Grid>): String {
        val lines = text.split("\n")
        val out = mutableListOf<String>()
        var i = 0
        while (i < lines.size) {
            val before = BEFORE.find(lines[i])!!.value
            val deep = before.count { it == '>' }
            /** The line without its quote's signs, when it can be one of this table's. */
            fun own(n: Int): String? = lines.getOrNull(n)?.let { l ->
                val b = BEFORE.find(l)!!.value
                l.drop(b.length).takeIf { it.isNotBlank() && b.count { c -> c == '>' } == deep && !OTHER.containsMatchIn(it) }
            }
            val head = own(i)?.takeIf { '|' in it }?.let(::cells)
            val dashes = if (head == null) null else own(i + 1)?.takeIf { '|' in it }?.let(::cells)
            if (head == null || dashes == null || dashes.size != head.size || !dashes.all(DASHES::matches)) { out += lines[i++]; continue }
            i += 2
            val rows = mutableListOf<List<String>>()
            while (true) rows += cells(own(i++) ?: break)
            i--
            // A row with more cells than the headings loses none of them.
            val wide = maxOf(head.size, rows.maxOfOrNull { it.size } ?: 0)
            fun row(r: List<String>) = List(wide) { said(r.getOrElse(it) { "" }) }
            out += "$before$MARK${found.size}$MARK"
            found += Grid(row(head), rows.map(::row), List(wide) { n ->
                val d = dashes.getOrElse(n) { "" }
                if (!d.endsWith(":")) Side.START else if (d.startsWith(":")) Side.MIDDLE else Side.END
            })
        }
        return out.joinToString("\n")
    }

    /** The parts with their tables, by the place of their line; that line has no words. */
    fun at(parts: List<Part>, found: List<Grid>): List<Part> = if (found.isEmpty()) parts else parts.map { p ->
        val its = p.lines.mapIndexedNotNull { i, l -> MARKED.find(l.trim())?.let { i to found[it.groupValues[1].toInt()] } }.toMap()
        if (its.isEmpty()) p else p.copy(lines = p.lines.mapIndexed { i, l -> if (i in its) "" else l }, tables = its)
    }

    /**
     * How wide each column is, on a page of [room]. [least]: its longest word; [want]: all of it in one line. The page is
     * filled when it can be; when not even the words fit, no column is wider than [most] and the table is slid sideways.
     */
    fun widths(least: List<Int>, want: List<Int>, room: Int, most: Int): List<Int> {
        val spare = room - least.sum()
        if (spare < 0) return least.zip(want) { l, w -> maxOf(l, minOf(w, most)) }
        val more = least.zip(want) { l, w -> (w - l).coerceAtLeast(0) }
        val all = more.sum()
        // All in one line: what is left over goes to each by its size.
        if (all <= spare) return want.map { it + ((spare - all).toLong() * it / want.sum().coerceAtLeast(1)).toInt() }
        return least.zip(more) { l, m -> l + (spare.toLong() * m / all).toInt() }
    }
}

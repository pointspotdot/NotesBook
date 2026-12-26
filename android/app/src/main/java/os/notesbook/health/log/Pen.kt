// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/** How a piece of a note looks while it's written. SIGN is left out until the cursor is near it; PALE is always there, in a quiet colour. */
enum class Ink { TITLE1, TITLE2, TITLE3, BOLD, ITALIC, STRIKE, HIGHLIGHT, CODE, LINK, PALE, SIGN, BULLET, BOX, TICKED }

/** The text from [from] up to [to]. Its signs are in sight while the cursor is from [near] to [nearTo]. */
data class Stroke(val from: Int, val to: Int, val ink: Ink, val near: Int = from, val nearTo: Int = to) {
    /** What is left out, or drawn as something else. */
    val signs get() = ink == Ink.SIGN || ink == Ink.BULLET || ink == Ink.BOX || ink == Ink.TICKED
    fun shows(cursor: Int) = signs && cursor in near..nearTo
}

/** The text from [from] up to [to] becomes [with]. */
data class Swap(val from: Int, val to: Int, val with: String)

/** What a button does to the text: [changes], the last of the text first, and where the selection goes. */
data class Penned(val changes: List<Swap>, val from: Int, val to: Int = from) {
    fun on(text: String) = changes.fold(text) { t, c -> t.replaceRange(c.from, c.to, c.with) }
}

/**
 * Writing with the note's looks in sight. The text itself is always the note's own, signs and all: this only says how each
 * piece of it is drawn, the same way [Rich] reads it, and what the buttons for bold, lists and the rest change in it.
 */
object Pen {
    /** In place of what isn't words, so that nothing is looked for in it. */
    private const val TAKEN = '\uE000'
    private val FRONT = Regex("^---\n[\\s\\S]*?\n---[ \t]*(?=\n|$)")
    private val ASIDE = Regex("%%[\\s\\S]*?%%")
    private val FENCE = Regex("""^\s*(```|~~~)""")
    private val TITLE = Regex("""^(#{1,6})[ \t]+""")
    private val ITEM = Regex("""^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(\[[^\]]\][ \t]+)?""")
    private val QUOTE = Regex("""^[ \t]*>+[ \t]?""")

    private class Line(val from: Int, val to: Int, /** Properties or code: none of the note's signs mean anything. */ val raw: Boolean)

    private fun lines(text: String): List<Line> {
        val front = FRONT.find(text)?.value?.length ?: 0
        var fence: String? = null
        var at = 0
        return text.split("\n").map { l ->
            val from = at
            at += l.length + 1
            val mark = FENCE.find(l)?.groupValues?.get(1)?.takeIf { from >= front }
            val inside = fence != null
            if (mark != null) { if (fence == null) fence = mark else if (fence == mark) fence = null }
            Line(from, from + l.length, from < front || inside || mark != null)
        }
    }

    fun strokes(text: String): List<Stroke> {
        val out = mutableListOf<Stroke>()
        val front = FRONT.find(text)?.value?.length ?: 0
        if (front > 0) out += Stroke(0, front, Ink.PALE)
        val words = StringBuilder(text)
        for (m in ASIDE.findAll(text, front)) {
            out += Stroke(m.range.first, m.range.last + 1, Ink.PALE)
            for (i in m.range) if (words[i] != '\n') words[i] = TAKEN
        }
        for (l in lines(text)) {
            if (l.from == l.to) continue
            if (l.raw) { if (l.from >= front) out += Stroke(l.from, l.to, Ink.CODE); continue }
            val s = words.substring(l.from, l.to)
            val title = TITLE.find(s)
            val item = ITEM.find(s)
            val lead = when {
                title != null -> {
                    out += Stroke(l.from, l.to, when (title.groupValues[1].length) { 1 -> Ink.TITLE1; 2 -> Ink.TITLE2; else -> Ink.TITLE3 })
                    out += Stroke(l.from, l.from + title.value.length, Ink.SIGN, l.from, l.to)
                    title.value.length
                }
                item != null -> {
                    val (indent, mark, _, box) = item.destructured
                    val from = l.from + indent.length
                    val to = l.from + item.value.length
                    // After it the cursor is already in the words: the bullet is there as soon as it's written.
                    if (box.isNotEmpty()) out += Stroke(from, to, if (box[1] == ' ') Ink.BOX else Ink.TICKED, from, to - 1)
                    else if (mark[0].isDigit()) out += Stroke(from, to, Ink.PALE)
                    else out += Stroke(from, to, Ink.BULLET, from, to - 1)
                    item.value.length
                }
                else -> QUOTE.find(s)?.value?.length?.also { out += Stroke(l.from, l.from + it, Ink.PALE) } ?: 0
            }
            inline(s, lead, l.from, out)
        }
        return out
    }

    private fun inline(line: String, lead: Int, base: Int, out: MutableList<Stroke>) {
        val s = StringBuilder(line)
        fun taken(from: Int, to: Int) { for (i in from until to) s[i] = TAKEN }
        /** A piece with its signs: [open] letters before its words and [close] after them. */
        fun piece(from: Int, to: Int, ink: Ink, open: Int, close: Int) {
            out += Stroke(base + from, base + to, ink)
            if (open > 0) out += Stroke(base + from, base + from + open, Ink.SIGN, base + from, base + to)
            if (close > 0) out += Stroke(base + to - close, base + to, Ink.SIGN, base + from, base + to)
            taken(from, from + open)
            taken(to - close, to)
        }
        for (m in Rich.PIECE.findAll(line, lead)) {
            val (from, to) = m.range.first to m.range.last + 1
            val g = m.groups
            when {
                g[1] != null -> { g[1]!!.value.length.let { piece(from, to, Ink.CODE, it, it) }; taken(from, to) }
                g[9] != null -> { out += Stroke(base + from, base + from + m.value.trimEnd('.', ',', ';', ':', '!', '?', '"', '\'').length, Ink.LINK); taken(from, to) }
                g[8] != null -> { piece(from, to, Ink.LINK, 1, 1); taken(from, to) }
                // An image or a file: what it's called stays in sight, whole.
                m.value[0] == '!' -> { out += Stroke(base + from, base + to, Ink.LINK); taken(from, to) }
                g[3] != null -> {
                    val shown = g[4]
                    piece(from, to, Ink.LINK, if (shown != null) shown.range.first - from else 2, 2)
                    if (shown == null) taken(from, to)
                }
                g[5]!!.value.isBlank() -> taken(from, to)
                else -> piece(from, to, Ink.LINK, 1, to - g[5]!!.range.last - 1)
            }
        }
        for (m in BOLD.findAll(s.toString(), lead)) piece(m.range.first, m.range.last + 1, Ink.BOLD, 2, 2)
        for (m in STRIKE.findAll(s.toString(), lead)) piece(m.range.first, m.range.last + 1, Ink.STRIKE, 2, 2)
        for (m in HIGHLIGHT.findAll(s.toString(), lead)) piece(m.range.first, m.range.last + 1, Ink.HIGHLIGHT, 2, 2)
        for (m in ITALIC.findAll(s.toString().replaceRange(0, lead, " ".repeat(lead)))) piece(m.groups[2]!!.range.first, m.range.last + 1, Ink.ITALIC, 1, 1)
    }
    private val BOLD = Regex("""(\*\*|__)(?=\S)(.+?)(?<=\S)\1(?!\*)""")
    private val STRIKE = Regex("""~~(?=\S)(.+?)(?<=\S)~~""")
    private val HIGHLIGHT = Regex("""==(?=\S)(.+?)(?<=\S)==""")
    private val ITALIC = Regex("(^|[\\s(\uE000])([*_])(?![*_])(\\S(?:.*?\\S)?)(?<![*_])\\2(?=$|[\\s.,;:!?)\uE000])")

    // --- The buttons ----------------------------------------------------------------------------------------------------------

    /** Bold or italic on what's selected, on the word the cursor is in, or on what is written next; or taken away. */
    fun around(text: String, from: Int, to: Int, ink: Ink): Penned? {
        val sign = if (ink == Ink.BOLD) "**" else "*"
        val n = sign.length
        val all = lines(text)
        if (all.any { it.raw && it.from <= to && it.to >= from }) return null
        val there = strokes(text).filter { it.ink == ink }
        if (from == to) {
            there.find { from in it.from..it.to }?.let { s ->
                // At its end, the button is for leaving it, and for going on with it again.
                if (from == s.to - n) return Penned(emptyList(), s.to)
                if (from == s.to) return Penned(emptyList(), s.to - n)
                return Penned(listOf(Swap(s.to - n, s.to, ""), Swap(s.from, s.from + n, "")), (from - n).coerceIn(s.from, s.to - 2 * n))
            }
            if (from >= n && text.startsWith(sign, from - n) && text.startsWith(sign, from) && (from == n || text[from - n - 1] != '*')) return Penned(listOf(Swap(from - n, from + n, "")), from - n)
            var a = from
            var b = from
            while (a > 0 && text[a - 1].isLetterOrDigit()) a--
            while (b < text.length && text[b].isLetterOrDigit()) b++
            if (a == from || b == from) return Penned(listOf(Swap(from, from, sign + sign)), from + n)
            return Penned(listOf(Swap(b, b, sign), Swap(a, a, sign)), from + n)
        }
        // Each line by itself: bold doesn't go on from one to the next.
        val pieces = all.mapNotNull { l ->
            val lead = text.substring(l.from, l.to).let { (TITLE.find(it) ?: ITEM.find(it))?.value?.length ?: 0 }
            var a = maxOf(from, l.from + lead)
            var b = minOf(to, l.to)
            while (a < b && text[a].isWhitespace()) a++
            while (b > a && text[b - 1].isWhitespace()) b--
            if (a < b) a to b else null
        }
        if (pieces.isEmpty()) return null
        val whole = pieces.map { (a, b) -> there.find { it.from <= a && it.to >= b } }
        val changes = if (whole.all { it != null }) whole.filterNotNull().distinct().flatMap { listOf(Swap(it.from, it.from + n, ""), Swap(it.to - n, it.to, "")) }
        else pieces.zip(whole).filter { it.second == null }.flatMap { (p, _) ->
            // What already was so inside it is part of the whole now.
            val inside = there.filter { it.from >= p.first && it.to <= p.second }.flatMap { listOf(Swap(it.from, it.from + n, ""), Swap(it.to - n, it.to, "")) }
            inside + Swap(p.first, p.first, sign) + Swap(p.second, p.second, sign)
        }
        return penned(changes, pieces.first().first, pieces.last().second)
    }

    /** With the selection around the same words as before. */
    private fun penned(changes: List<Swap>, from: Int, to: Int): Penned {
        fun moved(at: Int, before: Boolean) = at + changes.sumOf { c ->
            if (c.from < at || c.from == at && before && c.from == c.to) c.with.length - (minOf(c.to, at).coerceAtLeast(c.from) - c.from)
            else 0
        }
        val a = moved(from, before = true)
        return Penned(changes.withIndex().sortedWith(compareByDescending<IndexedValue<Swap>> { it.value.from }.thenByDescending { it.value.to }.thenByDescending { it.index }).map { it.value }, a, moved(to, before = false).coerceAtLeast(a))
    }

    /** The next kind of heading for the cursor's line: a heading, a smaller one, and none. */
    fun title(text: String, from: Int, to: Int): Penned? {
        val l = lines(text).last { it.from <= from }
        if (l.raw) return null
        val s = text.substring(l.from, l.to)
        val now = TITLE.find(s)
        val next = when (now?.groupValues?.get(1)?.length) { null -> "## "; 1 -> "## "; 2 -> "### "; else -> "" }
        return lead(listOf(Triple(l.from, now?.value ?: ITEM.find(s)?.value.orEmpty(), next)), from, to)
    }

    /** The selected lines as items of a list, with a box when [box]; or as they were, when they all are already. */
    fun list(text: String, from: Int, to: Int, box: Boolean): Penned? {
        val all = lines(text).filter { it.from <= to && it.to >= from }
        if (all.any { it.raw }) return null
        val some = all.filter { text.substring(it.from, it.to).isNotBlank() }.ifEmpty { all.take(1) }
        fun item(l: Line) = ITEM.find(text.substring(l.from, l.to))
        val on = some.all { l -> item(l)?.let { !it.groupValues[2][0].isDigit() && it.groupValues[4].isNotEmpty() == box } == true }
        return lead(some.map { l ->
            val s = text.substring(l.from, l.to)
            val i = item(l)
            val indent = i?.groupValues?.get(1) ?: if (TITLE.find(s) != null) "" else s.takeWhile { it == ' ' || it == '\t' }
            Triple(l.from, i?.value ?: TITLE.find(s)?.value ?: indent, if (on) indent else "$indent- " + if (box) "[ ] " else "")
        }, from, to)
    }

    /** Lines with another beginning: where each starts, how it began and how it does now. */
    private fun lead(lines: List<Triple<Int, String, String>>, from: Int, to: Int): Penned {
        fun moved(at: Int): Int = at + lines.sumOf { (start, was, now) ->
            if (at < start) 0 else if (at >= start + was.length) now.length - was.length else start + now.length - at
        }
        return Penned(lines.filter { it.second != it.third }.sortedByDescending { it.first }.map { (start, was, now) -> Swap(start, start + was.length, now) }, moved(from), moved(to))
    }

    /** Whether the cursor, at [at], is in a pair of signs with nothing between them yet: which. */
    private fun empty(text: String, at: Int): String? = listOf("**", "*").find { text.startsWith(it, at - it.length) && text.startsWith(it, at) }
        ?.takeIf { val all = strokes(text); all.none { s -> s.ink == Ink.SIGN && (s.to == at || s.from == at) } }

    /** What goes with the letter before [at] when it's deleted: a list's whole sign, a heading's, or a pair with nothing in it. */
    fun erased(text: String, at: Int): Swap? {
        strokes(text).find { s -> s.to == at && (s.ink in LEADS || s.ink == Ink.SIGN && s.nearTo > s.to && text[s.from] == '#') }?.let { return Swap(it.from, it.to, "") }
        return empty(text, at)?.let { Swap(at - it.length, at + it.length, "") }
    }
    private val LEADS = setOf(Ink.BULLET, Ink.BOX, Ink.TICKED)

    /** After Enter in a list, with the cursor at [at], just past the new line: the next item's sign, or the list's end after an empty one. */
    fun next(text: String, at: Int): Penned? {
        val all = lines(text)
        val i = all.indexOfFirst { it.from == at }
        if (i < 1 || all[i].raw || all[i - 1].raw) return null
        val before = text.substring(all[i - 1].from, all[i - 1].to)
        // Bold that was never begun doesn't stay behind.
        empty(text.removeRange(at - 1, at), at - 1)?.let { return Penned(listOf(Swap(at, at + it.length, ""), Swap(at - 1 - it.length, at - 1, "")), at - it.length) }
        val m = ITEM.find(before) ?: return null
        if (m.value.length == before.length && text.substring(at, all[i].to).isBlank()) return Penned(listOf(Swap(all[i - 1].from, at, "")), all[i - 1].from)
        val (indent, mark, space, box) = m.destructured
        val sign = if (mark[0].isDigit()) "${mark.dropLast(1).toLong() + 1}${mark.last()}" else mark
        val said = indent + sign + space + if (box.isEmpty()) "" else "[ ] "
        return Penned(listOf(Swap(at, at, said)), at + said.length)
    }
}

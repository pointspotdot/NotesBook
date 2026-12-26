// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/** Lines [from] to [to] (not included) of the old text became [lines]. */
data class Change(val from: Int, val to: Int, val lines: List<String>)

/** Text both sides agree on, or one place they both changed differently. */
sealed interface Piece {
    data class Same(val lines: List<String>) : Piece
    data class Both(val base: List<String>, val mine: List<String>, val theirs: List<String>) : Piece
}

/** Joins two sides' changes to the same note, line by line, as the PC does (src/noteMerge.ts; test/fixtures/note-merge.json). */
object NoteMerge {
    /** Above this many cells, the part that differs counts as one change (a note that big is rare, and it stays safe). */
    private const val MAX_CELLS = 4_000_000L

    /** The changes that turn [a] into [b], in order. They never touch each other. */
    fun changes(a: List<String>, b: List<String>): List<Change> {
        var start = 0
        while (start < a.size && start < b.size && a[start] == b[start]) start++
        var endA = a.size
        var endB = b.size
        while (endA > start && endB > start && a[endA - 1] == b[endB - 1]) { endA--; endB-- }
        val n = endA - start
        val m = endB - start
        if (n == 0 && m == 0) return emptyList()
        if (n == 0 || m == 0 || n.toLong() * m > MAX_CELLS) return listOf(Change(start, endA, b.subList(start, endB).toList()))

        // common[i, j]: how many lines the rest of both sides share.
        val width = m + 1
        val common = IntArray((n + 1) * width)
        for (i in n - 1 downTo 0) for (j in m - 1 downTo 0) {
            common[i * width + j] = if (a[start + i] == b[start + j]) common[(i + 1) * width + j + 1] + 1
            else maxOf(common[(i + 1) * width + j], common[i * width + j + 1])
        }
        fun same(i: Int, j: Int) = i < n && j < m && a[start + i] == b[start + j]
        val out = mutableListOf<Change>()
        var i = 0
        var j = 0
        while (i < n || j < m) {
            if (same(i, j)) { i++; j++; continue }
            val fromA = i
            val fromB = j
            while ((i < n || j < m) && !same(i, j)) {
                if (j >= m || (i < n && common[(i + 1) * width + j] >= common[i * width + j + 1])) i++ else j++
            }
            out += Change(start + fromA, start + i, b.subList(start + fromB, start + j).toList())
        }
        return out
    }

    /** Two changes meet when they share a line, or when both add something at the very same spot. */
    private fun meet(a: Change, b: Change) = (a.from < b.to && b.from < a.to) || a.from == b.from

    /** The old lines from..to with one side's changes made. */
    private fun apply(base: List<String>, from: Int, to: Int, list: List<Change>): List<String> {
        val out = mutableListOf<String>()
        var at = from
        for (c in list) {
            out += base.subList(at, c.from)
            out += c.lines
            at = c.to
        }
        return out + base.subList(at, to)
    }

    /** Both sides' changes since [base], joined. A place both changed, differently, is a [Piece.Both]. */
    fun merge(base: String, mine: String, theirs: String): List<Piece> {
        val old = base.split("\n")
        val a = ArrayDeque(changes(old, mine.split("\n")))
        val b = ArrayDeque(changes(old, theirs.split("\n")))
        val pieces = mutableListOf<Piece>()
        fun same(lines: List<String>) {
            if (lines.isEmpty()) return
            val last = pieces.lastOrNull()
            if (last is Piece.Same) pieces[pieces.lastIndex] = Piece.Same(last.lines + lines) else pieces += Piece.Same(lines.toList())
        }
        var at = 0
        while (a.isNotEmpty() || b.isNotEmpty()) {
            val mineNow = mutableListOf<Change>()
            val theirsNow = mutableListOf<Change>()
            val mineFirst = b.isEmpty() || (a.isNotEmpty() && (a[0].from < b[0].from || (a[0].from == b[0].from && a[0].to <= b[0].to)))
            if (mineFirst) mineNow += a.removeFirst() else theirsNow += b.removeFirst()
            // Everything that meets it, and everything that meets those.
            var grew = true
            while (grew) {
                grew = false
                if (b.isNotEmpty() && mineNow.any { meet(it, b[0]) }) { theirsNow += b.removeFirst(); grew = true }
                if (a.isNotEmpty() && theirsNow.any { meet(it, a[0]) }) { mineNow += a.removeFirst(); grew = true }
            }
            val from = (mineNow + theirsNow).minOf { it.from }
            val to = (mineNow + theirsNow).maxOf { it.to }
            same(old.subList(at, from))
            val m = apply(old, from, to, mineNow)
            val t = apply(old, from, to, theirsNow)
            if (theirsNow.isEmpty() || m == t) same(m)
            else if (mineNow.isEmpty()) same(t)
            else if (m.size == t.size && m.size == to - from) {
                // The same lines, changed in place: only those both changed are asked about.
                for (i in m.indices) {
                    val was = old[from + i]
                    if (m[i] == t[i] || t[i] == was) same(listOf(m[i]))
                    else if (m[i] == was) same(listOf(t[i]))
                    else pieces += Piece.Both(listOf(was), listOf(m[i]), listOf(t[i]))
                }
            } else pieces += Piece.Both(old.subList(from, to).toList(), m, t)
            at = to
        }
        same(old.subList(at, old.size))
        return pieces
    }

    /** The joined text, or null when there is something to ask. */
    fun joined(pieces: List<Piece>): String? =
        if (pieces.any { it is Piece.Both }) null else pieces.flatMap { (it as Piece.Same).lines }.joinToString("\n")
}

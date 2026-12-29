// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.text.Normalizer

/** A note found: the words around the match when it's in the text, and not only in the name. */
data class FoundNote(val path: String, val around: String = "") {
    val name get() = path.substringAfterLast('/').dropLast(3)
}

/** The search in all the notes, with the same rules as on the PC (src/notebook.ts); both are tested on test/fixtures/search.json. */
object Search {
    /** How many are shown. */
    const val MOST = 60

    /** Letters compared as people search: no capitals, no accents. One character stays one, so places still match. */
    fun fold(s: String): String {
        val text = nfc(s)
        val out = CharArray(text.length)
        for ((i, c) in text.withIndex()) out[i] = when {
            c in 'A'..'Z' -> c + 32
            c.code < 128 || c.isSurrogate() -> c
            else -> PLAIN.getOrPut(c) { Normalizer.normalize(c.toString(), Normalizer.Form.NFD).take(1).lowercase().singleOrNull() ?: c }
        }
        return String(out)
    }

    private val PLAIN = java.util.concurrent.ConcurrentHashMap<Char, Char>()
    private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)
    private fun name(path: String) = path.substringAfterLast('/').dropLast(3)

    fun words(query: String): List<String> = fold(query).split { it.isWhitespace() }

    private fun String.split(by: (Char) -> Boolean): List<String> = map { if (by(it)) ' ' else it }.joinToString("").split(' ').filter(String::isNotEmpty)

    /** Where the first of the [words] is in a note's folded text; -1 when its name has them all, and null without every one of them. */
    fun match(words: List<String>, path: String, folded: String): Int? {
        val name = fold(name(path))
        if (words.isEmpty() || !words.all { it in name || it in folded }) return null
        return if (words.all { it in name }) -1 else words.map { folded.indexOf(it) }.filter { it >= 0 }.min()
    }

    /** The note's own words around a place in its folded text. */
    fun around(text: String, at: Int): String = nfc(text).let { it.substring((at - 40).coerceIn(0, it.length), (at + 100).coerceAtMost(it.length)) }.let(::wholeSigns).split { it.isWhitespace() }.joinToString(" ")

    /** Without the half of an emoji that a cut left at either end. */
    private fun wholeSigns(s: String) = s.drop(if (s.firstOrNull()?.isLowSurrogate() == true) 1 else 0).let { it.dropLast(if (it.lastOrNull()?.isHighSurrogate() == true) 1 else 0) }

    /** The ones with the words in the name first, then the last changed: each note's place and when it changed. */
    fun sorted(found: Map<String, Pair<Int, Long>>): List<String> = found.entries
        .sortedWith(compareBy<Map.Entry<String, Pair<Int, Long>>> { it.value.first >= 0 }.thenByDescending { it.value.second }.then { a, b -> ScreenText.natural(name(a.key), name(b.key)) })
        .take(MOST).map { it.key }

    /** Where the [words] are in what is shown, to stand out. */
    fun places(words: List<String>, shown: String): List<IntRange> = fold(shown).let { s -> words.flatMap { w -> generateSequence(s.indexOf(w)) { s.indexOf(w, it + w.length) }.takeWhile { it >= 0 }.map { it until it + w.length } } }

    /** A top folder that isn't in the notebook, such as the inbox or one turned off, for a note of it to open. */
    fun apart(folder: String) = Divider(folder, folder.replace(Regex("""^\s*(\d+(?=[\s._-]))?[^\p{L}\p{N}]*"""), "").trim().ifEmpty { folder }, "", "list")
}
